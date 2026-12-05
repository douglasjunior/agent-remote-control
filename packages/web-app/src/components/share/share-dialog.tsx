import { Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useMatch, useSearchParams } from 'react-router';

import { IconButton } from '../icon-button.js';
import { settingsPath, settingsState } from '../settings-hub/settings-paths.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog.js';

import { CopyLinkButton } from './copy-link-button.js';
import { remoteLinkForConversation } from './remote-link-for-conversation.js';
import { RemoteQrCode } from './remote-qr-code.js';
import { useRemoteLink } from './use-remote-link.js';


/**
 * The top bar button that opens the current page on another device, such as a phone, through the remote link. The
 * `share=1` query opens the dialog and is removed, so the desktop app can show it by loading `/?share=1`.
 */
export function ShareDialog() {
  const [open, setOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const shareRequested = searchParams.get('share') === '1';

  if (shareRequested && !open) {
    setOpen(true);
  }
  useEffect(() => {
    if (!shareRequested) {
      return;
    }
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('share');
      return next;
    }, { replace: true });
  }, [shareRequested, setSearchParams]);

  return (
    <>
      <IconButton variant="ghost" label="Open on another device" onClick={() => setOpen(true)}>
        <Smartphone />
      </IconButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open on another device</DialogTitle>
            <DialogDescription>Scan the code with the camera of your phone to continue there.</DialogDescription>
          </DialogHeader>
          <ShareDialogBody onNavigate={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ShareDialogBody({ onNavigate }: { readonly onNavigate: () => void }) {
  const location = useLocation();
  const conversationId = useMatch({ path: '/c/:conversationId', end: false })?.params.conversationId;
  const remoteLink = useRemoteLink();

  if (remoteLink === undefined) {
    return <p role="status" className="text-sm text-muted-foreground">Loading the link…</p>;
  }
  if (remoteLink === null) {
    return (
      <p className="text-sm leading-snug text-muted-foreground">
        Remote access is off. Turn it on and set the address of a signaling server (REMOTE_URL) in
        {' '}
        <Link to={settingsPath('advanced')} state={settingsState(location)} onClick={onNavigate} className="font-medium text-foreground underline underline-offset-2">
          Settings, Advanced
        </Link>
        {' '}
        to get a code here.
      </p>
    );
  }

  const link = conversationId ? remoteLinkForConversation(remoteLink, conversationId) : remoteLink;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <RemoteQrCode link={link} />
      <p className="max-h-16 overflow-y-auto text-xs break-all text-muted-foreground">{link}</p>
      <CopyLinkButton link={link} />
      <p className="text-[13px] leading-snug text-muted-foreground">Anyone who scans this code can control your agents, so show it only to yourself.</p>
    </div>
  );
}
