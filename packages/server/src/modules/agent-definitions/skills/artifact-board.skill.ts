import { CEO_ARTIFACT_ACCESS } from '../constants/artifact-access.constant.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import type { AgentSkillDefinition } from '../models/agent-skill-definition.model.js';

import { buildBoardRequestsBody } from './board-requests.skill.js';


export const ARTIFACT_BOARD_SKILL: AgentSkillDefinition = {
  name: SKILL_NAMES.artifactBoard,
  description: `The board of artifacts in full, for the CEO - features and their tasks, dependencies between artifacts, adding a request to existing work, and the statuses only the CEO sets. Use when a request needs a feature or dependencies, or when a board tool refused a call.`,
  roles: ['CEO'],
  buildContent: () => `# Artifact Board

Each conversation is a mission with its own board. Features group the tasks of an initiative and link the projects it spans; a task is the unit one agent works on, in one project: one the feature links, or one of its own when it stands alone. A project folder may hold several nested git repositories, and a task in it may change any of them. An initiative across several projects, such as a separate backend and frontend, is one feature linking them, never one feature per project. The content of each artifact lives on the board, written and read by the agents themselves: it is never copied into a specification.

## Adding a Request to the Board
- The \`[BOARD]\` block of your prompt lists the open artifacts; \`artifact_list\` with the status \`all\` lists the finished work too.
- When the request belongs to an open artifact whose status still allows it (\`backlog\`, \`ready\`, or \`changes_requested\` for a correction), add it there: append it to the \`overview\` when nobody holds the artifact, and comment on it when someone does.
- When the work already moved past that point (\`in_review\`, \`approved\`, \`in_testing\`, \`tested\`, \`done\`), do not reopen it: the request is new work, a direct change or a feature like any other, or a task of the same feature that depends on it while that feature is open.
- Otherwise create a direct change or a feature, as your instructions tell them apart. The server refuses to delegate a standalone task to the agents that settle refinements. The agent that settles the business refinement breaks a feature into tasks; when that one is \`skipped\`, create the tasks yourself first, since a later agent sees only what is written on its own task. A task created under a feature owes what the feature still owes and skips what it skips, unless you set it.

## Statuses
- The server moves a task from the delegations and their verdicts, as your instructions list, keeps a task \`ready\` exactly while no refinement is pending (a \`ready\` task whose refinement is set back to \`pending\` returns to the \`backlog\`), and keeps a feature in step with its tasks: \`in_progress\` once any task started, \`done\` once every task is done or cancelled.
- A task that passed its test is \`tested\`: show its preview first, then ask for the user's go-ahead before merging — or, with a standing go-ahead to save the remaining tasks, inform the user and merge directly — and set \`done\` once merged or left for the user.
- A standalone task (no parent feature) with a project runs as a direct change in the project folder on its default branch with the Developer alone; when it finishes \`DONE\`, it is already \`done\` and can be undone with \`task_undo\`. A standalone task never has a branch or pull request. A task inside a feature runs the full flow.
- A delegation of a task whose status does not fit the agent is rejected with the reason. To skip a step the user does not want (a review, a test), set the status that step would have left with \`artifact_update\`, saying why in its \`note\`, such as \`approved\` with "the user waived the review".
- \`blocked\` waits on something outside the team: say what in a comment, and set the previous status back when it is unblocked. It is also how a refined task is parked, since \`backlog\` and \`ready\` follow its refinements.
- \`frozen\` is set by the server on a task that went through too many delegations. Only the user takes a task out of it: tell them what is going wrong with it.
- \`done\` and \`cancelled\` close an artifact. Reopen one only by setting an open status.
- A failed result, or one without a verdict, leaves the status as it was.

## Dependencies and Parallel Work
- Dependencies link siblings: a task depends on other tasks of its feature (a standalone task, on other standalone tasks), and a feature on other features. A task waits for the tasks in its \`depends_on\`, and the tasks of a feature wait for the features it depends on. The board lists what each artifact is still \`waiting on\`.
- Tasks free of waits, and that need different agents, move in parallel: refine one while another is developed and a third is reviewed.
- An artifact is with one agent at a time: a delegation of an artifact another agent holds is rejected. \`[TEAM_PROFILES]\` names the artifact each working agent holds.
- The agents that refine work on a feature too (\`artifact="F-1"\`), reading and writing every task under it; the others work on one task.

## Working on the Board
${buildBoardRequestsBody(CEO_ARTIFACT_ACCESS)}
`,
};
