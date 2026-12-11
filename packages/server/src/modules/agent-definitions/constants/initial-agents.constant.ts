import type { AgentDefinition } from '../models/agent-definition.model.js';
import { buildCeoSystemPrompt } from '../prompts/ceo.prompt.js';
import { buildCodeReviewerReentryNote, buildCodeReviewerSystemPrompt } from '../prompts/code-reviewer.prompt.js';
import { buildDeveloperReentryNote, buildDeveloperSystemPrompt } from '../prompts/developer.prompt.js';
import { buildGitOpsReentryNote, buildGitOpsSystemPrompt } from '../prompts/git-ops.prompt.js';
import { buildItSupportReentryNote, buildItSupportSystemPrompt } from '../prompts/it-support.prompt.js';
import { buildProductOwnerReentryNote, buildProductOwnerSystemPrompt } from '../prompts/product-owner.prompt.js';
import { buildQaReentryNote, buildQaSystemPrompt } from '../prompts/qa.prompt.js';
import { buildTechLeadReentryNote, buildTechLeadSystemPrompt } from '../prompts/tech-lead.prompt.js';
import { buildUxDesignerReentryNote, buildUxDesignerSystemPrompt } from '../prompts/ux-designer.prompt.js';

import {
  CEO_ARTIFACT_ACCESS,
  CODE_REVIEWER_ARTIFACT_ACCESS,
  DEVELOPER_ARTIFACT_ACCESS,
  GIT_OPS_ARTIFACT_ACCESS,
  IT_SUPPORT_ARTIFACT_ACCESS,
  PRODUCT_OWNER_ARTIFACT_ACCESS,
  QA_ARTIFACT_ACCESS,
  TECH_LEAD_ARTIFACT_ACCESS,
  UX_DESIGNER_ARTIFACT_ACCESS,
} from './artifact-access.constant.js';


