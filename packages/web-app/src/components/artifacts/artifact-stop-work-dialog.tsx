import type { ArtifactStatus, ArtifactSummary } from '@agent-remote-control/protocol/artifact';
import { useTranslation } from 'react-i18next';

import { useArtifactLabels } from '../../artifacts/artifact-labels.js';
import { agentIdentity } from '../../lib/agent-identity.js';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../ui/alert-dialog.js';


/** Confirms a move that stops the agent holding the artifact; the CEO hears that the user stopped it. */
export function ArtifactStopWorkDialog({ artifact, status, onConfirm, onCancel }: {
  readonly artifact: ArtifactSummary;
  readonly status: ArtifactStatus;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation('board');
  const { statuses } = useArtifactLabels();
  const agent = artifact.assignee ? agentIdentity(artifact.assignee.role, artifact.assignee.roleName).label : t('stopWork.anAgent');
  return (
    <AlertDialog open onOpenChange={open => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('stopWork.title', { id: artifact.id, status: statuses[status] })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('stopWork.body', { agent })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('stopWork.keepWorking')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>{t('stopWork.moveAndStop')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
