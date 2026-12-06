import { Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMatch, useSearchParams } from 'react-router';

import { IconButton } from '../icon-button.js';
import { RemoteAccessForm } from '../server-settings/remote-access-form.js';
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
  const { t } = useTranslation('access');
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
      <IconButton variant="ghost" label={t('shareDialog.title')} onClick={() => setOpen(true)}>
        <Smartphone />
      </IconButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('shareDialog.title')}</DialogTitle>
            <DialogDescription>{t('shareDialog.description')}</DialogDescription>
          </DialogHeader>
          <ShareDialogBody />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ShareDialogBody() {
  const { t } = useTranslation('access');
  const conversationId = useMatch({ path: '/c/:conversationId', end: false })?.params.conversationId;
  const [saves, setSaves] = useState(0);
  const [typed, setTyped] = useState<string | null>(null);
  const remoteLink = useRemoteLink(saves);

  if (remoteLink === undefined) {
    return <p role="status" className="text-sm text-muted-foreground">{t('shareDialog.loading')}</p>;
  }
  if (remoteLink === null) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-snug text-muted-foreground">{t('shareDialog.remoteOff')}</p>
        <RemoteAccessForm
          id="share-remote-access"
          typed={typed}
          onType={setTyped}
          onSettled={(saved) => {
            if (saved) {
              setTyped(null);
              setSaves(count => count + 1);
            }
          }}
        />
      </div>
    );
  }

  const link = conversationId ? remoteLinkForConversation(remoteLink, conversationId) : remoteLink;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <RemoteQrCode link={link} />
      <p className="max-h-16 overflow-y-auto text-xs break-all text-muted-foreground">{link}</p>
      <CopyLinkButton link={link} />
      <p className="text-[13px] leading-snug text-muted-foreground">{t('shareDialog.warning')}</p>
    </div>
  );
}
