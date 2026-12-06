import { PREVIEW_PANEL_WIDTH, sidePanelQueries } from './side-panel-room.js';


describe('sidePanelQueries', () => {
  it('should need the chat minimum beside the squad panel, with the list open or closed', () => {
    expect(sidePanelQueries(0).squadAlone).toBe('(max-width: 779px)');
    expect(sidePanelQueries(288).squadAlone).toBe('(max-width: 1067px)');
  });

  it('should give the preview its minimum width on a narrow viewport', () => {
    expect(sidePanelQueries(0).previewAlone).toBe('(max-width: 679px)');
  });

  it('should follow the share of the viewport where the preview grows with it', () => {
    expect(sidePanelQueries(288).previewAlone).toBe('(max-width: 1045px)');
    expect(sidePanelQueries(0).both).toBe('(max-width: 1258px)');
  });

  it('should give the preview its maximum width on a wide viewport', () => {
    expect(sidePanelQueries(288).both).toBe('(max-width: 1707px)');
  });

  it('should size the preview panel between its limits', () => {
    expect(PREVIEW_PANEL_WIDTH).toBe('clamp(320px, 38vw, 640px)');
  });
});
