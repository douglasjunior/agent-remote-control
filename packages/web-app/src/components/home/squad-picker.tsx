import type { Squad } from '@agent-remote-control/protocol/squad';
import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.js';

import { CUSTOM_SQUAD } from './squad-choice.js';


/** Which squad sets the roles of the conversation about to start. */
export function SquadPicker({ squads, value, onChange }: {
  readonly squads: readonly Squad[];
  readonly value: string;
  readonly onChange: (squadId: string) => void;
}) {
  const { t } = useTranslation('access');
  const items = [
    ...squads.map(squad => ({ value: squad.id, label: squad.isDefault ? t('squadPicker.defaultSquad', { name: squad.name }) : squad.name })),
    { value: CUSTOM_SQUAD, label: t('squadPicker.custom') },
  ];

  return (
    <Select value={value} onValueChange={next => typeof next === 'string' && onChange(next)} items={items}>
      <SelectTrigger aria-label={t('squadPicker.label')} size="sm" className="max-w-full min-w-0 border-transparent text-muted-foreground hover:text-foreground dark:bg-transparent">
        <Users aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start">
        {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
