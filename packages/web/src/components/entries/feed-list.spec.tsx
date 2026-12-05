import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { act, fireEvent, render as renderTree, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type ReactElement, type ReactNode } from 'react';
import { VirtuosoMockContext } from 'react-virtuoso';

import { useConnection } from '../../connection/connection-context.js';
import type { FakeServerConnection } from '../../test/fake-server-connection.js';
import { FeedProviders } from '../../test/feed-providers.js';
import { AT, userEntry } from '../../test/render-app.js';

import { FeedList, type FeedHandle } from './feed-list.js';


const render = (tree: ReactElement) => renderTree(tree, { wrapper: FeedProviders });

type ObserverRecord = { callback: () => void; targets: Element[] };

function stubResizeObserver() {
  const records: ObserverRecord[] = [];
  rs.stubGlobal('ResizeObserver', class {
    private readonly record: ObserverRecord;
    constructor(callback: () => void) {
      this.record = { callback, targets: [] };
      records.push(this.record);
    }

    observe(target: Element) { this.record.targets.push(target); }
    unobserve = rs.fn();
    disconnect() { this.record.targets = []; }
  });
  return (content: Element | null) => act(() => {
    for (const record of records) {
      if (content && record.targets.includes(content)) {
        record.callback();
      }
    }
  });
}

function setMetrics(element: HTMLElement, metrics: { scrollHeight: number; scrollTop: number; clientHeight: number }) {
  for (const [key, value] of Object.entries(metrics)) {
    Object.defineProperty(element, key, { configurable: true, writable: true, value });
  }
}

function scrollTo(element: HTMLElement, top: number) {
  element.scrollTop = top;
  fireEvent.scroll(element);
}

const toolEntry = (id: string): ConversationEntry => ({ id, at: AT, type: 'tool', role: 'CEO', title: `tool ${id}`, status: 'completed' });

function renderFeed(entries: ConversationEntry[], draft = '', focus: string | null = null) {
  const tree = (list: ConversationEntry[], text: string) => (
    <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
      <FeedList team={[]} entries={list} draft={text} running={false} focus={focus} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
    </VirtuosoMockContext.Provider>
  );
  const view = render(tree(entries, draft));
  return { ...view, update: (list: ConversationEntry[], text = '') => view.rerender(tree(list, text)) };
}

