import { ARTIFACT_TYPES, REFINEMENT_KINDS, type ArtifactType, type RefinementKind } from '@agent-remote-control/protocol/artifact';
import { FolderGit2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useArtifactLabels } from '../../artifacts/artifact-labels.js';
import { dependencyCandidates, parentCandidates } from '../../artifacts/artifact-tree.js';
import { useBoard } from '../../artifacts/use-board.js';
import { IconButton } from '../icon-button.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { Switch } from '../ui/switch.js';
import { Textarea } from '../ui/textarea.js';

import { ChoiceSelect } from './choice-select.js';
import { ProjectsSelect } from './projects-select.js';


const NONE = '';

const DEFAULT_REFINEMENTS: Readonly<Record<RefinementKind, boolean>> = { business: true, design: false, technical: true };

function RefinementSwitch({ id, checked, onChange, title, description }: {
  readonly id: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly title: string;
  readonly description: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border bg-muted/30 px-3 py-2.5">
      <Label htmlFor={id} className="flex-col items-start gap-1">
        <span>{title}</span>
        <span className="text-xs font-normal text-muted-foreground">{description}</span>
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5" />
    </div>
  );
}

/**
 * The project of a task: the only one of its feature when that feature links a single project, otherwise a required
 * pick among the feature's projects, or among all of them for a standalone task.
 */
function TaskProject({ featureProjects, projects, value, onChange }: {
  readonly featureProjects: readonly string[] | undefined;
  readonly projects: readonly string[];
  readonly value: string;
  readonly onChange: (project: string) => void;
}) {
  const { t } = useTranslation('board');
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{t('createDialog.project')}</span>
      {featureProjects?.length === 1
        ? (
          <>
            <span className="flex h-8 items-center gap-1.5 text-sm">
              <FolderGit2 aria-hidden className="size-3.5 text-muted-foreground" />
              {featureProjects[0]}
            </span>
            <span className="text-xs text-muted-foreground">{t('createDialog.featureProject')}</span>
          </>
        )
        : (
          <>
            <ChoiceSelect
              label={t('createDialog.project')}
              value={value}
              choices={[...(value === NONE ? [{ value: NONE, label: t('createDialog.chooseProject') }] : []), ...(featureProjects ?? projects).map(project => ({ value: project, label: project }))]}
              onChange={onChange}
              className="w-full"
            />
            {featureProjects && <span className="text-xs text-muted-foreground">{t('createDialog.oneOfFeatureProjects')}</span>}
          </>
        )}
    </div>
  );
}

/**
 * Creates a feature or a task on the board of a conversation. Every refinement off means a simple task the CEO
 * hands straight to the Developer.
 */
