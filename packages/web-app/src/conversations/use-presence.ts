import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { agentIdentity } from '../lib/agent-identity.js';

import type { TeamMember } from './team-state.js';


/**
 * Lets the user know from afar what the team is up to: the tab title tells who works or that an answer is needed,
 * the page light takes the color of the agent at work, and a notification (when the user already allowed them)
 * announces a question while the tab is hidden.
 */
export function usePresence(members: readonly TeamMember[]): void {
  const { t } = useTranslation('feed');
  const working = members.filter(member => member.state === 'working');
  const [only] = working;
  let title: string | null = null;
  if (members.some(member => member.state === 'waiting')) {
    title = `❓ ${t('presence.needsAnswer')}`;
  } else if (working.length > 1) {
    title = `🛠 ${t('presence.manyWorking', { count: working.length })}`;
  } else if (only) {
    title = only.role === 'CEO' ? `💭 ${t('presence.thinking')}` : `🛠 ${t('presence.working', { name: agentIdentity(only.role, only.roleName).label })}`;
  }
  const active = members.find(member => member.state === 'working' || member.state === 'waiting');
  const asking = members.find(member => member.state === 'waiting');
  const glowColor = active ? agentIdentity(active.role, active.roleName).color : null;

  useEffect(() => {
    if (title === null) {
      return;
    }
    const original = document.title;
    document.title = title;
    return () => {
      document.title = original;
    };
  }, [title]);

  useEffect(() => {
    if (glowColor === null) {
      return;
    }
    document.documentElement.style.setProperty('--glow-color', glowColor);
    return () => {
      document.documentElement.style.removeProperty('--glow-color');
    };
  }, [glowColor]);

  const askingRole = asking?.role;
  const askingSummary = asking?.summary;
  const notificationTitle = t('presence.notificationTitle');
  useEffect(() => {
    if (askingRole && document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(notificationTitle, { body: askingSummary ?? agentIdentity(askingRole).label });
    }
  }, [askingRole, askingSummary, notificationTitle]);
}
