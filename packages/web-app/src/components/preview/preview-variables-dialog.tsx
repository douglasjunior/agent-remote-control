import type { ProjectVariableIssue } from '@agent-remote-control/protocol/project-variables';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { serverText } from '../../i18n/server-message.js';
import { IconButton } from '../icon-button.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';
import { Input } from '../ui/input.js';
import { Textarea } from '../ui/textarea.js';

import { Loading } from './preview-parts.js';
import { type Draft, type DraftRow, lacksValue, sentRowIds } from './preview-variables-editor.js';
import { DocumentNotices } from './recorded-document-notices.js';
import { usePreviewVariables } from './use-preview-variables.js';
import { useVariablesMissing } from './use-variables-missing.js';


/** The button of the panel's header that opens the variables of the project's services; a dot marks a key without a value. */
export function PreviewVariablesButton({ project }: { readonly project: string }) {
  const { t } = useTranslation('preview');
  const [open, setOpen] = useState(false);
  const missing = useVariablesMissing(project);
  return (
    <>
      <IconButton variant="ghost" size="icon" className="relative" label={missing ? t('variables.openMissing') : t('variables.open')} onClick={() => setOpen(true)}>
        <KeyRound />
        {missing && <span data-testid="variables-attention" aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-amber-500" />}
      </IconButton>
      {open && <PreviewVariablesDialog project={project} onClose={() => setOpen(false)} />}
    </>
  );
}

type FieldIssues = {
  readonly byRow: ReadonlyMap<string, ProjectVariableIssue>;
  readonly byService: ReadonlyMap<number, ProjectVariableIssue[]>;
  readonly loose: readonly ProjectVariableIssue[];
};

/** Places each issue on the key or value field of the row it names, on its service, or none when it names neither. */
function placeIssues(draft: Draft, issues: readonly ProjectVariableIssue[]): FieldIssues {
  const ids = sentRowIds(draft);
  const byRow = new Map<string, ProjectVariableIssue>();
  const byService = new Map<number, ProjectVariableIssue[]>();
  const loose: ProjectVariableIssue[] = [];
  for (const issue of issues) {
    const [scope, service, part, row, field] = issue.path;
    const serviceIndex = typeof service === 'number' ? service : -1;
    const id = typeof row === 'number' ? ids[serviceIndex]?.[row] : undefined;
    if (scope === 'services' && part === 'variables' && id !== undefined && (field === 'key' || field === 'value')) {
      byRow.set(`${id}.${field}`, issue);
    } else if (scope === 'services' && part === undefined && serviceIndex >= 0 && serviceIndex < draft.services.length) {
      byService.set(serviceIndex, [...byService.get(serviceIndex) ?? [], issue]);
    } else {
      loose.push(issue);
    }
  }
  return { byRow, byService, loose };
}

/**
 * The variables of the services of the recorded preview of a project, to read and change in plain text: a block per
 * service with a key and a value on each row. Saving restarts the running previews that use them; a broken rule shows
 * under its field, and variables changed elsewhere over the edits offer to load them, the edits dropped.
 */
function PreviewVariablesDialog({ project, onClose }: { readonly project: string; readonly onClose: () => void }) {
  const { t } = useTranslation('preview');
  const { state, edit, addRow, removeRow, adoptLatest, save } = usePreviewVariables(project);
  const { base, draft, dirty, loadFailure, saving, problem } = state;
  const placed = draft === null || problem?.kind !== 'invalid' ? null : placeIssues(draft, problem.issues);

  const submit = (event: FormEvent, edited: Draft) => {
    event.preventDefault();
    save(edited, () => {
      toast.success(t('variables.saved'));
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('variables.title')}</DialogTitle>
          <DialogDescription>{t('variables.description', { project })}</DialogDescription>
        </DialogHeader>
        <DocumentNotices
          state={state}
          loose={placed?.loose ?? []}
          texts={{ changed: t('variables.changed'), loadLatest: t('variables.loadLatest'), issues: t('variables.issues') }}
          onLoadLatest={adoptLatest}
        />
        {base === null && loadFailure === null && <Loading text={t('variables.loading')} />}
        {draft !== null && (
          <form id="preview-variables" onSubmit={event => submit(event, draft)} className="flex min-w-0 flex-col gap-4">
            {draft.services.map((service, serviceIndex) => (
              <fieldset key={service.service} className="flex min-w-0 flex-col gap-3 rounded-lg border p-3">
                <legend className="px-1 font-mono text-sm">{service.service}</legend>
                {service.rows.length === 0 && <p className="text-sm text-muted-foreground">{t('variables.noRows')}</p>}
                {service.rows.map(row => (
                  <VariableRow
                    key={row.id}
                    row={row}
                    keyIssue={placed?.byRow.get(`${row.id}.key`)}
                    valueIssue={placed?.byRow.get(`${row.id}.value`)}
                    onChange={(field, value) => edit(serviceIndex, row.id, field, value)}
                    onRemove={() => removeRow(serviceIndex, row.id)}
                  />
                ))}
                {placed?.byService.get(serviceIndex)?.map(issue => <p key={issue.reason} role="alert" className="text-xs text-destructive">{serverText(issue.reason, issue)}</p>)}
                <div>
                  <Button type="button" variant="outline" size="sm" onClick={() => addRow(serviceIndex)}>
                    <Plus />
                    {t('variables.addRow')}
                  </Button>
                </div>
              </fieldset>
            ))}
          </form>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('actions.cancel', { ns: 'common' })}</Button>
          {draft !== null && (
            <Button type="submit" form="preview-variables" disabled={saving || !dirty}>
              {saving ? t('actions.saving', { ns: 'common' }) : t('actions.save', { ns: 'common' })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VariableRow({ row, keyIssue, valueIssue, onChange, onRemove }: {
  readonly row: DraftRow;
  readonly keyIssue?: ProjectVariableIssue;
  readonly valueIssue?: ProjectVariableIssue;
  readonly onChange: (field: 'key' | 'value', value: string) => void;
  readonly onRemove: () => void;
}) {
  const { t } = useTranslation('preview');
  const keyId = `variable-key-${row.id}`;
  const valueId = `variable-value-${row.id}`;
  const empty = lacksValue(row);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
      <div className="flex min-w-0 flex-col gap-1">
        <Input
          id={keyId}
          value={row.key}
          aria-label={t('variables.key')}
          placeholder={t('variables.key')}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={keyIssue !== undefined}
          aria-describedby={keyIssue === undefined ? undefined : `${keyId}-issue`}
          onChange={event => onChange('key', event.target.value)}
          className={`font-mono text-xs ${empty ? 'border-amber-500 ring-3 ring-amber-500/20' : ''}`}
        />
        {keyIssue !== undefined && <p id={`${keyId}-issue`} className="text-xs text-destructive">{serverText(keyIssue.reason, keyIssue)}</p>}
        {empty && <p data-testid="variable-empty" className="text-xs text-amber-600 dark:text-amber-400">{t('variables.empty')}</p>}
      </div>
      <div className="order-last col-span-2 flex min-w-0 flex-col gap-1 sm:order-none sm:col-span-1">
        <Textarea
          id={valueId}
          value={row.value}
          rows={1}
          aria-label={t('variables.value')}
          placeholder={t('variables.value')}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={valueIssue !== undefined}
          aria-describedby={valueIssue === undefined ? undefined : `${valueId}-issue`}
          onChange={event => onChange('value', event.target.value)}
          className="min-h-8 w-full font-mono text-xs [overflow-wrap:anywhere]"
        />
        {valueIssue !== undefined && <p id={`${valueId}-issue`} className="text-xs text-destructive">{serverText(valueIssue.reason, valueIssue)}</p>}
      </div>
      <IconButton type="button" variant="ghost" size="icon" label={t('variables.deleteRow')} onClick={onRemove}>
        <Trash2 />
      </IconButton>
    </div>
  );
}
