import type { OfferedPreview } from '@agent-remote-control/protocol/preview';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { typedPath } from '../../preview/preview-address.js';
import { IconButton } from '../icon-button.js';
import { Input } from '../ui/input.js';

import { PreviewMenu } from './preview-menu.js';
import { ServiceSelect, TargetSelect } from './preview-parts.js';
import type { PreviewPage } from './use-preview-page.js';
import type { TargetChoice } from './use-target-choices.js';


/**
 * The bar above a preview, the same for every transport: what it shows, the page's address with its controls while the
 * preview runs, and the menu, whose last items are `menuItems`. A narrow panel gives the address a row of its own, so
 * the names in the selects stay readable. `marksLive` marks the `previews` that have no build in their select.
 */
export function PreviewBar({ choices, choice, onSelect, previews, service, marksLive = false, onSelectService, page, running, menuItems }: {
  readonly choices: readonly TargetChoice[];
  readonly choice: TargetChoice | null;
  readonly onSelect: (value: string) => void;
  readonly previews: readonly OfferedPreview[];
  readonly service: string | null;
  readonly marksLive?: boolean;
  readonly onSelectService: (service: string) => void;
  readonly page: PreviewPage;
  readonly running: boolean;
  readonly menuItems?: ReactNode;
}) {
  const { t } = useTranslation('preview');
  const configured = previews.length > 0;
  return (
    <div className="@container border-b">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <h2 className="sr-only">{t('panel.title')}</h2>
        <div className="flex min-w-0 flex-1 items-center gap-2 @2xl:flex-none">
          <TargetSelect choices={choices} choice={choice} onChange={onSelect} />
          <ServiceSelect previews={previews} service={service} marksLive={marksLive} onChange={onSelectService} />
        </div>
        {running && (
          <div className="order-last flex w-full min-w-0 items-center gap-1 @2xl:order-none @2xl:w-auto @2xl:flex-1">
            <IconButton variant="ghost" label={t('bar.back')} disabled={!page.canGoBack} onClick={page.back}><ArrowLeft /></IconButton>
            <IconButton variant="ghost" label={t('bar.reload')} onClick={page.reload}><RotateCw /></IconButton>
            <AddressField path={page.path} onGo={page.goTo} />
          </div>
        )}
        {choice !== null && (configured || Boolean(menuItems)) && (
          <div className="ml-auto shrink-0">
            <PreviewMenu key={choice.target.project} project={choice.target.project} configured={configured}>{menuItems}</PreviewMenu>
          </div>
        )}
      </div>
    </div>
  );
}

/** The address of the page, which follows the page until the person edits it; Enter loads what was typed and Escape drops it. */
function AddressField({ path, onGo }: { readonly path: string; readonly onGo: (path: string) => void }) {
  const { t } = useTranslation('preview');
  const [typed, setTyped] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTyped(null);
    onGo(typedPath(typed ?? path));
  };
  return (
    <form onSubmit={submit} className="min-w-0 flex-1">
      <Input
        aria-label={t('bar.address')}
        value={typed ?? path}
        title={path}
        inputMode="url"
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        onFocus={event => event.target.select()}
        onChange={event => setTyped(event.target.value)}
        onBlur={() => setTyped(null)}
        onKeyDown={event => event.key === 'Escape' && setTyped(null)}
        className="w-full font-mono text-ellipsis md:text-xs pointer-coarse:text-base"
      />
    </form>
  );
}
