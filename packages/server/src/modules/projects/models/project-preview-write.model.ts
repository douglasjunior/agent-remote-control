import type { ProjectPreviewIssue } from '@agent-remote-control/protocol/project-preview';
import type { Failure } from '@agent-remote-control/protocol/server-message';

import type { ProjectPreview } from './project-preview.model.js';


/** A project's recorded preview and its revision, both `null` while none is recorded. */
export type RecordedProjectPreview =
  | { readonly preview: null; readonly revision: null }
  | { readonly preview: ProjectPreview; readonly revision: string };

/**
 * How a write of a project's preview at the revision the writer read ended: saved with its new revision; invalid,
 * with every rule it breaks; a conflict when the preview changed since it was read, with what it holds now; or
 * refused, saying why.
 */
export type ProjectPreviewWrite =
  | { readonly outcome: 'saved'; readonly preview: ProjectPreview; readonly revision: string }
  | { readonly outcome: 'invalid'; readonly issues: readonly ProjectPreviewIssue[] }
  | ({ readonly outcome: 'conflict' } & RecordedProjectPreview)
  | ({ readonly outcome: 'refused' } & Failure);
