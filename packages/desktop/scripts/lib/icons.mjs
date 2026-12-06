/**
 * The SVG sources of every icon, derived from `branding/arc.svg`: a 512 px rounded square that fills its canvas, with the
 * arc and the dot drawn over it.
 */

const CANVAS = 1024;
const MAC_ICON_SIZE = 824;

/** The content of the outermost `<svg>` element. */
function innerOf(svg) {
  const match = /<svg\b[^>]*>([\s\S]*)<\/svg>\s*$/.exec(svg);
  if (!match) {
    throw new Error('The icon source is not an SVG document.');
  }
  return match[1];
}

/**
 * The macOS app icon grid: the rounded square at 824 px centered in 1024 px, since macOS applies no mask of its own.
 *
 * @param {string} source
 */
export function macIconSvg(source) {
  const offset = (CANVAS - MAC_ICON_SIZE) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}">`
    + `<svg x="${offset}" y="${offset}" width="${MAC_ICON_SIZE}" height="${MAC_ICON_SIZE}" viewBox="0 0 512 512">${innerOf(source)}</svg>`
    + '</svg>';
}

/**
 * The menu bar icon: the arc and the dot in black on transparent, without the square, so macOS tints it.
 *
 * @param {string} source
 */
export function templateIconSvg(source) {
  const shapes = innerOf(source)
    .replace(/<rect\b[^>]*\/>/g, '')
    .replace(/(stroke|fill)="#[0-9a-fA-F]{3,8}"/g, '$1="#000"');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${shapes}</svg>`;
}

const STORE_SCALES = [100, 125, 150, 200, 400];
const STORE_TARGET_SIZES = [16, 24, 32, 48, 256];

/**
 * A wide tile: the icon centered at the height of the tile, with a transparent background.
 *
 * @param {string} source
 */
export function wideTileSvg(source) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 300">'
    + `<svg x="170" y="30" width="240" height="240" viewBox="0 0 512 512">${innerOf(source)}</svg>`
    + '</svg>';
}

/**
 * The tiles of the Microsoft Store package, in `build/appx/` where electron-builder reads them: the base sizes at the
 * scales Windows picks from, and the app list icon at the sizes it asks for.
 *
 * @param {string} source
 * @returns {{ output: string, svg: string, size: number }[]}
 */
export function storeIconRenders(source) {
  const square = [
    ['StoreLogo', 50],
    ['Square44x44Logo', 44],
    ['Square150x150Logo', 150],
  ].flatMap(([name, base]) => STORE_SCALES.map(scale => ({
    output: `appx/${name}.scale-${scale}.png`,
    svg: source,
    size: Math.round(base * scale / 100),
  })));
  const wide = STORE_SCALES.map(scale => ({
    output: `appx/Wide310x150Logo.scale-${scale}.png`,
    svg: wideTileSvg(source),
    size: Math.round(310 * scale / 100),
  }));
  const appList = STORE_TARGET_SIZES.map(size => ({
    output: `appx/Square44x44Logo.targetsize-${size}.png`,
    svg: source,
    size,
  }));
  return [...square, ...wide, ...appList];
}

/**
 * Every PNG written to `build/`, with the SVG it comes from and its width in pixels.
 *
 * @param {string} source
 * @returns {{ output: string, svg: string, size: number }[]}
 */
export function iconRenders(source) {
  return [
    { output: 'icon-mac.png', svg: macIconSvg(source), size: CANVAS },
    { output: 'icon.png', svg: source, size: CANVAS },
    { output: 'trayTemplate.png', svg: templateIconSvg(source), size: 16 },
    { output: 'trayTemplate@2x.png', svg: templateIconSvg(source), size: 32 },
    { output: 'tray.png', svg: source, size: 32 },
    ...storeIconRenders(source),
  ];
}
