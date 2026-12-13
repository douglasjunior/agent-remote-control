import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { MAX_PREVIEW_OUTPUT_WATCHES, PREVIEW_OUTPUT_EVENT_BYTES, PREVIEW_OUTPUT_FLUSH_MS } from '@agent-remote-control/protocol/preview';
import { type Failure, failureOf, reasonFrom } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import type { PreviewOutputChange } from '../../preview/models/preview-output.model.js';
import { WatchPreviewOutputUseCase } from '../../preview/use-cases/watch-preview-output.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';


type WatchCommand = Extract<ClientCommand, { type: 'preview.output.watch' }>;

/** One reading of output by a connection: what gathered since the last event, and how to stop it. */
type Reading = {
  unwatch: () => void;
  lines: string[];
  bytes: number;
  /** The gathered lines replace what the connection holds, rather than follow it. */
  reset: boolean;
  cut: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

/**
 * The readings of preview output of each connection, at most `MAX_PREVIEW_OUTPUT_WATCHES` at once, each named by its
 * `watchId`. What a reading hears gathers for `PREVIEW_OUTPUT_FLUSH_MS` and goes out as one `preview.output`; past
 * `PREVIEW_OUTPUT_EVENT_BYTES` the event starts over with the end of it, so a noisy process never floods a connection.
 */
@Injectable()
export class WebPreviewOutputService {
  private readonly readings = new Map<string, Map<string, Reading>>();

  constructor(private readonly watchOutput: WatchPreviewOutputUseCase) {}

  async watch(connection: IClientConnection, command: WatchCommand): Promise<void> {
    this.unwatch(connection.id, command.watchId);
    const readings = this.readings.get(connection.id) ?? new Map<string, Reading>();
    if (readings.size >= MAX_PREVIEW_OUTPUT_WATCHES) {
      this.refuse(connection, command.watchId, failureOf('preview.tooManyWatches', { max: MAX_PREVIEW_OUTPUT_WATCHES }));
      return;
    }
    const reading: Reading = { unwatch: () => undefined, lines: [], bytes: 0, reset: false, cut: false };
    readings.set(command.watchId, reading);
    this.readings.set(connection.id, readings);
    const { project, task, mode, source } = command;
    let outcome: Awaited<ReturnType<WatchPreviewOutputUseCase['execute']>>;
    try {
      outcome = await this.watchOutput.execute(
        { project, ...(task !== undefined && { task }), mode, source },
        change => this.gather(connection, command.watchId, reading, change),
      );
    } catch (error) {
      if (readings.get(command.watchId) === reading) {
        this.unwatch(connection.id, command.watchId);
      }
      throw error;
    }
    if (readings.get(command.watchId) !== reading) {
      clearTimeout(reading.timer);
      if (outcome.ok) {
        outcome.unwatch();
      }
      return;
    }
    if (!outcome.ok) {
      this.unwatch(connection.id, command.watchId);
      this.refuse(connection, command.watchId, outcome);
      return;
    }
    reading.unwatch = outcome.unwatch;
  }

  unwatch(connectionId: string, watchId: string): void {
    const readings = this.readings.get(connectionId);
    const reading = readings?.get(watchId);
    if (readings === undefined || reading === undefined) {
      return;
    }
    clearTimeout(reading.timer);
    reading.unwatch();
    readings.delete(watchId);
    if (readings.size === 0) {
      this.readings.delete(connectionId);
    }
  }

  close(connectionId: string): void {
    for (const watchId of [...this.readings.get(connectionId)?.keys() ?? []]) {
      this.unwatch(connectionId, watchId);
    }
  }

  private gather(connection: IClientConnection, watchId: string, reading: Reading, change: PreviewOutputChange): void {
    if (change.kind === 'reset') {
      reading.lines = [];
      reading.bytes = 0;
      reading.reset = true;
      reading.cut = change.cut;
    }
    for (const line of change.lines) {
      reading.lines.push(line);
      reading.bytes += Buffer.byteLength(line) + 1;
    }
    let dropped = 0;
    while (reading.bytes > PREVIEW_OUTPUT_EVENT_BYTES && reading.lines.length - dropped > 1) {
      reading.bytes -= Buffer.byteLength(reading.lines[dropped]) + 1;
      dropped += 1;
    }
    if (dropped > 0) {
      reading.lines.splice(0, dropped);
      reading.reset = true;
      reading.cut = true;
    }
    reading.timer ??= setTimeout(() => this.flush(connection, watchId, reading), PREVIEW_OUTPUT_FLUSH_MS);
  }

  private flush(connection: IClientConnection, watchId: string, reading: Reading): void {
    reading.timer = undefined;
    connection.send({ type: 'preview.output', watchId, reset: reading.reset, lines: reading.lines, cut: reading.cut });
    reading.lines = [];
    reading.bytes = 0;
    reading.reset = false;
    reading.cut = false;
  }

  private refuse(connection: IClientConnection, watchId: string, failure: Failure): void {
    connection.send({ type: 'preview.output.refused', watchId, ...reasonFrom(failure) });
  }
}
