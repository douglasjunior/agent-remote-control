import { outputSourceKey, type PreviewMode, type PreviewOutputSource } from '@agent-remote-control/protocol/preview';
import { Injectable } from '@nestjs/common';

import type { PreviewOutputChange } from '../models/preview-output.model.js';
import { previewKey } from '../utils/preview-key.util.js';

import type { OutputLog, OutputLogEvent } from './output-log.js';


/** What holds the output of a folder's preview: its run, whose setup steps and service phases each keep a log. */
export type PreviewOutputOwner = { output(source: PreviewOutputSource): OutputLog | undefined };

type OutputReset = Extract<PreviewOutputChange, { kind: 'reset' }>;

type SourceReaders = { readonly source: PreviewOutputSource; readonly listeners: Set<(change: PreviewOutputChange) => void> };

/** The output of the preview of one folder in one mode: the run that holds it, if any, and its readers by source. */
type Channel = { owner?: PreviewOutputOwner; readonly readers: Map<string, SourceReaders> };

/**
 * The output of the preview of each folder and mode, and who reads it. The run that holds it is attached as it starts
 * and detached as it stops; only the attached run's changes reach readers, so what a stopping run still writes is
 * not news. A source no run holds reads as empty.
 */
@Injectable()
export class PreviewOutputService {
  private readonly channels = new Map<string, Channel>();

  /** `owner` holds the output of the folder's preview in `mode` from now on: every reader starts over with what it holds. */
  attach(folder: string, mode: PreviewMode, owner: PreviewOutputOwner): void {
    const channel = this.channelOf(folder, mode);
    channel.owner = owner;
    for (const { source, listeners } of channel.readers.values()) {
      const reset = resetOf(owner, source);
      listeners.forEach(listener => listener(reset));
    }
  }

  /** `owner` no longer holds the output of the folder's preview in `mode`; readers keep what they heard. */
  detach(folder: string, mode: PreviewMode, owner: PreviewOutputOwner): void {
    const channelKey = previewKey(folder, mode);
    const channel = this.channels.get(channelKey);
    if (channel?.owner === owner) {
      channel.owner = undefined;
      this.forgetIfUnused(channelKey, channel);
    }
  }

  /** A log of `owner` changed: readers hear the lines it added, or everything it holds once it starts over. */
  publish(folder: string, mode: PreviewMode, owner: PreviewOutputOwner, source: PreviewOutputSource, event: OutputLogEvent): void {
    const channel = this.channels.get(previewKey(folder, mode));
    if (channel?.owner !== owner) {
      return;
    }
    const change = event.kind === 'append' ? event : resetOf(owner, source);
    channel.readers.get(outputSourceKey(source))?.listeners.forEach(listener => listener(change));
  }

  /**
   * `listener` hears the output of a source of the folder's preview in `mode`: at once what it holds, then the lines it
   * adds, and everything it holds whenever it starts over (a new run, a step or a service that runs again). The
   * returned function stops it.
   */
  watch(folder: string, mode: PreviewMode, source: PreviewOutputSource, listener: (change: PreviewOutputChange) => void): () => void {
    const channelKey = previewKey(folder, mode);
    const channel = this.channelOf(folder, mode);
    const sourceKey = outputSourceKey(source);
    const readers = channel.readers.get(sourceKey) ?? { source, listeners: new Set() };
    channel.readers.set(sourceKey, readers);
    readers.listeners.add(listener);
    listener(resetOf(channel.owner, source));
    return () => {
      readers.listeners.delete(listener);
      if (readers.listeners.size === 0 && channel.readers.get(sourceKey) === readers) {
        channel.readers.delete(sourceKey);
      }
      this.forgetIfUnused(channelKey, channel);
    };
  }

  /** What a source of the folder's preview in `mode` holds now. */
  snapshot(folder: string, mode: PreviewMode, source: PreviewOutputSource): OutputReset {
    return resetOf(this.channels.get(previewKey(folder, mode))?.owner, source);
  }

  private channelOf(folder: string, mode: PreviewMode): Channel {
    const channelKey = previewKey(folder, mode);
    const channel = this.channels.get(channelKey) ?? { readers: new Map() };
    this.channels.set(channelKey, channel);
    return channel;
  }

  private forgetIfUnused(channelKey: string, channel: Channel): void {
    if (channel.owner === undefined && channel.readers.size === 0 && this.channels.get(channelKey) === channel) {
      this.channels.delete(channelKey);
    }
  }
}

function resetOf(owner: PreviewOutputOwner | undefined, source: PreviewOutputSource): OutputReset {
  const snapshot = owner?.output(source)?.snapshot();
  return { kind: 'reset', lines: snapshot?.lines ?? [], cut: snapshot?.cut ?? false };
}
