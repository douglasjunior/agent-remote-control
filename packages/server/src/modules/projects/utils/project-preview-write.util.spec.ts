import type { PreviewService } from '../models/project-preview.model.js';
import { previewService, SINGLE_WEB_PREVIEW } from '../testing/project-preview.fixture.js';

import { previewIssues, previewRevision, writeAtRevision } from './project-preview-write.util.js';
import { MAX_COMMAND_LENGTH, projectPreviewSchema } from './project-preview.util.js';


/** A service that shows a page on its own port, unless `overrides` say otherwise. */
const web = (name: string, overrides: Partial<PreviewService> = {}): PreviewService =>
  previewService({ name, command: `pnpm --filter ${name} dev --port {port}`, web: true, ...overrides });

describe('writeAtRevision', () => {
  const EDITED = { ...SINGLE_WEB_PREVIEW, setup: [{ name: 'install', command: 'pnpm install', directory: null }] };

  it('should save a preview that holds together over the revision it was read at, none included', () => {
    expect(writeAtRevision(SINGLE_WEB_PREVIEW, previewRevision(SINGLE_WEB_PREVIEW), EDITED)).toEqual({
      save: EDITED,
      result: { outcome: 'saved', preview: EDITED, revision: previewRevision(EDITED) },
    });
    expect(writeAtRevision(null, null, EDITED)).toMatchObject({ save: EDITED, result: { outcome: 'saved' } });
  });

  it('should save nothing and answer what is recorded for another revision or no candidate', () => {
    const conflict = { result: { outcome: 'conflict', preview: SINGLE_WEB_PREVIEW, revision: previewRevision(SINGLE_WEB_PREVIEW) } };

    expect(writeAtRevision(SINGLE_WEB_PREVIEW, 'old', EDITED)).toEqual(conflict);
    expect(writeAtRevision(SINGLE_WEB_PREVIEW, null, EDITED)).toEqual(conflict);
    expect(writeAtRevision(SINGLE_WEB_PREVIEW, previewRevision(SINGLE_WEB_PREVIEW), undefined)).toEqual(conflict);
    expect(writeAtRevision(null, 'old', EDITED)).toEqual({ result: { outcome: 'conflict', preview: null, revision: null } });
  });

  it('should save nothing and answer every issue of a preview that breaks a rule', () => {
    expect(writeAtRevision(null, null, { setup: [], services: [web('web', { command: 'vite' })] })).toEqual({
      result: { outcome: 'invalid', issues: [{ path: ['services', 0, 'command'], reason: 'Service "web" shows a page, so its command must listen on {port}', code: 'projectPreview.webNeedsPort', params: { service: 'web' } }] },
    });
  });
});

describe('previewIssues', () => {
  const issuesOf = (preview: unknown) => {
    const parsed = projectPreviewSchema.safeParse(preview);
    return parsed.success ? [] : previewIssues(parsed.error);
  };

  it('should give each broken rule its path, its English reason and the code to translate it', () => {
    expect(issuesOf({
      setup: [{ name: 'install', command: 'a', directory: null }, { name: 'install', command: '', directory: null }],
      services: [
        web('api', { web: false, prepareCommand: 'migrate --port {port}', dependsOn: ['queue'] }),
        web('api', { command: `${'x'.repeat(MAX_COMMAND_LENGTH)} {port}` }),
        web('db', { web: false, command: 'db', buildCommand: 'b' }),
        web('admin', { command: 'vite --port {port} --api {port:db}', dependsOn: ['db'] }),
      ],
    })).toEqual([
      { path: ['setup', 1, 'command'], reason: 'Write a command', code: 'projectPreview.commandRequired' },
      { path: ['services', 1, 'command'], reason: `A command has at most ${MAX_COMMAND_LENGTH} characters`, code: 'projectPreview.commandTooLong', params: { max: MAX_COMMAND_LENGTH } },
      { path: ['setup', 1, 'name'], reason: 'Two setup steps have the same name', code: 'projectPreview.duplicateStepName' },
      { path: ['services', 0, 'prepareCommand'], reason: 'Service "api" prepares before it listens, so its prepare command takes no {port}', code: 'projectPreview.prepareTakesNoPort', params: { service: 'api' } },
      { path: ['services', 0, 'dependsOn'], reason: 'Service "api" depends on "queue", which is not a service', code: 'projectPreview.unknownDependency', params: { service: 'api', dependency: 'queue' } },
      { path: ['services', 1, 'name'], reason: 'Two services have the same name', code: 'projectPreview.duplicateServiceName' },
      { path: ['services', 2, 'buildCommand'], reason: 'Service "db" shows no page, so it has no build', code: 'projectPreview.buildOnlyForWeb', params: { service: 'db' } },
      { path: ['services', 3, 'command'], reason: 'Service "admin" names {port:db}, which must be a dependency that listens on {port}', code: 'projectPreview.badPortReference', params: { service: 'admin', reference: 'db' } },
    ]);
    expect(issuesOf({ setup: [], services: [web('api', { web: false, dependsOn: ['worker'] }), web('worker', { web: false, dependsOn: ['api'] })] })).toEqual([{ path: ['services', 0, 'dependsOn'], reason: 'Service "api" depends on itself through its dependencies', code: 'projectPreview.cycle', params: { service: 'api' } }]);
  });

  it('should keep the English reason alone for a rule the person is not told in their language', () => {
    expect(issuesOf({ setup: [], services: [web('Web')] })).toEqual([{ path: ['services', 0, 'name'], reason: 'A name is lower case letters, digits and dashes, starting with a letter (at most 32)' }]);
  });
});

describe('previewRevision', () => {
  it('should change whenever the preview does, and only then', () => {
    expect(previewRevision(SINGLE_WEB_PREVIEW)).toMatch(/^[0-9a-f]{16}$/);
    expect(previewRevision(SINGLE_WEB_PREVIEW)).toBe(previewRevision(structuredClone(SINGLE_WEB_PREVIEW)));
    expect(previewRevision({ ...SINGLE_WEB_PREVIEW, services: [] })).not.toBe(previewRevision(SINGLE_WEB_PREVIEW));
    expect(previewRevision({ services: SINGLE_WEB_PREVIEW.services, setup: [] })).toBe(previewRevision(SINGLE_WEB_PREVIEW));
  });
});
