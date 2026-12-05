import { SUPPORTED_LANGUAGES } from '@agent-remote-control/protocol/ui-language';
import type { Resource, ResourceKey } from 'i18next';


/** Builds the i18next resources from the modules of a `locales/<language>/<namespace>.json` glob. */
export function buildResources(modules: Readonly<Record<string, { default: ResourceKey }>>): Resource {
  const resources: Resource = Object.fromEntries(SUPPORTED_LANGUAGES.map(language => [language, {}]));
  for (const [path, module] of Object.entries(modules)) {
    const [, language, namespace] = /\/locales\/([^/]+)\/([^/]+)\.json$/.exec(path) ?? [];
    if (language && namespace && resources[language]) {
      resources[language][namespace] = module.default;
    }
  }
  return resources;
}

export const BUNDLED_RESOURCES = buildResources(
  import.meta.glob<{ default: ResourceKey }>('../locales/*/*.json', { eager: true }),
);
