| case | engine | connected | local | remote | production | guard | guard+probe | probe 256K / 1M (ms) | RTT ms | host sees |
|---|---|---|---|---|---|---|---|---|---|---|
| c1-ch | chromium | yes | relay/udp/addr/relay:udp | srflx/udp/addr | turn | turn | turn | 1007 / 4203 | 0.6 | srflx -> relay |
| c1-we | webkit | yes | relay/udp/addr | srflx/udp/addr | turn | turn | turn | 564 / 4123 | 1 | srflx -> relay |
| c1h-ch | chromium | NO (page.evaluate: Error: connect timeout
  ) | | | | | | | | |
| c1h-we | webkit | NO (page.evaluate: Error: connect timeout) | | | | | | | | |
| c2-ch | chromium | yes | host/udp/EMPTY | host/udp/addr | webrtc | webrtc | webrtc | 8 / 36 | 0.3 | host -> prflx |
| c2-we | webkit | yes | host/udp/EMPTY | host/udp/EMPTY | webrtc | webrtc | webrtc | 8 / 34 | 1 | host -> prflx |
| c3-ch | chromium | yes | relay/udp/addr/relay:udp | srflx/udp/addr | turn | turn | turn | 1057 / 4004 | 1 | srflx -> relay |
| c3-we | webkit | NO (page.evaluate: Error: connect timeout) | | | | | | | | |
| c4-ch | chromium | yes | prflx/udp/EMPTY | relay/udp/addr | turn | turn | turn | 793 / 4001 | 0.8 | relay -> prflx |
| c4-we | webkit | NO (page.evaluate: Error: connect timeout) | | | | | | | | |
| c4b-ch | chromium | yes | relay/udp/addr/relay:udp | relay/udp/addr | turn | turn | turn | 842 / 4256 | 1.1 | srflx -> relay |
| c4b-we | webkit | NO (page.evaluate: Error: connect timeout) | | | | | | | | |
| c5-ch | chromium | yes | relay/udp/addr/relay:tcp | srflx/udp/addr | turn | turn | turn | 794 / 4068 | 1 | srflx -> relay |
| c5-we | webkit | NO (page.evaluate: Error: connect timeout) | | | | | | | | |
