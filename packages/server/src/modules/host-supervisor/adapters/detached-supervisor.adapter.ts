import type { ISupervisorPort } from '../ports/supervisor.port.js';


const ignore = (): void => undefined;

/** The server runs on its own: nothing to tell and nothing to hear. */
export class DetachedSupervisorAdapter implements ISupervisorPort {
  readonly attached = false;

  send(): void {
    ignore();
  }

  onMessage(): () => void {
    return ignore;
  }
}
