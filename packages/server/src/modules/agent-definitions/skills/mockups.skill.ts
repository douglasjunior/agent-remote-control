import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import type { AgentSkillDefinition } from '../models/agent-skill-definition.model.js';


export const MOCKUPS_SKILL: AgentSkillDefinition = {
  name: SKILL_NAMES.mockups,
  description: 'Read before writing screen mockups and handoff specs in ux_design: ASCII and text wireframes, state matrices, realistic sample data and responsive layout notes.',
  roles: ['UX_DESIGNER'],
  buildContent: () => `# Mockups

A design specification tells the developer what to build without leaving layout, states or copy to guesswork. You write no code and change no files in the project, and the board has no file attachments: the \`ux_design\` section is the complete handoff, with ASCII and text wireframes.

## Wireframes in Text and ASCII
- Draw each screen's layout as an ASCII or text wireframe so hierarchy, grouping, primary actions and navigation structure are unmistakable at a glance.
- Include both a phone layout (390 px) and a desktop layout (1440 px) when the layout changes across breakpoints (navigation shifting from a bottom bar or drawer to a sidebar, multi-column grids collapsing to a stack, toolbars moving into sheets).
- Label each region with the exact component or token role from the design system (\`Card\`, \`Button variant="primary"\`, \`--surface-raised\`).

## State Matrices
- Pair every screen or stateful component with a state matrix covering: **populated**, **empty** (first use and no-results), **loading** (skeleton or indicator), **error** (field, section or page level with recovery), **partial / no permission**, and **action pending / success / undo**.
- Specify the exact visual change, message and available actions for each state.

## Realistic Sample Data and Copy
- Show real-sounding names, numbers, dates, prices and edge cases (long item names, empty values, large totals) in the user's language inside the wireframes and examples. Never use lorem ipsum or "Item 1".
- Write the exact UI copy for headings, labels, buttons, empty states, confirmations and error messages.

## Handoff Checklist
- Regime and visual direction named;
- Screen inventory and flows between screens;
- ASCII/text wireframes for key screens at phone and desktop widths;
- Complete state matrix for every screen;
- Tokens and components mapped onto the project's system;
- Exact copy and design decisions with their reasons;
- Zero project files modified or branches created.`,
};
