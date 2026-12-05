import { useTranslation } from 'react-i18next';

import { Card, CardDescription, CardHeader, CardTitle } from '../components/ui/card.js';


/** The hosted web app opened without the remote link of a host, so it knows no host to reach. */
export function RemoteLinkMissingPage() {
  const { t } = useTranslation('access');
  return (
    <div className="flex h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t('remoteLinkMissing.title')}</CardTitle>
          <CardDescription>
            {t('remoteLinkMissing.description')}
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
