import type { PreviewOutputChange } from '../models/preview-output.model.js';

import { OutputLog } from './output-log.js';
import { OutputMasker } from './output-masker.js';
import { type PreviewOutputOwner, PreviewOutputService } from './preview-output.service.js';


const SOURCE = { kind: 'setup', step: 'install' } as const;

function ownerWith(...lines: string[]): PreviewOutputOwner & { readonly log: OutputLog } {
  const log = new OutputLog(new OutputMasker());
  log.append(lines.map(line => `${line}\n`).join(''));
  return { log, output: source => (source.kind === 'setup' && source.step === 'install' ? log : undefined) };
}

describe('PreviewOutputService', () => {
  let outputs: PreviewOutputService;
  let heard: PreviewOutputChange[];

  beforeEach(() => {
    outputs = new PreviewOutputService();
    heard = [];
  });

  it('should start every reader over with what an attached run holds, and pass on only that run\'s changes', () => {
    outputs.watch('/shop', 'dev', SOURCE, change => heard.push(change));
    const first = ownerWith('one');
    const second = ownerWith('two');

    outputs.attach('/shop', 'dev', first);
    outputs.attach('/shop', 'dev', second);
    outputs.publish('/shop', 'dev', first, SOURCE, { kind: 'append', lines: ['stale'] });
    outputs.publish('/shop', 'dev', second, SOURCE, { kind: 'append', lines: ['three'] });
    outputs.publish('/shop', 'dev', second, SOURCE, { kind: 'reset' });

    expect(heard).toEqual([
      { kind: 'reset', lines: [], cut: false },
      { kind: 'reset', lines: ['one'], cut: false },
      { kind: 'reset', lines: ['two'], cut: false },
      { kind: 'append', lines: ['three'] },
      { kind: 'reset', lines: ['two'], cut: false },
    ]);
  });

  it('should keep what readers heard when a run is detached, and only by that run', () => {
    const owner = ownerWith('one');
    outputs.attach('/shop', 'dev', owner);
    outputs.watch('/shop', 'dev', SOURCE, change => heard.push(change));

    outputs.detach('/shop', 'dev', ownerWith('other'));
    expect(outputs.snapshot('/shop', 'dev', SOURCE)).toEqual({ kind: 'reset', lines: ['one'], cut: false });
    outputs.detach('/shop', 'dev', owner);
    outputs.publish('/shop', 'dev', owner, SOURCE, { kind: 'append', lines: ['late'] });

    expect(heard).toEqual([{ kind: 'reset', lines: ['one'], cut: false }]);
    expect(outputs.snapshot('/shop', 'dev', SOURCE)).toEqual({ kind: 'reset', lines: [], cut: false });
    outputs.detach('/notes', 'dev', owner);
  });

  it('should stop a reader, and hear nothing more once every reader of a source stopped', () => {
    const owner = ownerWith();
    outputs.attach('/shop', 'bundled', owner);
    const other: PreviewOutputChange[] = [];
    const stop = outputs.watch('/shop', 'bundled', SOURCE, change => heard.push(change));
    const stopOther = outputs.watch('/shop', 'bundled', SOURCE, change => other.push(change));

    stop();
    outputs.publish('/shop', 'bundled', owner, SOURCE, { kind: 'append', lines: ['a'] });
    stopOther();
    stopOther();
    outputs.publish('/shop', 'bundled', owner, SOURCE, { kind: 'append', lines: ['b'] });
    outputs.detach('/shop', 'bundled', owner);
    outputs.watch('/shop', 'bundled', SOURCE, change => heard.push(change))();

    expect(heard).toEqual([{ kind: 'reset', lines: [], cut: false }, { kind: 'reset', lines: [], cut: false }]);
    expect(other).toEqual([{ kind: 'reset', lines: [], cut: false }, { kind: 'append', lines: ['a'] }]);
  });
});
