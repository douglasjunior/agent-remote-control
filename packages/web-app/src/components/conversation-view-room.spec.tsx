import { afterEach, describe, expect, it, rs } from '@rstest/core';
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { openConversation } from '../test/render-app.js';


const defaultMatchMedia = globalThis.matchMedia;

/** Answers `min-width` and `max-width` queries for a window that `resizeTo` changes. */
function resizableWindow(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Set<(event: { matches: boolean }) => void>();
  rs.stubGlobal('matchMedia', (query: string) => {
    const limit = Number(/(\d+)px/.exec(query)?.[1]);
    return {
      get matches() { return query.includes('min-width') ? width >= limit : width <= limit; },
      addEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => { listeners.add(listener); },
      removeEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => { listeners.delete(listener); },
    };
  });
  return (next: number) => {
    width = next;
    act(() => listeners.forEach(listener => listener({ matches: false })));
  };
}

const previewToggle = () => screen.getByRole('button', { name: /preview$/i });
const squadToggle = () => screen.getByRole('button', { name: /squad panel/i });
const preview = () => screen.queryByRole('complementary', { name: 'Preview' });
const squad = () => document.getElementById('squad-panel');

/** A wide window with the conversation list, the preview and the squad panel open, then narrowed to `width`. */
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
    rs.stubGlobal('matchMedia', defaultMatchMedia);
    cleanup();
  });

  it('should keep the chat usable and the panels visible while the window holds the chat minimum', async () => {
    await openEverythingThenResize(1800);

    expect(preview()).toBeVisible();
    expect(squad()).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeVisible();
  });

  it('should fold the squad panel away at 1280 px with the list and the preview open, keeping the stored choice', async () => {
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

  it('should fold both panels away and disable their toggles when neither fits beside the list and the chat', async () => {
    await openEverythingThenResize(1024);

    expect(preview()).not.toBeInTheDocument();
    expect(squad()).not.toBeVisible();
    expect(squadToggle()).toBeDisabled();
    expect(previewToggle()).toBeDisabled();
  });

  it('should close the preview when the person opens the squad panel without room for both', async () => {
    const { user } = await openEverythingThenResize(1280);
    await user.click(previewToggle());
    await user.click(previewToggle());
    await user.click(squadToggle());

    expect(squad()).toBeVisible();
    expect(preview()).not.toBeInTheDocument();
    expect(localStorage.getItem('arc.previewPanelOpen')).toBe('false');
  });

  it('should close the squad panel when the person opens the preview without room for both', async () => {
    const { user } = await openEverythingThenResize(1280);
    await user.click(previewToggle());
    await user.click(squadToggle());
    await user.click(previewToggle());

    expect(preview()).toBeVisible();
    expect(squad()).not.toBeVisible();
    expect(localStorage.getItem('arc.squadPanelOpen')).toBe('false');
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
});
