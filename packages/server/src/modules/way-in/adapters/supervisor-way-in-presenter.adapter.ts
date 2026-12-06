import { Inject, Injectable } from '@nestjs/common';

import { ISupervisorPort } from '../../host-supervisor/ports/supervisor.port.js';
import { WorkspaceDirectoryService } from '../../paths/services/workspace-directory.service.js';
import type { WayIn } from '../models/way-in.model.js';
import type { IWayInPresenterPort } from '../ports/way-in-presenter.port.js';


/** Tells the app that started the server that it is `ready`, with the port, the token and the projects folder it runs with, then every new `wayIn`. */
@Injectable()
export class SupervisorWayInPresenterAdapter implements IWayInPresenterPort {
  private announcedReady = false;

  constructor(
    @Inject(ISupervisorPort) private readonly supervisor: ISupervisorPort,
    private readonly workspaceDirectory: WorkspaceDirectoryService,
  ) {}

  present({ port, token, lanUrl, remoteLink }: WayIn): Promise<void> {
    const wayIn = { ...(lanUrl ? { lanUrl } : {}), ...(remoteLink ? { remoteLink } : {}) };
    if (this.announcedReady) {
      this.supervisor.send({ type: 'wayIn', ...wayIn });
    } else {
      this.announcedReady = true;
      this.supervisor.send({ type: 'ready', port, token, workspaceDir: this.workspaceDirectory.resolve(), wayIn });
    }
    return Promise.resolve();
  }
}
