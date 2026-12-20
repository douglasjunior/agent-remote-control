import { previewService } from './project-preview.fixture.js';
import { StubProjectPreviewPort, StubProjectVariablesPort } from './stub-project-ports.js';


describe('StubProjectVariablesPort', () => {
  let variables: StubProjectVariablesPort;
  let heard: string[];

  beforeEach(async () => {
    const previews = new StubProjectPreviewPort();
    await previews.save('shop', { setup: [], services: [previewService({ name: 'api', command: 'run' })] });
    variables = new StubProjectVariablesPort(previews);
    heard = [];
    variables.onChange(project => heard.push(project));
  });

  it('should replace the rows of the named services and tell the listeners', async () => {
    await variables.update('shop', () => ({ change: { services: ['api'], rows: [{ service: 'api', key: 'A', value: '1' }] }, result: undefined }));
    await variables.update('shop', () => ({ change: { services: ['api'], rows: [{ service: 'api', key: 'B', value: '2' }] }, result: undefined }));

    expect(variables.rows('shop')).toEqual([{ service: 'api', key: 'B', value: '2' }]);
    expect(heard).toEqual(['shop', 'shop']);
  });

  it('should refuse two keys of a service that differ only in case, as the database does', async () => {
    const rows = [{ service: 'api', key: 'Token', value: '1' }, { service: 'api', key: 'TOKEN', value: '2' }];

    await expect(variables.update('shop', () => ({ change: { services: ['api'], rows }, result: undefined }))).rejects.toThrow('outside its services or twice');
    expect(variables.rows('shop')).toEqual([]);
    expect(heard).toEqual([]);
  });

  it('should accept the same key in two services', async () => {
    const rows = [{ service: 'api', key: 'Token', value: '1' }, { service: 'web', key: 'TOKEN', value: '2' }];

    await variables.update('shop', () => ({ change: { services: ['api', 'web'], rows }, result: undefined }));

    expect(variables.rows('shop')).toHaveLength(2);
  });

  it('should refuse a row of a service the change does not replace, as the database would keep the old rows beside it', async () => {
    const rows = [{ service: 'web', key: 'A', value: '1' }];

    await expect(variables.update('shop', () => ({ change: { services: ['api'], rows }, result: undefined }))).rejects.toThrow('outside its services or twice');
    expect(variables.rows('shop')).toEqual([]);
  });
});
