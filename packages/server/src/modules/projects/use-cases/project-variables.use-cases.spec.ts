import { MAX_VARIABLES_SAVE_BYTES, type ServiceVariables } from '@agent-remote-control/protocol/project-variables';

import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import { previewService } from '../testing/project-preview.fixture.js';
import { StubProjectPreviewPort, StubProjectVariablesPort } from '../testing/stub-project-ports.js';
import { variablesRevision } from '../utils/project-variables.util.js';

import { AddVariableKeysUseCase } from './add-variable-keys.use-case.js';
import { ListVariableKeysUseCase } from './list-variable-keys.use-case.js';
import { ReadProjectVariablesUseCase } from './read-project-variables.use-case.js';
import { SaveProjectVariablesUseCase } from './save-project-variables.use-case.js';


const PREVIEW: ProjectPreview = {
  setup: [],
  services: [
    previewService({ name: 'api', command: 'api --port {port}', dependsOn: ['mysql'] }),
    previewService({ name: 'admin', command: 'vite --port {port}', web: true }),
    previewService({ name: 'mysql', command: 'mysqld' }),
  ],
};

const variables = (service: string, ...pairs: [string, string][]): ServiceVariables => ({ service, variables: pairs.map(([key, value]) => ({ key, value })) });
const EMPTY = [variables('api'), variables('admin'), variables('mysql')];

