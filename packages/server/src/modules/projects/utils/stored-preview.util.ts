import type { ProjectPreview } from '../models/project-preview.model.js';

import { projectPreviewSchema } from './project-preview.util.js';


/** The preview a stored text holds, or `null` when it is not JSON or does not read as a preview. */
export function parseStoredPreview(text: string): ProjectPreview | null {
  try {
    const parsed = projectPreviewSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
