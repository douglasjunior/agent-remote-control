import { Inject, Injectable } from '@nestjs/common';

import { ACTIVE_TASK_STATUSES } from '../../artifacts/constants/artifact-catalog.constant.js';
import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import { TaskFlowService } from '../../artifacts/services/task-flow.service.js';
import { type BoardCheckTask, buildBoardPrompt } from '../prompts/board.prompt.js';

import { ArtifactPromptFormatterService } from './artifact-prompt-formatter.service.js';


/** What the CEO sees of the board of its conversation: the `[BOARD]` block and the tasks a turn would leave behind. */
@Injectable()
export class CeoBoardService {
  constructor(
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    private readonly formatter: ArtifactPromptFormatterService,
    private readonly taskFlow: TaskFlowService,
  ) {}

  async buildPrompt(conversationId: string): Promise<string> {
    const all = await this.artifacts.list(conversationId, { statuses: 'all' });
    return buildBoardPrompt(this.formatter.digest(all, await this.taskFlow.flowsOf(conversationId, all)));
  }

  /**
   * Of the tasks `delegatedIds` names, the ones in the middle of the flow that no agent holds and that `answer` does
   * not name: nobody would move them on once the turn ends. Only the work of this turn counts, since a task parked in
   * an earlier one waits on purpose, and a task the answer names is one the CEO already accounted for to the user.
   */
  async findStranded(conversationId: string, answer: string, delegatedIds: ReadonlySet<string>): Promise<readonly BoardCheckTask[]> {
    if (delegatedIds.size === 0) {
      return [];
    }
    const tasks = await this.artifacts.list(conversationId, { types: ['task'], statuses: 'all' });
    return tasks
      .filter(task => delegatedIds.has(task.id) && ACTIVE_TASK_STATUSES.includes(task.status) && !task.assignee && !this.names(answer, task.id))
      .map(({ id, title, status }) => ({ id, title, status }));
  }

  /** As a whole id, so T-1 is not found inside T-10. */
  private names(answer: string, id: string): boolean {
    return new RegExp(`(?<![\\w-])${id}(?![\\w-])`, 'i').test(answer);
  }
}
