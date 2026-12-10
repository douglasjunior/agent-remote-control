import type { PreviewMode } from '@agent-remote-control/protocol/preview';

import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { webServices } from '../../projects/utils/project-preview.util.js';


/**
 * The previews a person can open in `mode`: the web services, and in `bundled` only the ones with a build. None while
 * the project has recorded no preview, which is a preview that is not configured.
 */
export function previewChoices(preview: ProjectPreview | null, mode: PreviewMode): readonly string[] {
  if (preview === null) {
    return [];
  }
  return webServices(preview).filter(service => mode === 'dev' || service.buildCommand !== null).map(service => service.name);
}
