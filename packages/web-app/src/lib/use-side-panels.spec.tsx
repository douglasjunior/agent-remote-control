import { act, renderHook } from '@testing-library/react';

import { resetWindowWidth, setWindowWidth } from '../test/window-width.js';

import { useSidePanels } from './use-side-panels.js';


function panelsAt(width: number) {
  setWindowWidth(width);
  return renderHook(() => useSidePanels(0)).result;
}

const stored = (key: string) => localStorage.getItem(`arc.${key}`);

describe('useSidePanels', () => {
  beforeEach(() => localStorage.clear());
  afterEach(resetWindowWidth);

  it('should start with the squad panel shown and the preview closed', () => {
    const panels = panelsAt(2000);

    expect(panels.current.preview.shown).toBe(false);
    expect(panels.current.squad.shown).toBe(true);
  });

  it('should close and open each panel, keeping the choice', () => {
    const panels = panelsAt(2000);

    act(() => panels.current.preview.toggle());
    act(() => panels.current.squad.toggle());

    expect(panels.current.preview.placement.mode).toBe('docked');
    expect(panels.current.squad.shown).toBe(false);
    expect(stored('previewPanelOpen')).toBe('true');
    expect(stored('squadPanelOpen')).toBe('false');

    act(() => panels.current.preview.toggle());
    act(() => panels.current.squad.toggle());

    expect(panels.current.preview.shown).toBe(false);
    expect(panels.current.squad.shown).toBe(true);
  });

  it('should hide the squad panel for the preview without room for both, and bring it back', () => {
    const panels = panelsAt(900);

    act(() => panels.current.preview.open());
    expect(panels.current.squad.shown).toBe(false);
    expect(stored('squadPanelOpen')).not.toBe('false');

    act(() => panels.current.preview.toggle());
    expect(panels.current.squad.shown).toBe(true);
  });

  it('should close the preview when the squad panel is opened without room for both', () => {
    const panels = panelsAt(900);
    act(() => panels.current.preview.open());

    act(() => panels.current.squad.toggle());

    expect(panels.current.squad.shown).toBe(true);
    expect(panels.current.preview.shown).toBe(false);
    expect(stored('previewPanelOpen')).toBe('false');
  });

  it('should not cover the chat until the person opens a panel, and then only with that one', () => {
    localStorage.setItem('arc.previewPanelOpen', 'true');
    const panels = panelsAt(600);
    expect(panels.current.preview.shown).toBe(false);
    expect(panels.current.squad.shown).toBe(false);

    act(() => panels.current.preview.toggle());
    expect(panels.current.preview.placement.mode).toBe('overlay');

    act(() => panels.current.squad.toggle());
    expect(panels.current.squad.placement.mode).toBe('overlay');
    expect(panels.current.preview.shown).toBe(false);

    act(() => panels.current.squad.toggle());
    expect(panels.current.squad.shown).toBe(false);
    expect(stored('squadPanelOpen')).toBe('false');
  });

  it('should forget the panel opened over the chat once it fits beside it', () => {
    const panels = panelsAt(600);
    act(() => panels.current.squad.open());

    setWindowWidth(2000);
    expect(panels.current.squad.placement.mode).toBe('docked');
    setWindowWidth(600);

    expect(panels.current.squad.shown).toBe(false);
  });

  it('should keep the width given to the preview until it goes back to the default one', () => {
    const panels = panelsAt(2000);
    act(() => panels.current.preview.open());

    act(() => panels.current.preview.resize(700));
    expect(panels.current.preview.placement.width).toBe(700);
    expect(stored('previewPanelWidth')).toBe('700');

    act(() => panels.current.preview.resize(null));
    expect(panels.current.preview.placement.width).toBe(640);
    expect(stored('previewPanelWidth')).toBeNull();
  });

  it('should take the width of the squad panel from the preview, and reset it alone', () => {
    const panels = panelsAt(2000);
    act(() => panels.current.preview.open());

    act(() => panels.current.squad.resize(500));

    expect(panels.current.squad.placement.width).toBe(500);
    expect(panels.current.preview.placement.width).toBe(560);
    expect(stored('previewPanelWidth')).toBe('560');

    act(() => panels.current.squad.resize(null));

    expect(panels.current.squad.placement.width).toBe(420);
    expect(panels.current.preview.placement.width).toBe(560);
    expect(stored('squadPanelWidth')).toBeNull();
  });

  it('should trade the width of the preview with the chat alone when the squad panel has less than it wants', () => {
    const panels = panelsAt(1152);
    act(() => panels.current.preview.open());
    expect(panels.current.preview.placement.width).toBe(438);
    expect(panels.current.squad.placement.width).toBe(354);

    act(() => panels.current.preview.resize(378));
    expect(panels.current.preview.placement.width).toBe(378);
    expect(panels.current.squad.placement.width).toBe(354);

    act(() => panels.current.preview.resize(438));
    expect(panels.current.preview.placement.width).toBe(438);
    expect(panels.current.squad.placement.width).toBe(354);
  });

  it('should resize only the squad panel while the preview is closed', () => {
    localStorage.setItem('arc.previewPanelWidth', '700');
    const panels = panelsAt(2000);

    act(() => panels.current.squad.resize(500));
    act(() => panels.current.squad.resize(null));
    act(() => panels.current.squad.resize(480));

    expect(panels.current.squad.placement.width).toBe(480);
    expect(stored('previewPanelWidth')).toBe('700');
  });
});
