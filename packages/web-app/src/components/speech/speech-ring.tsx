import { useTranslation } from 'react-i18next';

import { percentOf } from './speech-format.js';


const RADIUS = 15;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring around the microphone button that fills as speech recognition downloads; the button reopens the dialog with "Cancel". */
export function SpeechRing({ progress }: { readonly progress: number }) {
  const { t } = useTranslation('settings');
  return (
    <svg
      role="progressbar"
      aria-label={t('speech.installing')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentOf(progress)}
      viewBox="0 0 36 36"
      className="pointer-events-none absolute inset-0 size-full -rotate-90 text-primary"
    >
      <circle
        cx="18"
        cy="18"
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
      />
    </svg>
  );
}
