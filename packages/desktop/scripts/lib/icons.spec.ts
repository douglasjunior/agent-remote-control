import { iconRenders, macIconSvg, templateIconSvg } from './icons.mjs';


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

    expect(renders.map(({ output, size }) => [output, size])).toEqual([
      ['icon-mac.png', 1024],
      ['icon.png', 1024],
      ['trayTemplate.png', 16],
      ['trayTemplate@2x.png', 32],
      ['tray.png', 32],
    ]);
    expect(renders[1].svg).toBe(SOURCE);
  });
});
