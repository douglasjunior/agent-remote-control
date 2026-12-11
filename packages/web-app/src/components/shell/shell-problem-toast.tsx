import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';
import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useConnection } from '../../connection/connection-context.js';


const TOAST_ID = 'shell-problem';

/**
 * Says, as a toast that stays until the person closes it, that the host runs the commands of the projects and agents
 * without the functions and aliases of the user's shell, and why. A closed notice comes back only for another problem.
 */
export function ShellProblemToast() {
  const { t } = useTranslation('common');
  const { connection } = useConnection();
  const closed = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = connection.onEvent((event) => {
      if (event.type !== 'shell.status') {
        return;
      }
      const { problem } = event;
      if (problem === null) {
        toast.dismiss(TOAST_ID);
        return;
      }
      const key = JSON.stringify(problem);
      if (key === closed.current) {
        return;
      }
      toast.warning(t('shellNotice.title', { shell: problem.shell }), {
        id: TOAST_ID,
        duration: Infinity,
        closeButton: true,
        description: describe(t, problem),
        onDismiss: () => {
          closed.current = key;
        },
      });
    });
    return () => {
      unsubscribe();
      toast.dismiss(TOAST_ID);
    };
  }, [connection, t]);

  return null;
}

function describe(t: TFunction<'common'>, problem: UserShellProblem): string {
  switch (problem.reason) {
    case 'unsupported':
      return t('shellNotice.unsupported', { shell: problem.shell });
    case 'failed':
      return t('shellNotice.failed', { shell: problem.shell });
    case 'timedOut':
      return t('shellNotice.timedOut', { shell: problem.shell, seconds: problem.seconds });
  }
}
