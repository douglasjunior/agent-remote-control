import { Injectable } from '@nestjs/common';

import { consoleColors } from '../../logging/utils/console-colors.util.js';
import type { ITerminalPort } from '../ports/terminal.port.js';


@Injectable()
export class ProcessTerminalAdapter implements ITerminalPort {
  get colors(): boolean {
    return consoleColors();
  }

  write(text: string): void {
    process.stdout.write(text);
  }
}
