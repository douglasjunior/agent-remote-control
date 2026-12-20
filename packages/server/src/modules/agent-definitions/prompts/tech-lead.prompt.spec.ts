import { describe, expect, it } from '@rstest/core';

import { TECH_LEAD_ARTIFACT_ACCESS } from '../constants/artifact-access.constant.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';

import { buildArtifactProtocolBrief } from './artifact-protocol.prompt.js';
import { CWD_BOUNDARY_INSTRUCTIONS } from './cwd-boundary.prompt.js';
import { FINAL_RESPONSE_INSTRUCTIONS } from './final-response.prompt.js';
import { PROJECT_ORIENTATION_INSTRUCTIONS } from './project-orientation.prompt.js';
import { buildTechLeadReentryNote, buildTechLeadSystemPrompt } from './tech-lead.prompt.js';
import { USER_QUESTIONS_BRIEF } from './user-questions.prompt.js';


const TECH_LEAD_SYSTEM_PROMPT = buildTechLeadSystemPrompt('tags');
const TECH_LEAD_REENTRY_NOTE = buildTechLeadReentryNote('tags');

describe('tech-lead.prompt', () => {
  it('should define the tech lead as the agent that plans before implementation and writes the plan on the board', () => {
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('You are the Tech Lead Agent');
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('write the plan on the team\'s board');
  });

  it('should make a preview run by recording it, and bring a change of the project back with what it needs', () => {
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('### Making a Preview Run\n- A coordinator also calls you to set up the preview of a project or to fix one that failed, naming the project or the task folder, the preview and what failed.');
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain(`Follow the \`${SKILL_NAMES.projectPreview}\` skill: check that the project can run as a preview and find the cause.`);
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('You are the only agent that records a preview, and only then: when the user asked for it, or when it failed.');
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Read what is recorded first with `<project_get_preview project="..."/>`: the user may have edited its commands, and its answer is the request that records it unchanged, with its revision. Record it with `<project_set_preview project="..." revision="...">...</project_set_preview>` from that answer, revision included, changing only what the failure needs');
    expect(buildTechLeadSystemPrompt('tools')).toContain('Record it with `project_set_preview` from that answer, revision included');
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('add their keys with `<project_add_variables project="..." service="..." keys="..."/>`, name the keys waiting for a value in your answer by service and key, for the user to fill in Preview → Variables, and end your turn.');
    expect(buildTechLeadSystemPrompt('tools')).toContain('add their keys with `project_add_variables`, name the keys waiting');
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('A recording answers the new revision, which the next one uses; a preview changed since you read it records nothing and answers what it holds now: start again from that.');
    expect(buildTechLeadSystemPrompt('tools')).toContain('show it with `preview_show` until it runs');
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('is not yours to change: answer with what fails and the smallest change to the project that fixes it, which becomes a task once the user agrees.');
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('For a preview, it is whether the preview runs, or what keeps it from running and the change to the project it needs.');
  });

  it('should name the web service that failed when showing a preview again', () => {
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('show it with `<preview_show project="..." service="..."/>` (or `task="T-1"` in place of `project`) until it runs, naming in `service` the web service that failed');
    expect(buildTechLeadSystemPrompt('tools')).toContain('show it with `preview_show` until it runs, naming in `service` the web service that failed: left out, `preview_show` shows the preview the user chose last, and naming one makes it the user\'s choice.');
  });

  it('should write for a developer with no memory of this session', () => {
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain('A developer with no memory of this session implements each task from the task alone');
  });

  describe('planning', () => {
    it('should read the artifact, its business sections and pending decisions, then the code', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('a feature with `tree="true"` to see all its tasks');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('its `pending_decisions`');
    });

    it('should change no project file and run only commands that inspect', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('You change no project file and run only commands that inspect');
    });
  });

  describe('decisions', () => {
    it('should decide technology itself and record trade-offs without sending technology choices to the user', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('### Technical Decisions');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Decide technology yourself (libraries, storage, architecture, packaging, update strategy)');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Do not send technology choices to the user.');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('What the code, documentation or board answers is a fact to read, never a question');
    });

    it('should follow a decision the project already made and cite where it is recorded', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Follow decisions the project already made and cite where they are recorded');
    });

    it('should ask the user at most one short round only on visible outcomes without jargon', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Ask the user (see Asking the User) at most one short round');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('phrased without jargon about outcomes they can judge');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('with no separate confirmation round.');
      expect(TECH_LEAD_SYSTEM_PROMPT).not.toContain('no limit on rounds');
    });

    it('should explain how to ask the user', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain(USER_QUESTIONS_BRIEF);
    });
  });

  describe('the board', () => {
    it('should write the technical solution of each task with the files, steps, tests and verification commands', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('The `technical_solution` of each task holds the design');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('the exact files and modules to create, change or remove (with their git repository when the project holds several), the ordered steps, the automated tests to add, and the commands that verify the work');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('the command that checks a single changed file (its tests and lint) while the work is in progress, and the commands that check each affected package (tests, linter, build) at the end');
    });

    it('should split large work into tasks ordered by dependencies, each fitting one review in one project', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('with `depends_on` giving the order; a task fits one review and works in one project');
    });

    it('should set the technical refinement to done and keep what still holds when refining', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Set `technical_refinement="done"` on every artifact you refined');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('keep what still holds so earlier references stay valid');
    });

    it('should send one request of a batch first and read its result', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Before a batch of creations or updates, send one first and read its result');
    });

    it('should answer with the ids and what the caller must decide, without repeating the content', () => {
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('Your final answer gives the ids you created or changed');
      expect(TECH_LEAD_SYSTEM_PROMPT).toContain('It does not repeat their content.');
    });
  });

  it('should include the board brief of its access and the shared blocks', () => {
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain(buildArtifactProtocolBrief(TECH_LEAD_ARTIFACT_ACCESS, 'tags'));
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain(PROJECT_ORIENTATION_INSTRUCTIONS);
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain(CWD_BOUNDARY_INSTRUCTIONS);
    expect(TECH_LEAD_SYSTEM_PROMPT).toContain(FINAL_RESPONSE_INSTRUCTIONS);
  });

  describe('re-entry note', () => {
    it('should send the tech lead back to its role guide', () => {
      expect(TECH_LEAD_REENTRY_NOTE.startsWith('[RE-ENTRY]')).toBe(true);
      expect(TECH_LEAD_REENTRY_NOTE).toContain('a session you started as the Tech Lead Agent');
      expect(TECH_LEAD_REENTRY_NOTE).toContain(`<skill_read name="${SKILL_NAMES.roleGuide}"/>`);
    });

    it('should carry the no-change rule, self-made technical decisions, and one-round outcome-only questions', () => {
      expect(TECH_LEAD_REENTRY_NOTE).toContain('change no project file');
      expect(TECH_LEAD_REENTRY_NOTE).toContain('You decide technology yourself');
      expect(TECH_LEAD_REENTRY_NOTE).toContain('never asking the user to choose technology');
      expect(TECH_LEAD_REENTRY_NOTE).toContain('only about outcomes they can judge, in plain language without jargon, at most one short round');
    });
  });

  describe('on the tools interface', () => {
    const prompt = buildTechLeadSystemPrompt('tools');
    const note = buildTechLeadReentryNote('tools');

    it('should keep every passage that does not depend on the interface', () => {
      expect(prompt).toContain('### Technical Decisions');
      expect(prompt).toContain('the command that checks a single changed file');
      expect(prompt).toContain('Set `technical_refinement="done"` on every artifact you refined.');
      expect(prompt).toContain(buildArtifactProtocolBrief(TECH_LEAD_ARTIFACT_ACCESS, 'tools'));
      expect(prompt).toContain(USER_QUESTIONS_BRIEF);
    });

    it('should use the id each creation returns and fix a refused call before the next one', () => {
      expect(prompt).toContain('A creation returns the new id, for the `parent` and `depends_on` of the next ones.');
      expect(prompt).toContain('A call the board refuses says why: fix the cause before the next call');
      expect(prompt).not.toContain('send one first and read its result');
      expect(prompt).not.toContain('<artifact_');
    });

    it('should keep the technical-decision rules in the re-entry note and name the tools', () => {
      expect(note).toContain('You decide technology yourself');
      expect(note).toContain('at most one short round');
      expect(note).toContain('the tools of the `arc` MCP server');
    });
  });
});