export function ArtifactCreateDialog({ conversationId, open, onOpenChange, defaultParentId }: {
  readonly conversationId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly defaultParentId?: string;
}) {
  const { t } = useTranslation('board');
  const { types } = useArtifactLabels();
  const { board, projects, createArtifact } = useBoard(conversationId);
  const artifacts = Object.values(board.byId);
  const [type, setType] = useState<ArtifactType>('task');
  const [title, setTitle] = useState('');
  const [parentId, setParentId] = useState(defaultParentId ?? NONE);
  const [chosenProject, setChosenProject] = useState(NONE);
  const [chosenProjects, setChosenProjects] = useState<readonly string[]>([]);
  const [dependsOn, setDependsOn] = useState<readonly string[]>([]);
  const [overview, setOverview] = useState('');
  const [refinements, setRefinements] = useState(DEFAULT_REFINEMENTS);
  const [saving, setSaving] = useState(false);

  const refinementTexts: Readonly<Record<RefinementKind, { readonly title: string; readonly description: string }>> = {
    business: { title: t('createDialog.refinements.businessTitle'), description: t('createDialog.refinements.businessDescription') },
    design: { title: t('createDialog.refinements.designTitle'), description: t('createDialog.refinements.designDescription') },
    technical: { title: t('createDialog.refinements.technicalTitle'), description: t('createDialog.refinements.technicalDescription') },
  };
  const parents = parentCandidates(type, artifacts);
  const effectiveParent = parents.some(parent => parent.id === parentId) ? parentId : NONE;
  const parentProjects = effectiveParent ? board.byId[effectiveParent].projectNames : undefined;
  const projectName = parentProjects?.length === 1 ? parentProjects[0] : chosenProject;
  const dependencyChoices = dependencyCandidates(type, effectiveParent || null, artifacts).filter(sibling => !dependsOn.includes(sibling.id));

  /** Dependencies join siblings only, so changing the type or feature drops the ones outside the new level. */
  const changeLevel = (nextType: ArtifactType, nextParentId: string) => {
    const siblings = dependencyCandidates(nextType, nextType === 'task' ? nextParentId || null : null, artifacts).map(sibling => sibling.id);
    setType(nextType);
    setParentId(nextParentId);
    if (nextParentId !== parentId) {
      setChosenProject(NONE);
    }
    setDependsOn(dependsOn.filter(id => siblings.includes(id)));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const result = await createArtifact({
      type,
      title: title.trim(),
      ...(effectiveParent ? { parentId: effectiveParent } : {}),
      ...(type === 'feature' ? { projectNames: [...chosenProjects] } : { projectName }),
      dependsOn: [...dependsOn],
      ...(overview.trim() && { sections: { overview: overview.trim() } }),
      refinements,
    });
    setSaving(false);
    if (result.ok) {
      toast.success(t('createDialog.created', { id: result.id }));
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{type === 'feature' ? t('createDialog.newFeature') : t('createDialog.newTask')}</DialogTitle>
          <DialogDescription>{t('createDialog.description')}</DialogDescription>
        </DialogHeader>
        <form id="artifact-create" onSubmit={event => void submit(event)} className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{t('createDialog.type')}</span>
              <ChoiceSelect
                label={t('createDialog.type')}
                value={type}
                choices={ARTIFACT_TYPES.map(value => ({ value, label: types[value] }))}
                onChange={value => changeLevel(value as ArtifactType, parentId)}
                className="w-full"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="artifact-title">{t('createDialog.titleLabel')}</Label>
              <Input id="artifact-title" value={title} onChange={event => setTitle(event.target.value)} placeholder={t('createDialog.titlePlaceholder')} autoFocus />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {type === 'task' && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">{t('createDialog.feature')}</span>
                <ChoiceSelect
                  label={t('createDialog.feature')}
                  value={effectiveParent}
                  choices={[{ value: NONE, label: t('createDialog.standaloneTask') }, ...parents.map(parent => ({ value: parent.id, label: `${parent.id} · ${parent.title}` }))]}
                  onChange={id => changeLevel(type, id)}
                  className="w-full"
                />
              </div>
            )}
            {type === 'feature' && (
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-sm font-medium">{t('createDialog.projects')}</span>
                <ProjectsSelect label={t('createDialog.projects')} value={chosenProjects} choices={projects} onChange={setChosenProjects} />
              </div>
            )}
            {type === 'task' && <TaskProject featureProjects={parentProjects} projects={projects} value={projectName} onChange={setChosenProject} />}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('createDialog.dependsOn')}</span>
            {dependsOn.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {dependsOn.map(id => (
                  <li key={id} className="inline-flex items-center gap-1 rounded-md bg-muted py-0.5 pr-0.5 pl-2 text-xs">
                    <span className="font-mono">{id}</span>
                    <span className="max-w-40 truncate text-muted-foreground">{board.byId[id]?.title}</span>
                    <IconButton type="button" variant="ghost" size="icon-xs" label={t('createDialog.removeDependency', { id })} onClick={() => setDependsOn(dependsOn.filter(other => other !== id))}>
                      <X />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            <ChoiceSelect
              label={t('createDialog.addDependency')}
              value={NONE}
              choices={[{ value: NONE, label: t('createDialog.addDependencyChoice') }, ...dependencyChoices.map(sibling => ({ value: sibling.id, label: `${sibling.id} · ${sibling.title}` }))]}
              onChange={id => id && setDependsOn([...dependsOn, id])}
              className="w-full"
              disabled={dependencyChoices.length === 0}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="artifact-overview">{t('createDialog.overview')}</Label>
            <Textarea
              id="artifact-overview"
              value={overview}
              onChange={event => setOverview(event.target.value)}
              placeholder={t('createDialog.overviewPlaceholder')}
              className="max-h-64 min-h-24"
            />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium">{t('createDialog.refinement')}</legend>
            {REFINEMENT_KINDS.map(kind => (
              <RefinementSwitch
                key={kind}
                id={`artifact-${kind}-refinement`}
                checked={refinements[kind]}
                onChange={checked => setRefinements({ ...refinements, [kind]: checked })}
                title={refinementTexts[kind].title}
                description={refinementTexts[kind].description}
              />
            ))}
            {REFINEMENT_KINDS.every(kind => !refinements[kind]) && (
              <p className="text-xs text-muted-foreground">{t('createDialog.simpleItem')}</p>
            )}
          </fieldset>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('actions.cancel', { ns: 'common' })}</Button>
          <Button type="submit" form="artifact-create" disabled={saving || title.trim() === '' || (type === 'feature' ? chosenProjects.length === 0 : projectName === NONE)}>{t('createDialog.create')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
