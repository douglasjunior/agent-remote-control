import type { RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';

import { commandsOf, draftFields, editorReducer, type EditorState, INITIAL_EDITOR } from './preview-commands-editor.js';


const COMMANDS: RecordedPreviewCommands = {
  setup: [{ name: 'install', command: 'pnpm install' }],
  services: [
    { name: 'api', web: false, command: 'api --port {port}', cleanupCommand: null, prepareCommand: null, buildCommand: null },
    { name: 'web', web: true, command: 'vite --port {port}', cleanupCommand: null, prepareCommand: null, buildCommand: 'pnpm build' },
  ],
};

const loaded = (state: EditorState, commands: RecordedPreviewCommands | null, revision: string | null) =>
  editorReducer(state, { type: 'loaded', recorded: { commands, revision } });

describe('editorReducer', () => {
  it('should make the commands read the draft, and keep newer ones read over edits until they are loaded', () => {
    const read = loaded(INITIAL_EDITOR, COMMANDS, 'r1');
    const edited = editorReducer(read, { type: 'edited', path: ['services', 0, 'prepareCommand'], value: 'pnpm migrate' });
    const same = loaded(edited, COMMANDS, 'r1');
    const newer = loaded(edited, { ...COMMANDS, setup: [] }, 'r2');

    expect(same).toEqual(edited);
    expect(loaded(newer, COMMANDS, 'r1').latest).toBeNull();
    expect(newer).toMatchObject({ dirty: true, latest: { revision: 'r2' }, base: { revision: 'r1' } });
    expect(editorReducer(newer, { type: 'adoptLatest' })).toMatchObject({ dirty: false, latest: null, base: { revision: 'r2' }, draft: { setup: [] } });
    expect(editorReducer(read, { type: 'adoptLatest' })).toBe(read);
  });

  it('should hold no draft for a project without a preview, which takes no edit', () => {
    const none = loaded(INITIAL_EDITOR, null, null);

    expect(none).toMatchObject({ base: { commands: null }, draft: null });
    expect(editorReducer(none, { type: 'edited', path: ['setup', 0, 'command'], value: 'x' })).toBe(none);
  });

  it('should follow a save to its end, and say why loading failed', () => {
    const saving = editorReducer(loaded(INITIAL_EDITOR, COMMANDS, 'r1'), { type: 'saving' });

    expect(saving.saving).toBe(true);
    expect(editorReducer(saving, { type: 'saved' }).saving).toBe(false);
    expect(editorReducer(saving, { type: 'invalid', issues: [] })).toMatchObject({ saving: false, problem: { kind: 'invalid' } });
    expect(editorReducer(saving, { type: 'conflict', latest: { commands: null, revision: null } })).toMatchObject({ saving: false, latest: { commands: null } });
    expect(editorReducer(saving, { type: 'failed', message: 'Gone' })).toMatchObject({ saving: false, problem: { kind: 'failed', message: 'Gone' } });
    expect(editorReducer(INITIAL_EDITOR, { type: 'loadFailed', message: 'Unknown' }).loadFailure).toBe('Unknown');
  });
});

describe('draftFields and commandsOf', () => {
  it('should give each command one field, a build only for a page, and send the draft as written', () => {
    const { draft } = editorReducer(loaded(INITIAL_EDITOR, COMMANDS, 'r1'), { type: 'edited', path: ['setup', 0, 'command'], value: 'npm ci' });
    const fields = draftFields(draft!);

    expect(fields.setup.map(field => [field.key, field.label, field.value])).toEqual([['setup.0.command', { kind: 'step', name: 'install' }, 'npm ci']]);
    expect(fields.services.map(service => [service.name, service.fields.map(field => field.key)])).toEqual([
      ['api', ['services.0.command', 'services.0.cleanupCommand', 'services.0.prepareCommand']],
      ['web', ['services.1.command', 'services.1.cleanupCommand', 'services.1.prepareCommand', 'services.1.buildCommand']],
    ]);
    expect(commandsOf(draft!)).toEqual({
      setup: [{ name: 'install', command: 'npm ci' }],
      services: [
        { name: 'api', command: 'api --port {port}', cleanupCommand: '', prepareCommand: '', buildCommand: null },
        { name: 'web', command: 'vite --port {port}', cleanupCommand: '', prepareCommand: '', buildCommand: 'pnpm build' },
      ],
    });
  });
});
