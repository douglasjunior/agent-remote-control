import type { AccessTokenService } from '../../access-token/services/access-token.service.js';
import type { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import type { IWayInPresenterPort } from '../ports/way-in-presenter.port.js';
import { WayInLinksService } from '../services/way-in-links.service.js';
import { WayInService } from '../services/way-in.service.js';

import { lanAddressesAt } from './fixed-lan-address.js';


type WayInOptions = {
  readonly accessToken: AccessTokenService;
  readonly environment: ServerEnvironmentService;
  readonly presenters?: readonly IWayInPresenterPort[];
  /** The LAN addresses of the machine; none by default. */
  readonly addresses?: readonly string[];
};

export const wayInLinksOf = ({ accessToken, environment, addresses = [] }: WayInOptions): WayInLinksService =>
  new WayInLinksService(accessToken, environment, lanAddressesAt(...addresses));

export const wayInServiceOf = (options: WayInOptions): WayInService =>
  new WayInService(options.accessToken, options.environment, wayInLinksOf(options), options.presenters ?? []);
