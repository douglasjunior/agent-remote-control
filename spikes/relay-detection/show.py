import json,sys
for lab in sys.argv[1:]:
  try: d=json.load(open(f'results/{lab}.browser.json'))
  except Exception as e: print(lab,'no result'); continue
  print(lab,{k:v for k,v in d.items() if k in('engine','policy','turn','connected','error','rttMs')})
  r=d.get('report')
  if isinstance(r,dict):
    print('  local',r['local']); print('  remote',r['remote']); print('  prod',r['production'],'guard',r['guarded'],'rtt',r.get('rtt'))
  print('  probes',d.get('probes'))
  try: h=json.load(open(f'results/{lab}.host.json')); print('  host pair',h['selectedPair'])
  except Exception: pass
