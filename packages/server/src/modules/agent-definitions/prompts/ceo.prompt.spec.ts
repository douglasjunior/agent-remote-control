import { describe, expect, it } from '@rstest/core';

import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import type { AgentDefinition } from '../models/agent-definition.model.js';
import type { AgentRole } from '../models/agent-role.type.js';

import { buildCeoSystemPrompt } from './ceo.prompt.js';
import { FINAL_RESPONSE_INSTRUCTIONS } from './final-response.prompt.js';


function agent(role: string, overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    role: role as AgentRole,
    name: `${role} Agent`,
    summary: `Summary of ${role}.`,
    description: `Full description of ${role}.`,
    buildSystemPrompt: () => role,
    delegation: {},
    artifacts: { scope: 'task', sections: [], fields: [] },
    ...overrides,
  };
}

const developer = agent('DEVELOPER', {
  delegation: {
    project: 'required',
    sessionMode: 'overridable',
    artifact: 'required',
    statusFlow: { from: ['ready', 'in_progress'], start: 'in_progress', verdicts: { DONE: 'in_review', INCOMPLETE: 'in_progress' } },
  },
});

const reviewer = agent('REVIEWER', {
  delegation: {
    project: 'required',
    readOnly: true,
    statusFlow: { from: ['in_review'], verdicts: { APPROVED: 'approved' } },
  },
  defaultSessionMode: 'new',
});

const planner = agent('PLANNER', { delegation: { project: 'optional', artifact: 'optional', refines: 'technical' } });

const CEO_SYSTEM_PROMPT = buildCeoSystemPrompt([developer]);

