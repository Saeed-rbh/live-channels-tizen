#!/usr/bin/env python3
"""Read-only, resumable catalogue audit. Never equates HTTP success with TV playback."""
import argparse, concurrent.futures, datetime, hashlib, json, re, subprocess, threading, time, uuid, zlib
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

BASE=Path('.cache/audit');BASE.mkdir(parents=True,exist_ok=True)
UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/85.0.4183.121 Safari/537.36'
lock=threading.Lock(); gates={}
def gate(url):
 host=urlsplit(url).netloc
 with lock:return gates.setdefault(host,threading.Semaphore(3))
def credentials(url):
 p=urlsplit(url)
 return bool(p.username or p.password or re.search(r'[?&](?:username|password)=',url,re.I) or re.search(r'/live/[^/]+/[^/]+/\d+(?:[./?]|$)',p.path))
def effective(c):
 u=c['url'];p=urlsplit(u);legacy=re.match(r'IRIB(?: TV)?([1-5])(?:\b|$)',c['name'],re.I)
 if p.hostname=='lenz.splus.ir' and (legacy or '/3221226637/' in p.path):u='https://ncdn.telewebion.ir/tv'+(legacy[1] if legacy else '1')+'/live/playlist.m3u8';p=urlsplit(u)
 if re.search(r'(^|\.)telewebion\.(ir|com)$',p.hostname or ''):
  m=re.search(r'/(?:ek/)?([^/]+)/live/',p.path)
  if m:u='https://ncdn.telewebion.ir/'+('hdtest' if m[1]=='tamasha' else m[1])+'/live/playlist.m3u8'
 return u

def probe(url,ua='',timeout=10,use_range=True):
 key=hashlib.sha256((url+'|'+ua).encode()).hexdigest()+'-'+uuid.uuid4().hex[:10]
 hdr=BASE/(key+'.headers');body=BASE/(key+'.body')
 args=['curl','-g','-sS','-L','--max-redirs','5','--connect-timeout','4','--max-time',str(timeout),'--max-filesize','2097152','-A',ua or UA,'-D',str(hdr),'-o',str(body),'-w','%{http_code}\n%{url_effective}\n%{content_type}',url]
 if use_range:args[1:1]=['--range','0-131071']
 start=time.monotonic()
 with gate(url):r=subprocess.run(args,capture_output=True)
 parts=r.stdout.decode(errors='replace').split('\n');code=int(parts[0]) if parts and parts[0].isdigit() else 0
 b=body.read_bytes()[:2097152] if body.exists() else b'';hs=hdr.read_text(errors='replace') if hdr.exists() else ''
 try:hdr.unlink();body.unlink(missing_ok=True)
 except OSError:pass
 out={'url':url,'http':code,'curl':r.returncode,'finalUrl':parts[1] if len(parts)>1 else url,'contentType':parts[2] if len(parts)>2 else '', 'seconds':round(time.monotonic()-start,2),'bytes':len(b),'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'cors': re.findall(r'(?im)^access-control-allow-origin:\s*(.*?)\r?$',hs)[-1:]}
 if b.startswith(b'\x1f\x8b'):
  try:b=zlib.decompressobj(16+zlib.MAX_WBITS).decompress(b,2097152);out['gzipDecoded']=True
  except zlib.error:pass
 err=r.stderr.decode(errors='replace').strip();txt=b.decode(errors='replace').lstrip('\ufeff \r\n')
 if code>=400:out['status']='http_'+str(code)
 elif r.returncode and re.search(r'(?i)maximum.*file size|exceeded.*(?:file size|allowed file size)',err):out['status']='media_headers_only' if re.search('video/|octet-stream',out['contentType']) else 'manifest_too_large'
 elif r.returncode and r.returncode!=63:out['status']={6:'dns_failed',7:'connection_failed',28:'timeout',35:'tls_handshake_failed',60:'tls_certificate_failed',47:'redirect_loop',52:'empty_response',56:'connection_reset'}.get(r.returncode,'network_error')
 elif txt.startswith('#EXTM3U'):
  if '#EXT-X-STREAM-INF:' in txt:out['status']='hls_master';out['variants']=len(re.findall('#EXT-X-STREAM-INF:',txt))
  elif '#EXT-X-TARGETDURATION:' in txt or '#EXT-X-MEDIA-SEQUENCE:' in txt or '#EXT-X-MAP:' in txt:out['status']='hls_media';out['segments']=len([l for l in txt.splitlines() if l and not l.startswith('#')]);out['ended']='#EXT-X-ENDLIST' in txt
  else:out['status']='nested_m3u'
  out['encrypted']=bool(re.search(r'#EXT-X-KEY:(?!METHOD=NONE)',txt));out['drm']=bool(re.search(r'KEYFORMAT="(?:com.apple.streamingkeydelivery|urn:uuid:)',txt));out['body']=txt
 elif '<MPD' in txt or ':MPD' in txt:out['status']='dash_manifest';out['drm']=bool(re.search(r'ContentProtection[^>]+(?:edef8ba9|9a04f079|widevine|playready)',txt,re.I));out['body']=txt
 elif len(b)>376 and b[0]==71 and b[188]==71:out['status']='transport_stream'
 elif any(x in b[:128] for x in (b'ftyp',b'moof',b'styp')):out['status']='mp4_media'
 elif re.search(r'(?i)<!doctype html|<html|<head',txt[:3000]):out['status']='html_page'
 elif not b and r.returncode==63 and re.search('video/|octet-stream',out['contentType']):out['status']='media_headers_only'
 elif not b:out['status']='empty_body'
 else:out['status']='unknown_content';out['preview']=txt[:100]
 if err:out['error']=err[:220]
 return out

def run(c):
 url=effective(c);p=urlsplit(url);out={k:c.get(k) for k in ['name','url','group','language','tvgId','userAgent']};out['effectiveUrl']=url;out['alternativeCount']=len(c.get('alternativeUrls',[]))
 if credentials(url):out['status']='credential_url_not_tested'
 elif re.search(r'(^|\.)(youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com|dai\.ly)$',p.hostname or ''):out['status']='video_website_not_direct_stream'
 else:out.update(probe(url,c.get('userAgent','')));out['catalogUrl']=c['url']
 return out

def main():
 a=argparse.ArgumentParser();a.add_argument('--input',default=str(BASE/'catalog-snapshot.json'));a.add_argument('--output',default=str(BASE/'primary.jsonl'));a.add_argument('--workers',type=int,default=24);args=a.parse_args()
 rows=json.loads(Path(args.input).read_text());output=Path(args.output);done={}
 if output.exists():
  for line in output.read_text().splitlines():
   try:c=json.loads(line);done[c['name']+'|'+c.get('catalogUrl',c['url'])]=c
   except Exception:pass
 todo=[c for c in rows if c['name']+'|'+c['url'] not in done]
 counts=Counter(c['status'] for c in done.values());print('Starting',len(todo),'remaining of',len(rows),flush=True)
 with output.open('a') as f,concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
  for i,c in enumerate(pool.map(run,todo)):
   f.write(json.dumps(c)+'\n');f.flush();counts[c['status']]+=1
   if (i+1)%100==0 or i==len(todo)-1:print('Checked',len(done)+i+1,'/',len(rows),json.dumps(dict(counts)),flush=True)
 print('Saved',output,flush=True)
if __name__=='__main__':main()
