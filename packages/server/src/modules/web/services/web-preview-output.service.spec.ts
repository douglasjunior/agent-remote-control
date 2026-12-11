import { MAX_PREVIEW_OUTPUT_WATCHES, PREVIEW_OUTPUT_EVENT_BYTES, PREVIEW_OUTPUT_FLUSH_MS } from '@agent-remote-control/protocol/preview';

import { createPreviewKit } from '../../preview/testing/create-preview-kit.js';
import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebPreviewOutputService } from './web-preview-output.service.js';


const PREVIEW: ProjectPreview = {
  setup: [{ name: 'install', command: 'pnpm install', directory: null }],
  services: [previewService({ name: 'web', command: 'vite --port {port}', web: true })],
};
const INSTALL = { kind: 'setup', step: 'install' } as const;

function watchOf(watchId: string, source: { kind: 'setup'; step: string } = INSTALL) {
  return { type: 'preview.output.watch', watchId, project: 'shop', mode: 'dev', source } as const;
}

describe('WebPreviewOutputService', () => {
  let kit: ReturnType<typeof createPreviewKit>;
  let service: WebPreviewOutputService;
  let connection: FakeClientConnection;

  beforeEach(async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    kit = createPreviewKit();
    await kit.projectPreviews.save('shop', PREVIEW);
    service = new WebPreviewOutputService(kit.watchOutput);
    connection = new FakeClientConnection('c1');
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  async function startPreview(): Promise<void> {
    await kit.open.execute({ project: 'shop' });
    await rs.advanceTimersByTimeAsync(0);
  }

  const install = () => kit.processes.started.find(process => process.options.command === 'pnpm install')!;

  it('should send what a source holds, then what it adds, gathered for a while', async () => {
    await startPreview();
    install().print('resolving\n');
    await service.watch(connection, watchOf('w1'));
    install().print('added\n');
    install().print('done\n');

    await rs.advanceTimersByTimeAsync(PREVIEW_OUTPUT_FLUSH_MS);
    install().print('later\n');
    await rs.advanceTimersByTimeAsync(PREVIEW_OUTPUT_FLUSH_MS);

    expect(connection.sent).toEqual([
      { type: 'preview.output', watchId: 'w1', reset: true, lines: ['resolving', 'added', 'done'], cut: false },
      { type: 'preview.output', watchId: 'w1', reset: false, lines: ['later'], cut: false },
    ]);
  });

  it('should start over with the end of what gathered past the size of an event', async () => {
    await startPreview();
    await service.watch(connection, watchOf('w1'));
    await rs.advanceTimersByTimeAsync(PREVIEW_OUTPUT_FLUSH_MS);
    const line = 'x'.repeat(1_023);

    for (let index = 0; index <= PREVIEW_OUTPUT_EVENT_BYTES / 1_024; index += 1) {
      install().print(`${line}\n`);
    }
    await rs.advanceTimersByTimeAsync(PREVIEW_OUTPUT_FLUSH_MS);

    expect(connection.sent.at(-1)).toEqual({ type: 'preview.output', watchId: 'w1', reset: true, lines: Array.from({ length: PREVIEW_OUTPUT_EVENT_BYTES / 1_024 }, () => line), cut: true });
  });

  it('should stop a reading on unwatch, on close, and when the same id reads again', async () => {
    await startPreview();
    await service.watch(connection, watchOf('w1'));
    await service.watch(connection, watchOf('w1'));
    await service.watch(connection, watchOf('w2'));
    service.unwatch('c1', 'w2');
    service.unwatch('c1', 'unknown');
    service.unwatch('c2', 'w1');
    await rs.advanceTimersByTimeAsync(PREVIEW_OUTPUT_FLUSH_MS);
    service.close('c1');
    install().print('nobody reads this\n');
    await rs.advanceTimersByTimeAsync(PREVIEW_OUTPUT_FLUSH_MS);

    expect(connection.sent).toEqual([{ type: 'preview.output', watchId: 'w1', reset: true, lines: [], cut: false }]);
  });

  it('should refuse a reading past the limit, and one of a source the preview does not have', async () => {
    for (let index = 0; index < MAX_PREVIEW_OUTPUT_WATCHES; index += 1) {
      await service.watch(connection, watchOf(`w${index}`));
    }
    await service.watch(connection, watchOf('extra'));
    const other = new FakeClientConnection('c2');
    await service.watch(other, watchOf('w1', { kind: 'setup', step: 'generate' }));

    expect(other.sent).toEqual([{ type: 'preview.output.refused', watchId: 'w1', reason: 'This preview has no output named "setup:generate"', code: 'preview.unknownOutput', params: { source: 'setup:generate' } }]);
    expect(connection.sent).toEqual([{ type: 'preview.output.refused', watchId: 'extra', reason: `At most ${MAX_PREVIEW_OUTPUT_WATCHES} outputs can be read at once`, code: 'preview.tooManyWatches', params: { max: MAX_PREVIEW_OUTPUT_WATCHES } }]);
  });

  it('should drop a reading that stopped before the source answered, whether it was found or not', async () => {
    const found = service.watch(connection, watchOf('w1'));
    const missing = service.watch(connection, watchOf('w2', { kind: 'setup', step: 'generate' }));
    service.close('c1');
    await Promise.all([found, missing]);
    await rs.advanceTimersByTimeAsync(PREVIEW_OUTPUT_FLUSH_MS);

    expect(connection.sent).toEqual([]);
  });

  it('should free the reading of a source whose lookup failed, and pass the error on', async () => {
    rs.spyOn(kit.watchOutput, 'execute').mockRejectedValueOnce(new Error('disk gone'));

    await expect(service.watch(connection, watchOf('w1'))).rejects.toThrow('disk gone');
    for (let index = 0; index < MAX_PREVIEW_OUTPUT_WATCHES; index += 1) {
      await service.watch(connection, watchOf(`w${index}`));
    }

    expect(connection.sent).toEqual([]);
  });
});
