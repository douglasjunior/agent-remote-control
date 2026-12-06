import { MAX_PROJECT_NAME_LENGTH, PROJECT_TEMPLATE_IDS, type ProjectTemplateId } from '@agent-remote-control/protocol/project';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';


/** Creates a project folder in the workspace from a template, and waits for the server to finish installing it. */
export function NewProjectDialog({ open, onOpenChange }: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('preview');
  const templateLabels: Readonly<Record<ProjectTemplateId, string>> = { 'web-app': t('newProject.templates.webApp.label') };
  const templateDescriptions: Readonly<Record<ProjectTemplateId, string>> = { 'web-app': t('newProject.templates.webApp.description') };
  const { connection, status } = useConnection();
  const [template, setTemplate] = useState<ProjectTemplateId>(PROJECT_TEMPLATE_IDS[0]);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<string | null>(null);

  useEffect(() => connection.onEvent((event) => {
    if (event.type !== 'project.result' || event.requestId !== pending.current) {
      return;
    }
    pending.current = null;
    setCreating(false);
    if (!event.ok) {
      setError(serverText(event.error, event));
      return;
    }
    if (event.setupError === undefined) {
      toast.success(t('newProject.ready', { project: event.project }));
    } else {
      toast.warning(t('newProject.setupFailed', { project: event.project }), { description: event.setupError });
    }
    setName('');
    onOpenChange(false);
  }), [connection, onOpenChange, t]);

  useEffect(() => {
    if (status !== 'open' && pending.current !== null) {
      pending.current = null;
      setCreating(false);
    }
  }, [status]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const requestId = randomId();
    pending.current = requestId;
    setCreating(true);
    setError(null);
    connection.send({ type: 'project.create', requestId, template, name: name.trim() });
  };

  return (
    <Dialog open={open} onOpenChange={next => !creating && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('newProject.title')}</DialogTitle>
          <DialogDescription>{t('newProject.description')}</DialogDescription>
        </DialogHeader>
        <form id="new-project" onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span id="new-project-template" className="text-sm font-medium">{t('newProject.template')}</span>
            <div role="radiogroup" aria-labelledby="new-project-template" className="grid gap-2">
              {PROJECT_TEMPLATE_IDS.map(id => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={template === id}
                  disabled={creating}
                  onClick={() => setTemplate(id)}
                  className="flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:border-primary aria-checked:bg-muted/50"
                >
                  <span className="font-medium">{templateLabels[id]}</span>
                  <span className="text-xs text-muted-foreground">{templateDescriptions[id]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-project-name">{t('newProject.name')}</Label>
            <Input
              id="new-project-name"
              value={name}
              maxLength={MAX_PROJECT_NAME_LENGTH}
              onChange={event => setName(event.target.value)}
              placeholder={t('newProject.namePlaceholder')}
              disabled={creating}
              aria-invalid={error !== null}
              autoFocus
            />
            {error !== null && <p role="alert" className="text-xs text-destructive">{error}</p>}
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={creating} onClick={() => onOpenChange(false)}>{t('actions.cancel', { ns: 'common' })}</Button>
          <Button type="submit" form="new-project" disabled={creating || status !== 'open' || name.trim() === ''}>
            {creating ? t('newProject.creating') : t('newProject.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
