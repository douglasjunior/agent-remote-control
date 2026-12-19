import type { CodedFields } from '@agent-remote-control/protocol/message-text';

import { serverText } from '../../i18n/server-message.js';
import { Button } from '../ui/button.js';

import type { DocumentState, RecordedDocument } from './recorded-document-editor.js';


type CodedIssue = { readonly path: readonly (string | number)[]; readonly reason: string } & CodedFields;

/**
 * What the editor of a recorded document says above its form: newer content offered over the edits, why a save failed,
 * the rules broken that name no field (`loose`), and why loading failed. The texts come from the dialog's own words.
 */
export function DocumentNotices<Recorded extends RecordedDocument, Draft>({ state, loose, texts, onLoadLatest }: {
  readonly state: DocumentState<Recorded, Draft, CodedIssue>;
  readonly loose: readonly CodedIssue[];
  readonly texts: { readonly changed: string; readonly loadLatest: string; readonly issues: string };
  readonly onLoadLatest: () => void;
}) {
  const { latest, problem, loadFailure } = state;
  return (
    <>
      {latest !== null && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <span className="flex-1">{texts.changed}</span>
          <Button variant="outline" size="sm" onClick={onLoadLatest}>{texts.loadLatest}</Button>
        </div>
      )}
      {problem?.kind === 'failed' && <p role="alert" className="text-sm text-destructive">{problem.message}</p>}
      {loose.length > 0 && (
        <div role="alert" className="flex flex-col gap-1 text-sm text-destructive">
          <p className="font-medium">{texts.issues}</p>
          <ul className="list-disc pl-5">{loose.map(issue => <li key={`${issue.path.join('.')}:${issue.reason}`}>{serverText(issue.reason, issue)}</li>)}</ul>
        </div>
      )}
      {loadFailure !== null && <p role="alert" className="text-sm text-destructive">{loadFailure}</p>}
    </>
  );
}
