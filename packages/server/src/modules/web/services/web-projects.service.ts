import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IProjectFoldersChangeNotifierPort } from '../../workspace/ports/project-folders-change-notifier.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


/** Tells every web connection the project folders of the workspace whenever one appears or goes away. */
@Injectable()
export class WebProjectsService implements OnModuleInit, OnModuleDestroy {
  private unsubscribe?: () => void;

  constructor(
    private readonly registry: WebConnectionRegistryService,
    @Inject(IProjectFoldersChangeNotifierPort) private readonly projectFolders: IProjectFoldersChangeNotifierPort,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.projectFolders.onChange(projects => this.registry.broadcast({ type: 'projects.list', projects: [...projects] }));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
