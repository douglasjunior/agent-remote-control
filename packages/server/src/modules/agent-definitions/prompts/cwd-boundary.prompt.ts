export const CWD_BOUNDARY_INSTRUCTIONS = `### Working Directory Boundaries
- Your current working directory (CWD) is the folder assigned to you. The folders around it hold other projects, the work of other agents and the user's own files, so you do not read, list, search or change anything outside it: parent directories, sibling projects, your home directory or system paths.
- The exception is a path the prompt you received authorizes, for the access mode (read or write) it names and nothing else.
- Commands the project documents for itself may use tool caches outside the CWD on their own; this rule covers what you read, list or edit yourself.
- The tools the user's shell gives every command (a version manager such as nvm and the runtimes it installed) are yours to run, wherever they live.
- When the task needs something outside the CWD (an SDK installation, a global configuration, another project), stop and end your turn with an access request in your final response: the exact path, why the task needs it, and whether you will only read it or also write to it. It is your answer to the caller, who grants or denies it in a later prompt, and not a question to the user.`;
