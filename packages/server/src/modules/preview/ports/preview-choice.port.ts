/** The preview (a web service) chosen for each project of a conversation, by project name. */
export type PreviewChoices = Readonly<Record<string, string>>;

/**
 * Which preview of a project the person is looking at in a conversation, whether the person picked it in the panel or an
 * agent showed it. The task folders of a project share the project's choice.
 */
export interface IPreviewChoicePort {
  all(conversationId: string): Promise<PreviewChoices>;
  get(conversationId: string, project: string): Promise<string | null>;
  /** Stores the choice and tells the listeners, unless it already is the stored one. */
  save(conversationId: string, project: string, service: string): Promise<void>;
  onChange(listener: (conversationId: string) => void): () => void;
}

export const IPreviewChoicePort = Symbol('IPreviewChoicePort');
