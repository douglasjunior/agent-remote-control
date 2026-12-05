import type { ArtifactSummary } from '@agent-remote-control/protocol/artifact';
import { FolderGit2, GitPullRequest, Hourglass, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { pendingDependencies } from '../../artifacts/artifact-tree.js';
import { cn } from '../../lib/utils.js';


const CHIP = 'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] leading-none text-muted-foreground';

/** The first project and, for more, "+N" with every name in the tooltip; `titlePrefix` says what the names are. */
export function ProjectChip({ projectNames, titlePrefix }: {
  readonly projectNames: readonly string[];
  readonly titlePrefix?: string;
}) {
  const { t } = useTranslation('board');
  const prefix = titlePrefix ?? (projectNames.length > 1 ? t('indicators.projects') : t('indicators.project'));
  const label = t('indicators.projectsLabel', { prefix, names: projectNames.join(', ') });
  return (
    <span className={cn(CHIP, 'bg-muted/70')} title={label} aria-label={label}>
      <FolderGit2 aria-hidden className="size-3" />
      <span className="max-w-32 truncate">{projectNames[0]}</span>
      {projectNames.length > 1 && <span className="font-mono text-[11px] tabular-nums">{`+${projectNames.length - 1}`}</span>}
    </span>
  );
}

/** Shown only while some dependency is not done: the artifact should wait for it. */
export function WaitingChip({ artifact, byId }: {
  readonly artifact: ArtifactSummary;
  readonly byId: Readonly<Record<string, ArtifactSummary>>;
}) {
  const { t } = useTranslation('board');
  const waiting = pendingDependencies(artifact, byId);
  if (waiting.length === 0) {
    return null;
  }
  const label = t('indicators.waitingOn', { names: waiting.join(', ') });
  return (
    <span className={cn(CHIP, 'bg-attention/12 text-foreground')} title={label} aria-label={label}>
      <Hourglass aria-hidden className="size-3 text-attention" />
      {waiting.length}
    </span>
  );
}

export function PullRequestChip({ artifact }: { readonly artifact: ArtifactSummary }) {
  const { t } = useTranslation('board');
  const count = artifact.pullRequests.length;
  if (count === 0) {
    return null;
  }
  const label = t('indicators.pullRequests', { count });
  return (
    <span className={cn(CHIP, 'bg-muted/70')} title={label} aria-label={label}>
      <GitPullRequest aria-hidden className="size-3" />
      {count}
    </span>
  );
}

export function DirectChangeChip({ artifact }: { readonly artifact: ArtifactSummary }) {
  const { t } = useTranslation('board');
  if (artifact.flow !== 'direct') {
    return null;
  }
  return (
    <span className={cn(CHIP, 'bg-muted/70 text-foreground')}>
      <Zap aria-hidden className="size-3" />
      {t('indicators.directChange')}
    </span>
  );
}
