import { BookOpenText, Check, ChevronRight, LoaderCircle, PencilLine, X } from 'lucide-react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import type { ActivityEntry } from '../../conversations/group-entries.js';
import { agentIdentity } from '../../lib/agent-identity.js';
import { stepLabel, toolLabel } from '../../lib/tool-label.js';
import { settingsState, skillsPath } from '../settings-hub/settings-paths.js';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible.js';

import { Markdown } from './markdown.js';
import { WorkingDots, WorkingLabel } from './working-indicator.js';


function ToolStatusIcon({ status }: { readonly status: Extract<ActivityEntry, { type: 'tool' }>['status'] }) {
  const { t } = useTranslation('feed');
  if (status === 'completed') {
    return <Check aria-label={t('activity.completed')} className="size-3.5 text-green-600" />;
  }
  if (status === 'failed') {
    return <X aria-label={t('activity.failed')} className="size-3.5 text-destructive" />;
  }
  return <LoaderCircle aria-label={t('activity.running')} className="size-3.5 animate-spin" />;
}

/** A skill the agent read or wrote, each name linking to the skill. */
function SkillStep({ step }: { readonly step: Extract<ActivityEntry, { type: 'skill' }> }) {
  const { t } = useTranslation('feed');
  const state = settingsState(useLocation());
  const failed = step.status === 'failed';
  const Icon = step.action === 'read' ? BookOpenText : PencilLine;
  let text = t('activity.skillRead');
  if (failed) {
    text = step.action === 'read' ? t('activity.skillReadFailed') : t('activity.skillWriteFailed');
  } else if (step.action === 'write') {
    text = step.created ? t('activity.skillCreated') : t('activity.skillUpdated');
  }
  return (
    <div className="flex items-start gap-2" title={step.error}>
      {failed ? <X aria-label={t('activity.failed')} className="mt-[3px] size-3.5 shrink-0 text-destructive" /> : <Icon aria-hidden className="mt-[3px] size-3.5 shrink-0" />}
      <span className="min-w-0 break-words">
        {text}
        {' '}
        {step.names.map((name, index) => (
          <Fragment key={name}>
            {index > 0 && ', '}
            <Link to={skillsPath(name)} state={state} className="font-mono text-[12.5px] text-foreground underline-offset-2 hover:underline">{name}</Link>
          </Fragment>
        ))}
      </span>
    </div>
  );
}

export function ActivitySteps({ steps }: { readonly steps: readonly ActivityEntry[] }) {
  return (
    <div className="flex flex-col gap-2 text-sm text-muted-foreground">
      {steps.map((step) => {
        if (step.type === 'skill') {
          return <SkillStep key={step.id} step={step} />;
        }
        return step.type === 'tool'
          ? (
            <div key={step.id} className="flex items-center gap-2">
              <ToolStatusIcon status={step.status} />
              <span className="min-w-0 truncate" title={step.title}>{toolLabel(step.title)}</span>
            </div>
          )
          : <Markdown key={step.id} text={step.text} className="text-muted-foreground" />;
      })}
    </div>
  );
}

export function ActivityGroup({ steps, running, open, onOpenChange }: {
  readonly steps: readonly ActivityEntry[];
  readonly running: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useTranslation('feed');
  const count = `(${t('activity.stepCount', { count: steps.length })})`;
  const { role } = steps[0]!;
  const { label, color } = agentIdentity(role);
  const lastAction = steps.findLast(step => step.type !== 'thought');
  const doing = lastAction ? stepLabel(lastAction) : t('activity.thinking');
  return (
    <Collapsible className="text-sm text-muted-foreground" open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger className="group flex items-center gap-1 hover:text-foreground">
        <ChevronRight className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />
        <span aria-hidden className="mx-1 size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="font-medium text-foreground">{label}</span>
        <span aria-hidden>·</span>
        {running ? <WorkingLabel>{`${doing}…`}</WorkingLabel> : <span>{t('activity.showDetails')}</span>}
        {' '}
        {count}
        {running && <WorkingDots className="ml-1" />}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 border-l pl-3">
        <ActivitySteps steps={steps} />
      </CollapsibleContent>
    </Collapsible>
  );
}
