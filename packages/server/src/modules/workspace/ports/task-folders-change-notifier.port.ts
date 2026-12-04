export type TaskFolderChange = {
  readonly conversationId: string;
  /** The folder's name under the conversation: the artifact id of the task. */
  readonly taskId: string;
  readonly change: 'created' | 'released';
};

export type TaskFolderChangeListener = (change: TaskFolderChange) => void | Promise<void>;

/** Tells the modules that show or run in task folders when a folder appears on disk or goes away. */
export interface ITaskFoldersChangeNotifierPort {
  onChange(listener: TaskFolderChangeListener): () => void;
  notify(change: TaskFolderChange): void;
}

export const ITaskFoldersChangeNotifierPort = Symbol('ITaskFoldersChangeNotifierPort');
