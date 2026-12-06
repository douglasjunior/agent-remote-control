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
          <ShareDialogContent />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ShareDialogContent() {
  const { t } = useTranslation('access');
  const conversationId = useMatch({ path: '/c/:conversationId', end: false })?.params.conversationId;
  const [saves, setSaves] = useState(0);
  const remoteLink = useRemoteLink(saves);

  const link = typeof remoteLink === 'string' && conversationId ? remoteLinkForConversation(remoteLink, conversationId) : remoteLink;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('shareDialog.title')}</DialogTitle>
        <DialogDescription>{link === null ? t('shareDialog.descriptionOff') : t('shareDialog.description')}</DialogDescription>
      </DialogHeader>
      {link === undefined && <p role="status" className="text-sm text-muted-foreground">{t('shareDialog.loading')}</p>}
      {link === null && <RemoteAccessForm id="share-remote-access" onSaved={() => setSaves(count => count + 1)} />}
      {typeof link === 'string' && (
        <div className="flex min-w-0 flex-col gap-3">
          <RemoteQrCode link={link} />
          <p className="max-h-16 overflow-y-auto text-xs break-all text-muted-foreground">{link}</p>
          <CopyLinkButton link={link} />
          <p className="text-[13px] leading-snug text-muted-foreground">{t('shareDialog.warning')}</p>
        </div>
      )}
    </>
  );
}