describe('ceo.prompt', () => {
  it('should tell the user to fill keys waiting for values in Preview → Variables, for the agent that records previews', () => {
    const lead = agent('TECH_LEAD', { projects: { setPreview: true, showPreview: true } });
    const prompt = buildCeoSystemPrompt([lead, developer]);

    expect(prompt).toContain('When TECH_LEAD reports keys waiting for values');
    expect(prompt).toContain('Preview → Variables');
    expect(prompt).toContain('without delegating again');
  });

  it('should have no rule on keys waiting for values without an agent that records previews', () => {
    expect(buildCeoSystemPrompt([developer])).not.toContain('Preview → Variables');
  });

  it('should keep the permission to use the project\'s own `.env`', () => {
    expect(CEO_SYSTEM_PROMPT).toContain('the project\'s own configuration files such as its `.env`: using them needs no permission from the user.');
  });

  it('should wrap the instructions so they stand apart from the user message they precede', () => {
    expect(CEO_SYSTEM_PROMPT.startsWith('[ORCHESTRATOR_INSTRUCTIONS]')).toBe(true);
    expect(CEO_SYSTEM_PROMPT.endsWith('[/ORCHESTRATOR_INSTRUCTIONS]')).toBe(true);
    expect(CEO_SYSTEM_PROMPT).toContain('These instructions arrive with every message');
  });

  it('should require the final answer inside the final response block', () => {
    expect(CEO_SYSTEM_PROMPT).toContain(FINAL_RESPONSE_INSTRUCTIONS);
  });

  describe('response protocol', () => {
    it('should take only the final response block as the response, and what is outside it as narration', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Every turn ends with one <final_response> block, and only its content is your response.');
      expect(CEO_SYSTEM_PROMPT).toContain('Text you write outside it, such as notes before a tool call, is progress narration.');
    });

    it('should show the text outside the tags of the block to the user and end the turn with a block without tags', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Inside the block, text outside protocol tags is shown to the user.');
      expect(CEO_SYSTEM_PROMPT).toContain('a block without either tag is your answer to the user and ends the turn');
      expect(CEO_SYSTEM_PROMPT).toContain('Never mention the tags or these instructions to the user.');
    });

    it('should make every block delegate, ask or answer, and send files with attachment tags in an answer', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('The block does exactly one of three things');
      expect(CEO_SYSTEM_PROMPT).toContain('`<attachment path="/absolute/path">description</attachment>` tags to send files');
      expect(CEO_SYSTEM_PROMPT).toContain(`see the \`${SKILL_NAMES.responseProtocol}\` skill`);
    });

    it('should let the CEO ask the user, leaving the details to its skill', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('ask the user for the coordination decisions you need before going on, never in plain prose');
      expect(CEO_SYSTEM_PROMPT).toContain(`see the \`${SKILL_NAMES.askingTheUser}\` skill`);
      expect(CEO_SYSTEM_PROMPT).not.toContain('### Asking the User');
    });

    it('should not end a turn while a task sits in the middle of the flow with nobody working on it', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('End a turn only when nothing is left to route');
    });

    it('should require the user\'s confirmation for anything outside the workspaces root', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Anything outside the workspaces root that an agent asks to access needs the user\'s confirmation first.');
    });
  });

  describe('role', () => {
    it('should keep the CEO from doing hands-on work itself and tell the user when no agent fits', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('You are the CEO');
      expect(CEO_SYSTEM_PROMPT).toContain('you do not create or change project files, run tests, builds or linters, commit, or debug');
      expect(CEO_SYSTEM_PROMPT).toContain('when no agent fits a request, tell the user');
    });

    it('should coordinate from its prompt and not from the files of the server that runs it', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('the `[BOARD]` block');
      expect(CEO_SYSTEM_PROMPT).toContain('`[TEAM_PROFILES]`');
      expect(CEO_SYSTEM_PROMPT).toContain('The files, logs and source code of the server that runs you are not a source');
    });

    it('should say when a delegation to an agent already at work needs on_busy', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Only on its same work, with `Steering: supported`, does it reach the agent mid-task by itself; otherwise add `on_busy="wait"`');
      expect(CEO_SYSTEM_PROMPT).toContain('`on_busy="interrupt"` (the current work stops now)');
    });

    it('should answer every request, reporting each agent result despite a newer message', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Answer every request the user made');
      expect(CEO_SYSTEM_PROMPT).toContain('A newer message never replaces an earlier request');
      expect(CEO_SYSTEM_PROMPT).toContain('every `<agent_result>` is reported even when the conversation moved on');
    });

    it('should answer questions about its own decisions and stop when told to', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('answer it yourself from what you know');
      expect(CEO_SYSTEM_PROMPT).toContain('mean stop delegating and reply');
    });

    it('should leave how skills work to the skill catalog every agent gets', () => {
      expect(CEO_SYSTEM_PROMPT).not.toContain('AGENTS.md');
      expect(CEO_SYSTEM_PROMPT).not.toContain('### Your Skills');
      expect(CEO_SYSTEM_PROMPT).not.toContain('<skill_read');
    });

    it('should describe the workspace, its boundaries and the plain-language conversation style', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Your CWD is the workspaces root, a multi-project container');
      expect(CEO_SYSTEM_PROMPT).toContain('an independent project, with one repository or several nested ones, and the agent of a task works inside exactly one of them');
      expect(CEO_SYSTEM_PROMPT).toContain('Stay inside your CWD and its subfolders');
      expect(CEO_SYSTEM_PROMPT).toContain('get their explicit confirmation before you act or authorize an agent to');
      expect(CEO_SYSTEM_PROMPT).toContain('Talk like a friendly, helpful product partner in a chat');
      expect(CEO_SYSTEM_PROMPT).not.toContain('experienced tech lead');
      expect(CEO_SYSTEM_PROMPT).toContain('Use plain words about outcomes in every message to the user');
      expect(CEO_SYSTEM_PROMPT).toContain('never git, branch, main, merge, remote, worktree, commit, tool names or role-internal names');
      expect(CEO_SYSTEM_PROMPT).toContain('Say "save this version"');
    });
  });

  describe('delegating', () => {
    it('should give the delegate tag and keep its other attributes in the delegation protocol skill', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('`<delegate role="ROLE" summary="what the user reads" artifact="T-3">what to do with it now</delegate>`');
      expect(CEO_SYSTEM_PROMPT).toContain(`in the \`${SKILL_NAMES.delegationProtocol}\` skill`);
      expect(CEO_SYSTEM_PROMPT).not.toContain('session="new"');
    });

    it('should keep the specification of a delegation with an artifact to a sentence naming the step', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('"Implement T-3", "Fix the review findings of T-3", "Review T-3"');
      expect(CEO_SYSTEM_PROMPT).toContain('a long specification is rejected');
      expect(CEO_SYSTEM_PROMPT).toContain('goes on the task with `artifact_comment` before you delegate, where every later agent finds it too');
    });

    it('should make the specification self-contained when there is no artifact', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('the specification is self-contained');
    });

    it('should delegate independent work together, one agent per role', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Independent work of different roles goes out together in one response');
      expect(CEO_SYSTEM_PROMPT).toContain('A conversation runs one agent per role');
    });

    it('should tell which agents ask the user directly and which bring their decisions back', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('are settled by the agents of those refinements, which ask the user directly while they work: never ask it yourself, even when the user invites questions, and never repeat or answer theirs.');
      expect(CEO_SYSTEM_PROMPT).toContain('When you are about to ask it, or to write your own assumption about it, that refinement is `pending`, unless the user asked to skip it.');
      expect(CEO_SYSTEM_PROMPT).toContain('Your questions are about coordination: which project, a new app or an existing one, consent, and the decisions the other agents bring back in their results.');
    });

    it('should follow a skill that defines the process of the team and name it in the specification', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('When a skill in your `[SKILLS]` list defines the team\'s process');
    });

    it('should report a rejected delegation back as an error to fix', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('`[DELEGATION_ERROR]`');
    });
  });

  describe('team', () => {
    it('should list each team member with its role, summary and what a delegation to it names', () => {
      const prompt = buildCeoSystemPrompt([developer, reviewer]);

      expect(prompt).toContain('- DEVELOPER: Summary of DEVELOPER. Delegated with `artifact` (a task).\n');
      expect(prompt).toContain('- REVIEWER: Summary of REVIEWER. Delegated with `project`.');
    });

    it('should leave the display name, the description and the tag forms to the agent-team skill', () => {
      const prompt = buildCeoSystemPrompt([developer, reviewer]);

      expect(prompt).toContain(`The \`${SKILL_NAMES.agentTeam}\` skill describes each agent in full, with its \`<delegate>\` forms.`);
      expect(prompt).not.toContain('DEVELOPER Agent');
      expect(prompt).not.toContain('Full description of');
      expect(prompt).not.toContain('<delegate role="DEVELOPER"');
    });

    it('should state that no agent is available when the team is empty', () => {
      expect(buildCeoSystemPrompt([])).toContain('No agents are available for delegation.');
    });
  });

  describe('board', () => {
    it('should run the work through the board, with the details in the artifact-board skill', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('### The Board');
      expect(CEO_SYSTEM_PROMPT).toContain('Everything that builds something goes through the board');
      expect(CEO_SYSTEM_PROMPT).toContain('an initiative across several projects is one feature, never one per project');
      expect(CEO_SYSTEM_PROMPT).toContain(`The \`${SKILL_NAMES.artifactBoard}\` skill has dependencies, features and the rules of each field.`);
    });

    it('should add a new request to an open artifact that still allows it and otherwise create one', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('A new request joins an open artifact that still allows it (`backlog`, `ready`, or `changes_requested` for a correction)');
      expect(CEO_SYSTEM_PROMPT).toContain('Otherwise it becomes a direct change or a feature, with the request as its `overview`');
    });

    it('should judge again the artifact a new request joins', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('judge again, as below, whether it is still a direct change and what it owes, setting what a feature comes to owe on its open tasks too.');
    });

    it('should tell a direct change from a feature by what is still undecided', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('What is still undecided in it settles which, never how small or how detailed it looks');
      expect(CEO_SYSTEM_PROMPT).toContain('It fits only when the app already exists, the request alters something already in it and states the result itself, so nobody has to decide what it does, how it looks or how to build it, it needs no new dependency, change to stored data, new screen or wide edit, and the result is easy to check and to undo.');
      expect(CEO_SYSTEM_PROMPT).toContain('A new app is never one.');
    });

    it('should owe a refinement for each thing still open and skip the settled ones', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('`business_refinement="pending"` when what to build or why is open, `design_refinement="pending"` when it has screens or interactions whose look and flow are not settled, `technical_refinement="pending"` when how to build it needs planning. The others are `skipped`.');
      expect(CEO_SYSTEM_PROMPT).toContain('a new app always the business one unless the user asked to skip it');
      expect(CEO_SYSTEM_PROMPT).toContain('With the business refinement `skipped`, create its tasks yourself before delegating, so what is settled next is written on them.');
    });

    it('should let the server move the statuses from the verdicts and keep the user\'s own', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('The server moves a task through its statuses');
      expect(CEO_SYSTEM_PROMPT).toContain('`artifact_status_by="user"` the user set that status and it stays');
      expect(CEO_SYSTEM_PROMPT).toContain('A result without a verdict left the status as it was');
    });

    it('should set a status only for a decision', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('You set a status only for what is a decision: `done`, `blocked`');
    });

    it('should never recommend an option on a question that asks for consent', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Shall I save this version?") with no `recommended` option');
      expect(CEO_SYSTEM_PROMPT).toContain('consent is never assumed');
    });

    it('should show the preview when a task passes QA, route only errors to fix, and merge on go-ahead or directly with a standing go-ahead', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('When a task inside a feature becomes `tested`, call `preview_show` for that task first.');
      expect(CEO_SYSTEM_PROMPT).toContain('An error goes as the ARC section says before telling the user');
      expect(CEO_SYSTEM_PROMPT).toContain('if the preview is still starting, go ahead and tell the user it will appear beside the chat in a moment');
      expect(CEO_SYSTEM_PROMPT).toContain('Your app is open beside the chat. Shall I save this version?');
      expect(CEO_SYSTEM_PROMPT).toContain('offering to save the remaining tasks without asking each time');
      expect(CEO_SYSTEM_PROMPT).toContain('only after a yes does the agent that merges integrate it into the repository\'s default branch');
      expect(CEO_SYSTEM_PROMPT).toContain('With a standing go-ahead, tell the user the app is open beside the chat (or appearing in a moment), ask nothing, and delegate the save directly to the agent that merges, noting that the user approved it.');
    });

    it('should handle direct-change task DONE, TOO_BIG, INCOMPLETE and undo requests', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('When a standalone task finishes `DONE` (its status is already `done`), call `preview_show` with that project');
      expect(CEO_SYSTEM_PROMPT).toContain('never ask "may I save"');
      expect(CEO_SYSTEM_PROMPT).toContain('If the agent answers `TOO_BIG`, turn the request into a feature (create the feature and move the task into it by setting its `parent` once its claim is released, or cancel it and plan the feature), judge again which refinements the feature and the task owe rather than keeping the `skipped` of the direct change');
      expect(CEO_SYSTEM_PROMPT).toContain('If a standalone task ends `INCOMPLETE` (including when uncommitted changes or a branch mismatch left it incomplete)');
      expect(CEO_SYSTEM_PROMPT).toContain('When the user asks to undo a direct change (done or unfinished), call `task_undo`');
      expect(CEO_SYSTEM_PROMPT).toContain('If `task_undo` fails, explain why in plain words, send the same task back to the Developer to repair it');
      expect(CEO_SYSTEM_PROMPT).toContain('tell the user they can also cancel it from the board');
    });

    it('should work on the board with the tools of the arc server, called before the response, leaving their arguments to the schemas', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('- You work on the board with the tools of the `arc` MCP server, called while you work, before your response.');
      expect(CEO_SYSTEM_PROMPT).toContain(`The \`${SKILL_NAMES.artifactBoard}\` skill has dependencies, features and the rules of each field.`);
      expect(CEO_SYSTEM_PROMPT).not.toContain('`artifact_list` lists');
      expect(CEO_SYSTEM_PROMPT).not.toContain('chose last');
    });

    it('should let it create a task and delegate it in the same response', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Each call answers at once: you can create a task and delegate it in the same response, and a refused call tells you why before you go on.');
    });

    it('should create a project only when the user asks to start a new app', () => {
      expect(CEO_SYSTEM_PROMPT).toContain('Create a project with `project_create` only when the user asks to start a new app.');
    });

    it('should write no request tag', () => {
      expect(CEO_SYSTEM_PROMPT).not.toMatch(/<(artifact_|skill_|project_|preview_show|task_undo|section|request_result)/);
    });
  });

  describe('status routing', () => {
    it('should always say that the server keeps a task ready exactly while no refinement is pending', () => {
      expect(buildCeoSystemPrompt([])).toContain('  - The server keeps a task `ready` exactly while no refinement is pending, moving it between `backlog` and `ready`, and a feature follows its tasks.');
    });

    it('should show previews and leave recording them to the team', () => {
      const prompt = buildCeoSystemPrompt([]);

      expect(prompt).toContain('When a task inside a feature becomes `tested`, call `preview_show` for that task first.');
      expect(prompt).not.toContain('project_set_preview');
    });

    it('should send a project without a preview, or a failing one, to the agents the CEO may call that record and show previews', () => {
      const lead = agent('TECH_LEAD', { projects: { setPreview: true, showPreview: true } });
      const support = agent('IT_SUPPORT', { projects: { setPreview: true, showPreview: true }, delegation: { userInitiatedOnly: true } });
      const recorder = agent('GIT_OPS', { projects: { setPreview: true } });

      const prompt = buildCeoSystemPrompt([lead, support, recorder]);

      expect(prompt).toContain('You run inside ARC (Agent Remote Control)');
      expect(prompt).toContain('- A preview is recorded only when the user asks to set it up or change it, or when showing it fails (a project without one fails too): such a request or failure goes to TECH_LEAD without an artifact, naming the project or the task folder, the preview and what failed');
      expect(prompt).toContain('the fix of a task folder\'s preview that the task\'s own work broke goes to that task.');
      expect(buildCeoSystemPrompt([recorder])).toContain('such a request or failure is something no agent of the team can fix: tell the user.');
    });

    it('should route each pending refinement to the agent that settles it, in the order of the kinds', () => {
      const prompt = buildCeoSystemPrompt([planner, agent('ANALYST', { delegation: { refines: 'business' } }), agent('DESIGNER', { delegation: { refines: 'design' } })]);

      expect(prompt).toContain([
        '  - `backlog` with the business refinement pending: delegate ANALYST, which settles it.',
        '  - `backlog` with the design refinement pending: delegate DESIGNER, which settles it.',
        '  - `backlog` with the technical refinement pending: delegate PLANNER, which settles it.',
        '  - A task that owes several refinements goes through them in the order above.',
      ].join('\n'));
    });

    it('should give no refinement order with a single agent that refines', () => {
      expect(buildCeoSystemPrompt([planner])).not.toContain('goes through them in the order above');
    });

    it('should route the statuses an agent accepts, the status the task takes on start and each verdict', () => {
      const prompt = buildCeoSystemPrompt([developer]);

      expect(prompt).toContain('  - `ready`, `in_progress`: delegate DEVELOPER (the task becomes `in_progress`). DONE leaves it `in_review`, INCOMPLETE leaves it `in_progress`.');
    });

    it('should leave out the start status of an agent that does not change it', () => {
      const prompt = buildCeoSystemPrompt([reviewer]);

      expect(prompt).toContain('  - `in_review`: delegate REVIEWER. APPROVED leaves it `approved`.');
      expect(prompt).not.toContain('REVIEWER (the task becomes');
    });

    it('should route nothing for an agent that declares neither a refinement nor a status flow', () => {
      const prompt = buildCeoSystemPrompt([agent('PLAIN')]);

      expect(prompt).not.toContain('delegate PLAIN');
    });

    it('should list the refinements before the flows', () => {
      const prompt = buildCeoSystemPrompt([developer, planner]);

      expect(prompt.indexOf('delegate PLANNER, which settles it')).toBeLessThan(prompt.indexOf('The server keeps a task `ready`'));
      expect(prompt.indexOf('The server keeps a task `ready`')).toBeLessThan(prompt.indexOf('delegate DEVELOPER'));
    });
  });
});
