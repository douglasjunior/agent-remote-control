import type { TaskFolderRequest } from '../../workspace/models/task-folder.model.js';


/** The task folder a delegation runs in, decided when the delegation is validated and prepared when its agent starts. */
export type TaskFolderPlan = {
  readonly request: TaskFolderRequest;
  /** The folder the agent's sessions start in. */
  readonly path: string;
  /** The task has not recorded the branch of the request yet: the board takes it once the folder is prepared. */
  readonly recordsBranch: boolean;
};
