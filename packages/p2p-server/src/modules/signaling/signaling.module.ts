import { Module } from '@nestjs/common';

import { HttpHandshakeReporterAdapter } from './adapters/http-handshake-reporter.adapter.js';
import { WsSignalingTransportAdapter } from './adapters/ws-signaling-transport.adapter.js';
import { SignalingConnectionHandler } from './handlers/signaling-connection.handler.js';
import { IHandshakeReporterPort } from './ports/handshake-reporter.port.js';
import { ISignalingTransportPort } from './ports/signaling-transport.port.js';
import { IceServersService } from './services/ice-servers.service.js';
import { SignalingRegistryService } from './services/signaling-registry.service.js';
import { CloseClientSessionUseCase } from './use-cases/close-client-session.use-case.js';
import { DisconnectHostUseCase } from './use-cases/disconnect-host.use-case.js';
import { OpenClientSessionUseCase } from './use-cases/open-client-session.use-case.js';
import { RegisterHostUseCase } from './use-cases/register-host.use-case.js';
import { RelayClientSignalUseCase } from './use-cases/relay-client-signal.use-case.js';
import { RelayHostSignalUseCase } from './use-cases/relay-host-signal.use-case.js';


@Module({
  providers: [
    { provide: ISignalingTransportPort, useClass: WsSignalingTransportAdapter },
    { provide: IHandshakeReporterPort, useClass: HttpHandshakeReporterAdapter },
    SignalingRegistryService,
    IceServersService,
    RegisterHostUseCase,
    DisconnectHostUseCase,
    RelayHostSignalUseCase,
    OpenClientSessionUseCase,
    RelayClientSignalUseCase,
    CloseClientSessionUseCase,
    SignalingConnectionHandler,
  ],
})
export class SignalingModule {}
