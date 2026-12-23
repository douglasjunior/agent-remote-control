import { afterEach, describe, expect, it, rs } from '@rstest/core';
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { openConversation } from '../test/render-app.js';
import { resetWindowWidth, setWindowWidth } from '../test/window-width.js';


const defaultMatchMedia = globalThis.matchMedia;

/** A window whose `min-width` and `max-width` queries agree with its `innerWidth`; the returned function resizes it. */
function resizableWindow(initialWidth: number) {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  rs.stubGlobal('matchMedia', (query: string) => {
    const limit = Number(/(\d+)px/.exec(query)?.[1]);
    return {
      get matches() { return query.includes('min-width') ? window.innerWidth >= limit : window.innerWidth <= limit; },
      addEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => { listeners.add(listener); },
      removeEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => { listeners.delete(listener); },
    };
  });
  const resizeTo = (width: number) => {
    setWindowWidth(width);
    act(() => listeners.forEach(listener => listener({ matches: false })));
  };
  resizeTo(initialWidth);
  return resizeTo;
}

const previewToggle = () => screen.getByRole('button', { name: /preview$/i });
const squadToggle = () => screen.getByRole('button', { name: /squad panel/i });
const preview = () => screen.queryByRole('complementary', { name: 'Preview' });
const squad = () => document.getElementById('squad-panel');
const previewDivider = () => screen.getByRole('separator', { name: 'Resize the preview' });
const squadDivider = () => screen.getByRole('separator', { name: 'Resize the squad panel' });
const widthOf = (divider: HTMLElement) => Number(divider.getAttribute('aria-valuenow'));

/** A wide window with the conversation list, the preview and the squad panel open, then resized to `width`. */
async function openEverythingThenResize(width: number) {
  const user = userEvent.setup();
  const resizeTo = resizableWindow(2000);
  openConversation();
  await user.click(screen.getByRole('button', { name: 'Show conversations' }));
  await user.click(previewToggle());
  expect(preview()).toBeVisible();
  expect(squad()).toBeVisible();
  resizeTo(width);
  return { user, resizeTo };
}

describe('ConversationView room for the side panels', () => {
  afterEach(() => {
    cleanup();
    rs.stubGlobal('matchMedia', defaultMatchMedia);
    resetWindowWidth();
  });

  it('should keep the chat usable and the panels visible while the window holds the chat minimum', async () => {
    await openEverythingThenResize(1800);

    expect(preview()).toBeVisible();
    expect(squad()).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeVisible();
  });

  it('should hide the squad panel at 1280 px with the list and the preview open, keeping the stored choice', async () => {
    await openEverythingThenResize(1280);

    expect(preview()).toBeVisible();
    expect(squad()).not.toBeVisible();
    expect(squadToggle()).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem('arc.squadPanelOpen')).not.toBe('false');
  });

  it('should bring the squad panel back when the window widens again', async () => {
    const { resizeTo } = await openEverythingThenResize(1280);

    resizeTo(1800);

    expect(squad()).toBeVisible();
  });

  it('should bring the squad panel back when the preview closes', async () => {
    const { user } = await openEverythingThenResize(1280);

    await user.click(previewToggle());

    expect(squad()).toBeVisible();
  });

  it('should close the preview when the person opens the squad panel without room for both', async () => {
    const { user } = await openEverythingThenResize(1280);

    await user.click(squadToggle());

    expect(squad()).toBeVisible();
    expect(preview()).not.toBeInTheDocument();
    expect(localStorage.getItem('arc.previewPanelOpen')).toBe('false');
  });

  it('should open and close each panel by its toggle when there is room for both', async () => {
    const { user } = await openEverythingThenResize(1800);

    await user.click(squadToggle());
    await user.click(previewToggle());

    expect(squad()).not.toBeVisible();
    expect(preview()).not.toBeInTheDocument();

    await user.click(squadToggle());
    await user.click(previewToggle());

    expect(squad()).toBeVisible();
    expect(preview()).toBeVisible();
  });

  it('should open each panel over the chat, one at a time, when not even one fits beside it', async () => {
    const { user, resizeTo } = await openEverythingThenResize(900);
    expect(preview()).not.toBeInTheDocument();
    expect(squad()).not.toBeVisible();
    expect(squadToggle()).toBeEnabled();
    expect(previewToggle()).toBeEnabled();

    await user.click(previewToggle());
    expect(preview()?.parentElement).toHaveClass('absolute');
    expect(squad()).not.toBeVisible();

    await user.click(squadToggle());
    expect(squad()).toHaveClass('absolute');
    expect(squad()).toBeVisible();
    expect(preview()).not.toBeInTheDocument();

    await user.click(squadToggle());
    expect(squad()).not.toBeVisible();

    resizeTo(2000);
    expect(squad()).not.toHaveClass('absolute');
  });

  it('should open the squad panel over the chat when its route is opened without room beside it', async () => {
    resizableWindow(900);
    const user = userEvent.setup();
    const { router } = openConversation();
    await user.click(screen.getByRole('button', { name: 'Show conversations' }));
    expect(squad()).not.toBeVisible();

    await act(() => router.navigate('/c/c1/squad'));

    expect(router.state.location.pathname).toBe('/c/c1');
    expect(squad()).toBeVisible();
    expect(squad()).toHaveClass('absolute');
  });

  it('should resize the preview from its divider', async () => {
    const { user } = await openEverythingThenResize(2000);
    const width = widthOf(previewDivider());

    previewDivider().focus();
    await user.keyboard('{ArrowRight}');

    expect(widthOf(previewDivider())).toBe(width - 16);
    expect(localStorage.getItem('arc.previewPanelWidth')).toBe(String(width - 16));
  });

  it('should move only the border between the preview and the squad panel from the squad divider', async () => {
    const { user } = await openEverythingThenResize(2000);
    const widths = { preview: widthOf(previewDivider()), squad: widthOf(squadDivider()) };

    squadDivider().focus();
    await user.keyboard('{ArrowLeft}');

    expect(widthOf(squadDivider())).toBe(widths.squad + 16);
    expect(widthOf(previewDivider())).toBe(widths.preview - 16);
    expect(squad()).toHaveStyle({ width: `${widths.squad + 16}px` });
  });
});
