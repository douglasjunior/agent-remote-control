import { USER_LANGUAGE_KEY, type SettingSource, type SettingView } from '@agent-remote-control/protocol/settings';
import { CircleHelp, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { desktopApi } from '../../lib/desktop-app.js';
import { formatDuration } from '../../lib/format.js';
import { ChoiceSelect } from '../artifacts/choice-select.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Switch } from '../ui/switch.js';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip.js';

import { initialDraft, isChanged, type SettingDraft } from './setting-drafts.js';
import { settingText, type SettingText } from './setting-texts.js';
import { formatInUnit, parseUnitText, type TimeUnit, timeUnitOf, unitName } from './setting-units.js';
import { SignalingSuggestion } from './signaling-suggestion.js';


const REMOTE_URL_KEY = 'REMOTE_URL';

const SOURCE_VARIANTS: Readonly<Record<SettingSource, 'default' | 'secondary' | 'outline'>> = {
  saved: 'default',
  env: 'secondary',
  default: 'outline',
};

type FieldProps = {
  readonly view: SettingView;
  /** The user's change, `undefined` while the field shows the value in use. */
  readonly draft: SettingDraft | undefined;
  readonly error?: string;
  readonly disabled?: boolean;
  readonly onDraft: (draft: SettingDraft | undefined) => void;
  readonly onReset: () => void;
};

/**
 * One setting: its value, where the value comes from, how it applies and the message of a value that does not check. A
 * setting only its environment variable sets shows its value read-only, without a change or a reset.
 */
export function SettingField({ view, draft, error, disabled, onDraft, onReset }: FieldProps) {
  const { t } = useTranslation('settings');
  const text = settingText(view.key);
  const sourceLabels: Readonly<Record<SettingSource, string>> = { saved: t('field.sourceSaved'), env: t('field.sourceEnv'), default: t('field.sourceDefault') };
  const id = `setting-${view.key}`;
  const labelId = `${id}-label`;
  const describedBy = [`${id}-description`, error && `${id}-error`].filter(Boolean).join(' ');

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <label id={labelId} htmlFor={id} className="text-sm font-medium">{text.label}</label>
          {view.envOnly && <EnvOnlyHint name={view.env ?? view.key} />}
          <Badge variant={SOURCE_VARIANTS[view.source]}>{sourceLabels[view.source]}</Badge>
          {isChanged(view, draft) && <Badge variant="outline" className="border-attention text-foreground">{t('field.unsaved')}</Badge>}
        </div>
        {view.key !== USER_LANGUAGE_KEY && <code className="font-mono text-[11px] break-all text-muted-foreground">{view.key}</code>}
        <p id={`${id}-description`} className="text-[13px] leading-snug text-muted-foreground">{text.description}</p>
        {view.apply === 'restart' && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <RotateCw aria-hidden className="size-3" />
            {t('field.appliesOnRestart')}
          </p>
        )}
      </div>
      <div className="flex w-full flex-col items-stretch gap-1.5 sm:w-72 sm:shrink-0">
        {view.envOnly
          ? <ReadOnlyValue id={id} describedBy={describedBy} view={view} />
          : <FieldControl id={id} labelId={labelId} describedBy={describedBy} view={view} text={text} draft={draft} invalid={Boolean(error)} disabled={disabled} onDraft={onDraft} />}
        {view.key === REMOTE_URL_KEY && view.kind === 'text' && !view.envOnly && (
          <SignalingSuggestion address={(draft ?? initialDraft(view)) as string} disabled={disabled} onUse={url => onDraft(url)} />
        )}
        {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
        {view.source === 'saved' && !view.envOnly && (
          <Button variant="link" size="sm" className="h-auto self-end p-0 text-xs" disabled={disabled} onClick={onReset}>
            {t('field.reset')}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The question mark beside the label of a setting that only its environment variable sets; the tooltip names the variable. */
function EnvOnlyHint({ name }: { readonly name: string }) {
  const { t } = useTranslation('settings');
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" aria-label={t('field.whereSet')} className="rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" />}
      >
        <CircleHelp aria-hidden className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>
        <Trans t={t} i18nKey="field.envOnly" values={{ name }} components={{ code: <code className="font-mono" /> }} />
      </TooltipContent>
    </Tooltip>
  );
}

function ReadOnlyValue({ id, describedBy, view }: { readonly id: string; readonly describedBy: string; readonly view: SettingView }) {
  const { t } = useTranslation('settings');
  const readOnlyText = (): string => {
    switch (view.kind) {
      case 'boolean':
        return view.value ? t('field.enabled') : t('field.disabled');
      case 'secret':
        return view.value.set ? t('field.set') : t('field.notSet');
      case 'integer': {
        const unit = timeUnitOf(view);
        return unit ? `${formatInUnit(view.value, unit)}${view.value === 0 ? t('field.offSuffix') : ''}` : String(view.value);
      }
      default:
        return view.value === '' ? t('field.notSet') : view.value;
    }
  };
  return (
    <output id={id} aria-describedby={describedBy} className="rounded-md border bg-muted/40 px-3 py-2 font-mono text-sm break-all">
      {readOnlyText()}
    </output>
  );
}

function FieldControl({ id, labelId, describedBy, view, text, draft, invalid, disabled, onDraft }: {
  readonly id: string;
  readonly labelId: string;
  readonly describedBy: string;
  readonly view: SettingView;
  readonly text: SettingText;
  readonly draft: SettingDraft | undefined;
  readonly invalid: boolean;
  readonly disabled?: boolean;
  readonly onDraft: (draft: SettingDraft | undefined) => void;
}) {
  const shown = draft ?? initialDraft(view);
  const timeUnit = timeUnitOf(view);
  const desktop = desktopApi();
  if (view.key === PROJECTS_FOLDER_KEY && view.kind === 'text' && desktop) {
    return <FolderControl id={id} describedBy={describedBy} folder={shown as string} disabled={disabled} choose={startAt => desktop.chooseFolder(startAt)} onDraft={onDraft} />;
  }
  switch (view.kind) {
    case 'boolean':
      return (
        <Switch
          id={id}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          className="self-end"
          checked={shown as boolean}
          disabled={disabled}
          onCheckedChange={checked => onDraft(checked)}
        />
      );
    case 'choice':
      return <ChoiceSelect label={text.label} value={shown as string} choices={view.options.map(option => ({ value: option, label: option }))} disabled={disabled} onChange={onDraft} />;
    case 'secret':
      return <SecretControl id={id} labelId={labelId} describedBy={describedBy} set={view.value.set} draft={draft as string | undefined} invalid={invalid} disabled={disabled} onDraft={onDraft} />;
    default:
      return (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              inputMode={timeUnit ? 'decimal' : view.kind === 'integer' ? 'numeric' : undefined}
              spellCheck={false}
              value={shown as string}
              disabled={disabled}
              onChange={event => onDraft(event.target.value)}
            />
            {timeUnit && <span className="w-16 shrink-0 text-sm text-muted-foreground">{unitName(timeUnit)}</span>}
          </div>
          {timeUnit ? <DurationHint unit={timeUnit} text={shown as string} invalid={invalid} /> : text.unit && <span className="text-right text-xs text-muted-foreground">{text.unit}</span>}
        </div>
      );
  }
}

const PROJECTS_FOLDER_KEY = 'WORKSPACE_DIR';

/** The projects folder in the desktop app: shown, not typed, and changed through the system's folder dialog. */
function FolderControl({ id, describedBy, folder, disabled, choose, onDraft }: {
  readonly id: string;
  readonly describedBy: string;
  readonly folder: string;
  readonly disabled?: boolean;
  readonly choose: (startAt: string) => Promise<string | null>;
  readonly onDraft: (draft: SettingDraft | undefined) => void;
}) {
  const { t } = useTranslation('settings');
  return (
    <div className="flex items-center gap-2">
      <output id={id} aria-describedby={describedBy} className="min-w-0 flex-1 rounded-md border bg-muted/40 px-3 py-2 font-mono text-sm break-all">
        {folder === '' ? t('field.notSet') : folder}
      </output>
      <Button
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => void choose(folder).then(chosen => chosen && onDraft(chosen))}
      >
        {t('field.chooseFolder')}
      </Button>
    </div>
  );
}

/** What a typed duration comes to where the unit alone does not say it: `off` for 0, or the minutes and seconds. */
function DurationHint({ unit, text, invalid }: { readonly unit: TimeUnit; readonly text: string; readonly invalid: boolean }) {
  const { t } = useTranslation('settings');
  const ms = parseUnitText(text, unit);
  if (invalid || ms === null) {
    return null;
  }
  const duration = ms === 0 ? t('field.off') : formatDuration(ms);
  return duration === `${text.trim()}${unit.short}` ? null : <span className="text-right text-xs text-muted-foreground">{duration}</span>;
}

/** Write-only: it says whether a value is saved, and takes a new one or clears it, never showing the one saved. */
function SecretControl({ id, labelId, describedBy, set, draft, invalid, disabled, onDraft }: {
  readonly id: string;
  readonly labelId: string;
  readonly describedBy: string;
  readonly set: boolean;
  readonly draft: string | undefined;
  readonly invalid: boolean;
  readonly disabled?: boolean;
  readonly onDraft: (draft: SettingDraft | undefined) => void;
}) {
  const { t } = useTranslation('settings');
  const [replacing, setReplacing] = useState(false);
  if (draft === '' && !replacing) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{t('field.clearedOnSave')}</span>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onDraft(undefined)}>{t('field.undo')}</Button>
      </div>
    );
  }
  if (replacing || draft) {
    return (
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="password"
          autoComplete="off"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          placeholder={t('field.pasteValue')}
          value={draft ?? ''}
          disabled={disabled}
          onChange={event => onDraft(event.target.value || undefined)}
        />
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => {
            setReplacing(false);
            onDraft(undefined);
          }}
        >
          {t('actions.cancel', { ns: 'common' })}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2">
      <Badge id={id} variant={set ? 'secondary' : 'outline'}>{set ? t('field.set') : t('field.notSet')}</Badge>
      <div className="flex gap-1">
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => setReplacing(true)}>{set ? t('field.replace') : t('field.setValue')}</Button>
        {set && <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onDraft('')}>{t('field.clear')}</Button>}
      </div>
    </div>
  );
}
