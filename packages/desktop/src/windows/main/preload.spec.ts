import * as desktopApi from '@agent-remote-control/protocol/desktop-api';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';


const PRELOAD = readFileSync(join(import.meta.dirname, 'preload.cjs'), 'utf8');

describe('preload.cjs', () => {
  it('should name exactly the channels of the desktop API contract', () => {
    const contract = Object.entries(desktopApi)
      .filter(([name]) => /^DESKTOP_\w+_CHANNEL$/.test(name))
      .map(([, channel]) => channel as string);
    const named = new Set((PRELOAD.match(/'desktop:[a-z-]+'/g) ?? []).map(literal => literal.slice(1, -1)));

    expect([...named].sort()).toEqual([...contract].sort());
  });
});
