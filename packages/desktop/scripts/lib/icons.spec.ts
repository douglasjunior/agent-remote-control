import { iconRenders, macIconSvg, storeIconRenders, templateIconSvg, wideTileSvg } from './icons.mjs';


const SOURCE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#090b0c"/>
  <path d="M256 406" fill="none" stroke="#34c6ba" stroke-width="56"/>
  <circle cx="362" cy="362" r="40" fill="#F7B83D"/>
</svg>
`;

describe('macIconSvg', () => {
  it('should center the source at 824 px in a 1024 px canvas', () => {
    const svg = macIconSvg(SOURCE);

    expect(svg).toContain('viewBox="0 0 1024 1024"');
    expect(svg).toContain('x="100" y="100" width="824" height="824" viewBox="0 0 512 512"');
    expect(svg).toContain('<circle cx="362"');
  });

  it('should refuse a source that is not an SVG', () => {
    expect(() => macIconSvg('<html></html>')).toThrow('not an SVG');
  });
});

describe('templateIconSvg', () => {
  it('should keep the arc and the dot in black and drop the square', () => {
    const svg = templateIconSvg(SOURCE);

    expect(svg).not.toContain('<rect');
    expect(svg).not.toMatch(/#(090b0c|34c6ba|F7B83D)/i);
    expect(svg).toContain('stroke="#000"');
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('fill="#000"');
  });
});

describe('iconRenders', () => {
  it('should list the files electron-builder and the tray read', () => {
    const renders = iconRenders(SOURCE);

    expect(renders.slice(0, 5).map(({ output, size }) => [output, size])).toEqual([
      ['icon-mac.png', 1024],
      ['icon.png', 1024],
      ['trayTemplate.png', 16],
      ['trayTemplate@2x.png', 32],
      ['tray.png', 32],
    ]);
    expect(renders.slice(5)).toEqual(storeIconRenders(SOURCE));
    expect(renders[1].svg).toBe(SOURCE);
  });
});

describe('wideTileSvg', () => {
  it('should center the icon in a 310 x 150 tile', () => {
    const svg = wideTileSvg(SOURCE);

    expect(svg).toContain('viewBox="0 0 620 300"');
    expect(svg).toContain('x="170" y="30" width="240" height="240"');
    expect(svg).toContain('<circle cx="362"');
  });
});

describe('storeIconRenders', () => {
  const renders = storeIconRenders(SOURCE);
  const sizeOf = (output: string) => renders.find(render => render.output === output)?.size;

  it('should write every tile of the Store package at each scale', () => {
    expect(sizeOf('appx/StoreLogo.scale-100.png')).toBe(50);
    expect(sizeOf('appx/Square44x44Logo.scale-200.png')).toBe(88);
    expect(sizeOf('appx/Square150x150Logo.scale-125.png')).toBe(188);
    expect(sizeOf('appx/Wide310x150Logo.scale-400.png')).toBe(1240);
    expect(renders).toHaveLength(5 * 4 + 5);
  });

  it('should write the app list icon at the sizes Windows asks for', () => {
    expect(sizeOf('appx/Square44x44Logo.targetsize-16.png')).toBe(16);
    expect(sizeOf('appx/Square44x44Logo.targetsize-256.png')).toBe(256);
  });

  it('should draw the wide tile from the wide canvas and the others from the source', () => {
    expect(renders.find(render => render.output.startsWith('appx/Wide'))?.svg).toBe(wideTileSvg(SOURCE));
    expect(renders.find(render => render.output.startsWith('appx/Square150'))?.svg).toBe(SOURCE);
  });
});
