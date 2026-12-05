/** Why a squad or the agent profiles of a conversation cannot be saved. */
export const SQUAD_MESSAGES = {
  'squad.unknown': 'Unknown squad',
  'squad.nameMissing': 'A squad needs a name',
  'squad.profileMissing': 'A squad needs a profile for at least one role',
  'squad.unknownRole': 'Unknown role',
  'squad.nameTaken': 'Another squad is named "{{name}}"',
  'squad.roleProblem': '{{roleName}}: {{detail}}',
  'profile.unknownAgent': 'Unknown agent',
  'profile.unknownModel': 'Unknown model',
  'profile.effortNeedsModel': 'An effort needs a model',
  'profile.unknownEffort': 'Unknown effort',
} as const;
