import { useTranslation } from 'react-i18next';

import { Button } from '../ui/button.js';


const SUGGESTIONS = ['shoppingList', 'landingPage', 'capabilities'] as const;

/** Suggests first messages for the CEO; choosing one hands its text over without sending it. */
export function StartStep({ onChoose }: { readonly onChoose: (text: string) => void }) {
  const { t } = useTranslation('access');

  return (
    <ul className="flex flex-col gap-2">
      {SUGGESTIONS.map((key) => {
        const text = t(`firstRun.start.suggestions.${key}`);
        return (
          <li key={key}>
            <Button type="button" variant="outline" className="h-auto w-full justify-start whitespace-normal py-2 text-left" onClick={() => onChoose(text)}>
              {text}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
