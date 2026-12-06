import { i18n } from '../i18n/i18n.js';


const EFFORT_KEYS = {
  minimal: 'effort.minimal',
  low: 'effort.low',
  medium: 'effort.medium',
  high: 'effort.high',
  xhigh: 'effort.xhigh',
  max: 'effort.max',
} as const;

/** An effort in the language of the interface; an id the app has no words for keeps the name the agent gave it. */
export function effortLabel(id: string | undefined, name: string | undefined): string | undefined {
  const key = id !== undefined && Object.hasOwn(EFFORT_KEYS, id) ? EFFORT_KEYS[id as keyof typeof EFFORT_KEYS] : undefined;
  return key ? i18n.t(key, { ns: 'common' }) : name;
}
