import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { MAX_VARIABLES_SAVE_BYTES, type ProjectVariableIssue, saveCommandBytes, type ServiceVariables } from '@agent-remote-control/protocol/project-variables';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { initializeI18n } from '../../i18n/i18n.js';
import { summary } from '../../test/artifact-fixtures.js';
import { chooseFromPreviewMenu, openPreviewMenu } from '../../test/preview-menu.js';
import { openConversation, type AppHarness } from '../../test/render-app.js';


const SERVICES: ServiceVariables[] = [
  { service: 'api', variables: [{ key: 'API_SECRET', value: 's3cret-value' }] },
  { service: 'admin', variables: [] },
  { service: 'mysql', variables: [] },
];

function configured(project = 'shop'): ServerEvent {
  return { type: 'preview.state', project, mode: 'dev', configured: true, previews: ['web'], state: { status: 'stopped', reason: 'not-started' } };
}

function sent<Type extends ClientCommand['type']>(app: AppHarness, type: Type): Extract<ClientCommand, { type: Type }>[] {
  return app.connection.sent.filter((command): command is Extract<ClientCommand, { type: Type }> => command.type === type);
}

async function openPanel(names = { show: 'Show preview', panel: 'Preview', more: /^More preview options/ }) {
  const user = userEvent.setup();
  const app = openConversation();
  act(() => {
    app.connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
    app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-1', title: 'Setup', projectName: 'shop' })] });
  });
  await user.click(await screen.findByRole('button', { name: names.show }));
  const panel = await screen.findByRole('complementary', { name: names.panel });
  expect(within(panel).queryByRole('button', { name: names.more })).not.toBeInTheDocument();
  act(() => app.connection.emitEvent(configured()));
  return { user, app, panel };
}

async function openDialog(services: ServiceVariables[] | null = SERVICES) {
  const { user, app, panel } = await openPanel();
  await chooseFromPreviewMenu(user, panel, /^Variables/);
  const [get] = sent(app, 'project.variables.get');
  act(() => app.connection.emitEvent({ type: 'project.variables', requestId: get.requestId, project: 'shop', services: services ?? [], revision: 'r1' }));
  return { user, app, panel, dialog: screen.getByRole('dialog', { name: 'Variables' }) };
}

function answer(app: AppHarness, result: Extract<ServerEvent, { type: 'project.variables.result' }>['result']): void {
  const save = sent(app, 'project.variables.save').at(-1)!;
  act(() => app.connection.emitEvent({ type: 'project.variables.result', requestId: save.requestId, project: 'shop', result }));
}

const block = (dialog: HTMLElement, service: string) => within(dialog).getByRole('group', { name: service });

async function addRow(user: ReturnType<typeof userEvent.setup>, group: HTMLElement, key: string, value: string) {
  await user.click(within(group).getByRole('button', { name: 'Add variable' }));
  const keys = within(group).getAllByLabelText('Key');
  const values = within(group).getAllByLabelText('Value');
  fireEvent.change(keys.at(-1)!, { target: { value: key } });
  fireEvent.change(values.at(-1)!, { target: { value } });
}

const saved = (app: AppHarness) => sent(app, 'project.variables.save').at(-1)!;

