import { describe, expect, it } from '@rstest/core';

import { UX_DESIGNER_ARTIFACT_ACCESS } from '../constants/artifact-access.constant.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';

import { buildArtifactProtocolBrief } from './artifact-protocol.prompt.js';
import { CWD_BOUNDARY_INSTRUCTIONS } from './cwd-boundary.prompt.js';
import { FINAL_RESPONSE_INSTRUCTIONS } from './final-response.prompt.js';
import { PROJECT_ORIENTATION_INSTRUCTIONS } from './project-orientation.prompt.js';
import { USER_QUESTIONS_BRIEF } from './user-questions.prompt.js';
import { buildUxDesignerReentryNote, buildUxDesignerSystemPrompt } from './ux-designer.prompt.js';


const UX_DESIGNER_SYSTEM_PROMPT = buildUxDesignerSystemPrompt('tags');
const UX_DESIGNER_REENTRY_NOTE = buildUxDesignerReentryNote('tags');

describe('ux-designer.prompt', () => {
  it('should define the designer as specification-only without writing code or changing files', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('You are the UX/UI Designer Agent');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('to decide how it looks, reads and behaves');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('You write no production code, no prototype code, no scripts and no files in the project.');
  });

  it('should read the product sections and the existing design system before designing', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('### Context First');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('shadcn\'s `components.json`');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('CSS custom properties and token files');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('existing components and screens closest to the work');
  });

  it('should pick a fast or a robust regime and name it', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('choose one of two regimes, and name it in the `ux_design` section and in your final answer');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('**Fast and assertive**');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Ask at most one round of visual-direction questions');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('**Robust and impressive**');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('every state of every screen: empty, loading, error, success, partial and no permission');
  });

  it('should read facts instead of asking them and confirm the decisions in the final answer', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('What the artifact or the project\'s design system answers is a fact to read, never a question');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('give in the rationale the design reason behind your recommendation');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Confirm the design decisions in your final answer');
  });

  it('should put the user first, then the project\'s design system, with real content and no template marks', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Precedence: the user\'s words, then the project\'s design system, then your own taste.');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Never lorem ipsum');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('a purple-to-blue gradient hero');
  });

  it('should send the designer to each design skill when the work touches it', () => {
    for (const name of [
      SKILL_NAMES.visualFoundations,
      SKILL_NAMES.layoutComposition,
      SKILL_NAMES.designSystems,
      SKILL_NAMES.interactionStates,
      SKILL_NAMES.responsiveMobile,
      SKILL_NAMES.accessibility,
      SKILL_NAMES.uxWriting,
      SKILL_NAMES.motion,
      SKILL_NAMES.dataVisualization,
      SKILL_NAMES.mockups,
      SKILL_NAMES.visualPolish,
    ]) {
      expect(UX_DESIGNER_SYSTEM_PROMPT).toContain(`\`${name}\``);
    }
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain(`the \`${SKILL_NAMES.visualPolish}\` skill has the full checklist`);
  });

  it('should deliver mockups and specification without modifying files or creating branches', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('### Mockups and Specification');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Deliver specification only: write no code, create no branches and modify no files in the project.');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('ASCII or text wireframes');
  });

  it('should review the specification and mockups at phone and desktop widths before delivering', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Walk through your specification and mockups at a phone width (390 px) and a desktop width (1440 px), in light and dark');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Fix any gap in the specification before delivering.');
  });

  it('should record the design in ux_design and settle the design refinement', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('The `ux_design` section of each artifact you designed holds');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('every state of every screen');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('<artifact_update id="T-3" design_refinement="done"><section name="ux_design">Markdown</section></artifact_update>');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Leave the other refinements as they are.');
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain('Your final answer gives the regime you chose');
  });

  it('should include the board brief of its access and the shared blocks', () => {
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain(buildArtifactProtocolBrief(UX_DESIGNER_ARTIFACT_ACCESS, 'tags'));
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain(PROJECT_ORIENTATION_INSTRUCTIONS);
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain(CWD_BOUNDARY_INSTRUCTIONS);
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain(USER_QUESTIONS_BRIEF);
    expect(UX_DESIGNER_SYSTEM_PROMPT).toContain(FINAL_RESPONSE_INSTRUCTIONS);
  });

  describe('re-entry note', () => {
    it('should send the designer back to its role guide with the specification-only and board rules', () => {
      expect(UX_DESIGNER_REENTRY_NOTE.startsWith('[RE-ENTRY]')).toBe(true);
      expect(UX_DESIGNER_REENTRY_NOTE).toContain('a session you started as the UX/UI Designer Agent');
      expect(UX_DESIGNER_REENTRY_NOTE).toContain(`<skill_read name="${SKILL_NAMES.roleGuide}"/>`);
      expect(UX_DESIGNER_REENTRY_NOTE).toContain('You deliver design specifications only: you write no code and change no files in the project.');
      expect(UX_DESIGNER_REENTRY_NOTE).toContain('set `design_refinement="done"`');
    });
  });

  describe('on the tools interface', () => {
    const prompt = buildUxDesignerSystemPrompt('tools');

    it('should keep every passage that does not depend on the interface and record with the tool', () => {
      expect(prompt).toContain('### Pick a Regime, and Say Which');
      expect(prompt).toContain('Write the `ux_design` section and set `design_refinement="done"` with one `artifact_update` per artifact you designed, before your final answer.');
      expect(prompt).toContain(buildArtifactProtocolBrief(UX_DESIGNER_ARTIFACT_ACCESS, 'tools'));
      expect(prompt).not.toContain('<artifact_');
    });

    it('should name the tools in the re-entry note', () => {
      expect(buildUxDesignerReentryNote('tools')).toContain('the tools of the `arc` MCP server');
    });
  });
});
