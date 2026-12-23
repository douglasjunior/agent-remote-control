import type { ComponentProps } from 'react';

import { cn } from '../lib/utils.js';

import { Button } from './ui/button.js';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.js';


type IconButtonProps = Omit<ComponentProps<typeof Button>, 'aria-label' | 'className'> & {
  readonly className?: string;
  /** The accessible name and the tooltip text. */
  readonly label: string;
};

/** Grows the area a finger can press past the drawn button, up to the next button of a row, and leaves the layout as it is. */
const TOUCH_TARGET = 'relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-1.5';

/** A button whose content is only an icon: the label names it for screen readers and shows on hover and focus. */
export function IconButton({ label, className, children, ...props }: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button size="icon" aria-label={label} className={cn(TOUCH_TARGET, className)} {...props} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