export const INITIAL_AGENT_DEFINITIONS: readonly AgentDefinition[] = [
  {
    role: 'CEO',
    name: 'CEO',
    summary: 'Talks with the user and coordinates the team.',
    description:
      'Leads the agent team: talks with the user, scopes requests, delegates all hands-on work, and reviews results.',
    buildSystemPrompt: buildCeoSystemPrompt,
    systemPromptEveryTurn: true,
    delegation: {},
    artifacts: CEO_ARTIFACT_ACCESS,
    projects: { create: true, showPreview: true },
    writesSkills: true,
  },
  {
    role: 'GIT_OPS',
    name: 'Git Ops Agent',
    summary: 'Repository administration: adds a repository to the workspace, syncs and merges branches, merges pull requests, and runs destructive Git operations on explicit instruction.',
    description:
      'Repository administration. Adds a repository to the workspace by cloning or initializing it, and keeps the mapping from repository URL to project folder, so it also answers whether a repository is already in the workspace and under which folder. Syncs and integrates branches against a remote (fetch, pull, merge, rebase), merges pull requests, configures remotes, sets up SSH keys, and runs the operations that can destroy work (force push, deleting remote refs, discarding commits) on an instruction that names the operation and its target. It does not write code, run project scripts, or push and open the pull request of a task: the agent that implements does that for its own task. Delegate to it without a project folder to add or locate a repository, stating the full repository URL and the transport the user asked for, if any; it answers with the project folder it used, which is the folder the follow-up work belongs to. Delegate to it with a project folder for remote operations on a repository already there, or with a task to merge its pull request, which it updates on the task.',
    buildSystemPrompt: (_team, agentInterface) => buildGitOpsSystemPrompt(agentInterface),
    delegation: { project: 'optional', sessionMode: 'overridable', artifact: 'optional' },
    artifacts: GIT_OPS_ARTIFACT_ACCESS,
    projects: { create: true, setPreview: true },
    buildReentryNote: buildGitOpsReentryNote,
  },
  {
    role: 'PRODUCT_OWNER',
    name: 'Product Owner Agent',
    summary: 'Product discovery with the user: what to build and why, consolidated on the board as a feature and its tasks.',
    description:
      'Product discovery before any technical planning: requirements, business rules, exploration of ideas and features, flows, usability, and acceptance criteria. Delegate to it whenever a request is about what to build or why rather than how, or is too vague to plan, before the Tech Lead. It interviews the user directly in at most one round of 3 to 5 key questions, assumes sensible defaults for the rest (recorded as assumptions), and consolidates the intent on the board: a feature broken into tasks, or the task it was given, with their business sections (overview, user stories, rules, flows, acceptance criteria, test cases) and business refinement done. It answers with the ids it created or changed, the assumptions made, and the technical decisions it left for the technical team. Delegate to it with the artifact to refine, or with a project folder for a new initiative; it reads the code and documentation of that project for context.',
    buildSystemPrompt: (_team, agentInterface) => buildProductOwnerSystemPrompt(agentInterface),
    delegation: { project: 'optional', sessionMode: 'overridable', readOnly: true, artifact: 'optional', asksUser: true, refines: 'business' },
    artifacts: PRODUCT_OWNER_ARTIFACT_ACCESS,
    buildReentryNote: buildProductOwnerReentryNote,
  },
  {
    role: 'UX_DESIGNER',
    name: 'UX/UI Designer Agent',
    summary: 'Designs how the work looks and behaves: flows, screens, states, copy and mockups recorded on the board.',
    description:
      'Expert UX/UI designer for visual interfaces: visual direction, design tokens, flows, screens and their states (empty, loading, error, success, partial, no permission), responsive layouts, accessibility, motion, copy and mockups. Delegate to it work with screens or interactions whose look and flow are not settled, after its business refinement and before its technical planning, or with a project folder to explore a visual direction. It reads the product sections of the artifact and the design system the project already has, asks the user about the visual direction when it is open, writes no code and changes no files in the project. It delivers the specification in the ux_design section of the artifact (flows, screens and states, copy, tokens/components and ASCII/text wireframes), complements its flows and acceptance criteria, and sets its design refinement done. It answers with the ids it changed and what the caller must decide next.',
    buildSystemPrompt: (_team, agentInterface) => buildUxDesignerSystemPrompt(agentInterface),
    delegation: { project: 'optional', sessionMode: 'overridable', readOnly: true, artifact: 'optional', asksUser: true, refines: 'design' },
    artifacts: UX_DESIGNER_ARTIFACT_ACCESS,
    buildReentryNote: buildUxDesignerReentryNote,
  },
  {
    role: 'TECH_LEAD',
    name: 'Tech Lead Agent',
    summary: 'Technical planning and investigation: the technical solution of each task, the split of large work into tasks, and making a project\'s preview run.',
    description:
      'Senior technical lead and software architect for technical planning, architecture analysis, investigations, trade-off evaluations, impact assessment, and task decomposition before implementation. Decides technology itself (asking the user at most one short round only on visible outcomes that change the plan) and refines the board technically: the technical solution of each task (affected files, steps, tests, verification) and the split of large work into dependent tasks, answering with the ids it created or changed plus a summary. It also sets up a project\'s preview and fixes one that fails, recording it and showing it again without changing the project\'s files, and reports the change to the project a preview needs. Delegate to it with the task or feature to refine, or with a project folder for an investigation or a preview.',
    buildSystemPrompt: (_team, agentInterface) => buildTechLeadSystemPrompt(agentInterface),
    delegation: { project: 'optional', sessionMode: 'overridable', readOnly: true, artifact: 'optional', asksUser: true, refines: 'technical' },
    artifacts: TECH_LEAD_ARTIFACT_ACCESS,
    projects: { setPreview: true, showPreview: true },
    buildReentryNote: buildTechLeadReentryNote,
  },
  {
    role: 'DEVELOPER',
    name: 'Developer Agent',
    summary: 'Implements one task end to end on a branch of its own: code, tests, commits, the push and the pull request.',
    description:
      'Senior software engineer that takes a task of the board from its specification to work ready for review, inside its project: implementation, refactoring, bug fixing and automated tests, run through the checks the project defines, committed on the branch of the task, pushed, and opened or updated as the pull request of that task, which it links on the task with its branch and implementation notes. It also runs the commands a project documents for itself, such as package.json scripts, Makefile targets, and setup or init scripts described in README or AGENTS.md, even when they install dependencies or clone sub-repositories. It works only in a project folder that already holds the repository, and only on the branch of its task: merging, rebasing onto or pushing to other branches, force pushes and cloning belong to the agent that administers repositories. It answers DONE when everything the task asks is committed, pushed and checked, or INCOMPLETE with what is missing. Delegate the same task to it again to fix review or test findings.',
    buildSystemPrompt: (_team, agentInterface) => buildDeveloperSystemPrompt(agentInterface),
    delegation: {
      project: 'required',
      sessionMode: 'overridable',
      artifact: 'required',
      worktree: 'task',
      parallelTasks: true,
      statusFlow: {
        from: ['ready', 'in_progress', 'changes_requested'],
        start: 'in_progress',
        verdicts: { DONE: 'in_review', INCOMPLETE: 'in_progress' },
      },
      directStatusFlow: {
        from: ['ready', 'in_progress'],
        start: 'in_progress',
        incomplete: 'INCOMPLETE',
        verdicts: { DONE: 'done', TOO_BIG: 'ready', INCOMPLETE: 'in_progress' },
      },
    },
    artifacts: DEVELOPER_ARTIFACT_ACCESS,
    projects: { setPreview: true },
    buildReentryNote: buildDeveloperReentryNote,
  },
  {
    role: 'CODE_REVIEWER',
    name: 'Code Reviewer Agent',
    summary: 'Independent review of the work on a task, its pull request or its branch.',
    description:
      'Senior code reviewer for rigorous, unbiased review of the work on a task: its open pull request, or its branch reviewed locally when there is none. It judges the change against the task, the project conventions, security checklists, and functional correctness. It works in the task folder it shares with the developer and the tester, where it runs the project\'s tests and builds, and it reads the results of the pull request pipeline. It records its findings on the task, publishes them on the pull request when there is one, and answers with the verdict, APPROVED or CHANGES_REQUESTED. Its first review of a task starts without any memory of the implementation; a later review of the same task continues from its own earlier findings.',
    buildSystemPrompt: (_team, agentInterface) => buildCodeReviewerSystemPrompt(agentInterface),
    delegation: {
      project: 'required',
      sessionMode: 'overridable',
      readOnly: true,
      artifact: 'required',
      worktree: 'task',
      needsReviewableWork: true,
      statusFlow: {
        from: ['in_review'],
        verdicts: { APPROVED: 'approved', CHANGES_REQUESTED: 'changes_requested' },
      },
    },
    artifacts: CODE_REVIEWER_ARTIFACT_ACCESS,
    buildReentryNote: buildCodeReviewerReentryNote,
  },
  {
    role: 'QA',
    name: 'QA Agent',
    summary: 'Tests the work on a task in practice by running the application, after its review.',
    description:
      'Quality analyst that tests the work on a task in practice, after its review: it runs the application from the task\'s branch and exercises the acceptance criteria and test cases as a user or client would, with Playwright for web interfaces and HTTP APIs and mobile-mcp for mobile apps. It prepares its own test environment, so delegate that preparation to it as part of the test: it starts services and containers, runs migrations and seeds, changes local databases, environment variables, configuration and code to force a scenario, and rebuilds the app. It never commits or pushes any of it, and leaves the project as it found it. It records the test report on the task and answers with the verdict: PASSED, FAILED when the work must change, or BLOCKED when something outside the task kept it from testing, with what it needs. Delegate the same task to it again to test a fix or to go on once it is unblocked.',
    buildSystemPrompt: (_team, agentInterface) => buildQaSystemPrompt(agentInterface),
    delegation: {
      project: 'required',
      sessionMode: 'overridable',
      artifact: 'required',
      worktree: 'task',
      needsReviewableWork: true,
      statusFlow: {
        from: ['approved', 'in_testing'],
        start: 'in_testing',
        verdicts: { PASSED: 'tested', FAILED: 'changes_requested', BLOCKED: 'in_testing' },
      },
    },
    artifacts: QA_ARTIFACT_ACCESS,
    buildReentryNote: buildQaReentryNote,
  },
  {
    role: 'IT_SUPPORT',
    name: 'IT Support Agent',
    summary: 'Sets up and fixes the machine the agents run on, only on the user\'s decision.',
    description:
      'IT support and system administration for the machine the agents run on, Windows, Linux or macOS: installing programs, SDKs and runtimes, operating system settings, environment variables, and fixing the environment, such as starting Docker or another service a project needs. It investigates the environment first, read-only, then asks the user to approve a plain-language plan and changes nothing before the approval. Never delegate to it on your own: suggest it to the user with a question and delegate only when the user agrees or asks for it explicitly. Delegate to it without a project folder for work on the machine, or with one for an environment problem of that project.',
    buildSystemPrompt: (_team, agentInterface) => buildItSupportSystemPrompt(agentInterface),
    delegation: { project: 'optional', sessionMode: 'overridable', asksUser: true, userInitiatedOnly: true },
    artifacts: IT_SUPPORT_ARTIFACT_ACCESS,
    projects: { setPreview: true },
    buildReentryNote: buildItSupportReentryNote,
  },
];
