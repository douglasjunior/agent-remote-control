// node scripts/tables.mjs results/results.json  -> markdown tables
import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const profs = Object.keys(r.data);
const s = (ms) => (ms == null ? '-' : ms >= 10000 ? (ms / 1000).toFixed(1) + ' s' : ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms');
const get = (p, bt, k) => r.data[p]?.[bt]?.load?.[k];
for (const gz of [0, 1]) {
  console.log(`\n### Cold load, gzip=${gz} (median of 3)\n`);
  console.log('| profile | dev Chromium | dev WebKit | bundled Chromium | bundled WebKit | dev MB | bundled MB |\n|---|---|---|---|---|---|---|');
  for (const p of profs) {
    const a = get(p, 'chromium', `dev gzip=${gz}`), b = get(p, 'webkit', `dev gzip=${gz}`), c = get(p, 'chromium', `bundled gzip=${gz}`), d = get(p, 'webkit', `bundled gzip=${gz}`);
    console.log(`| ${p} | ${s(a?.medianMs)} | ${s(b?.medianMs)} | ${s(c?.medianMs)} | ${s(d?.medianMs)} | ${a ? (a.kbDown / 1024).toFixed(2) : '-'} | ${c ? (c.kbDown / 1024).toFixed(2) : '-'} |`);
  }
}
console.log('\n### HMR latency (median of 5 edits)\n');
console.log('| profile | Chromium | WebKit | Chromium gzip | WebKit gzip |\n|---|---|---|---|---|');
for (const p of profs) {
  const h = (bt, g) => r.data[p]?.[bt]?.hmr?.[`gzip=${g}`];
  console.log(`| ${p} | ${s(h('chromium', 0)?.medianMs)} | ${s(h('webkit', 0)?.medianMs)} | ${s(h('chromium', 1)?.medianMs)} | ${s(h('webkit', 1)?.medianMs)} |`);
}
console.log('\n### Ping on `arc` (ms): idle / during dev load median / p95 / max (Chromium, gzip 0 then gzip 1)\n');
console.log('| profile | idle | dev load median | p95 | max | dev gzip: median | p95 | max | bundled: median | bundled gzip: median |\n|---|---|---|---|---|---|---|---|---|---|');
for (const p of profs) {
  const a = get(p, 'chromium', 'dev gzip=0'), b = get(p, 'chromium', 'dev gzip=1'), c = get(p, 'chromium', 'bundled gzip=0'), d = get(p, 'chromium', 'bundled gzip=1');
  console.log(`| ${p} | ${a?.pingIdle} | ${a?.pingLoadMedian} | ${a?.pingLoadP95} | ${a?.pingLoadMax} | ${b?.pingLoadMedian} | ${b?.pingLoadP95} | ${b?.pingLoadMax} | ${c?.pingLoadMedian} | ${d?.pingLoadMedian} |`);
}
console.log('\n### Gzip effect (Chromium+WebKit mean of medians)\n');
console.log('| profile | dev | dev gzip | speedup | bundled | bundled gzip | speedup |\n|---|---|---|---|---|---|---|');
for (const p of profs) {
  const m = (mode, g) => { const v = ['chromium', 'webkit'].map((bt) => get(p, bt, `${mode} gzip=${g}`)?.medianMs).filter((x) => x != null); return v.length ? v.reduce((x, y) => x + y) / v.length : null; };
  console.log(`| ${p} | ${s(m('dev', 0))} | ${s(m('dev', 1))} | ${(m('dev', 0) / m('dev', 1)).toFixed(1)}x | ${s(m('bundled', 0))} | ${s(m('bundled', 1))} | ${(m('bundled', 0) / m('bundled', 1)).toFixed(1)}x |`);
}
console.log('\n### Calibration (ping RTT root<->browser ns; curl of 2 MB through the same path)\n');
for (const p of profs) console.log(`- ${p}: ${r.data[p].calibration.ping}; curl 2 MB: ${r.data[p].calibration.curl2MB}`);
