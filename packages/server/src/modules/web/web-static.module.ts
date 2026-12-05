import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import type { Response } from 'express';
import { basename, resolve } from 'node:path';

import { PathsModule } from '../paths/paths.module.js';
import { ServerEnvironmentService } from '../paths/services/server-environment.service.js';


/** Routes the server answers itself; every other GET falls back to the web app's `index.html`. */
const SERVER_ROUTES = ['/health', '/ws'];

/** The push service worker registers with a scope under `/push/`, wider than the folder its script sits in. */
const PUSH_WORKER_FILE = 'push-sw.js';
const PUSH_WORKER_SCOPE = '/push/';

@Module({
  imports: [
    ServeStaticModule.forRootAsync({
      imports: [PathsModule],
      inject: [ServerEnvironmentService],
      useFactory: (environment: ServerEnvironmentService) => {
        const directory = environment.staticDirectory();
        return directory
          ? [
            {
              rootPath: resolve(directory),
              exclude: SERVER_ROUTES,
              serveStaticOptions: {
                setHeaders: (response: Response, path: string) => {
                  if (basename(path) === PUSH_WORKER_FILE) {
                    response.setHeader('Service-Worker-Allowed', PUSH_WORKER_SCOPE);
                    response.setHeader('Cache-Control', 'no-cache');
                  }
                },
              },
            },
          ]
          : [];
      },
    }),
  ],
})
export class WebStaticModule {}
