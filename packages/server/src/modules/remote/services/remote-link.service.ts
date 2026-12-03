import { buildRemoteLink } from '@agent-remote-control/protocol/remote-link';
import { Injectable } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { MIN_REMOTE_TOKEN_LENGTH } from '../constants/remote-token.constant.js';

import { RemoteIdentityService } from './remote-identity.service.js';


/** The link a browser opens to reach this host from anywhere. It carries the access token, so it stays out of the log files. */
@Injectable()
export class RemoteLinkService {
  constructor(
    private readonly remoteIdentity: RemoteIdentityService,
    private readonly accessToken: AccessTokenService,
  ) {}

  /** Null while remote access is off, its signaling server is missing or untrusted, or the access token is too short for it. */
  async current(): Promise<string | null> {
    const baseUrl = this.remoteIdentity.isEnabled() ? this.remoteIdentity.baseUrl() : null;
    const token = this.accessToken.token();
    if (!baseUrl || token.length < MIN_REMOTE_TOKEN_LENGTH) {
      return null;
    }
    const { instanceId, fingerprint } = await this.remoteIdentity.identity();
    return buildRemoteLink(baseUrl, instanceId, fingerprint, token);
  }
}
