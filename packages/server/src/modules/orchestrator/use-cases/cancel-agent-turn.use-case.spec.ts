import { beforeEach, describe, expect, it } from '@rstest/core';

import { PromptCancelledError } from '../../agent/ports/agent.port.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { AgentToolSessionsService } from '../services/agent-tool-sessions.service.js';
import { AgentToolsConfigService } from '../services/agent-tools-config.service.js';
import { ConversationRuntimeService } from '../services/conversation-runtime.service.js';
import { OpenWorkService } from '../services/open-work.service.js';
import { QuestionTimeoutConfigService } from '../services/question-timeout-config.service.js';
import { TurnRetryService } from '../services/turn-retry.service.js';
import { UserQuestionQueueService } from '../services/user-question-queue.service.js';
import { InMemoryOpenWorkStoreFake } from '../testing/in-memory-open-work-store.fake.js';
import { questionListener } from '../testing/question-listener.fixture.js';
import { retryListener } from '../testing/retry-listener.fixture.js';
import { StubAgentPortFactory } from '../testing/stub-agent-port-factory.js';
import { StubAgentPort } from '../testing/stub-agent.port.js';

import { CancelAgentTurnUseCase } from './cancel-agent-turn.use-case.js';
import type { RunShellCommandUseCase } from './run-shell-command.use-case.js';


describe('CancelAgentTurnUseCase', () => {
  let openWork: OpenWorkService;
  let useCase: CancelAgentTurnUseCase;
  let agentPort: StubAgentPort;
  let runtime: ConversationRuntimeService;
  let questionQueue: UserQuestionQueueService;
  let turnRetry: TurnRetryService;
  let shellRunning: boolean;

  beforeEach(() => {
    agentPort = new StubAgentPort();
    const factory = new StubAgentPortFactory(() => agentPort);
    runtime = new ConversationRuntimeService(factory, new AgentToolSessionsService(new AgentToolsConfigService(new StubRuntimeSettings())), new StubRuntimeSettings({ SESSION_IDLE_TIMEOUT_MS: 60_000 }));
    questionQueue = new UserQuestionQueueService(new QuestionTimeoutConfigService(new StubRuntimeSettings(() => ({ QUESTION_TIMEOUT_MS: 0 }))));
    turnRetry = new TurnRetryService();
    shellRunning = false;
    const runShellCommand = { cancel: () => shellRunning } as unknown as RunShellCommandUseCase;
    openWork = new OpenWorkService(new InMemoryOpenWorkStoreFake());
    useCase = new CancelAgentTurnUseCase(runtime, questionQueue, runShellCommand, openWork, turnRetry);
  });

  const runBlockingTurn = (): { started: Promise<void>; finish: () => void; done: Promise<void> } => {
    let finish: () => void = () => undefined;
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const { turn } = runtime.admit('conv-th-1');
    const done = runtime.runOnCeo('conv-th-1', turn, 'stub', () => new Promise<void>((resolve) => {
      finish = resolve;
      markStarted();
    })).finally(() => runtime.endTurn('conv-th-1', turn));
    return { started, finish: () => finish(), done };
  };

  it('should cancel the turn in progress and report it', async () => {
    const turn = runBlockingTurn();
    await turn.started;

    await expect(useCase.execute('conv-th-1')).resolves.toBe(true);

    expect(agentPort.cancelCalls).toBe(1);
    turn.finish();
    await turn.done;
  });

  it('should discard the questions waiting for the user and reject the agents waiting on them', async () => {
    const asker = { role: 'PRODUCT_OWNER', roleName: 'Product Owner', projectName: null };
    const waiting = questionQueue.ask('conv-th-1', asker, '', [{ text: 'Who approves?', options: [] }], questionListener());

    await expect(useCase.execute('conv-th-1')).resolves.toBe(true);

    await expect(waiting).rejects.toBeInstanceOf(PromptCancelledError);
    expect(questionQueue.hasPending('conv-th-1')).toBe(false);
  });

  it('should cancel a retry waiting to happen and reject the turn waiting on it', async () => {
    const waiting = turnRetry.wait('conv-th-1', { roleName: 'CEO', errorMessage: 'boom', attempt: 1 }, 60_000, retryListener());

    await expect(useCase.execute('conv-th-1')).resolves.toBe(true);

    await expect(waiting).rejects.toBeInstanceOf(PromptCancelledError);
    expect(turnRetry.hasPendingRetry('conv-th-1')).toBe(false);
  });

  it('should report a shell command in progress as cancelled', async () => {
    shellRunning = true;

    await expect(useCase.execute('conv-th-1')).resolves.toBe(true);
  });

  it('should report false when the conversation has no turn in progress', async () => {
    await expect(useCase.execute('conv-th-1')).resolves.toBe(false);
    expect(agentPort.cancelCalls).toBe(0);
  });

  it('should ignore turns of other threads in the same channel', async () => {
    const turn = runBlockingTurn();
    await turn.started;

    await expect(useCase.execute('conv-th-2')).resolves.toBe(false);

    expect(agentPort.cancelCalls).toBe(0);
    turn.finish();
    await turn.done;
  });

  it('should rethrow when the agent fails to cancel', async () => {
    agentPort.cancel = async () => {
      throw new Error('cancel failed');
    };
    const turn = runBlockingTurn();
    await turn.started;

    await expect(useCase.execute('conv-th-1')).rejects.toThrow('cancel failed');
    turn.finish();
    await turn.done;
  });

  it('should forget the open work of the conversation', async () => {
    await openWork.open('conv-1', { id: 'd', role: 'DEVELOPER', roleName: 'Dev', projectName: null, summary: 'Build', taskSpec: 'Go', cwd: '/w', round: 1, root: false });

    await useCase.execute('conv-1');

    expect(openWork.conversations()).toEqual([]);
  });
});
