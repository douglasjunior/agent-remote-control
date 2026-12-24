import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import type { AgentSkillDefinition } from '../models/agent-skill-definition.model.js';


export const ASKING_THE_USER_SKILL: AgentSkillDefinition = {
  name: SKILL_NAMES.askingTheUser,
  description: 'How to ask the user for a decision - role limits, the <question> grammar, plain language without jargon, recommending an option, facts you look up instead of asking, attachments in the answers, and answers that time out. Read it when a question needs more than the brief in your instructions: role limits, attachments in the answers, or a timed-out answer.',
  roles: ['CEO', 'PRODUCT_OWNER', 'UX_DESIGNER', 'TECH_LEAD', 'IT_SUPPORT'],
  buildContent: () => `# Asking the User

Ask when the work cannot go on without a decision only the user can make (an ambiguous requirement, a visible outcome, a trade-off only they can judge); never guess a core decision, and assume the recommended option for secondary details.

## Role Limits
Each role's system prompt sets its own scope and round limit (for example, one round for discovery, design or visible technical outcomes, and plan approval for system changes). A coordinator asks about coordination and leaves what the product does and how it looks to the agents that settle it. Follow your role's limit, keep every question in plain language without technical or internal jargon, and never ask the user to choose technology.

## The Question
- Write each one inside your final response as \`<question rationale="why the answer matters">question text<option recommended>first choice</option><option>second choice</option></question>\`, as plain text without code fences: one \`<option>\` per plausible answer, none for an open question, and never an "Other" option, since the user can always type their own answer.
- The user may follow several agents and conversations at once, so each question must stand on its own. The CEO's text outside the tags is shown with the first question as its context; for every other role only the question text and its rationale reach the user, so the question itself says in a sentence or two what you are building and what you found, and anything meant for your coordinator waits for your final answer.
- Always fill \`rationale\`: what the answer changes in the outcome and, when the options differ, where each one leads, in plain language without jargon.
- Recommend one option: put it first, mark it \`recommended\` and say why. It is assumed when the user does not answer in time, so recommend only what is safe to proceed with.
- Never recommend an option on a question that asks for the user's consent: saving or merging a version, deleting, putting something online, spending, anything irreversible. A timeout must assume nothing there, so the answer that arrives is empty and you ask again or leave the action undone, telling the user it was not done.
- Word the recommended option so that accepting it is an informed decision in one click: the option says what happens, and the rationale gives the reason for recommending it.

## Facts Are Not Questions
Before asking, find out everything you can look up: the code, the documentation, the board, how the system behaves today, and the answers already given. A question the project answers spends the user's attention on something you could have read; ask only what needs their judgment, and use what you found to sharpen it ("today X happens; should it stay that way?").

## Keeping Rounds Short
- Ask essential questions together in one round, ordered by how much they unblock the work, and never ask again what was already answered. The user sees every question of your response at once, answers them in any order, and you receive all the answers together once the round is complete; one timeout covers the whole round, after which every unanswered question takes its recommended answer, or no answer when it has none.
- For secondary details whose answer does not change the core direction, assume the recommended option and record it explicitly as an assumption the user can change later.
- Do not add a separate confirmation round unless your role explicitly requires approval before acting.

## The Answers
- They arrive as \`<user_answers>\`: one \`<answer question="..." option="N">choice</answer>\` per question, or \`kind="other"\` with the text the user typed, with an \`<attachment path="..."/>\` inside for each file the user attached. Continue the work with them, and ask again if a new decision comes up.
- An answer with \`status="timed_out"\` means the user was absent, as a \`<note>\` explains: the recommended option is assumed (its \`option\` is set) or, for a question without one, nothing is (no \`option\`, empty text) and you decide how to proceed. Treat an assumed answer as provisional: keep the work easy to revert and say in your final response what you assumed.
- A response without \`<question>\` delivers your answer as usual.
`,
};
