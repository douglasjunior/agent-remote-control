export const IServerRestartPort = Symbol('IServerRestartPort');

/** Starts the server again, so the settings saved for a restart apply. */
export interface IServerRestartPort {
  /** Whether something starts the server again once it stops: the app that supervises it, or a container's restart policy. */
  canRestart(): boolean;
  /** False when nothing would start the server again, which then keeps running. */
  restart(): Promise<boolean>;
}
