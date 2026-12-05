import { Injectable } from '@nestjs/common';

import type { ITerminalPort } from '../ports/terminal.port.js';


@Injectable()
export class ProcessTerminalAdapter implements ITerminalPort {
  get colors(): boolean {
    return Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
  }

  write(text: string): void {
    process.stdout.write(text);
  }
}
