import { useCallback, useState } from 'react';

import { type SidePanel, sidePanelLayout, type SidePanelPlacement } from './side-panel-room.js';
import { useStoredFlag } from './use-stored-flag.js';
import { useStoredWidth } from './use-stored-width.js';
import { useWindowWidth } from './use-window-width.js';


export type SidePanelControls = {
  readonly placement: SidePanelPlacement;
  readonly shown: boolean;
  readonly open: () => void;
  readonly toggle: () => void;
  /** Sets the width the person gave the panel; `null` goes back to the default one. */
  readonly resize: (width: number | null) => void;
};

/**
 * The preview and the squad panel of a wide window, whose open state and widths are kept in `localStorage`. The preview
 * wins the room both share (`sidePanelLayout`), so opening the squad panel without room for both closes the preview,
 * and one hidden by the preview comes back when the preview closes. A panel opened over the chat, for lack of room
 * beside it, stays so only for this visit: the stored choice alone never covers the chat. With both
 * shown, resizing one keeps the border it does not touch: the preview trades width with the chat, and the squad panel
 * with the preview.
 */
export function useSidePanels(listWidth: number): Readonly<Record<SidePanel, SidePanelControls>> {
  const [previewOpen, setPreviewOpen] = useStoredFlag('arc.previewPanelOpen', false);
  const [squadOpen, setSquadOpen] = useStoredFlag('arc.squadPanelOpen', true);
  const [previewWidth, setPreviewWidth] = useStoredWidth('arc.previewPanelWidth');
  const [squadWidth, setSquadWidth] = useStoredWidth('arc.squadPanelWidth');
  const [overlay, setOverlay] = useState<SidePanel | null>(null);
  const { preview, squad, oneFits, bothFit } = sidePanelLayout({
    windowWidth: useWindowWidth(),
    listWidth,
    open: { preview: previewOpen, squad: squadOpen },
    overlay,
    stored: { preview: previewWidth, squad: squadWidth },
  });
  if (oneFits && overlay !== null) {
    setOverlay(null);
  }

  const openPreview = useCallback(() => {
    setPreviewOpen(true);
    setOverlay('preview');
  }, [setPreviewOpen]);
  const openSquad = useCallback(() => {
    setSquadOpen(true);
    setOverlay('squad');
    if (!bothFit) {
      setPreviewOpen(false);
    }
  }, [setSquadOpen, setPreviewOpen, bothFit]);
  const close = (setOpen: (open: boolean) => void) => {
    setOpen(false);
    setOverlay(null);
  };
  const previewShown = preview.mode !== 'closed';
  const squadShown = squad.mode !== 'closed';
  const resizePreview = (width: number | null) => {
    setPreviewWidth(width);
    if (width !== null && squadShown) {
      setSquadWidth(squad.width);
    }
  };
  const resizeSquad = (width: number | null) => {
    setSquadWidth(width);
    if (width !== null && previewShown) {
      setPreviewWidth(preview.width + squad.width - width);
    }
  };
  return {
    preview: { placement: preview, shown: previewShown, open: openPreview, toggle: () => previewShown ? close(setPreviewOpen) : openPreview(), resize: resizePreview },
    squad: { placement: squad, shown: squadShown, open: openSquad, toggle: () => squadShown ? close(setSquadOpen) : openSquad(), resize: resizeSquad },
  };
}
