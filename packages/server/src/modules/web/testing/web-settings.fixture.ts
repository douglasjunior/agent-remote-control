import { StubDiscordConnectionTester } from '../../discord/testing/stub-discord-connection-tester.js';
import { TestDiscordConnectionUseCase } from '../../discord/use-cases/test-discord-connection.use-case.js';
import { StubServerRestart } from '../../host-supervisor/testing/stub-server-restart.js';
import type { StubAgentConfigurationPort } from '../../orchestrator/testing/stub-agent-configuration.port.js';
import { serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { SettingsChangeNotifierService } from '../../settings/services/settings-change-notifier.service.js';
import { FakeSettingChecks } from '../../settings/testing/fake-setting-checks.js';
import { FakeSettingsStore } from '../../settings/testing/fake-settings-store.js';
import { ChangeSettingsUseCase } from '../../settings/use-cases/change-settings.use-case.js';
import { GetSettingsUseCase } from '../../settings/use-cases/get-settings.use-case.js';
import type { WebConnectionRegistryService } from '../services/web-connection-registry.service.js';
import { WebSettingsService } from '../services/web-settings.service.js';
import { WebUploadLimitsService } from '../services/web-upload-limits.service.js';


/**
 * The settings page over the real settings use cases, a store in memory and a stubbed Discord tester, with the upload
 * limits read from the same settings and listening to their changes.
 */
export function createWebSettings(configuration: StubAgentConfigurationPort, registry: WebConnectionRegistryService) {
  const store = new FakeSettingsStore();
  const runtime = new RuntimeSettingsService();
  const notifier = new SettingsChangeNotifierService();
  const tester = new StubDiscordConnectionTester();
  const checks = new FakeSettingChecks();
  const serverRestart = new StubServerRestart();
  const service = new WebSettingsService(
    new GetSettingsUseCase(runtime),
    new ChangeSettingsUseCase(store, runtime, notifier, checks),
    new TestDiscordConnectionUseCase(runtime, tester),
    configuration,
    registry,
    runtime,
    serverEnvironmentOf(3000),
    serverRestart,
  );
  const uploadLimits = new WebUploadLimitsService(runtime, notifier, registry);
  uploadLimits.onModuleInit();
  return { service, store, runtime, tester, uploadLimits, checks, serverRestart };
}
