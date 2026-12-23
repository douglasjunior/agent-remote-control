import type { OfferedPreview } from '@agent-remote-control/protocol/preview';

import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { webServices } from '../../projects/utils/project-preview.util.js';


/**
 * The previews a person can open: the web services, each with whether it has a build. None while the project has
 * recorded no preview, which is a preview that is not configured.
 */
export function previewChoices(preview: ProjectPreview | null): readonly OfferedPreview[] {
  return preview === null ? [] : webServices(preview).map(service => ({ name: service.name, bundled: service.buildCommand !== null }));
}
