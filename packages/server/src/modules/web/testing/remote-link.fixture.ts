import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { RemoteIdentityService } from '../../remote/services/remote-identity.service.js';
import { RemoteLinkService } from '../../remote/services/remote-link.service.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { createNodeLockedFiles } from '../../storage/testing/node-locked-files.js';
import { WayInService } from '../../way-in/services/way-in.service.js';
import { lanAddressAt } from '../../way-in/testing/fixed-lan-address.js';
import { WebConnectionRegistryService } from '../services/web-connection-registry.service.js';
import { WebRemoteLinkService } from '../services/web-remote-link.service.js';


/** The remote link owner and its web channel service; specs call `link.publish` as the running transport does. */
export function createRemoteLink(registry = new WebConnectionRegistryService()) {
  const accessToken = new AccessTokenService(dataDirectoryAt('/unused'), new InMemoryLockedFilesFake(), new RuntimeSettingsService());
  const identity = new RemoteIdentityService(dataDirectoryAt('/unused'), createNodeLockedFiles(), new StubRuntimeSettings({}));
  const wayIn = new WayInService(accessToken, serverEnvironmentOf(3000), lanAddressAt(null), []);
  const link = new RemoteLinkService(identity, accessToken, wayIn);
  const web = new WebRemoteLinkService(link, registry);
  return { link, web, registry };
}
