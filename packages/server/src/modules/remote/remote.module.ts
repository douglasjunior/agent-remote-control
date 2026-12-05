import { Module } from '@nestjs/common';

import { AccessTokenModule } from '../access-token/access-token.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { IPreviewTransportPort } from '../preview/ports/preview-transport.port.js';
import { SettingsModule } from '../settings/settings.module.js';
import { StartupBannerModule } from '../startup-banner/startup-banner.module.js';
import { StorageModule } from '../storage/storage.module.js';

import { NodeDataChannelPeerAdapter } from './adapters/node-datachannel-peer.adapter.js';
import { RemoteClientTransportAdapter } from './adapters/remote-client-transport.adapter.js';
import { RemotePreviewTransportAdapter } from './adapters/remote-preview-transport.adapter.js';
import { WsSignalingClientAdapter } from './adapters/ws-signaling-client.adapter.js';
import { IRemotePeerFactoryPort } from './ports/remote-peer.port.js';
import { ISignalingClientPort } from './ports/signaling-client.port.js';
import { RemoteIdentityService } from './services/remote-identity.service.js';
import { RemoteLinkService } from './services/remote-link.service.js';


@Module({
  imports: [AccessTokenModule, PathsModule, SettingsModule, StartupBannerModule, StorageModule],
  providers: [
    { provide: IRemotePeerFactoryPort, useClass: NodeDataChannelPeerAdapter },
    { provide: ISignalingClientPort, useClass: WsSignalingClientAdapter },
    RemoteIdentityService,
    RemoteLinkService,
    RemoteClientTransportAdapter,
    { provide: IPreviewTransportPort, useClass: RemotePreviewTransportAdapter },
  ],
  exports: [RemoteClientTransportAdapter, IPreviewTransportPort, RemoteIdentityService, RemoteLinkService],
})
export class RemoteModule {}
