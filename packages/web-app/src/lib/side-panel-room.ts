/** The narrowest chat column, which a docked panel never squeezes below. */
export const CHAT_MIN_WIDTH = 360;
/** The narrowest preview or squad panel. */
const PANEL_MIN_WIDTH = 320;
const SQUAD_DEFAULT_WIDTH = 420;
const PREVIEW_DEFAULT_MAX_WIDTH = 640;
const PREVIEW_VIEWPORT_SHARE = 0.38;
/** What a panel over the chat leaves uncovered, so the person sees that the chat is still there. */
const OVERLAY_MARGIN = 48;
const LIST_MIN_WIDTH = 220;
const LIST_DEFAULT_WIDTH = 288;
const LIST_MAX_WIDTH = 420;

export type SidePanel = 'preview' | 'squad';

/** The width of a panel and the limits it can be resized within, in px. */
export type PanelWidth = { readonly width: number; readonly min: number; readonly max: number };

/** Where a side panel is: beside the chat, over it, or closed. */
export type SidePanelPlacement = PanelWidth & { readonly mode: 'docked' | 'overlay' | 'closed' };

export type SidePanelLayout = {
  readonly preview: SidePanelPlacement;
  readonly squad: SidePanelPlacement;
  /** Whether a panel fits beside the chat; without room for one, a panel opens over the chat. */
  readonly oneFits: boolean;
  readonly bothFit: boolean;
};

function panelWidth(wanted: number, min: number, max: number): PanelWidth {
  return { width: Math.round(Math.min(Math.max(wanted, min), max)), min, max };
}

/** The docked conversation list, `stored` being the width the person gave it. */
export function listPlacement(windowWidth: number, stored: number | null): PanelWidth {
  return panelWidth(stored ?? LIST_DEFAULT_WIDTH, LIST_MIN_WIDTH, Math.max(LIST_MIN_WIDTH, Math.min(LIST_MAX_WIDTH, windowWidth - CHAT_MIN_WIDTH)));
}

/**
 * Places the preview and the squad panel beside the chat in what the window leaves next to the conversation list. The
 * panels shrink to their minimum before one gives way, and the preview wins the room: the squad panel stays closed
 * while both do not fit. `open` is what the person keeps open, and `overlay` the panel opened over the chat, which
 * counts only while not even one fits beside it.
 */
export function sidePanelLayout({ windowWidth, listWidth, open, overlay, stored }: {
  readonly windowWidth: number;
  readonly listWidth: number;
  readonly open: Readonly<Record<SidePanel, boolean>>;
  readonly overlay: SidePanel | null;
  readonly stored: Readonly<Record<SidePanel, number | null>>;
}): SidePanelLayout {
  const room = windowWidth - listWidth;
  const besideChat = room - CHAT_MIN_WIDTH;
  const oneFits = besideChat >= PANEL_MIN_WIDTH;
  const bothFit = besideChat >= 2 * PANEL_MIN_WIDTH;
  const wanted = {
    preview: stored.preview ?? Math.min(PREVIEW_VIEWPORT_SHARE * windowWidth, PREVIEW_DEFAULT_MAX_WIDTH),
    squad: stored.squad ?? SQUAD_DEFAULT_WIDTH,
  };
  if (!oneFits) {
    const place = (panel: SidePanel): SidePanelPlacement => ({
      mode: overlay === panel ? 'overlay' : 'closed',
      ...panelWidth(wanted[panel], PANEL_MIN_WIDTH, Math.max(PANEL_MIN_WIDTH, room - OVERLAY_MARGIN)),
    });
    return { preview: place('preview'), squad: place('squad'), oneFits, bothFit };
  }
  const squadDocked = open.squad && (!open.preview || bothFit);
  const preview = panelWidth(wanted.preview, PANEL_MIN_WIDTH, besideChat - (squadDocked ? PANEL_MIN_WIDTH : 0));
  const squad = panelWidth(wanted.squad, PANEL_MIN_WIDTH, besideChat - (open.preview && bothFit ? preview.width : 0));
  if (open.preview && squadDocked) {
    // Each divider moves only the border between its two neighbours: the chat and the preview, the preview and the squad.
    return {
      preview: { mode: 'docked', ...preview, max: besideChat - squad.width },
      squad: { mode: 'docked', ...squad, max: preview.width + squad.width - PANEL_MIN_WIDTH },
      oneFits,
      bothFit,
    };
  }
  return {
    preview: { mode: open.preview ? 'docked' : 'closed', ...preview },
    squad: { mode: squadDocked ? 'docked' : 'closed', ...squad },
    oneFits,
    bothFit,
  };
}
