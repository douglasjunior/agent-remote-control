import json, glob, os
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'results')
THRESH_KB, THRESH_MS = 256, 300   # probe: 256 KiB takes longer than this -> relayed (production limit is 256 KiB/s)
def fmt(c): return '-' if not c else f"{c['candidateType']}/{c['protocol']}/{'addr' if c['address'] else 'EMPTY'}" + (f"/relay:{c['relayProtocol']}" if c.get('relayProtocol') else '')
def probe_class(d):
    p = d['probes'][0]
    if p['ms'] is None: return 'turn'
    return 'turn' if p['ms'] > THRESH_MS else 'webrtc'
print('| case | engine | connected | local | remote | production | guard | guard+probe | probe 256K / 1M (ms) | RTT ms | host sees |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
for f in sorted(glob.glob(D + '/c*.browser.json')):
    lab = os.path.basename(f).split('.')[0]
    try: d = json.load(open(f))
    except Exception: print(f'| {lab} | no result |'); continue
    r = d.get('report') if isinstance(d.get('report'), dict) else None
    if not d.get('connected') or not r:
        print(f"| {lab} | {d['engine']} | NO ({d.get('error','')[:40]}) | | | | | | | | |"); continue
    guard = r['guarded']; final = guard if guard != 'unknown' else probe_class(d)
    pr = ' / '.join('timeout' if p['ms'] is None else str(round(p['ms'])) for p in d['probes'])
    try:
        h = json.load(open(f.replace('.browser.', '.host.'))); hp = h['selectedPair']; hs = f"{hp['local']['type']} -> {hp['remote']['type']}"
    except Exception: hs = '?'
    print(f"| {lab} | {d['engine']} | yes | {fmt(r['local'])} | {fmt(r['remote'])} | {r['production']} | {guard} | {final} | {pr} | {round(d['rttMs'],1)} | {hs} |")
