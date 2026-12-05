import type { WayIn } from '../models/way-in.model.js';


/** Provides every presenter, as an array, under this one token. */
export const IWayInPresenterPort = Symbol('IWayInPresenterPort');

/** Shows the person, or the app that started the server, how to reach it. */
export interface IWayInPresenterPort {
  /** Called once the server listens, then on every change, never with the same URLs twice in a row. */
  present(wayIn: WayIn): Promise<void>;
}
