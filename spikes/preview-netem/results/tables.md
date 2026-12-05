
### Cold load, gzip=0 (median of 3)

| profile | dev Chromium | dev WebKit | bundled Chromium | bundled WebKit | dev MB | bundled MB |
|---|---|---|---|---|---|---|
| none | 278 ms | 327 ms | 102 ms | 96 ms | 4.75 | 0.28 |
| wifi | 1.17 s | 1.18 s | 338 ms | 321 ms | 4.75 | 0.28 |
| 4g | 35.8 s | 34.2 s | 2.62 s | 2.69 s | 4.75 | 0.28 |
| poor4g | 103.4 s | 100.0 s | 7.73 s | 8.08 s | 4.75 | 0.28 |
| 3g | 119.4 s | 126.5 s | 5.31 s | 6.40 s | 4.75 | 0.28 |

### Cold load, gzip=1 (median of 3)

| profile | dev Chromium | dev WebKit | bundled Chromium | bundled WebKit | dev MB | bundled MB |
|---|---|---|---|---|---|---|
| none | 256 ms | 267 ms | 92 ms | 95 ms | 0.86 | 0.09 |
| wifi | 483 ms | 549 ms | 302 ms | 296 ms | 0.86 | 0.09 |
| 4g | 7.13 s | 7.50 s | 1.25 s | 1.33 s | 0.86 | 0.09 |
| poor4g | 19.5 s | 21.6 s | 2.89 s | 2.95 s | 0.86 | 0.09 |
| 3g | 20.0 s | 19.8 s | 3.48 s | 3.80 s | 0.86 | 0.09 |

### HMR latency (median of 5 edits)

| profile | Chromium | WebKit | Chromium gzip | WebKit gzip |
|---|---|---|---|---|
| none | 50 ms | 51 ms | 50 ms | 49 ms |
| wifi | 74 ms | 84 ms | 87 ms | 101 ms |
| 4g | 254 ms | 259 ms | 207 ms | 209 ms |
| poor4g | 560 ms | 532 ms | 447 ms | 436 ms |
| 3g | 1.12 s | 1.11 s | 797 ms | 492 ms |

### Ping on `arc` (ms): idle / during dev load median / p95 / max (Chromium, gzip 0 then gzip 1)

| profile | idle | dev load median | p95 | max | dev gzip: median | p95 | max | bundled: median | bundled gzip: median |
|---|---|---|---|---|---|---|---|---|---|
| none | 1 | 2 | 6 | 6 | 3 | 3 | 3 | 1 | 1 |
| wifi | 25 | 120 | 229 | 229 | 30 | 39 | 39 | 44 | 24 |
| 4g | 67 | 10982 | 21736 | 23236 | 420 | 2652 | 2934 | 762 | 201 |
| poor4g | 163 | 70151 | 87908 | 90105 | 2616 | 8255 | 9056 | 2668 | 315 |
| 3g | 306 | 66597 | 100796 | 104398 | 2039 | 8742 | 9535 | 838 | 306 |

### Gzip effect (Chromium+WebKit mean of medians)

| profile | dev | dev gzip | speedup | bundled | bundled gzip | speedup |
|---|---|---|---|---|---|---|
| none | 303 ms | 262 ms | 1.2x | 99 ms | 94 ms | 1.1x |
| wifi | 1.18 s | 516 ms | 2.3x | 330 ms | 299 ms | 1.1x |
| 4g | 35.0 s | 7.32 s | 4.8x | 2.66 s | 1.29 s | 2.1x |
| poor4g | 101.7 s | 20.6 s | 4.9x | 7.90 s | 2.92 s | 2.7x |
| 3g | 123.0 s | 19.9 s | 6.2x | 5.85 s | 3.64 s | 1.6x |

### Calibration (ping RTT root<->browser ns; curl of 2 MB through the same path)

- none: rtt min/avg/max/mdev = 0.042/0.085/0.113/0.023 ms; curl 2 MB: 0.020437s 102615452B/s
- wifi: rtt min/avg/max/mdev = 20.031/23.159/27.278/2.537 ms; curl 2 MB: 0.463154s 4527979B/s
- 4g: rtt min/avg/max/mdev = 52.095/69.404/85.336/11.348 ms; curl 2 MB: 1.345386s 1558773B/s
- poor4g: rtt min/avg/max/mdev = 110.883/150.158/181.034/23.139 ms; curl 2 MB: 5.866356s 357488B/s
- 3g: rtt min/avg/max/mdev = 300.040/305.026/312.593/4.296 ms, pipe 2; curl 2 MB: 16.683722s 125700B/s
