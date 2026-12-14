import type { PreviewService, ProjectPreview } from '../models/project-preview.model.js';

import { MAX_PREVIEW_SERVICES, MAX_SETUP_STEPS, portReferences, projectPreviewSchema, startOrder, usesOwnPort, webServices, withPorts } from './project-preview.util.js';


const service = (name: string, overrides: Partial<PreviewService> = {}): PreviewService => ({
  name,
  command: `pnpm --filter ${name} dev --port {port}`,
  directory: null,
  web: true,
  dependsOn: [],
  cleanupCommand: null,
  prepareCommand: null,
  buildCommand: null,
  outputDir: null,
  ...overrides,
});

/** A back-end with two front ends and a database started with Docker. */
const MONOREPO: ProjectPreview = {
  setup: [{ name: 'install', command: 'pnpm install', directory: null }],
  services: [
    service('db', { command: 'docker compose run --rm --no-deps -p 127.0.0.1:{port}:5432 db', web: false }),
    service('api', { command: 'pnpm --filter api dev --port {port}', directory: 'apps/api', web: false, dependsOn: ['db'] }),
    service('app', { command: 'API_PORT={port:api} pnpm --filter app dev --port {port}', dependsOn: ['api'], buildCommand: 'pnpm --filter app build', outputDir: 'dist' }),
    service('admin', { dependsOn: ['api'] }),
  ],
};

const errors = (preview: unknown) => {
  const parsed = projectPreviewSchema.safeParse(preview);
  return parsed.success ? [] : parsed.error.issues.map(issue => issue.message);
};

describe('projectPreviewSchema', () => {
  it('should accept a back-end with two front ends and a database', () => {
    expect(projectPreviewSchema.parse(MONOREPO)).toEqual(MONOREPO);
  });

  it('should refuse names that repeat, a dependency that is no service and one that comes back to the service', () => {
    expect(errors({
      setup: [{ name: 'install', command: 'a', directory: null }, { name: 'install', command: 'b', directory: null }],
      services: [service('web'), service('web'), service('api', { web: false, dependsOn: ['queue', 'worker'] }), service('worker', { web: false, dependsOn: ['api'] })],
    })).toEqual([
      'Two setup steps have the same name',
      'Two services have the same name',
      'Service "api" depends on "queue", which is not a service',
      'Service "api" depends on itself through its dependencies',
    ]);
  });

  it('should keep the ports and the build where they belong', () => {
    expect(errors({
      setup: [],
      services: [
        service('web', { command: 'pnpm dev' }),
        service('api', { web: false, buildCommand: 'pnpm build' }),
        service('app', { command: 'pnpm dev --port {port} --api {port:db}', dependsOn: ['db'] }),
        service('db', { command: 'docker compose up', web: false }),
        service('admin', { command: 'pnpm dev --port {port} --api {port:api}' }),
      ],
    })).toEqual([
      'Service "web" shows a page, so its command must listen on {port}',
      'Service "api" shows no page, so it has no build',
      'Service "app" names {port:db}, which must be a dependency that listens on {port}',
      'Service "admin" names {port:api}, which must be a dependency that listens on {port}',
    ]);
  });

  it('should refuse a prepare command that takes the port of its own service or of a service it does not depend on', () => {
    expect(errors({
      setup: [],
      services: [
        service('db', { web: false }),
        service('api', { web: false, dependsOn: ['db'], prepareCommand: 'pnpm migrate --db {port:db}' }),
        service('admin', { dependsOn: ['api'], prepareCommand: 'pnpm seed --port {port} --api {port:api} --db {port:db}' }),
      ],
    })).toEqual([
      'Service "admin" prepares before it listens, so its prepare command takes no {port}',
      'Service "admin" names {port:db}, which must be a dependency that listens on {port}',
    ]);
  });

  it('should refuse a cleanup that takes a port', () => {
    expect(errors({
      setup: [],
      services: [service('db', { web: false }), service('api', { web: false, dependsOn: ['db'], cleanupCommand: 'reset --db {port:db}' }), service('web', { cleanupCommand: 'kill-port {port}' })],
    })).toEqual([
      'Service "api" cleans up before anything it needs runs, so its cleanup command takes no port',
      'Service "web" cleans up before anything it needs runs, so its cleanup command takes no port',
    ]);
  });

  it('should refuse a build that takes a port', () => {
    expect(errors({
      setup: [],
      services: [service('api', { web: false }), service('web', { dependsOn: ['api'], buildCommand: 'VITE_API={port:api} pnpm build' }), service('admin', { buildCommand: 'pnpm build --port {port}' })],
    })).toEqual([
      'Service "web" builds without a port, so its build command takes no {port} or {port:<name>}',
      'Service "admin" builds without a port, so its build command takes no {port} or {port:<name>}',
    ]);
  });

  it('should refuse a folder outside the project, a bad name and too many steps or services, and want a service', () => {
    expect(errors({ setup: [{ name: 'Install', command: 'pnpm install', directory: '../other' }], services: [service('web', { directory: '/srv/app' })] })).toHaveLength(3);
    expect(errors({ setup: [], services: [service('web', { directory: 'C:\\app' })] })).toEqual(['A folder must be inside the project']);
    expect(errors({ setup: [], services: [] })).toHaveLength(1);
    expect(errors({
      setup: Array.from({ length: MAX_SETUP_STEPS + 1 }, (_, index) => ({ name: `step-${index}`, command: 'true', directory: null })),
      services: Array.from({ length: MAX_PREVIEW_SERVICES + 1 }, (_, index) => service(`web-${index}`)),
    })).toHaveLength(2);
  });
});

describe('startOrder', () => {
  it('should start the dependencies of a preview first, each once', () => {
    expect(startOrder(MONOREPO, 'app').map(started => started.name)).toEqual(['db', 'api', 'app']);
    expect(startOrder({ ...MONOREPO, services: [...MONOREPO.services, service('both', { dependsOn: ['app', 'admin'] })] }, 'both').map(started => started.name))
      .toEqual(['db', 'api', 'app', 'admin', 'both']);
  });

  it('should start nothing for a service the preview does not have', () => {
    expect(startOrder(MONOREPO, 'shop')).toEqual([]);
  });
});

describe('the ports of a command', () => {
  it('should tell its own port and the ones it names', () => {
    expect(usesOwnPort('pnpm dev --port {port}')).toBe(true);
    expect(usesOwnPort('docker compose up')).toBe(false);
    expect(portReferences('API={port:api} DB={port:db} pnpm dev --port {port}')).toEqual(['api', 'db']);
  });
});

describe('webServices', () => {
  it('should list the services that show a page', () => {
    expect(webServices(MONOREPO).map(web => web.name)).toEqual(['app', 'admin']);
  });
});

describe('withPorts', () => {
  it('should replace its own port and the ports of the services it names, and leave the others', () => {
    expect(withPorts('serve --port {port} --api {port:api} --db {port:db}', 5200, { api: 5300 })).toBe('serve --port 5200 --api 5300 --db {port:db}');
    expect(withPorts('serve --port {port}', null, {})).toBe('serve --port {port}');
  });
});
