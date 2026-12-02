
### Cold load, gzip=0 (median of 3)

| profile | dev Chromium | dev WebKit | bundled Chromium | bundled WebKit | dev MB | bundled MB |
|---|---|---|---|---|---|---|
| 4g-nojitter | 18.1 s | 16.5 s | 918 ms | 1.33 s | 4.75 | 0.28 |

### Cold load, gzip=1 (median of 3)

| profile | dev Chromium | dev WebKit | bundled Chromium | bundled WebKit | dev MB | bundled MB |
|---|---|---|---|---|---|---|
| 4g-nojitter | 3.74 s | 4.53 s | 773 ms | 737 ms | 0.86 | 0.09 |

### HMR latency (median of 5 edits)

| profile | Chromium | WebKit | Chromium gzip | WebKit gzip |
|---|---|---|---|---|
| 4g-nojitter | 259 ms | 265 ms | 196 ms | 194 ms |

### Ping on `arc` (ms): idle / during dev load median / p95 / max (Chromium, gzip 0 then gzip 1)

| profile | idle | dev load median | p95 | max | dev gzip: median | p95 | max | bundled: median | bundled gzip: median |
|---|---|---|---|---|---|---|---|---|---|
| 4g-nojitter | 64 | 3295 | 8155 | 8787 | 219 | 1034 | 1141 | 66 | 67 |

### Gzip effect (Chromium+WebKit mean of medians)

| profile | dev | dev gzip | speedup | bundled | bundled gzip | speedup |
|---|---|---|---|---|---|---|
| 4g-nojitter | 17.3 s | 4.14 s | 4.2x | 1.12 s | 755 ms | 1.5x |

### Calibration (ping RTT root<->browser ns; curl of 2 MB through the same path)

- 4g-nojitter: rtt min/avg/max/mdev = 65.699/79.923/149.186/24.703 ms; curl 2 MB: 3.596548s 583101B/s
