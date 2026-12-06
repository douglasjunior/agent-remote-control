import type { SkillDetail as Skill } from '@agent-remote-control/protocol/skill';
import { ArrowLeft, Lock, MessageSquarePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { useConversations } from '../../conversations/conversations-context.js';
import { Markdown } from '../entries/markdown.js';
import { IconButton } from '../icon-button.js';
import { settingsState, skillsPath } from '../settings-hub/settings-paths.js';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../ui/alert-dialog.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';

import { changeSkillPrompt } from './skill-prompts.js';
import { SkillRoles } from './skill-roles.js';


function DeleteSkillButton({ name, onDelete }: { readonly name: string; readonly onDelete: () => void }) {
  const { t } = useTranslation('composer');
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton variant="ghost" label={t('actions.delete', { ns: 'common' })} onClick={() => setOpen(true)} className="shrink-0 text-muted-foreground hover:text-destructive">
        <Trash2 />
      </IconButton>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('skillDetail.deleteTitle', { name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('skillDetail.deleteDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('skillDetail.keepIt')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
            >
              {t('actions.delete', { ns: 'common' })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** A skill in full; a custom one can be changed by asking the CEO in a new conversation, or deleted. */
export function SkillDetail({ skill, onDelete }: { readonly skill: Skill; readonly onDelete: () => void }) {
  const { t } = useTranslation('composer');
  const { startConversation } = useConversations();
  const state = settingsState(useLocation());

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 sm:p-6">
      <Link to={skillsPath()} state={state} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground @3xl/hub:hidden">
        <ArrowLeft aria-hidden className="size-4" />
        {t('actions.back', { ns: 'common' })}
      </Link>
      <header className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <h4 className="font-mono text-lg font-semibold break-all">{skill.name}</h4>
            {skill.builtIn
              ? (
                <Badge variant="secondary">
                  <Lock aria-hidden />
                  {t('skillDetail.builtIn')}
                </Badge>
              )
              : <Badge variant="outline">{t('skillDetail.custom')}</Badge>}
          </div>
          {!skill.builtIn && <DeleteSkillButton name={skill.name} onDelete={onDelete} />}
        </div>
        <p className="text-sm text-muted-foreground">{skill.description}</p>
        <SkillRoles roles={skill.roles} detailed />
      </header>
      {skill.builtIn
        ? (
          <p className="rounded-xl border border-dashed px-4 py-3 text-[13px] text-muted-foreground">
            {t('skillDetail.builtInNote')}
          </p>
        )
        : (
          <div className="flex flex-col gap-3 rounded-xl border bg-muted/40 px-4 py-3 @lg:flex-row @lg:items-center @lg:justify-between">
            <p className="text-[13px] text-muted-foreground">{t('skillDetail.customNote')}</p>
            <Button size="sm" className="h-auto min-h-8 w-full shrink-0 py-1.5 whitespace-normal @lg:w-auto" onClick={() => startConversation(changeSkillPrompt(skill.name))}>
              <MessageSquarePlus />
              {t('skillDetail.askCeo')}
            </Button>
          </div>
        )}
      <div className="rounded-2xl border bg-card px-5 py-4">
        <Markdown text={skill.content} />
      </div>
    </article>
  );
}
