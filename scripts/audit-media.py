#!/usr/bin/env python3
"""Follow reachable HLS manifests and inspect a bounded media prefix, without claiming TV playback."""
import concurrent.futures, hashlib, json, re, subprocess, time
from collections import Counter
from pathlib import Path
from urllib.parse import urljoin
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location('audit_catalog',Path(__file__).with_name('audit-catalog.py'));base=module_from_spec(spec);spec.loader.exec_module(base)
BASE=base.BASE

def prefix(url,ua=''):
 key=hashlib.sha256((url+ua+'media').encode()).hexdigest();hdr=BASE/(key+'.headers')
 args=['curl','-g','-sS','-L','--max-redirs','5','--connect-timeout','4','--max-time','10','-A',ua or base.UA,'-D',str(hdr),url]
 with base.gate(url):
  p=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
  data=p.stdout.read(65536)
  capped=len(data)>=65536
  if capped:p.terminate()
  _,err=p.communicate()
 hs=hdr.read_text(errors='replace') if hdr.exists() else '';hdr.unlink(missing_ok=True)
 codes=re.findall(r'(?im)^HTTP/\S+ (\d+)',hs);code=int(codes[-1]) if codes else 0
 if code>=400:return {'status':'http_'+str(code),'bytes':len(data)}
 if p.returncode and not capped:return {'status':{6:'dns_failed',7:'connection_failed',28:'timeout',35:'tls_handshake_failed',60:'tls_certificate_failed'}.get(p.returncode,'network_error'),'error':err.decode(errors='replace')[:180],'bytes':len(data)}
 if not data:return {'status':'empty_media','bytes':0}
 # MPEG-TS may have a leading ID3 block or use 192-byte packets.
 ts=any(i+188<len(data) and data[i]==71 and data[i+188]==71 for i in range(min(1024,len(data)-188)))
 mp4=any(x in data[:256] for x in (b'ftyp',b'moof',b'styp'))
 out={'status':'media_received' if ts or mp4 else 'unrecognized_media','bytes':len(data),'container':'mpegts' if ts else 'fmp4' if mp4 else 'unknown'}
 if re.search(rb'(?i)<html|<!doctype html',data[:2000]):out['status']='html_instead_of_media'
 return out

def inspect(c):
 out={k:c.get(k) for k in ['name','catalogUrl','url','group','language']};out['stage']='media';out['chain']=[]
 ua=c.get('userAgent') or '';current=c;url=c['finalUrl']
 try:
  for _ in range(4):
   text=current.get('body','');out['chain'].append({'url':url,'status':current['status']})
   if current['status']!='hls_master':break
   lines=[l.strip() for l in text.splitlines()];variants=[lines[i+1] for i,l in enumerate(lines[:-1]) if l.startswith('#EXT-X-STREAM-INF:') and not lines[i+1].startswith('#')]
   if not variants:out['status']='master_without_variants';return out
   choice=next((x for x in variants if '480p/index.m3u8' in x),variants[0]) if 'telewebion' in url else next((x for x in variants if re.search(r'_4_\d+/index.m3u8',x)),variants[0]) if 'live.presstv.co.uk' in url else variants[0]
   url=urljoin(url,choice)
   if base.credentials(url):out['status']='credential_child_not_tested';return out
   current=base.probe(url,ua,use_range=False);url=current['finalUrl']
  if current['status']!='hls_media':out['status']='child_'+current['status'];return out
  text=current.get('body','');lines=[x.strip() for x in text.splitlines()];segs=[x for x in lines if x and not x.startswith('#')]
  if not segs:out['status']='no_media_segments';return out
  if current.get('drm'):out['status']='drm_requires_license';return out
  segment=urljoin(url,segs[-2] if len(segs)>1 else segs[0]);out['mediaUrl']=segment;out['ended']=current.get('ended',False)
  if base.credentials(segment):out['status']='credential_media_not_tested';return out
  out.update(prefix(segment,ua))
  key=re.search(r'#EXT-X-KEY:([^\n]+)',text)
  if key and 'METHOD=NONE' not in key[1] and out['bytes']:
   out['encryption']=key[1].split(',')[0]
   if out['status']=='unrecognized_media':out['status']='encrypted_media_received'
  return out
 except Exception as e:out['status']='audit_error';out['error']=str(e)[:150];return out

def main():
 import argparse
 p=argparse.ArgumentParser();p.add_argument('--input',default=str(BASE/'primary.jsonl'));p.add_argument('--output',default=str(BASE/'media.jsonl'));p.add_argument('--workers',type=int,default=20);args=p.parse_args()
 rows=[json.loads(l) for l in open(args.input)];rows=[c for c in rows if c['status'] in ['hls_master','hls_media']]
 output=Path(args.output);done={}
 if output.exists():
  for l in output.read_text().splitlines():
   c=json.loads(l);done[c.get('catalogUrl',c['url'])]=c
 todo=[c for c in rows if c.get('catalogUrl',c['url']) not in done]
 counts=Counter(c['status'] for c in done.values());print('Starting media checks',len(todo),'remaining of',len(rows),flush=True)
 with output.open('a') as f,concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
  for i,c in enumerate(pool.map(inspect,todo)):
   f.write(json.dumps(c)+'\n');f.flush();counts[c['status']]+=1
   if (i+1)%200==0 or i==len(todo)-1:print('Media checked',len(done)+i+1,'/',len(rows),json.dumps(dict(counts)),flush=True)
 print('Saved',output,flush=True)
if __name__=='__main__':main()
