import type { SettingView } from '@agent-remote-control/protocol/settings';
import { BookOpenText, Bot, Globe, type LucideIcon, MessagesSquare, Mic, SlidersHorizontal, Users, Wrench } from 'lucide-react';

import { i18n } from '../../i18n/i18n.js';


export const SETTINGS_SECTIONS = [
  { id: 'general', icon: SlidersHorizontal },
  { id: 'agents', icon: Bot },
  { id: 'squads', icon: Users },
  { id: 'skills', icon: BookOpenText },
  { id: 'network', icon: Globe },
  { id: 'discord', icon: MessagesSquare },
  { id: 'speech', icon: Mic },
  { id: 'advanced', icon: Wrench },
] as const satisfies readonly { readonly id: string; readonly icon: LucideIcon }[];

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

/** The sections whose content is the settings of the server. */
export type ServerSectionId = Exclude<SettingsSectionId, 'squads' | 'skills'>;

export const DEFAULT_SECTION: SettingsSectionId = 'general';

/** From this viewport width the hub shows its section list beside the section; below it, one at a time. */
export const HUB_WIDE_QUERY = '(min-width: 1024px)';

const KEY_SECTIONS: Readonly<Record<string, ServerSectionId>> = {
  USER_LANGUAGE: 'general',
  PUSH_ENABLED: 'general',
  WORKSPACE_DIR: 'general',
};

const GROUP_SECTIONS: Readonly<Record<string, ServerSectionId>> = {
  discord: 'discord',
  agents: 'agents',
  network: 'network',
  remote: 'network',
  speech: 'speech',
};

export function isSettingsSection(value: string | null): value is SettingsSectionId {
  return SETTINGS_SECTIONS.some(section => section.id === value);
}

/** The title and the line about a section, in the language of the interface. */
export function sectionTexts(id: SettingsSectionId): { readonly label: string; readonly description: string } {
  switch (id) {
    case 'general':
      return { label: i18n.t('sections.general.label', { ns: 'settings' }), description: i18n.t('sections.general.description', { ns: 'settings' }) };
    case 'agents':
      return { label: i18n.t('sections.agents.label', { ns: 'settings' }), description: i18n.t('sections.agents.description', { ns: 'settings' }) };
    case 'squads':
      return { label: i18n.t('sections.squads.label', { ns: 'settings' }), description: i18n.t('sections.squads.description', { ns: 'settings' }) };
    case 'skills':
      return { label: i18n.t('sections.skills.label', { ns: 'settings' }), description: i18n.t('sections.skills.description', { ns: 'settings' }) };
    case 'network':
      return { label: i18n.t('sections.network.label', { ns: 'settings' }), description: i18n.t('sections.network.description', { ns: 'settings' }) };
    case 'discord':
      return { label: i18n.t('sections.discord.label', { ns: 'settings' }), description: i18n.t('sections.discord.description', { ns: 'settings' }) };
    case 'speech':
      return { label: i18n.t('sections.speech.label', { ns: 'settings' }), description: i18n.t('sections.speech.description', { ns: 'settings' }) };
    case 'advanced':
      return { label: i18n.t('sections.advanced.label', { ns: 'settings' }), description: i18n.t('sections.advanced.description', { ns: 'settings' }) };
  }
}

/** The section a setting is edited in: by key, then by its group; a setting or a group this app does not know is advanced. */
export function sectionOf(view: SettingView): ServerSectionId {
  return KEY_SECTIONS[view.key] ?? GROUP_SECTIONS[view.group] ?? 'advanced';
}
