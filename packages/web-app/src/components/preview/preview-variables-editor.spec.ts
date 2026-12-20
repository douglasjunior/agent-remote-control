import { type EditorState, editorReducer, INITIAL_EDITOR, lacksValue, sentRowIds, variablesOf } from './preview-variables-editor.js';


const SERVICES = [
  { service: 'api', variables: [{ key: 'K1', value: 'a' }, { key: 'K2', value: 'b' }] },
  { service: 'web', variables: [] },
];

function loaded(state: EditorState = INITIAL_EDITOR, revision = 'r1', services = SERVICES): EditorState {
  return editorReducer(state, { type: 'loaded', recorded: { services, revision } });
}

const rowsOf = (state: EditorState, service = 0) => state.draft!.services[service].rows;

describe('editorReducer', () => {
  it('should adopt the variables it reads while nothing was edited', () => {
    const state = loaded();

    expect(state.base).toEqual({ services: SERVICES, revision: 'r1' });
    expect(rowsOf(state).map(({ key, value }) => ({ key, value }))).toEqual([{ key: 'K1', value: 'a' }, { key: 'K2', value: 'b' }]);
    expect(state.dirty).toBe(false);
    expect(loaded(state, 'r2', [{ service: 'api', variables: [] }]).draft!.services).toHaveLength(1);
  });

  it('should keep the edits over variables read later and offer them as the latest, unless they are the same revision', () => {
    const edited = editorReducer(loaded(), { type: 'edited', service: 0, row: rowsOf(loaded())[0].id, field: 'value', value: 'z' });

    const other = loaded(edited, 'r2');
    expect(other.latest).toEqual({ services: SERVICES, revision: 'r2' });
    expect(rowsOf(other)[0].value).toBe('z');
    expect(loaded(edited, 'r1').latest).toBeNull();
  });

  it('should keep the other rows when one is deleted, and add an empty row', () => {
    const start = loaded();
    const [first, second] = rowsOf(start);

    const removed = editorReducer(start, { type: 'rowRemoved', service: 0, row: first.id });
    expect(rowsOf(removed)).toEqual([second]);

    const added = editorReducer(removed, { type: 'rowAdded', service: 1, row: 'new' });
    expect(rowsOf(added, 1)).toEqual([{ id: 'new', key: '', value: '' }]);
    expect(added.dirty).toBe(true);
    expect(editorReducer(INITIAL_EDITOR, { type: 'rowAdded', service: 0, row: 'x' })).toBe(INITIAL_EDITOR);
  });

  it('should edit a key and a value of a row', () => {
    const start = loaded();
    const { id } = rowsOf(start)[1];

    const keyed = editorReducer(start, { type: 'edited', service: 0, row: id, field: 'key', value: 'K3' });

    expect(rowsOf(keyed).map(row => row.key)).toEqual(['K1', 'K3']);
  });

  it('should track a save from sending to its answer, and clear the issues of a save when a row changes', () => {
    const start = loaded();
    const saving = editorReducer(start, { type: 'saving' });
    expect(saving.saving).toBe(true);

    const invalid = editorReducer(saving, { type: 'invalid', issues: [{ path: [], reason: 'too big' }] });
    expect(invalid).toMatchObject({ saving: false, problem: { kind: 'invalid' } });
    expect(editorReducer(invalid, { type: 'rowAdded', service: 0, row: 'n' }).problem).toBeNull();

    const failed = editorReducer(saving, { type: 'failed', message: 'closed' });
    expect(failed.problem).toEqual({ kind: 'failed', message: 'closed' });
    expect(editorReducer(failed, { type: 'rowAdded', service: 0, row: 'n' }).problem).toEqual({ kind: 'failed', message: 'closed' });
    expect(editorReducer(saving, { type: 'saved' }).saving).toBe(false);
    expect(editorReducer(start, { type: 'loadFailed', message: 'no' }).loadFailure).toBe('no');
  });

  it('should offer the variables a conflict answers and drop the edits when they are loaded', () => {
    const start = loaded();
    const edited = editorReducer(start, { type: 'rowAdded', service: 0, row: 'n' });
    const conflict = editorReducer(editorReducer(edited, { type: 'saving' }), { type: 'conflict', latest: { services: [{ service: 'api', variables: [{ key: 'K1', value: 'b' }] }, { service: 'web', variables: [] }], revision: 'r2' } });
    expect(conflict.saving).toBe(false);
    expect(rowsOf(conflict)).toHaveLength(3);

    const adopted = editorReducer(conflict, { type: 'adoptLatest' });

    expect(rowsOf(adopted).map(({ key, value }) => ({ key, value }))).toEqual([{ key: 'K1', value: 'b' }]);
    expect(adopted).toMatchObject({ dirty: false, latest: null });
    expect(editorReducer(start, { type: 'adoptLatest' })).toBe(start);
  });
});

describe('variablesOf', () => {
  it('should send the rows that hold something, and name the rows it sent', () => {
    const start = editorReducer(loaded(), { type: 'rowAdded', service: 0, row: 'blank' });
    const filled = editorReducer(start, { type: 'rowAdded', service: 0, row: 'filled' });
    const named = editorReducer(filled, { type: 'edited', service: 0, row: 'filled', field: 'key', value: 'K9' });

    expect(variablesOf(named.draft!)).toEqual([{ service: 'api', variables: [{ key: 'K1', value: 'a' }, { key: 'K2', value: 'b' }, { key: 'K9', value: '' }] }, { service: 'web', variables: [] }]);
    expect(sentRowIds(named.draft!)[0]).toHaveLength(3);
    expect(sentRowIds(named.draft!)[0]).not.toContain('blank');
  });

  it('should say a row has a key and no value', () => {
    expect(lacksValue({ id: 'a', key: 'K', value: '' })).toBe(true);
    expect(lacksValue({ id: 'a', key: 'K', value: 'v' })).toBe(false);
    expect(lacksValue({ id: 'a', key: '', value: '' })).toBe(false);
  });
});
