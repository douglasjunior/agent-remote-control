import { buildRemoteLink } from '@agent-remote-control/protocol/remote-link';
import { Injectable } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { WayInService } from '../../way-in/services/way-in.service.js';
import { MIN_REMOTE_TOKEN_LENGTH } from '../constants/remote-token.constant.js';
import type { RemoteIdentity } from '../models/remote-identity.model.js';

import { RemoteIdentityService } from './remote-identity.service.js';


/** What the settings of now ask of remote access: on, with the link and the identity to register, or off, with the reason when it is a misconfiguration. */
export type RemoteLinkResolution =
  | { readonly state: 'on'; readonly baseUrl: string; readonly link: string; readonly identity: RemoteIdentity }
  | { readonly state: 'off'; readonly problem: string | null };

type RemoteLinkListener = (link: string | null) => void;

/**
 * The one owner of the link a browser opens to reach this host from anywhere: it decides what the link is from the
 * settings, and holds the link the running transport registered under, which is what the web channel and the way in
 * show. The link carries the access token, so it stays out of the log files.
 */
@Injectable()
export class RemoteLinkService {
  private published: string | null = null;
  private readonly listeners = new Set<RemoteLinkListener>();

  constructor(
    private readonly remoteIdentity: RemoteIdentityService,
    private readonly accessToken: AccessTokenService,
    private readonly wayIn: WayInService,
  ) {}

  /** Off while remote access is disabled, its signaling server is missing or untrusted, or the access token is too short for it. */
  async resolve(): Promise<RemoteLinkResolution> {
    if (!this.remoteIdentity.isEnabled()) {
      return { state: 'off', problem: null };
    }
    const token = this.accessToken.token();
    if (token.length < MIN_REMOTE_TOKEN_LENGTH) {
      return {
        state: 'off',
        problem: `the access token must hold at least ${MIN_REMOTE_TOKEN_LENGTH} characters; leave WEB_ACCESS_TOKEN empty to generate one`,
      };
    }
    const baseUrl = this.remoteIdentity.baseUrl();
    if (!baseUrl) {
      return { state: 'off', problem: 'REMOTE_URL must hold the HTTPS URL of a signaling server you trust (HTTP only for localhost)' };
    }
    const identity = await this.remoteIdentity.identity();
    return { state: 'on', baseUrl, identity, link: buildRemoteLink(baseUrl, identity.instanceId, identity.fingerprint, token) };
  }

  /** The link the running transport registered under, null while remote access is off. */
  current(): string | null {
    return this.published;
  }

  /** Records the link remote access runs under (null once it is off) and tells the way in and the listeners. */
  async publish(link: string | null): Promise<void> {
    if (link !== this.published) {
      this.published = link;
      this.listeners.forEach(listener => listener(link));
    }
    await this.wayIn.setRemoteLink(link);
  }

  /** Called with the new link whenever it changes; returns the function that stops listening. */
  onChange(listener: RemoteLinkListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
