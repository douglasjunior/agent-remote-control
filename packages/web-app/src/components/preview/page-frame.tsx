import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';


/**
 * The iframe of a preview, which loads the `address` it is mounted with: the page moves by itself afterwards, and a
 * changed `src` would load it again. A new `key` loads another address.
 */
export function PageFrame({ frame, address, label }: {
  readonly frame: RefObject<HTMLIFrameElement | null>;
  readonly address: string;
  readonly label: string;
}) {
  const { t } = useTranslation('preview');
  const [src] = useState(address);
  return (
    <iframe
      ref={frame}
      src={src}
      title={t('frame.previewOf', { label })}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      className="min-h-0 flex-1 bg-white"
    />
  );
}