describe('the project variables use cases', () => {
  let previews: StubProjectPreviewPort;
  let port: StubProjectVariablesPort;
  let read: ReadProjectVariablesUseCase;
  let save: SaveProjectVariablesUseCase;
  let list: ListVariableKeysUseCase;
  let add: AddVariableKeysUseCase;
  let changes: string[];

  const revisionOf = (services: readonly ServiceVariables[]): string => variablesRevision(services);
  const saveAll = (services: readonly ServiceVariables[], revision = revisionOf(currentServices()), commandBytes = 1000) =>
    save.execute({ project: 'shop', revision, services, commandBytes });
  const currentServices = (): ServiceVariables[] =>
    PREVIEW.services.map(({ name }) => ({ service: name, variables: port.rows('shop').filter(row => row.service === name).map(({ key, value }) => ({ key, value })) }));
  const currentRevision = (): string => revisionOf(currentServices());

  beforeEach(async () => {
    const workspace = new StubWorkspacePort(['shop', 'notes']);
    previews = new StubProjectPreviewPort();
    await previews.save('shop', PREVIEW);
    port = new StubProjectVariablesPort(previews);
    changes = [];
    port.onChange(project => changes.push(project));
    read = new ReadProjectVariablesUseCase(workspace, port);
    save = new SaveProjectVariablesUseCase(workspace, port);
    list = new ListVariableKeysUseCase(workspace, port);
    add = new AddVariableKeysUseCase(workspace, port);
  });

  describe('read', () => {
    it('should answer the visible services in recorded order with their keys in key order and the revision', async () => {
      await saveAll([variables('api', ['b', '2'], ['A', '1']), variables('admin'), variables('mysql', ['ROOT', 'x'])]);

      const outcome = await read.execute('shop');

      const services = [variables('api', ['A', '1'], ['b', '2']), variables('admin'), variables('mysql', ['ROOT', 'x'])];
      expect(outcome).toEqual({ ok: true, services, revision: revisionOf(services) });
    });

    it('should refuse an unknown project and a project without a recorded preview', async () => {
      await expect(read.execute('missing')).resolves.toMatchObject({ ok: false, code: 'preview.unknownProject' });
      await expect(read.execute('notes')).resolves.toMatchObject({ ok: false, code: 'projectVariables.noRecordedPreview' });
    });
  });

  describe('save', () => {
    it('should store keys and values, a multi-line value and an empty value included', async () => {
      const services = [variables('api', ['TOKEN', 'a\nb\r\n\tc'], ['EMPTY', '']), variables('admin'), variables('mysql')];

      const outcome = await saveAll(services);

      expect(outcome).toEqual({ outcome: 'saved', revision: expect.any(String) });
      expect(port.rows('shop')).toEqual([
        { service: 'api', key: 'EMPTY', value: '' },
        { service: 'api', key: 'TOKEN', value: 'a\nb\r\n\tc' },
      ]);
      expect(changes).toEqual(['shop']);
    });

    it('should persist an edit and a delete', async () => {
      await saveAll([variables('api', ['A', '1'], ['B', '2']), variables('admin'), variables('mysql')]);

      await saveAll([variables('api', ['A', '10']), variables('admin'), variables('mysql')]);

      expect(port.rows('shop')).toEqual([{ service: 'api', key: 'A', value: '10' }]);
    });

    it('should answer a revision that matches what a read gives', async () => {
      const outcome = await saveAll([variables('api', ['B', '1'], ['A', '2']), variables('admin'), variables('mysql')]);

      expect(outcome).toMatchObject({ outcome: 'saved' });
      await expect(read.execute('shop')).resolves.toMatchObject({ ok: true, revision: 'revision' in outcome ? outcome.revision : null });
    });

    it('should refuse a project that is unknown or has no recorded preview', async () => {
      await expect(save.execute({ project: 'missing', revision: 'x', services: [], commandBytes: 1 })).resolves.toMatchObject({ outcome: 'refused', code: 'preview.unknownProject' });
      await expect(save.execute({ project: 'notes', revision: 'x', services: [], commandBytes: 1 })).resolves.toMatchObject({ outcome: 'refused', code: 'projectVariables.noRecordedPreview' });
    });

    it('should answer invalid with the duplicate key of a service ignoring case and accept the same key in two services', async () => {
      const outcome = await saveAll([variables('api', ['Token', '1'], ['TOKEN', '2']), variables('admin', ['Token', '1']), variables('mysql')]);

      expect(outcome).toMatchObject({ outcome: 'invalid', issues: [{ path: ['services', 0, 'variables', 1, 'key'], code: 'projectVariables.duplicateKey' }] });
      await expect(saveAll([variables('api', ['Token', '1']), variables('admin', ['TOKEN', '1']), variables('mysql')])).resolves.toMatchObject({ outcome: 'saved' });
    });

    it('should answer invalid with the code of each broken key and value rule at its field', async () => {
      const reserved = ['PORT', 'port', 'HOST', 'BROWSER', 'FORCE_COLOR', 'NO_COLOR', 'PWD', 'pwd', 'ARC_X', 'arc_x'];
      const services = [
        variables('api', ['1BAD-KEY', 'v'], ['K'.repeat(129), 'v'], ...reserved.map((key): [string, string] => [key, 'v']), ['NUL', 'a\u0000b'], ['BELL', '\u0007'], ['BIG', 'x'.repeat(16 * 1024 + 1)]),
        variables('admin'),
        variables('mysql'),
      ];

      const outcome = await saveAll(services);

      if (outcome.outcome !== 'invalid') {
        throw new Error(`Expected invalid, got ${outcome.outcome}`);
      }
      const { issues } = outcome;
      const codes = (path: (string | number)[]): string[] => issues.filter(issue => JSON.stringify(issue.path) === JSON.stringify(path)).map(issue => String(issue.code));
      expect(codes(['services', 0, 'variables', 0, 'key'])).toEqual(['projectVariables.invalidKey']);
      expect(codes(['services', 0, 'variables', 1, 'key'])).toEqual(['projectVariables.invalidKey']);
      reserved.forEach((_key, index) => expect(codes(['services', 0, 'variables', index + 2, 'key'])).toEqual(['projectVariables.reservedKey']));
      expect(codes(['services', 0, 'variables', 12, 'value'])).toEqual(['projectVariables.controlCharacter']);
      expect(codes(['services', 0, 'variables', 13, 'value'])).toEqual(['projectVariables.controlCharacter']);
      expect(codes(['services', 0, 'variables', 14, 'value'])).toEqual(['projectVariables.valueTooLong']);
      expect(port.rows('shop')).toEqual([]);
    });

    it('should save 64 keys of a service and refuse 65', async () => {
      const keys = (count: number): [string, string][] => Array.from({ length: count }, (_, index) => [`K${index}`, 'v']);

      await expect(saveAll([variables('api', ...keys(65)), variables('admin'), variables('mysql')])).resolves.toMatchObject({
        outcome: 'invalid',
        issues: [{ path: ['services', 0], code: 'projectVariables.tooManyKeys' }],
      });
      await expect(saveAll([variables('api', ...keys(64)), variables('admin'), variables('mysql')])).resolves.toMatchObject({ outcome: 'saved' });
    });

    it('should answer a conflict with the latest set and revision for a stale revision, writing nothing', async () => {
      await saveAll([variables('api', ['A', '1']), variables('admin'), variables('mysql')]);
      const latest = currentServices();

      const outcome = await save.execute({ project: 'shop', revision: 'stale', services: [variables('api', ['A', '2']), variables('admin'), variables('mysql')], commandBytes: 1 });

      expect(outcome).toEqual({ outcome: 'conflict', services: latest, revision: revisionOf(latest) });
      expect(port.rows('shop')).toEqual([{ service: 'api', key: 'A', value: '1' }]);
    });

    it('should answer a conflict when the services differ in names or order from the recorded ones', async () => {
      const revision = currentRevision();
      await previews.save('shop', { setup: [], services: PREVIEW.services.filter(({ name }) => name !== 'mysql') });
      const visible = [variables('api'), variables('admin')];

      await expect(saveAll(EMPTY, revision)).resolves.toEqual({ outcome: 'conflict', services: visible, revision: revisionOf(visible) });
      await expect(saveAll([variables('admin'), variables('api')], revisionOf(visible))).resolves.toMatchObject({ outcome: 'conflict' });
      await expect(saveAll([variables('api'), variables('web')], revisionOf(visible))).resolves.toMatchObject({ outcome: 'conflict' });
      expect(port.rows('shop')).toEqual([]);
    });

    it('should keep the rows of a hidden service and bring them back when it is recorded again', async () => {
      await saveAll([variables('api'), variables('admin'), variables('mysql', ['ROOT', 'secret'])]);
      await previews.save('shop', { setup: [], services: PREVIEW.services.filter(({ name }) => name !== 'mysql') });
      const visible = [variables('api'), variables('admin')];

      await saveAll([variables('api', ['A', '1']), variables('admin')], revisionOf(visible));
      expect(port.rows('shop')).toContainEqual({ service: 'mysql', key: 'ROOT', value: 'secret' });

      await previews.save('shop', PREVIEW);
      await expect(read.execute('shop')).resolves.toMatchObject({ services: [variables('api', ['A', '1']), variables('admin'), variables('mysql', ['ROOT', 'secret'])] });
    });

    it('should answer saved with the current revision and write and notify nothing for an identical set, in any key order', async () => {
      await saveAll([variables('api', ['A', '1'], ['B', '2']), variables('admin'), variables('mysql')]);
      changes.length = 0;
      const revision = currentRevision();

      const outcome = await saveAll([variables('api', ['B', '2'], ['A', '1']), variables('admin'), variables('mysql')]);

      expect(outcome).toEqual({ outcome: 'saved', revision });
      expect(changes).toEqual([]);
    });

    it('should leave every row and the revision unchanged when the same preview is recorded again', async () => {
      await saveAll([variables('api', ['A', '1']), variables('admin'), variables('mysql', ['B', '2'])]);
      const revision = currentRevision();

      await previews.save('shop', PREVIEW);

      expect(currentRevision()).toBe(revision);
      expect(port.rows('shop')).toHaveLength(2);
    });

    it('should keep every row stored through recordings that drop and rename services', async () => {
      await saveAll([variables('api', ['A', '1']), variables('admin', ['B', '2']), variables('mysql', ['C', '3'])]);

      for (const names of [['api'], ['api', 'renamed'], [], ['mysql', 'other']]) {
        await previews.save('shop', { setup: [], services: names.map(name => previewService({ name, command: 'run' })) });
      }

      expect(port.rows('shop')).toHaveLength(3);
    });

    it('should save at the byte limit and answer invalid with the size issue and no field path one byte over, writing nothing', async () => {
      const services = [variables('api', ['A', '1']), variables('admin'), variables('mysql')];

      await expect(saveAll(services, currentRevision(), MAX_VARIABLES_SAVE_BYTES)).resolves.toMatchObject({ outcome: 'saved' });
      await saveAll(EMPTY, currentRevision());

      const outcome = await saveAll(services, currentRevision(), MAX_VARIABLES_SAVE_BYTES + 1);

      expect(outcome).toMatchObject({ outcome: 'invalid', issues: [{ path: [], code: 'projectVariables.saveTooLarge' }] });
      expect(port.rows('shop')).toEqual([]);
    });
  });

  describe('save check order', () => {
    it('should answer a conflict, writing nothing, for a stale revision even when the content breaks a rule', async () => {
      const outcome = await save.execute({ project: 'shop', revision: 'stale', services: [variables('api', ['PORT', '1']), variables('admin'), variables('mysql')], commandBytes: 1 });

      expect(outcome).toMatchObject({ outcome: 'conflict' });
      expect(port.rows('shop')).toEqual([]);
    });

    it('should answer a conflict for a stale revision even when the save is over the byte limit', async () => {
      const outcome = await save.execute({ project: 'shop', revision: 'stale', services: EMPTY, commandBytes: MAX_VARIABLES_SAVE_BYTES + 1 });

      expect(outcome).toMatchObject({ outcome: 'conflict' });
    });

    it('should answer invalid with the size issue first and the rule issues after when a save is over the limit and breaks a rule', async () => {
      const services = [variables('api', ['Token', '1'], ['TOKEN', '2']), variables('admin'), variables('mysql')];

      const outcome = await saveAll(services, currentRevision(), MAX_VARIABLES_SAVE_BYTES + 1);

      if (outcome.outcome !== 'invalid') {
        throw new Error(`Expected invalid, got ${outcome.outcome}`);
      }
      expect(outcome.issues[0]).toMatchObject({ code: 'projectVariables.saveTooLarge' });
      expect(outcome.issues.map(issue => issue.code)).toContain('projectVariables.duplicateKey');
    });

    it('should answer invalid, not saved, for an identical set that holds a stored value breaking a rule', async () => {
      await port.update('shop', () => ({ change: { services: ['api'], rows: [{ service: 'api', key: 'PORT', value: '1' }] }, result: undefined }));

      const outcome = await saveAll(currentServices());

      expect(outcome).toMatchObject({ outcome: 'invalid', issues: [{ code: 'projectVariables.reservedKey' }] });
    });

    it('should answer invalid, not saved, for an identical set that is over the byte limit', async () => {
      const outcome = await saveAll(EMPTY, currentRevision(), MAX_VARIABLES_SAVE_BYTES + 1);

      expect(outcome).toMatchObject({ outcome: 'invalid', issues: [{ code: 'projectVariables.saveTooLarge' }] });
    });
  });

  describe('list keys', () => {
    it('should answer the keys with whether each has a value and missing while a visible key has none, never the values', async () => {
      await saveAll([variables('api', ['TOKEN', 'super-secret'], ['EMPTY', '']), variables('admin'), variables('mysql')]);

      const outcome = await list.execute('shop');

      expect(outcome).toEqual({
        ok: true,
        services: [
          { service: 'api', keys: [{ key: 'EMPTY', hasValue: false }, { key: 'TOKEN', hasValue: true }] },
          { service: 'admin', keys: [] },
          { service: 'mysql', keys: [] },
        ],
        missing: true,
      });
      expect(JSON.stringify(outcome)).not.toContain('super-secret');
    });

    it('should leave a hidden service out and report no missing key when every visible key has a value', async () => {
      await saveAll([variables('api', ['A', '1']), variables('admin'), variables('mysql', ['EMPTY', ''])]);
      await previews.save('shop', { setup: [], services: PREVIEW.services.filter(({ name }) => name !== 'mysql') });

      await expect(list.execute('shop')).resolves.toEqual({
        ok: true,
        services: [{ service: 'api', keys: [{ key: 'A', hasValue: true }] }, { service: 'admin', keys: [] }],
        missing: false,
      });
    });

    it('should refuse an unknown project and a project without a recorded preview', async () => {
      await expect(list.execute('missing')).resolves.toMatchObject({ ok: false, code: 'preview.unknownProject' });
      await expect(list.execute('notes')).resolves.toMatchObject({ ok: false, code: 'projectVariables.noRecordedPreview' });
    });
  });

  describe('add keys', () => {
    it('should add the missing keys with no value and answer the resulting keys of the service', async () => {
      await saveAll([variables('api', ['EXISTING', 'kept']), variables('admin'), variables('mysql')]);
      changes.length = 0;

      const outcome = await add.execute({ project: 'shop', service: 'api', keys: ['NEW_KEY', 'EXISTING'] });

      expect(outcome).toEqual({ ok: true, keys: [{ key: 'EXISTING', hasValue: true }, { key: 'NEW_KEY', hasValue: false }] });
      expect(port.rows('shop')).toEqual([
        { service: 'api', key: 'EXISTING', value: 'kept' },
        { service: 'api', key: 'NEW_KEY', value: '' },
      ]);
      expect(changes).toEqual(['shop']);
    });

    it('should change and notify nothing for keys the service holds, ignoring case', async () => {
      await saveAll([variables('api', ['API_SECRET', 'v']), variables('admin'), variables('mysql')]);
      changes.length = 0;

      const outcome = await add.execute({ project: 'shop', service: 'api', keys: ['api_secret', 'API_SECRET'] });

      expect(outcome).toEqual({ ok: true, keys: [{ key: 'API_SECRET', hasValue: true }] });
      expect(port.rows('shop')).toEqual([{ service: 'api', key: 'API_SECRET', value: 'v' }]);
      expect(changes).toEqual([]);
    });

    it('should add one key, spelled as the first request, for spellings that differ in case', async () => {
      await add.execute({ project: 'shop', service: 'api', keys: ['Token', 'TOKEN', 'token'] });

      expect(port.rows('shop')).toEqual([{ service: 'api', key: 'Token', value: '' }]);
    });

    it('should refuse an invalid or reserved key with its code and add none of the request', async () => {
      const refuse = (keys: string[]) => add.execute({ project: 'shop', service: 'api', keys });

      await expect(refuse(['PORT'])).resolves.toMatchObject({ ok: false, code: 'projectVariables.reservedKey', params: { key: 'PORT' } });
      await expect(refuse(['ARC_X'])).resolves.toMatchObject({ ok: false, code: 'projectVariables.reservedKey' });
      await expect(refuse(['pwd'])).resolves.toMatchObject({ ok: false, code: 'projectVariables.reservedKey' });
      await expect(refuse(['bad-key'])).resolves.toMatchObject({ ok: false, code: 'projectVariables.invalidKey', params: { key: 'bad-key', max: 128 } });
      await expect(refuse([`${'x-'.repeat(100)}`])).resolves.toMatchObject({ ok: false, params: { key: 'x-'.repeat(64) } });
      await expect(refuse(['OK_KEY', 'PORT'])).resolves.toMatchObject({ ok: false, code: 'projectVariables.reservedKey' });
      expect(port.rows('shop')).toEqual([]);
      expect(changes).toEqual([]);
    });

    it('should refuse an unknown service, an unknown project and a project without a recorded preview', async () => {
      await expect(add.execute({ project: 'shop', service: 'web', keys: ['A'] })).resolves.toMatchObject({ ok: false, code: 'projectVariables.unknownService' });
      await expect(add.execute({ project: 'missing', service: 'api', keys: ['A'] })).resolves.toMatchObject({ ok: false, code: 'preview.unknownProject' });
      await expect(add.execute({ project: 'notes', service: 'api', keys: ['A'] })).resolves.toMatchObject({ ok: false, code: 'projectVariables.noRecordedPreview' });
      expect(port.rows('shop')).toEqual([]);
    });

    it('should refuse an add that takes a service past 64 keys and write nothing', async () => {
      const keys = (count: number): [string, string][] => Array.from({ length: count }, (_, index) => [`K${index}`, 'v']);
      await saveAll([variables('api', ...keys(64)), variables('admin'), variables('mysql')]);

      await expect(add.execute({ project: 'shop', service: 'api', keys: ['NEW_KEY'] })).resolves.toMatchObject({ ok: false, code: 'projectVariables.tooManyKeys' });
      await expect(add.execute({ project: 'shop', service: 'api', keys: ['K1'] })).resolves.toMatchObject({ ok: true });
      expect(port.rows('shop')).toHaveLength(64);

      await saveAll([variables('api', ...keys(63)), variables('admin'), variables('mysql')], currentRevision());
      await expect(add.execute({ project: 'shop', service: 'api', keys: ['OK_KEY', 'NEW_KEY'] })).resolves.toMatchObject({ ok: false, code: 'projectVariables.tooManyKeys' });
      expect(port.rows('shop')).toHaveLength(63);
    });
  });
});
