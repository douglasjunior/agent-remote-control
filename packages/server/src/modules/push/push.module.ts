import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { HostSupervisorModule } from '../host-supervisor/host-supervisor.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { StorageModule } from '../storage/storage.module.js';

import { SqlitePushSubscriptionStoreAdapter } from './adapters/sqlite-push-subscription-store.adapter.js';
import { WebPushSenderAdapter } from './adapters/web-push-sender.adapter.js';
import { IPushNotifierPort } from './ports/push-notifier.port.js';
import { IPushSenderPort } from './ports/push-sender.port.js';
import { IPushSubscriptionStorePort } from './ports/push-subscription-store.port.js';
import { NotifiersService } from './services/notifiers.service.js';
import { PushNotifierService } from './services/push-notifier.service.js';
import { VapidKeysService } from './services/vapid-keys.service.js';
import { GetPushConfigUseCase } from './use-cases/get-push-config.use-case.js';
import { RegisterPushSubscriptionUseCase } from './use-cases/register-push-subscription.use-case.js';
import { RemovePushSubscriptionUseCase } from './use-cases/remove-push-subscription.use-case.js';


@Module({
  imports: [DatabaseModule, HostSupervisorModule, PathsModule, SettingsModule, StorageModule],
  providers: [
    { provide: IPushSubscriptionStorePort, useClass: SqlitePushSubscriptionStoreAdapter },
    { provide: IPushSenderPort, useClass: WebPushSenderAdapter },
    PushNotifierService,
    { provide: IPushNotifierPort, useClass: NotifiersService },
    VapidKeysService,
    GetPushConfigUseCase,
    RegisterPushSubscriptionUseCase,
    RemovePushSubscriptionUseCase,
  ],
  exports: [IPushNotifierPort, GetPushConfigUseCase, RegisterPushSubscriptionUseCase, RemovePushSubscriptionUseCase],
})
export class PushModule {}
