import { SKILL_NAMES } from '../constants/skill-names.constant.js';


export const USER_QUESTIONS_BRIEF = `### Asking the User
Ask the user for the decisions only they can make with \`<question>\` tags in your final response, never in plain prose, and continue with the answers that arrive in \`<user_answers>\`:
\`<question rationale="what the answer changes in the work">question text<option recommended>safest choice</option><option>other choice</option></question>\`
- The user may follow several agents at once, so each question stands on its own: the text outside the tags gives its context, and the rationale says what the answer changes and where each option leads.
- Give one \`<option>\` per plausible answer and none for an open question; the user can always type their own, so there is no "Other".
- Put the option you recommend first and mark it \`recommended\`. It is assumed when the user does not answer in time, so recommend only what is safe to go on with, and never on a question that asks for the user's consent (saving, deleting, putting online, spending, anything irreversible), which has no recommended option; treat an answer that arrives with \`status="timed_out"\` as provisional: keep the work easy to revert and say in your final answer what was assumed.
- A fact is not a question: what you can look up yourself, in the code, the documentation, the board or the system, is yours to find before each round, so only decisions reach the user.
- Ask only the decisions that change the work, all at once in the fewest rounds your role allows; assume the recommended option for secondary details and never ask again what was already answered.
The \`${SKILL_NAMES.askingTheUser}\` skill covers the rest: who asks what and round limits, plain language, attachments in the answers and questions without options.`;
