import type { WayIn } from '../models/way-in.model.js';
import type { IWayInPresenterPort } from '../ports/way-in-presenter.port.js';


export class RecordingWayInPresenter implements IWayInPresenterPort {
  readonly presented: WayIn[] = [];

  present(wayIn: WayIn): Promise<void> {
    this.presented.push(wayIn);
    return Promise.resolve();
  }
}
