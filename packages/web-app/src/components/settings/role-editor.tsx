import type { AgentOption } from '@agent-remote-control/protocol/agent-option';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { effortLabel } from '../../lib/effort-label.js';

import { OptionSelect } from './option-select.js';
import { type ProfileDraft, profileDraftState } from './profile-choice.js';
import type { AgentOptions } from './use-agent-options.js';


/**
 * Agent, model and effort for one role or for the whole team, controlled by its owner: picking an agent clears the
 * model and the effort, and picking a model clears the effort. It asks for the lists of what is picked.
 */
export function RoleEditor({ label, agents, value, options, onChange }: {
  /** Names the group of the three choices; without it the owner names the group around them. */
  readonly label?: string;
  readonly agents: readonly AgentOption[];
  readonly value: ProfileDraft;
  readonly options: AgentOptions;
  readonly onChange: (value: ProfileDraft) => void;
}) {
  const { t } = useTranslation('settings');
  const { agentId, models, modelList, modelId, efforts, effortId } = profileDraftState(value, agents, options);
  const { requestModels, requestEfforts } = options;

  useEffect(() => {
    if (agentId) {
      requestModels(agentId);
    }
  }, [agentId, requestModels]);

  useEffect(() => {
    if (agentId && modelId) {
      requestEfforts(agentId, modelId);
    }
  }, [agentId, modelId, requestEfforts]);

  const localizedEfforts = Array.isArray(efforts)
    ? (efforts as readonly AgentOption[]).map(effort => ({ ...effort, name: effortLabel(effort.id, effort.name) ?? effort.name }))
    : efforts;
  const agentName = agents.find(agent => agent.id === agentId)?.name ?? t('roleEditor.thisAgent');

  return (
    <div role={label ? 'group' : undefined} aria-label={label} className="grid gap-3 sm:grid-cols-3">
      <OptionSelect
        label={t('roleEditor.agent')}
        value={agentId}
        options={agents}
        placeholder={t('roleEditor.chooseAgent')}
        emptyText={t('roleEditor.noAgent')}
        onChange={id => onChange({ agentId: id })}
      />
      <OptionSelect
        label={t('roleEditor.model')}
        value={modelId}
        options={models}
        placeholder={agentId ? t('roleEditor.chooseModel') : t('roleEditor.pickAgentFirst')}
        emptyText={t('roleEditor.defaultModel', { agent: agentName })}
        onChange={id => onChange({ agentId, modelId: id })}
      />
      <OptionSelect
        label={t('roleEditor.effort')}
        value={effortId}
        options={modelList?.length === 0 ? [] : localizedEfforts}
        placeholder={modelId ? t('roleEditor.chooseEffort') : t('roleEditor.pickModelFirst')}
        emptyText={t('roleEditor.noEffort')}
        onChange={id => onChange({ agentId, modelId, effortId: id })}
      />
    </div>
  );
}
