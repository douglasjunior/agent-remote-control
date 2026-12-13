import type { ProjectPreviewIssue } from '@agent-remote-control/protocol/project-preview';
import { SquareTerminal } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { serverText } from '../../i18n/server-message.js';
import { IconButton } from '../icon-button.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';
import { Label } from '../ui/label.js';
import { Textarea } from '../ui/textarea.js';

import { type Draft, type DraftField, draftFields, type FieldPath } from './preview-commands-editor.js';
import { Loading } from './preview-parts.js';
import { usePreviewCommands } from './use-preview-commands.js';


/** The button of the panel's header that opens the commands of the project's recorded preview. */
export function PreviewCommandsButton({ project }: { readonly project: string }) {
  const { t } = useTranslation('preview');
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton variant="ghost" size="icon" label={t('editor.open')} onClick={() => setOpen(true)}>
        <SquareTerminal />
      </IconButton>
      {open && <PreviewCommandsDialog project={project} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The commands of the recorded preview of a project, to read and change: each setup step's, and each service's own,
 * preparation and, for a page, build. Which steps and services there are stays as the agents recorded it. Saving
 * restarts the running previews of the project; a rule the commands break shows under its field, and a preview
 * recorded again over the edits offers to load it, the edits dropped.
 */
function PreviewCommandsDialog({ project, onClose }: { readonly project: string; readonly onClose: () => void }) {
  const { t } = useTranslation('preview');
  const { state, edit, adoptLatest, save } = usePreviewCommands(project);
  const { base, draft, dirty, latest, loadFailure, saving, problem } = state;
  const editing = draft === null ? null : { draft, fields: draftFields(draft) };
  const issues = problem?.kind === 'invalid' ? problem.issues : [];
  const keys = new Set(editing === null ? [] : [...editing.fields.setup, ...editing.fields.services.flatMap(service => service.fields)].map(field => field.key));
  const loose = issues.filter(issue => !keys.has(issue.path.join('.')));

  const submit = (event: FormEvent, edited: Draft) => {
    event.preventDefault();
    save(edited, () => {
      toast.success(t('editor.saved'));
      onClose();
    });
  };

  const commandField = (field: DraftField) => (
    <CommandField
      key={field.key}
      field={field}
      label={field.label.kind === 'step' ? field.label.name : t(`editor.${field.label.kind}`)}
      issue={issues.find(issue => issue.path.join('.') === field.key)}
      onChange={edit}
    />
  );

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('editor.title')}</DialogTitle>
          <DialogDescription>{t('editor.description', { project })}</DialogDescription>
        </DialogHeader>
        {latest !== null && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <span className="flex-1">{t('editor.changed')}</span>
            <Button variant="outline" size="sm" onClick={adoptLatest}>{t('editor.loadLatest')}</Button>
          </div>
        )}
        {problem?.kind === 'failed' && <p role="alert" className="text-sm text-destructive">{problem.message}</p>}
        {loose.length > 0 && (
          <div role="alert" className="flex flex-col gap-1 text-sm text-destructive">
            <p className="font-medium">{t('editor.issues')}</p>
            <ul className="list-disc pl-5">{loose.map(issue => <li key={`${issue.path.join('.')}:${issue.reason}`}>{serverText(issue.reason, issue)}</li>)}</ul>
          </div>
        )}
        {loadFailure !== null && <p role="alert" className="text-sm text-destructive">{loadFailure}</p>}
        {base === null && loadFailure === null && <Loading text={t('editor.loading')} />}
        {base !== null && editing === null && <p className="text-sm text-muted-foreground">{t('editor.notRecorded')}</p>}
        {editing !== null && (
          <form id="preview-commands" onSubmit={event => submit(event, editing.draft)} className="flex min-w-0 flex-col gap-5">
            {editing.fields.setup.length > 0 && (
              <section className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold">{t('editor.setup')}</h3>
                {editing.fields.setup.map(commandField)}
              </section>
            )}
            <section className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold">{t('editor.services')}</h3>
              {editing.fields.services.map(service => (
                <fieldset key={service.name} className="flex min-w-0 flex-col gap-3 rounded-lg border p-3">
                  <legend className="px-1 font-mono text-sm">{service.name}</legend>
                  {service.fields.map(commandField)}
                </fieldset>
              ))}
            </section>
          </form>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('actions.cancel', { ns: 'common' })}</Button>
          {editing !== null && (
            <Button type="submit" form="preview-commands" disabled={saving || !dirty}>
              {saving ? t('actions.saving', { ns: 'common' }) : t('actions.save', { ns: 'common' })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CommandField({ field, label, issue, onChange }: {
  readonly field: DraftField;
  readonly label: string;
  readonly issue?: ProjectPreviewIssue;
  readonly onChange: (path: FieldPath, value: string) => void;
}) {
  const inputId = `preview-command-${field.key}`;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={inputId} className={field.label.kind === 'step' ? 'font-mono' : undefined}>{label}</Label>
      <Textarea
        id={inputId}
        value={field.value}
        rows={2}
        spellCheck={false}
        aria-invalid={issue !== undefined}
        aria-describedby={issue === undefined ? undefined : `${inputId}-issue`}
        onChange={event => onChange(field.path, event.target.value)}
        className="min-h-10 w-full font-mono text-xs [overflow-wrap:anywhere]"
      />
      {issue !== undefined && <p id={`${inputId}-issue`} className="text-xs text-destructive">{serverText(issue.reason, issue)}</p>}
    </div>
  );
}