describe('FeedList', () => {
  let scrollSpy: ReturnType<typeof rs.spyOn>;
  let trigger: ReturnType<typeof stubResizeObserver>;
  const growContent = () => trigger(viewport().firstElementChild);

  beforeEach(() => {
    trigger = stubResizeObserver();
    scrollSpy = rs.spyOn(Element.prototype, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(() => {
    rs.unstubAllGlobals();
    rs.restoreAllMocks();
  });

  function viewport() {
    return screen.getByTestId('message-viewport');
  }

  it.each([
    ['queued', 'The CEO reads this message with its next prompt.', 'Queued'],
    ['steered', 'Sent into the CEO\'s prompt while it was working.', 'Steered'],
    ['delivered', 'The CEO read this message with the running turn.', 'Delivered'],
    ['cancelled', 'Stopped before the CEO read it.', 'Cancelled'],
  ] as const)('should show on a message, as an icon, that it was %s', (delivery, name, word) => {
    renderFeed([{ id: 'a', at: AT, type: 'user_message', text: 'hello', delivery }]);

    const status = screen.getByRole('img', { name });
    expect(status).toHaveAttribute('data-delivery', delivery);
    expect(status).toHaveTextContent('');
    expect(screen.queryByText(word)).toBeNull();
  });

  it('should explain the delivery in a tooltip when the icon is hovered', async () => {
    const user = userEvent.setup();
    renderFeed([{ id: 'a', at: AT, type: 'user_message', text: 'hello', delivery: 'queued' }]);

    await user.hover(screen.getByRole('img', { name: 'The CEO reads this message with its next prompt.' }));

    expect(await screen.findByText('The CEO reads this message with its next prompt.', { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument();
  });

  it('should show no delivery on a message that started its turn', () => {
    renderFeed([userEntry('a', 'hello')]);

    expect(document.querySelector('[data-delivery]')).toBeNull();
  });

  it('should render the entries and the streaming draft', () => {
    renderFeed([userEntry('a', 'hello')], 'streaming answer');

    expect(screen.getByText('hello')).toBeInTheDocument();
    expect(screen.getByText('streaming answer')).toBeInTheDocument();
  });

  it('should follow the content while the reader stays at the end', () => {
    renderFeed([userEntry('a')]);
    setMetrics(viewport(), { scrollHeight: 1400, scrollTop: 1000, clientHeight: 400 });

    growContent();

    expect(scrollSpy).toHaveBeenCalledWith({ top: 1400, behavior: 'auto' });
  });

  it('should stop following after the reader scrolls up and resume near the end', () => {
    renderFeed([userEntry('a')]);
    const element = viewport();
    setMetrics(element, { scrollHeight: 2000, scrollTop: 1600, clientHeight: 400 });
    scrollTo(element, 1600);
    scrollTo(element, 200);
    scrollSpy.mockClear();

    growContent();
    expect(scrollSpy).not.toHaveBeenCalled();

    scrollTo(element, 1590);
    growContent();
    expect(scrollSpy).toHaveBeenCalledWith({ top: 2000, behavior: 'auto' });
  });

  it('should show the scroll-to-bottom button only away from the end and scroll smoothly on click', async () => {
    const user = userEvent.setup();
    renderFeed([userEntry('a')]);
    const element = viewport();
    setMetrics(element, { scrollHeight: 2000, scrollTop: 1600, clientHeight: 400 });
    expect(screen.queryByRole('button', { name: 'Scroll to bottom' })).not.toBeInTheDocument();

    scrollTo(element, 1600);
    scrollTo(element, 200);
    const button = screen.getByRole('button', { name: 'Scroll to bottom' });
    scrollSpy.mockClear();
    await user.click(button);

    expect(scrollSpy).toHaveBeenCalledWith({ top: 2000, behavior: 'smooth' });
    expect(screen.queryByRole('button', { name: 'Scroll to bottom' })).not.toBeInTheDocument();
  });

  it('should resume following when the user sends a new message', () => {
    const { update } = renderFeed([userEntry('a')]);
    const element = viewport();
    setMetrics(element, { scrollHeight: 2000, scrollTop: 1600, clientHeight: 400 });
    scrollTo(element, 1600);
    scrollTo(element, 200);
    expect(screen.getByRole('button', { name: 'Scroll to bottom' })).toBeInTheDocument();
    scrollSpy.mockClear();

    update([userEntry('a'), userEntry('b')]);

    expect(screen.queryByRole('button', { name: 'Scroll to bottom' })).not.toBeInTheDocument();
    expect(scrollSpy).toHaveBeenCalledWith({ top: 2000, behavior: 'auto' });
  });

  it('should keep an activity group open after it is expanded', async () => {
    const user = userEvent.setup();
    const { update } = renderFeed([toolEntry('t1')]);

    await user.click(screen.getByRole('button', { name: /Show details/ }));
    expect(screen.getByText('tool t1')).toBeInTheDocument();

    update([toolEntry('t1'), userEntry('u1')]);
    expect(screen.getByText('tool t1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Show details/ }));
    expect(screen.queryByText('tool t1')).not.toBeInTheDocument();
  });

  it('should show the skills an agent read or wrote, each linking to the skill', async () => {
    const user = userEvent.setup();
    const skill = (id: string, step: Partial<Extract<ConversationEntry, { type: 'skill' }>>): ConversationEntry => (
      { id, at: AT, type: 'skill', role: 'CEO', action: 'read', names: ['api-testing'], status: 'completed', ...step }
    );
    renderFeed([
      skill('s1', { names: ['api-testing', 'web-ui-testing'] }),
      skill('s2', { action: 'write', names: ['electron-testing'], created: true }),
      skill('s3', { action: 'write', names: ['electron-testing'], created: false }),
      skill('s4', { action: 'write', names: ['nope'], status: 'failed', error: 'You cannot write skills.' }),
    ]);

    expect(screen.getByRole('button', { name: /Show details/ })).toHaveTextContent('(4 steps)');
    await user.click(screen.getByRole('button', { name: /Show details/ }));

    expect(screen.getByRole('link', { name: 'web-ui-testing' })).toHaveAttribute('href', '/settings/skills/web-ui-testing');
    expect(screen.getByText(/^Read the skill/)).toHaveTextContent('Read the skill api-testing, web-ui-testing');
    expect(screen.getByText(/^Created the skill/)).toBeInTheDocument();
    expect(screen.getByText(/^Updated the skill/)).toBeInTheDocument();
    expect(screen.getByText(/^Could not write the skill/).parentElement).toHaveAttribute('title', 'You cannot write skills.');
  });

  it('should dim the items of other agents when the feed is focused, and never the user or notices', () => {
    renderFeed([
      userEntry('u1', 'hello'),
      { id: 'n1', at: AT, type: 'notice', level: 'info', text: 'a notice' },
      { id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'from the CEO' },
      { id: 'x1', at: AT, type: 'tool', role: 'DEVELOPER', title: 'Run tests', status: 'completed' },
      { id: 'd1', at: AT, type: 'delegation', delegationId: '1:GIT_OPS', phase: 'started', round: 1, role: 'GIT_OPS', roleName: 'Git Ops', prompt: 'Do the work', summary: 'Open the PR' },
      { id: 'd2', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'started', round: 1, role: 'DEVELOPER', roleName: 'Developer', prompt: 'Do the work', summary: 'Build it' },
    ], '', 'DEVELOPER');

    const dimmed = (text: string) => screen.getByText(text).closest('[data-dimmed]')!.getAttribute('data-dimmed');
    expect(dimmed('hello')).toBe('false');
    expect(dimmed('a notice')).toBe('false');
    expect(dimmed('from the CEO')).toBe('true');
    expect(dimmed('Open the PR')).toBe('true');
    expect(dimmed('Build it')).toBe('false');
    expect(screen.getByRole('button', { name: /Developer/ }).closest('[data-dimmed]')).toHaveAttribute('data-dimmed', 'false');
  });

  it('should dim an interim message and the question of another agent, and keep the question of the focused one', () => {
    renderFeed([
      { id: 'i1', at: AT, type: 'interim', text: 'working on it' },
      { id: 'q1', at: AT, type: 'question', askerRole: 'PRODUCT_OWNER', askerRoleName: 'Product Owner', text: 'Which scope?', options: [], number: 1, total: 1, closed: true },
      { id: 'q2', at: AT, type: 'question', askerRole: 'DEVELOPER', askerRoleName: 'Developer', text: 'Which branch?', options: [], number: 1, total: 1, closed: true },
    ], '', 'DEVELOPER');

    const dimmed = (text: string) => screen.getByText(text).closest('[data-dimmed]')!.getAttribute('data-dimmed');
    expect(dimmed('working on it')).toBe('true');
    expect(dimmed('Which scope?')).toBe('true');
    expect(dimmed('Which branch?')).toBe('false');
  });

  it('should attribute an activity group to the role of its first step', () => {
    renderFeed([
      { id: 'x1', at: AT, type: 'tool', role: 'CEO', title: 'Read file', status: 'completed' },
      { id: 'n1', at: AT, type: 'notice', level: 'info', text: 'a notice' },
      { id: 'x2', at: AT, type: 'tool', role: 'DEVELOPER', title: 'Run tests', status: 'completed' },
    ], '', 'DEVELOPER');

    const flags = Array.from(document.querySelectorAll('[data-dimmed]'), element => element.getAttribute('data-dimmed'));
    expect(flags).toEqual(['true', 'false', 'false']);
  });

  it('should dim nothing without a focus', () => {
    renderFeed([{ id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'plain' }]);

    expect(screen.getByText('plain').closest('[data-dimmed]')).toHaveAttribute('data-dimmed', 'false');
  });

  describe('open question', () => {
    const question = (closed: boolean): Extract<ConversationEntry, { type: 'question' }> => ({
      id: 'q1', at: AT, type: 'question', askerRole: 'TECH_LEAD', askerRoleName: 'Tech Lead', text: 'Which branch?', options: ['main', 'dev'], number: 1, total: 1, closed,
    });
    const reply: ConversationEntry = { id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'Merge requests are open' };

    function renderQuestionFeed(entries: ConversationEntry[], viewportHeight: number, onAnswer = rs.fn(), handle = createRef<FeedHandle>()) {
      const view = render(
        <VirtuosoMockContext.Provider value={{ viewportHeight, itemHeight: 100 }}>
          <FeedList ref={handle} team={[]} entries={entries} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={onAnswer} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
        </VirtuosoMockContext.Provider>,
      );
      return { ...view, onAnswer, handle };
    }

    it('should show no waiting line while the open question is in view', () => {
      renderQuestionFeed([question(false), reply], 100_000);

      expect(screen.queryByRole('button', { name: 'Go to question' })).not.toBeInTheDocument();
    });

    it('should stay answerable after a newer entry and send the answer', async () => {
      const user = userEvent.setup();
      const { onAnswer } = renderQuestionFeed([question(false), reply], 100_000);

      await user.click(screen.getByRole('button', { name: 'dev' }));

      expect(onAnswer).toHaveBeenCalledWith('q1', { kind: 'option', optionIndex: 2 });
      expect(screen.queryByText('Tech Lead is waiting for your answer')).not.toBeInTheDocument();
    });

    it('should not snap to the end when the user message echoing an answer arrives', async () => {
      const user = userEvent.setup();
      const prefix = [userEntry('u1'), userEntry('u2'), userEntry('u3')];
      const { rerender } = renderQuestionFeed([...prefix, question(false)], 100_000);
      const element = viewport();
      setMetrics(element, { scrollHeight: 2000, scrollTop: 1600, clientHeight: 400 });
      scrollTo(element, 1600);
      scrollTo(element, 200);
      scrollSpy.mockClear();

      await user.click(screen.getByRole('button', { name: 'dev' }));
      rerender(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <FeedList team={[]} entries={[...prefix, question(true), userEntry('u-answer', 'dev')]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
        </VirtuosoMockContext.Provider>,
      );

      expect(scrollSpy).not.toHaveBeenCalled();
    });

    it('should resume following after question.rejected or a non-user entry clears the answer suppression', async () => {
      const user = userEvent.setup();
      const prefix = [userEntry('u1'), userEntry('u2'), userEntry('u3')];
      let latestConnection!: FakeServerConnection;
      function CaptureConnection({ children }: { readonly children: ReactNode }) {
        const { connection } = useConnection();
        latestConnection = connection as FakeServerConnection;
        return <>{children}</>;
      }
      const { rerender } = renderTree(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <CaptureConnection>
            <FeedList team={[]} entries={[...prefix, question(false)]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
          </CaptureConnection>
        </VirtuosoMockContext.Provider>,
        { wrapper: FeedProviders },
      );
      const element = viewport();
      setMetrics(element, { scrollHeight: 2000, scrollTop: 1600, clientHeight: 400 });
      scrollTo(element, 1600);
      scrollTo(element, 200);
      scrollSpy.mockClear();

      await user.click(screen.getByRole('button', { name: 'dev' }));
      act(() => latestConnection.emitEvent({ type: 'question.rejected', conversationId: 'c1', questionId: 'q1', message: 'This question was already answered' }));
      rerender(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <CaptureConnection>
            <FeedList team={[]} entries={[...prefix, question(true), userEntry('u-later', 'new msg')]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
          </CaptureConnection>
        </VirtuosoMockContext.Provider>,
      );
      expect(scrollSpy).toHaveBeenCalledWith({ top: 2000, behavior: 'auto' });

      scrollTo(element, 200);
      scrollSpy.mockClear();
      const q2: ConversationEntry = { ...question(false), id: 'q2', text: 'Which environment?', options: ['staging', 'prod'] };
      rerender(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <CaptureConnection>
            <FeedList team={[]} entries={[...prefix, question(true), userEntry('u-later', 'new msg'), q2]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
          </CaptureConnection>
        </VirtuosoMockContext.Provider>,
      );
      await user.click(screen.getByRole('button', { name: 'staging' }));
      rerender(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <CaptureConnection>
            <FeedList team={[]} entries={[...prefix, question(true), userEntry('u-later', 'new msg'), { ...q2, closed: true }, { id: 'n-err', at: AT, type: 'notice', level: 'error', text: 'Missing upload' }]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
          </CaptureConnection>
        </VirtuosoMockContext.Provider>,
      );
      rerender(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <CaptureConnection>
            <FeedList team={[]} entries={[...prefix, question(true), userEntry('u-later', 'new msg'), { ...q2, closed: true }, { id: 'n-err', at: AT, type: 'notice', level: 'error', text: 'Missing upload' }, userEntry('u-after-notice', 'retry')]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
          </CaptureConnection>
        </VirtuosoMockContext.Provider>,
      );
      expect(scrollSpy).toHaveBeenCalledWith({ top: 2000, behavior: 'auto' });
    });

    it('should show a closed question in its closed form', () => {
      renderQuestionFeed([question(true), reply], 100_000);

      expect(screen.getByText('Which branch?')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'dev' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
    });

    it('should not show the agents as working while a question is open, whatever follows it', () => {
      const { unmount } = render(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <FeedList team={[]} entries={[question(false)]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
        </VirtuosoMockContext.Provider>,
      );
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      unmount();

      render(
        <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
          <FeedList team={[]} entries={[question(false), userEntry('u2')]} draft="" running focus={null} onFocus={rs.fn()} onHover={rs.fn()} onAnswer={rs.fn()} onRetryNow={rs.fn()} onStopRetrying={rs.fn()} />
        </VirtuosoMockContext.Provider>,
      );
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('should show every question of a round at once, with all their options', () => {
      renderQuestionFeed([
        { ...question(false), id: 'q1', number: 1, total: 2, text: 'First?' },
        { ...question(false), id: 'q2', number: 2, total: 2, text: 'Second?', options: ['left', 'right'] },
      ], 100_000);

      expect(screen.getByText('Question 1 of 2')).toBeInTheDocument();
      expect(screen.getByText('Question 2 of 2')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /main|dev|left|right/ })).toHaveLength(4);
    });

    it('should answer the questions of a round in any order, each by its own id', async () => {
      const user = userEvent.setup();
      const { onAnswer } = renderQuestionFeed([
        { ...question(false), id: 'q1', number: 1, total: 2, text: 'First?' },
        { ...question(false), id: 'q2', number: 2, total: 2, text: 'Second?', options: ['left', 'right'] },
      ], 100_000);

      await user.click(screen.getByRole('button', { name: 'right' }));
      await user.click(screen.getByRole('button', { name: 'main' }));

      expect(onAnswer.mock.calls).toEqual([
        ['q2', { kind: 'option', optionIndex: 2 }],
        ['q1', { kind: 'option', optionIndex: 1 }],
      ]);
    });

    it('should keep the options of the answered questions in place while the others stay open', () => {
      renderQuestionFeed([
        { ...question(true), id: 'q1', number: 1, total: 2, answer: { text: 'main', optionNumber: 1 } },
        { ...question(false), id: 'q2', number: 2, total: 2, options: ['left', 'right'] },
      ], 100_000);

      expect(screen.getByRole('button', { name: /main/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: /dev/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'left' })).toBeEnabled();
    });

    it('should focus the first control of the question card through the handle', () => {
      const { handle } = renderQuestionFeed([question(false), reply], 100_000);

      act(() => handle.current?.goToQuestion());

      expect(screen.getByRole('button', { name: 'main' })).toHaveFocus();
    });

    it('should do nothing through the handle without an open question', () => {
      const { handle } = renderQuestionFeed([question(true), reply], 100_000);

      act(() => handle.current?.goToQuestion());

      expect(document.body).toHaveFocus();
    });
  });
});
