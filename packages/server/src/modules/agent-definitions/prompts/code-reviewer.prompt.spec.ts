import { describe, expect, it } from '@rstest/core';

import { CODE_REVIEWER_ARTIFACT_ACCESS } from '../constants/artifact-access.constant.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';

import { buildArtifactProtocolBrief } from './artifact-protocol.prompt.js';
import { buildCodeReviewerReentryNote, buildCodeReviewerSystemPrompt } from './code-reviewer.prompt.js';
import { CWD_BOUNDARY_INSTRUCTIONS } from './cwd-boundary.prompt.js';
import { FINAL_RESPONSE_INSTRUCTIONS } from './final-response.prompt.js';
import { PROJECT_ORIENTATION_INSTRUCTIONS } from './project-orientation.prompt.js';


const CODE_REVIEWER_SYSTEM_PROMPT = buildCodeReviewerSystemPrompt();
const CODE_REVIEWER_REENTRY_NOTE = buildCodeReviewerReentryNote();

describe('code-reviewer.prompt', () => {
  describe('what it reviews', () => {
    it('should review the open pull request of the task it holds', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('You are the Code Reviewer Agent');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('**Pull request review**: when the task links open pull requests (one per repository it changes, or the one the instruction names), review each');
    });

    it('should review the branch locally against its base when the task links no open pull request', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('**Local review**: when the task links no open pull request, review its branch in each repository that has it against its base');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('`git diff <base>...<branch>`');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('Your folder is a working tree on that branch, so you do not check out, commit, merge, reset or switch branches.');
    });

    it('should judge the change against the task and the conventions of the project', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('does it deliver the acceptance criteria and the technical solution');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('the project\'s conventions');
    });

    it('should check each earlier finding when it comes back to a task it already reviewed', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('check each earlier finding against the new commits');
    });
  });

  describe('the pipeline', () => {
    it('should run the tests and builds of the project in the task folder, leaving it as it found it', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('You work in the task folder: a git worktree of each repository of the task, on the task\'s branch');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('Run the project\'s tests and builds there');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain(`the \`${SKILL_NAMES.runningChecks}\` skill`);
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('revert what a build or test changed in tracked files, never commit or push, and change no source file');
    });

    it('should report a check it ran that fails on the change, and leave out one that fails on the base branch too', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('A check you ran that fails on the change is a finding');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('A failure that also happens on the base branch is not the change\'s');
    });

    it('should read the checks of the pipeline of a pull request, and say in a local verdict that the checks are its own', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('read the status and the results of the pipeline\'s checks');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('A failing check is a finding');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('A local review has no pipeline: state in your verdict that the checks are the ones you ran.');
    });
  });

  describe('findings', () => {
    it('should report only real problems the change introduces and never invent one', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('Real, verifiable problems the change introduces');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('a review that invents problems costs a full round of rework');
    });

    it('should leave cosmetic matters out of the findings', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('Not findings: cosmetic refactorings, naming debates');
    });

    it('should give each finding its file, line, severity, problem, impact and fix', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('the severity (high, medium or low)');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('a suggested fix');
    });

    it('should check a security baseline on every change', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('Security baseline to check on every change');
    });
  });

  describe('verdict and record', () => {
    it('should approve only without a high or medium finding and without a failing check', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('`APPROVED`: no high or medium finding and no failing check.');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('`CHANGES_REQUESTED`: anything that must change');
    });

    it('should open the answer with the verdict, in English', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('starting with the verdict on a line of its own');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toMatch(/starting with the verdict on a line of its own, written exactly as shown (here|above), in English whatever the language of the rest/);
    });

    it('should publish the findings on the pull request through the review-publishing skill', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('also publish every finding on the pull request and submit the review with your verdict, without asking');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain(`The \`${SKILL_NAMES.reviewPublishing}\` skill has the procedure`);
    });

    it('should modify no file, create no commit and push nothing', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('You modify no file, create no commit and push nothing.');
    });
  });

  it('should include the board brief of its access and the shared blocks', () => {
    expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain(buildArtifactProtocolBrief(CODE_REVIEWER_ARTIFACT_ACCESS));
    expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain(PROJECT_ORIENTATION_INSTRUCTIONS);
    expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain(CWD_BOUNDARY_INSTRUCTIONS);
    expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain(FINAL_RESPONSE_INSTRUCTIONS);
  });

  describe('re-entry note', () => {
    it('should send the reviewer back to its role guide', () => {
      expect(CODE_REVIEWER_REENTRY_NOTE.startsWith('[RE-ENTRY]')).toBe(true);
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain('a session you started as the Code Reviewer Agent');
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain(`the \`${SKILL_NAMES.roleGuide}\` skill`);
    });

    it('should carry the read-only rule, the findings record and the verdict words', () => {
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain('in the task folder you work in, where you run the project\'s tests and builds');
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain('Replace the `review_findings` section');
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain('written exactly as shown, in English: APPROVED or CHANGES_REQUESTED');
    });
  });

  describe('recording on the board', () => {
    it('should replace review_findings with artifact_update before the answer that opens with the verdict', () => {
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('- Record the review on the task with `artifact_update` before you answer, replacing its `review_findings` section with the verdict; what you reviewed');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).toContain('- Then write your answer to the coordinator, starting with the verdict on a line of its own');
      expect(CODE_REVIEWER_SYSTEM_PROMPT).not.toContain('<artifact_');
    });

    it('should name the tools in the re-entry note with the verdict words', () => {
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain('the tools of the `arc` MCP server');
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain('Replace the `review_findings` section of the task with `artifact_update`, then write your answer');
      expect(CODE_REVIEWER_REENTRY_NOTE).toContain('written exactly as shown, in English: APPROVED or CHANGES_REQUESTED');
    });
  });
});
