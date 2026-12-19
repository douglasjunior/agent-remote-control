import type { ProjectPreview } from '../models/project-preview.model.js';


export type StoredVariable = { readonly service: string; readonly key: string; readonly value: string };

/** What a decision on the variables sees: the recorded preview and every stored variable of the project. */
export type VariablesContext = { readonly preview: ProjectPreview | null; readonly stored: readonly StoredVariable[] };

/** Replaces every row of `services` with `rows`. */
export type VariablesChange = { readonly services: readonly string[]; readonly rows: readonly StoredVariable[] };

export type VariablesDecision<Result> = { readonly change?: VariablesChange; readonly result: Result };

/** The environment variables of each service of a project's preview, by the name of the project's folder in the workspace. */
export interface IProjectVariablesPort {
  /** Every stored variable of the project, hidden services included, by service then key ignoring case. */
  all(project: string): Promise<readonly StoredVariable[]>;
  /** Reads the recorded preview and the stored rows in one transaction and returns what `read` returns; writes nothing and tells no listener. */
  read<Result>(project: string, read: (context: VariablesContext) => Result): Promise<Result>;
  /** Reads the recorded preview and the stored rows in one transaction, applies the decision's `change`, then tells the listeners (only when there is a `change`). */
  update<Result>(project: string, decide: (context: VariablesContext) => VariablesDecision<Result>): Promise<Result>;
  /** `listener` hears the project name, never values. */
  onChange(listener: (project: string) => void): () => void;
}

export const IProjectVariablesPort = Symbol('IProjectVariablesPort');
