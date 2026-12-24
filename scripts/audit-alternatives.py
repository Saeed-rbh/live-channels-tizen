#!/usr/bin/env python3
"""Check saved backup feeds for failing channels; does not modify the app."""
import concurrent.futures,json,re
from collections import Counter
from pathlib import Path
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location('audit_media',Path(__file__).with_name('audit-media.py'));media=module_from_spec(spec);spec.loader.exec_module(media);base=media.base
BASE=base.BASE

def main():
 import argparse
 p=argparse.ArgumentParser();p.add_argument('--output',default=str(BASE/'alternatives.jsonl'));args=p.parse_args()
 catalog={c['url']:c for c in json.load(open(BASE/'catalog-snapshot.json'))};primary=[json.loads(l) for l in open(BASE/('primary-effective.jsonl' if (BASE/'primary-effective.jsonl').exists() else 'primary.jsonl'))];later={}
 if (BASE/'media.jsonl').exists():later={c.get('catalogUrl',c['url']):c for c in map(json.loads,open(BASE/'media.jsonl'))}
 okay={'hls_master','hls_media','transport_stream','mp4_media','dash_manifest','media_headers_only'};mediaokay={'media_received','encrypted_media_received'}
 rows=[]
 for c in primary:
  url=c.get('catalogUrl',c['url']);failed=c['status'] not in okay or (url in later and later[url]['status'] not in mediaokay)
  if not failed:continue
  original=catalog[url];candidates=original.get('alternativeUrls',[])[:3]
  # Public advertising template placeholders can make an otherwise public manifest invalid.
  if c['status']=='http_400' and re.search(r'\[(?:US_PRIVACY|GDPR|CONSENT|REF|DEVICE)|%7B(?:PSID|TARGETOPT|APP_)',url,re.I):candidates=[url.split('?')[0]]+candidates
  if candidates:rows.append((original,candidates))
 output=Path(args.output);done=set()
 if output.exists():done={json.loads(l)['catalogUrl'] for l in output.read_text().splitlines()}
 rows=[r for r in rows if r[0]['url'] not in done]
 def check(row):
  original,urls=row;out={'name':original['name'],'catalogUrl':original['url'],'checks':[],'status':'no_working_backup_found'}
  for u in dict.fromkeys(urls):
   candidate=dict(original,url=u);q=base.run(candidate)
   result={'url':u,'status':q['status']}
   if q['status'] in ['hls_master','hls_media']:
    q['catalogUrl']=u;d=media.inspect(q);result['media']=d['status']
    if d['status'] in mediaokay:out['status']='backup_media_available';out['workingUrl']=u
   elif q['status'] in ['transport_stream','mp4_media']:out['status']='backup_media_available';out['workingUrl']=u
   elif q['status']=='dash_manifest':result['note']='DASH reachable; player check required'
   out['checks'].append(result)
   if out['status']=='backup_media_available':break
  return out
 print('Checking backup feeds for',len(rows),'additional failing channels',flush=True);counts=Counter()
 with output.open('a') as f,concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
  for i,c in enumerate(pool.map(check,rows)):
   f.write(json.dumps(c)+'\n');f.flush();counts[c['status']]+=1
   if (i+1)%50==0 or i==len(rows)-1:print('Backups checked',i+1,dict(counts),flush=True)
if __name__=='__main__':main()
