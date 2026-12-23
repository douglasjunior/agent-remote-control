import { listPlacement, sidePanelLayout } from './side-panel-room.js';


type Input = Parameters<typeof sidePanelLayout>[0];

const layout = (input: Partial<Input> & { windowWidth: number }) => sidePanelLayout({
  listWidth: 0,
  open: { preview: true, squad: true },
  overlay: null,
  stored: { preview: null, squad: null },
  ...input,
});

describe('listPlacement', () => {
  it('should give the list its default width until the person chooses one', () => {
    expect(listPlacement(1440, null)).toEqual({ width: 288, min: 220, max: 420 });
  });

  it.each([[300, 300], [100, 220], [900, 420]])('should keep a chosen width of %i px within the limits', (stored, width) => {
    expect(listPlacement(1440, stored).width).toBe(width);
  });

  it('should leave the chat its minimum on a narrow window, down to the narrowest list', () => {
    expect(listPlacement(700, 420)).toMatchObject({ width: 340, max: 340 });
    expect(listPlacement(500, null)).toEqual({ width: 220, min: 220, max: 220 });
  });
});

describe('sidePanelLayout', () => {
  it('should dock both panels at their default widths on a wide window', () => {
    const { preview, squad, oneFits, bothFit } = layout({ windowWidth: 2000 });

    expect(preview).toMatchObject({ mode: 'docked', width: 640, min: 320 });
    expect(squad).toMatchObject({ mode: 'docked', width: 420, min: 320 });
    expect({ oneFits, bothFit }).toEqual({ oneFits: true, bothFit: true });
  });

  it('should give the preview a share of the window below its default maximum', () => {
    expect(layout({ windowWidth: 1440 }).preview.width).toBe(547);
  });

  it('should let each divider of two docked panels move only the border between its neighbours', () => {
    const { preview, squad } = layout({ windowWidth: 2000 });

    expect(preview.max).toBe(2000 - 360 - squad.width);
    expect(squad.max).toBe(preview.width + squad.width - 320);
  });

  it('should let a panel alone take all the room beside the chat', () => {
    expect(layout({ windowWidth: 2000, open: { preview: true, squad: false } }).preview).toMatchObject({ mode: 'docked', max: 1640 });
    const squadAlone = layout({ windowWidth: 2000, open: { preview: false, squad: true } });
    expect(squadAlone.squad).toMatchObject({ mode: 'docked', width: 420, max: 1640 });
    expect(squadAlone.preview.mode).toBe('closed');
  });

  it('should shrink both panels to their minimum before one gives way', () => {
    const { preview, squad } = layout({ windowWidth: 1000 });

    expect(preview).toMatchObject({ mode: 'docked', width: 320 });
    expect(squad).toMatchObject({ mode: 'docked', width: 320 });
  });

  it('should keep the squad panel closed while both do not fit beside the chat', () => {
    const { preview, squad, bothFit } = layout({ windowWidth: 999 });

    expect(bothFit).toBe(false);
    expect(preview.mode).toBe('docked');
    expect(squad).toMatchObject({ mode: 'closed', width: 420, max: 639 });
  });

  it('should take the list off the room of the panels', () => {
    expect(layout({ windowWidth: 1287, listWidth: 288 }).squad.mode).toBe('closed');
    expect(layout({ windowWidth: 1288, listWidth: 288 }).squad.mode).toBe('docked');
  });

  it('should keep the stored widths within what fits', () => {
    const { preview, squad } = layout({ windowWidth: 1440, stored: { preview: 5000, squad: 100 } });

    expect(preview.width).toBe(760);
    expect(squad.width).toBe(320);
  });

  it('should dock down to the last window that holds one panel beside the chat', () => {
    expect(layout({ windowWidth: 680 }).oneFits).toBe(true);
    expect(layout({ windowWidth: 679 }).oneFits).toBe(false);
  });

  it('should not cover the chat for a panel only stored as open', () => {
    const { preview, squad } = layout({ windowWidth: 600 });

    expect(preview.mode).toBe('closed');
    expect(squad.mode).toBe('closed');
  });

  it.each([['preview', 'squad'], ['squad', 'preview']] as const)('should open only the %s over the chat, leaving some of it uncovered', (panel, other) => {
    const placed = layout({ windowWidth: 600, overlay: panel, stored: { preview: 900, squad: 900 } });

    expect(placed[panel]).toEqual({ mode: 'overlay', width: 552, min: 320, max: 552 });
    expect(placed[other].mode).toBe('closed');
  });

  it('should keep the narrowest panel over a window smaller than it', () => {
    expect(layout({ windowWidth: 360, overlay: 'squad' }).squad).toEqual({ mode: 'overlay', width: 320, min: 320, max: 320 });
  });

  it('should ignore the overlay once a panel fits beside the chat', () => {
    const { preview, squad } = layout({ windowWidth: 700, open: { preview: false, squad: false }, overlay: 'preview' });

    expect(preview.mode).toBe('closed');
    expect(squad.mode).toBe('closed');
  });
});
