import type { PreviewCommands, ProjectPreviewIssue, RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';
import { SquareTerminal } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { serverText } from '../../i18n/server-message.js';
import { IconButton } from '../icon-button.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';
import { Label } from '../ui/label.js';
import { Textarea } from '../ui/textarea.js';

import { Loading } from './preview-parts.js';
import { type RecordedCommands, usePreviewCommands } from './use-preview-commands.js';


/** The commands as the form holds them, a preparation or build that is none as blank. */
type Draft = {
  readonly setup: readonly { readonly name: string; readonly command: string }[];
  readonly services: readonly { readonly name: string; readonly web: boolean; readonly command: string; readonly prepareCommand: string; readonly buildCommand: string }[];
};

function draftOf(commands: RecordedPreviewCommands): Draft {
  return {
    setup: commands.setup.map(({ name, command }) => ({ name, command })),
    services: commands.services.map(service => ({ ...service, prepareCommand: service.prepareCommand ?? '', buildCommand: service.buildCommand ?? '' })),
  };
}

/** What the form sends: the server makes a blank preparation or build none. */
function commandsOf(draft: Draft): PreviewCommands {
  return {
    setup: draft.setup.map(({ name, command }) => ({ name, command })),
    services: draft.services.map(({ name, web, command, prepareCommand, buildCommand }) => ({ name, command, prepareCommand, buildCommand: web ? buildCommand : null })),
  };
}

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
 * recorded again meanwhile offers to load it, the edits dropped.
 */
function PreviewCommandsDialog({ project, onClose }: { readonly project: string; readonly onClose: () => void }) {
  const { t } = useTranslation('preview');
  const { recorded, loadFailure, changedElsewhere, saving, problem, load, adoptLatest, save } = usePreviewCommands(project);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftOfRevision, setDraftOfRevision] = useState<string | null>(null);
  const [adopted, setAdopted] = useState<RecordedCommands | null>(null);
  const [dirty, setDirty] = useState(false);
  const latest = problem?.kind === 'conflict' ? problem.latest : null;

  const adopt = (next: RecordedCommands) => {
    setDraft(next.commands === null ? null : draftOf(next.commands));
    setDraftOfRevision(next.revision);
    setDirty(false);
  };
  if (recorded !== null && recorded !== adopted && !dirty) {
    setAdopted(recorded);
    adopt(recorded);
  }
  useEffect(() => {
    if (changedElsewhere && !dirty) {
      load();
    }
  }, [changedElsewhere, dirty, load]);

  const issues = problem?.kind === 'invalid' ? problem.issues : [];
  const issueOf = (path: string) => issues.find(issue => issue.path.join('.') === path);
  const fields = new Set(draft === null
    ? []
    : [
      ...draft.setup.map((_step, index) => `setup.${index}.command`),
      ...draft.services.flatMap((service, index) => [`services.${index}.command`, `services.${index}.prepareCommand`, ...(service.web ? [`services.${index}.buildCommand`] : [])]),
    ]);
  const loose = issues.filter(issue => !fields.has(issue.path.join('.')));

  const loadLatest = () => {
    setDirty(false);
    if (latest !== null) {
      adoptLatest(latest);
    }
  };

  const edit = (change: (current: Draft) => Draft) => {
    setDraft(current => (current === null ? current : change(current)));
    setDirty(true);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft !== null && draftOfRevision !== null) {
      save(draftOfRevision, commandsOf(draft), () => {
        toast.success(t('editor.saved'));
        onClose();
      });
    }
  };

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('editor.title')}</DialogTitle>
          <DialogDescription>{t('editor.description', { project })}</DialogDescription>
        </DialogHeader>
        {(changedElsewhere || latest !== null) && dirty && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <span className="flex-1">{t('editor.changed')}</span>
            <Button variant="outline" size="sm" onClick={loadLatest}>{t('editor.loadLatest')}</Button>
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
        {recorded === null && loadFailure === null && <Loading text={t('editor.loading')} />}
        {recorded !== null && draft === null && <p className="text-sm text-muted-foreground">{t('editor.notRecorded')}</p>}
        {draft !== null && (
          <form id="preview-commands" onSubmit={submit} className="flex min-w-0 flex-col gap-5">
            {draft.setup.length > 0 && (
              <section className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold">{t('editor.setup')}</h3>
                {draft.setup.map((step, index) => (
                  <CommandField
                    key={step.name}
                    id={`setup.${index}.command`}
                    label={step.name}
                    mono
                    value={step.command}
                    issue={issueOf(`setup.${index}.command`)}
                    onChange={command => edit(current => ({ ...current, setup: current.setup.map((entry, at) => (at === index ? { ...entry, command } : entry)) }))}
                  />
                ))}
              </section>
            )}
            <section className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold">{t('editor.services')}</h3>
              {draft.services.map((service, index) => {
                const change = (field: 'command' | 'prepareCommand' | 'buildCommand') => (value: string) =>
                  edit(current => ({ ...current, services: current.services.map((entry, at) => (at === index ? { ...entry, [field]: value } : entry)) }));
                return (
                  <fieldset key={service.name} className="flex min-w-0 flex-col gap-3 rounded-lg border p-3">
                    <legend className="px-1 font-mono text-sm">{service.name}</legend>
                    <CommandField id={`services.${index}.command`} label={t('editor.command')} value={service.command} issue={issueOf(`services.${index}.command`)} onChange={change('command')} />
                    <CommandField id={`services.${index}.prepareCommand`} label={t('editor.prepare')} value={service.prepareCommand} issue={issueOf(`services.${index}.prepareCommand`)} onChange={change('prepareCommand')} />
                    {service.web && <CommandField id={`services.${index}.buildCommand`} label={t('editor.build')} value={service.buildCommand} issue={issueOf(`services.${index}.buildCommand`)} onChange={change('buildCommand')} />}
                  </fieldset>
                );
              })}
            </section>
          </form>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('actions.cancel', { ns: 'common' })}</Button>
          {draft !== null && (
            <Button type="submit" form="preview-commands" disabled={saving || !dirty}>
              {saving ? t('actions.saving', { ns: 'common' }) : t('actions.save', { ns: 'common' })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CommandField({ id, label, mono = false, value, issue, onChange }: {
  readonly id: string;
  readonly label: string;
  /** The label is a name, as the agents recorded it. */
  readonly mono?: boolean;
  readonly value: string;
  readonly issue?: ProjectPreviewIssue;
  readonly onChange: (value: string) => void;
}) {
  const inputId = `preview-command-${id}`;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={inputId} className={mono ? 'font-mono' : undefined}>{label}</Label>
      <Textarea
        id={inputId}
        value={value}
        rows={2}
        spellCheck={false}
        aria-invalid={issue !== undefined}
        aria-describedby={issue === undefined ? undefined : `${inputId}-issue`}
        onChange={event => onChange(event.target.value)}
        className="min-h-10 w-full font-mono text-xs [overflow-wrap:anywhere]"
      />
      {issue !== undefined && <p id={`${inputId}-issue`} className="text-xs text-destructive">{serverText(issue.reason, issue)}</p>}
    </div>
  );
}
