import type { PreviewService, ProjectPreview } from '../models/project-preview.model.js';
import type { StoredVariable } from '../ports/project-variables.port.js';
import { previewService } from '../testing/project-preview.fixture.js';

import { missingValue, variablesRevision, visibleServices, visibleVariables } from './project-variables.util.js';


const service = (name: string): PreviewService => previewService({ name, command: 'run' });
const PREVIEW: ProjectPreview = { setup: [], services: [service('web'), service('api')] };
const row = (serviceName: string, key: string, value: string): StoredVariable => ({ service: serviceName, key, value });

describe('project variables util', () => {
  it('should list the services in recorded order', () => {
    expect(visibleServices(PREVIEW)).toEqual(['web', 'api']);
  });

  it('should give each recorded service its keys in key order ignoring case and leave out the hidden services', () => {
    const stored = [row('api', 'zeta', '1'), row('gone', 'KEY', 'x'), row('web', 'b', '2'), row('web', 'A', '3'), row('web', 'c', '')];

    expect(visibleVariables(PREVIEW, stored)).toEqual([
      { service: 'web', variables: [{ key: 'A', value: '3' }, { key: 'b', value: '2' }, { key: 'c', value: '' }] },
      { service: 'api', variables: [{ key: 'zeta', value: '1' }] },
    ]);
  });

  it('should give a recorded service without rows an empty list', () => {
    expect(visibleVariables(PREVIEW, [])).toEqual([{ service: 'web', variables: [] }, { service: 'api', variables: [] }]);
  });

  it('should change the revision with a key, a value or a service and not with hidden rows', () => {
    const base = visibleVariables(PREVIEW, [row('web', 'A', '1')]);
    const revision = variablesRevision(base);

    expect(revision).toMatch(/^[0-9a-f]{16}$/);
    expect(variablesRevision(visibleVariables(PREVIEW, [row('web', 'A', '1'), row('gone', 'B', '2')]))).toBe(revision);
    expect(variablesRevision(visibleVariables(PREVIEW, [row('web', 'B', '1')]))).not.toBe(revision);
    expect(variablesRevision(visibleVariables(PREVIEW, [row('web', 'A', '2')]))).not.toBe(revision);
    expect(variablesRevision(visibleVariables({ setup: [], services: [service('web')] }, [row('web', 'A', '1')]))).not.toBe(revision);
  });

  it('should tell whether a key has no value', () => {
    expect(missingValue(visibleVariables(PREVIEW, [row('web', 'A', '1'), row('api', 'B', '')]))).toBe(true);
    expect(missingValue(visibleVariables(PREVIEW, [row('web', 'A', '1')]))).toBe(false);
    expect(missingValue([])).toBe(false);
  });
});