describe('PreviewVariablesDialog', () => {
  it('should show a block per service with a key and a value in plain text, and save a new variable at the revision it read', async () => {
    const { user, app, dialog } = await openDialog();

    expect(within(dialog).getAllByRole('group').map(group => group.querySelector('legend')?.textContent)).toEqual(['api', 'admin', 'mysql']);
    expect(within(block(dialog, 'api')).getByLabelText('Key')).toHaveValue('API_SECRET');
    expect(within(block(dialog, 'api')).getByLabelText('Value')).toHaveValue('s3cret-value');
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();

    await addRow(user, block(dialog, 'admin'), 'ADMIN_TOKEN', 'abc');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(sent(app, 'project.variables.save')).toEqual([
      {
        type: 'project.variables.save',
        requestId: expect.any(String),
        project: 'shop',
        revision: 'r1',
        services: [
          { service: 'api', variables: [{ key: 'API_SECRET', value: 's3cret-value' }] },
          { service: 'admin', variables: [{ key: 'ADMIN_TOKEN', value: 'abc' }] },
          { service: 'mysql', variables: [] },
        ],
      },
    ]);
    expect(within(dialog).getByRole('button', { name: 'Saving…' })).toBeDisabled();
    answer(app, { outcome: 'saved', revision: 'r2' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Saved. Only the services whose variables changed start again.')).toBeInTheDocument();
  });

  it('should edit a value, delete a row and leave the others as they were', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [{ key: 'A', value: '1' }, { key: 'B', value: '2' }, { key: 'C', value: '3' }] }]);
    const api = block(dialog, 'api');

    fireEvent.change(within(api).getAllByLabelText('Value')[0], { target: { value: 'other-value' } });
    await user.click(within(api).getAllByRole('button', { name: 'Delete variable' })[1]);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(saved(app)).toMatchObject({ revision: 'r1', services: [{ service: 'api', variables: [{ key: 'A', value: 'other-value' }, { key: 'C', value: '3' }] }] });
  });

  it('should show a service with no variables and not send a row left blank', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }]);
    expect(within(dialog).getByText('No variables yet.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Add variable' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(saved(app)).toMatchObject({ services: [{ service: 'api', variables: [] }] });
  });

  it('should send a three-line value as it is and show it with its lines', async () => {
    const json = '{\n  "a": 1\n}';
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }]);

    await addRow(user, block(dialog, 'api'), 'FIREBASE_JSON', json);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(saved(app)).toMatchObject({ services: [{ variables: [{ key: 'FIREBASE_JSON', value: json }] }] });

    act(() => app.connection.emitEvent({ type: 'project.variables', requestId: sent(app, 'project.variables.get')[0].requestId, project: 'shop', services: [{ service: 'api', variables: [{ key: 'FIREBASE_JSON', value: json }] }], revision: 'r9' }));
    expect(within(dialog).getByLabelText('Value')).toHaveValue(json);
  });

  it('should refuse a rule the keys or values break before sending, with the issue under its field', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }, { service: 'admin', variables: [] }]);
    const api = block(dialog, 'api');
    const refuse = async (key: string, value: string, text: string, field: 'Key' | 'Value') => {
      await addRow(user, api, key, value);
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      const input = within(api).getAllByLabelText(field).at(-1)!;
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveAccessibleDescription(text);
      await user.click(within(api).getAllByRole('button', { name: 'Delete variable' }).at(-1)!);
    };

    await refuse('1BAD-KEY', 'x', 'The key "1BAD-KEY" is not valid: a key starts with a letter or an underscore, holds only letters, digits and underscores, and has at most 128 characters', 'Key');
    await refuse('A'.repeat(129), 'x', 'The key "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" is not valid: a key starts with a letter or an underscore, holds only letters, digits and underscores, and has at most 128 characters', 'Key');
    for (const key of ['PORT', 'HOST', 'BROWSER', 'FORCE_COLOR', 'NO_COLOR', 'PWD', 'ARC_ANYTHING', 'port', 'pwd', 'arc_x']) {
      await refuse(key, 'x', `The key "${key}" is reserved by ARC`, 'Key');
    }
    await refuse('K', 'a\u0000b', 'A value cannot hold control characters other than tab and line breaks', 'Value');
    await refuse('K', 'a\u0007b', 'A value cannot hold control characters other than tab and line breaks', 'Value');
    await refuse('K', 'x'.repeat(16 * 1024 + 1), 'A value has at most 16384 bytes', 'Value');
    expect(sent(app, 'project.variables.save')).toHaveLength(0);
  });

  it('should refuse the same key twice on a service ignoring case, and accept it on another', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }, { service: 'admin', variables: [] }]);
    await addRow(user, block(dialog, 'api'), 'Token', '1');
    await addRow(user, block(dialog, 'api'), 'TOKEN', '2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(within(block(dialog, 'api')).getAllByLabelText('Key')[1]).toHaveAccessibleDescription('The key "TOKEN" is already in this service, ignoring case');
    expect(sent(app, 'project.variables.save')).toHaveLength(0);

    await user.click(within(block(dialog, 'api')).getAllByRole('button', { name: 'Delete variable' })[1]);
    await addRow(user, block(dialog, 'admin'), 'TOKEN', '2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(sent(app, 'project.variables.save')).toHaveLength(1);
  });

  it('should send tab and line feed in a value, a carriage return it was loaded with, and exactly 64 keys, and refuse 65 before sending', async () => {
    const stored = Array.from({ length: 61 }, (_, index) => ({ key: `KEY_${index}`, value: '' }));
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [{ key: 'LOADED', value: 'a\r\nb' }, ...stored] }]);
    const api = block(dialog, 'api');
    await addRow(user, api, 'SPACED', 'a\tb\nc');
    await user.click(within(api).getByRole('button', { name: 'Add variable' }));
    fireEvent.change(within(api).getAllByLabelText('Key').at(-1)!, { target: { value: 'KEY_LAST' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const variables = saved(app).services[0].variables;
    expect(variables).toHaveLength(64);
    expect(variables[0]).toEqual({ key: 'LOADED', value: 'a\r\nb' });
    expect(variables).toContainEqual({ key: 'SPACED', value: 'a\tb\nc' });

    answer(app, { outcome: 'conflict', services: [{ service: 'api', variables: [] }], revision: 'r2' });
    await user.click(within(api).getByRole('button', { name: 'Add variable' }));
    fireEvent.change(within(api).getAllByLabelText('Key').at(-1)!, { target: { value: 'ONE_TOO_MANY' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(within(dialog).getByText('A service has at most 64 keys')).toBeInTheDocument();
    expect(sent(app, 'project.variables.save')).toHaveLength(1);
  });

  it('should refuse a save one byte over the limit with the issue of no field, and send one at the limit', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }]);
    const api = block(dialog, 'api');
    const full = 16 * 1024;
    const weigh = (last: number) => saveCommandBytes({
      type: 'project.variables.save',
      requestId: '00000000-0000-4000-8000-000000000000',
      project: 'shop',
      revision: 'r1',
      services: [{ service: 'api', variables: Array.from({ length: 12 }, (_, index) => ({ key: `K${index}`, value: 'x'.repeat(index < 11 ? full : last) })) }],
    });
    const atLimit = MAX_VARIABLES_SAVE_BYTES - weigh(0);
    for (let index = 0; index < 12; index += 1) {
      await user.click(within(api).getByRole('button', { name: 'Add variable' }));
      fireEvent.change(within(api).getAllByLabelText('Key').at(-1)!, { target: { value: `K${index}` } });
      fireEvent.change(within(api).getAllByLabelText('Value').at(-1)!, { target: { value: 'x'.repeat(index < 11 ? full : atLimit + 1) } });
    }
    expect(weigh(atLimit + 1)).toBe(MAX_VARIABLES_SAVE_BYTES + 1);

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('The variables take more than 192 KiB, which is the most a save holds');
    expect(sent(app, 'project.variables.save')).toHaveLength(0);
    for (const input of within(api).queryAllByRole('textbox')) {
      expect(input).not.toHaveAttribute('aria-invalid', 'true');
    }

    fireEvent.change(within(api).getAllByLabelText('Value').at(-1)!, { target: { value: 'x'.repeat(atLimit) } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(sent(app, 'project.variables.save')).toHaveLength(1);
  });

  it('should offer the latest variables on a conflict and show them once loaded, dropping the edits', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }]);
    await addRow(user, block(dialog, 'api'), 'K2', 'a');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    answer(app, { outcome: 'conflict', services: [{ service: 'api', variables: [{ key: 'K1', value: 'b' }] }], revision: 'r2' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('These variables changed since you opened them.');
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest' }));

    expect(within(dialog).getAllByLabelText('Key').map(input => (input as HTMLInputElement).value)).toEqual(['K1']);
    expect(within(dialog).getByLabelText('Value')).toHaveValue('b');
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Value'), { target: { value: 'c' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(saved(app)).toMatchObject({ revision: 'r2' });
  });

  it('should reload an unedited form when the variables change elsewhere, and keep an edited one', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }]);

    act(() => app.connection.emitEvent({ type: 'project.variables.changed', project: 'shop', missing: false }));
    expect(sent(app, 'project.variables.get')).toHaveLength(2);
    act(() => app.connection.emitEvent({ type: 'project.variables', requestId: sent(app, 'project.variables.get')[1].requestId, project: 'shop', services: [{ service: 'api', variables: [{ key: 'NEW_KEY', value: '1' }] }], revision: 'r2' }));
    expect(within(dialog).getByLabelText('Key')).toHaveValue('NEW_KEY');

    fireEvent.change(within(dialog).getByLabelText('Value'), { target: { value: 'edited' } });
    act(() => app.connection.emitEvent({ type: 'project.variables.changed', project: 'shop', missing: false }));
    act(() => app.connection.emitEvent({ type: 'project.variables', requestId: sent(app, 'project.variables.get')[2].requestId, project: 'shop', services: [{ service: 'api', variables: [{ key: 'NEW_KEY', value: '1' }, { key: 'OTHER', value: '2' }] }], revision: 'r3' }));

    expect(within(dialog).getByLabelText('Value')).toHaveValue('edited');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('These variables changed since you opened them.');
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest' }));
    expect(within(dialog).getAllByLabelText('Key')).toHaveLength(2);
    act(() => app.connection.emitEvent({ type: 'project.variables.changed', project: 'blog', missing: false }));
    expect(sent(app, 'project.variables.get')).toHaveLength(3);
  });

  it.each([
    ['en', ['Show preview', 'Preview', 'More preview options'], 'Variables', 'Add variable', 'Save', 'The key "PORT" is reserved by ARC', 'The variables take more than 192 KiB, which is the most a save holds'],
    ['pt', ['Mostrar prévia', 'Prévia', 'Mais opções da prévia'], 'Variáveis', 'Adicionar variável', 'Salvar', 'A chave "PORT" é reservada pelo ARC', 'As variáveis ocupam mais de 192 KiB, que é o máximo de um salvamento'],
    ['es', ['Mostrar vista previa', 'Vista previa', 'Más opciones de la vista previa'], 'Variables', 'Añadir variable', 'Guardar', 'La clave "PORT" está reservada por ARC', 'Las variables ocupan más de 192 KiB, que es el máximo de un guardado'],
  ] as const)('should show the issues the server answers in the language of the interface (%s), the one of no field above the form', async (language, [show, panelName, more], title, add, save, reserved, tooLarge) => {
    initializeI18n(language);
    const { user, app, panel } = await openPanel({ show, panel: panelName, more: new RegExp(`^${more}`) });
    await user.click(within(panel).getByRole('button', { name: new RegExp(`^${more}`) }));
    await user.click(await screen.findByRole('menuitem', { name: new RegExp(`^${title}`) }));
    act(() => app.connection.emitEvent({ type: 'project.variables', requestId: sent(app, 'project.variables.get')[0].requestId, project: 'shop', services: [{ service: 'api', variables: [] }], revision: 'r1' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: add }));
    fireEvent.change(within(dialog).getAllByRole('textbox')[0], { target: { value: 'K' } });
    fireEvent.change(within(dialog).getAllByRole('textbox')[1], { target: { value: 'v' } });
    await user.click(within(dialog).getByRole('button', { name: save }));
    const issues: ProjectVariableIssue[] = [
      { path: ['services', 0, 'variables', 0, 'key'], reason: 'The key "PORT" is reserved by ARC', code: 'projectVariables.reservedKey', params: { key: 'PORT' } },
      { path: [], reason: 'The variables take more than 192 KiB, which is the most a save holds', code: 'projectVariables.saveTooLarge', params: { max: 192 } },
    ];

    answer(app, { outcome: 'invalid', issues });

    expect(within(dialog).getAllByRole('textbox')[0]).toHaveAccessibleDescription(reserved);
    expect(within(dialog).getByRole('alert')).toHaveTextContent(tooLarge);
  });

  it('should say why a save failed, and that the connection closed before the server answered', async () => {
    const { user, app, dialog } = await openDialog([{ service: 'api', variables: [] }]);
    await addRow(user, block(dialog, 'api'), 'K', 'a');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    answer(app, { outcome: 'refused', reason: 'Unknown project "shop"', code: 'preview.unknownProject', params: { project: 'shop' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Unknown project "shop"');

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    act(() => app.connection.emitStatus('closed'));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('The connection closed before the server answered. Try again.');
  });

  it('should say when the project has no recorded preview, and close on cancel and on escape', async () => {
    const { user, app, panel } = await openPanel();
    await chooseFromPreviewMenu(user, panel, 'Variables');
    act(() => app.connection.emitEvent({ type: 'project.variables.result', requestId: sent(app, 'project.variables.get')[0].requestId, project: 'shop', result: { outcome: 'refused', reason: 'Project "shop" has no recorded preview', code: 'projectVariables.noRecordedPreview', params: { project: 'shop' } } }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Project "shop" has no recorded preview');
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await chooseFromPreviewMenu(user, panel, 'Variables');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should show why the server would not read the variables, and say it is loading until it answers', async () => {
    const { user, app, panel } = await openPanel();
    await chooseFromPreviewMenu(user, panel, 'Variables');
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Loading the variables…');
    const [get] = sent(app, 'project.variables.get');

    act(() => app.connection.emitEvent({ type: 'project.variables.result', requestId: get.requestId, project: 'shop', result: { outcome: 'refused', reason: 'Unknown project "shop"', code: 'preview.unknownProject', params: { project: 'shop' } } }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Unknown project "shop"');
  });

  it('should mark the menu while a key has no value, highlight the key in the form, and drop both once it has one', async () => {
    const { user, app, panel } = await openPanel();
    const [keys] = sent(app, 'project.variables.keys');
    expect(within(panel).getByRole('button', { name: 'More preview options' })).toBeInTheDocument();
    act(() => app.connection.emitEvent({ type: 'project.variables.keyList', requestId: keys.requestId, project: 'shop', services: [{ service: 'api', keys: [{ key: 'EMPTY_KEY', hasValue: false }] }], missing: true }));
    expect(within(panel).getByRole('button', { name: 'More preview options (a variable has no value)' })).toBeInTheDocument();

    await openPreviewMenu(user, panel);
    await user.click(screen.getByRole('menuitem', { name: 'Variables (a key has no value)' }));
    const [get] = sent(app, 'project.variables.get');
    act(() => app.connection.emitEvent({ type: 'project.variables', requestId: get.requestId, project: 'shop', services: [{ service: 'api', variables: [{ key: 'EMPTY_KEY', value: '' }, { key: 'FILLED', value: 'x' }] }], revision: 'r1' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByTestId('variable-empty')).toHaveLength(1);
    expect(within(dialog).getAllByLabelText('Key')[0]).not.toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByText('This key has no value yet. Fill it or delete the row.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getAllByLabelText('Value')[0], { target: { value: 'x' } });
    expect(within(dialog).queryByTestId('variable-empty')).not.toBeInTheDocument();
    const trigger = () => screen.getByRole('button', { name: /^More preview options/, hidden: true });
    act(() => app.connection.emitEvent({ type: 'project.variables.changed', project: 'other', missing: false }));
    expect(trigger()).toHaveAccessibleName('More preview options (a variable has no value)');
    act(() => app.connection.emitEvent({ type: 'project.variables.changed', project: 'shop', missing: false }));

    expect(trigger()).toHaveAccessibleName('More preview options');
    expect(JSON.stringify(sent(app, 'project.variables.keys'))).not.toContain('x"');
  });

  it('should ask for the keys again when the connection reopens, and ignore an answer it did not ask for', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent({ type: 'project.variables.keyList', requestId: 'unasked', project: 'shop', services: [], missing: true }));
    expect(within(panel).getByRole('button', { name: 'More preview options' })).toBeInTheDocument();
    expect(sent(app, 'project.variables.keys')).toHaveLength(1);
  });

  it('should keep spell checking and autocomplete off in the fields, and keep no value in the browser storages or after closing', async () => {
    const setItem = rs.spyOn(Storage.prototype, 'setItem');
    const { user, app, panel, dialog } = await openDialog();
    const value = within(dialog).getByLabelText('Value');
    expect(value).toHaveAttribute('spellcheck', 'false');
    expect(value).toHaveAttribute('autocomplete', 'off');
    expect(within(dialog).getByLabelText('Key')).toHaveAttribute('spellcheck', 'false');
    expect(within(dialog).getByLabelText('Key')).toHaveAttribute('autocomplete', 'off');
    fireEvent.change(value, { target: { value: 's3cret-value' } });

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(setItem.mock.calls.some(call => call.some(part => String(part).includes('s3cret-value')))).toBe(false);
    expect(JSON.stringify({ ...localStorage })).not.toContain('s3cret-value');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('s3cret-value');
    expect(screen.queryByDisplayValue('s3cret-value')).not.toBeInTheDocument();
    expect(JSON.stringify(sent(app, 'project.variables.keys'))).not.toContain('s3cret-value');

    await chooseFromPreviewMenu(user, panel, 'Variables');
    expect(sent(app, 'project.variables.get')).toHaveLength(2);
    expect(screen.queryByDisplayValue('s3cret-value')).not.toBeInTheDocument();
  });
});
