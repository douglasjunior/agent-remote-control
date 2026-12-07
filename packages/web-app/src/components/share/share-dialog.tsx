import { Smartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMatch, useSearchParams } from 'react-router';

import { IconButton } from '../icon-button.js';
import { RemoteAccessForm } from '../server-settings/remote-access-form.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog.js';

import { CopyLinkButton } from './copy-link-button.js';
import { remoteLinkForConversation } from './remote-link-for-conversation.js';
import { useRemoteLink } from './remote-link-provider.js';
import { RemoteQrCode } from './remote-qr-code.js';


/**
 * The top bar button that opens the current page on another device, such as a phone, through the remote link. The
 * dialog is open while the URL carries `share=1`, so the desktop app shows it by loading or navigating to `/?share=1`.
 */
export function ShareDialog() {
  const { t } = useTranslation('access');
  const [searchParams, setSearchParams] = useSearchParams();
  const open = searchParams.get('share') === '1';
  const setOpen = (next: boolean) => setSearchParams((current) => {
    const params = new URLSearchParams(current);
    if (next) {
      params.set('share', '1');
    } else {
      params.delete('share');
    }
    return params;
  }, { replace: true });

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
  const remoteLink = useRemoteLink();

  const link = typeof remoteLink === 'string' && conversationId ? remoteLinkForConversation(remoteLink, conversationId) : remoteLink;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('shareDialog.title')}</DialogTitle>
        <DialogDescription>{link === null ? t('shareDialog.descriptionOff') : t('shareDialog.description')}</DialogDescription>
      </DialogHeader>
      {link === undefined && <p role="status" className="text-sm text-muted-foreground">{t('shareDialog.loading')}</p>}
      {link === null && <RemoteAccessForm id="share-remote-access" />}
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
