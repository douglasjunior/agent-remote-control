/** The narrowest chat column, which the side panels of a conversation never squeeze below. */
export const CHAT_MIN_WIDTH = 360;
export const SQUAD_PANEL_WIDTH = 420;
const PREVIEW_MIN_WIDTH = 320;
const PREVIEW_MAX_WIDTH = 640;
const PREVIEW_VIEWPORT_SHARE = 0.38;

/** The CSS width of the preview panel, a share of the viewport between its limits. */
export const PREVIEW_PANEL_WIDTH = `clamp(${PREVIEW_MIN_WIDTH}px, ${PREVIEW_VIEWPORT_SHARE * 100}vw, ${PREVIEW_MAX_WIDTH}px)`;

/**
 * The narrowest viewport that holds `beside` px of other content (the docked list, the squad panel) next to the preview
 * panel, whose own width follows the viewport, and still leaves the chat its minimum.
 */
function viewportForPreview(beside: number): number {
  const needed = CHAT_MIN_WIDTH + beside;
  const atMinimum = needed + PREVIEW_MIN_WIDTH;
  if (PREVIEW_VIEWPORT_SHARE * atMinimum <= PREVIEW_MIN_WIDTH) {
    return atMinimum;
  }
  const atShare = Math.ceil(needed / (1 - PREVIEW_VIEWPORT_SHARE));
  return PREVIEW_VIEWPORT_SHARE * atShare <= PREVIEW_MAX_WIDTH ? atShare : needed + PREVIEW_MAX_WIDTH;
}

export type SidePanelQueries = {
  /** Media queries that match while the viewport is too narrow for the arrangement. */
  squadAlone: string;
  previewAlone: string;
  both: string;
};

/** `listWidth` is the width of the docked conversation list when it is open, else 0. */
export function sidePanelQueries(listWidth: number): SidePanelQueries {
  const tooNarrow = (viewport: number) => `(max-width: ${viewport - 1}px)`;
  return {
    squadAlone: tooNarrow(listWidth + CHAT_MIN_WIDTH + SQUAD_PANEL_WIDTH),
    previewAlone: tooNarrow(viewportForPreview(listWidth)),
    both: tooNarrow(viewportForPreview(listWidth + SQUAD_PANEL_WIDTH)),
  };
}
