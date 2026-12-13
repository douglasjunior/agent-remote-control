import type { ProjectPreviewIssue } from '@agent-remote-control/protocol/project-preview';
import { createHash } from 'node:crypto';
import type { z } from 'zod';

import type { ProjectPreviewWrite, RecordedProjectPreview } from '../models/project-preview-write.model.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import type { ProjectPreviewDecision } from '../ports/project-preview.port.js';

import { projectPreviewSchema } from './project-preview.util.js';


/**
 * A short hash of a recorded preview, which changes whenever anything in it does: the version a writer read. The
 * fields of each object are hashed in name order, so two equal previews built in another order share it.
 */
export function previewRevision(preview: ProjectPreview): string {
  return createHash('sha256').update(JSON.stringify(preview, inNameOrder)).digest('hex').slice(0, 16);
}

function inNameOrder(_key: string, value: unknown): unknown {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)))
    : value;
}

/**
 * Saves `candidate` over `current` only while `current` is still at `revision` (`null`: none recorded): a different
 * revision, or no candidate (an edit that no longer fits the preview), is a conflict that answers what `current`
 * holds; a candidate that breaks a rule of `projectPreviewSchema` saves nothing and answers every issue.
 */
export function writeAtRevision(current: ProjectPreview | null, revision: string | null, candidate: ProjectPreview | undefined): ProjectPreviewDecision<ProjectPreviewWrite> {
  const recorded = recordedOf(current);
  if (recorded.revision !== revision || candidate === undefined) {
    return { result: { outcome: 'conflict', ...recorded } };
  }
  const parsed = projectPreviewSchema.safeParse(candidate);
  if (!parsed.success) {
    return { result: { outcome: 'invalid', issues: previewIssues(parsed.error) } };
  }
  return { save: parsed.data, result: { outcome: 'saved', preview: parsed.data, revision: previewRevision(parsed.data) } };
}

/** `preview` with its revision, or none. */
export function recordedOf(preview: ProjectPreview | null): RecordedProjectPreview {
  return preview === null ? { preview: null, revision: null } : { preview, revision: previewRevision(preview) };
}

/** The rules `projectPreviewSchema` found broken: where, why in English, and the code of the ones it codes. */
export function previewIssues(error: z.ZodError): ProjectPreviewIssue[] {
  return error.issues.map((found) => {
    const path = found.path.filter((key): key is string | number => typeof key !== 'symbol');
    return { path, reason: found.message, ...(found.code === 'custom' && isCoded(found.params) && found.params) };
  });
}

/** Whether the params of an issue carry the code and parameters of its message, as `projectPreviewSchema` puts them. */
function isCoded(params: Record<string, unknown> | undefined): params is Pick<ProjectPreviewIssue, 'code' | 'params'> {
  return typeof params?.code === 'string';
}
