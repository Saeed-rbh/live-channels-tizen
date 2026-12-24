#!/usr/bin/env python3
"""Produce a reviewable channel audit without publishing raw session URLs or keys."""
import csv,json,re
from collections import Counter
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlsplit
BASE=Path('.cache/audit')
def load(name):return [json.loads(l) for l in open(BASE/name)]
def ident(c):return c.get('catalogUrl',c['url'])
primary=load('primary-effective.jsonl');catalog={c['url']:c for c in json.load(open(BASE/'catalog-snapshot.json'))}
media={ident(c):c for c in load('media.jsonl')}
for file in ['media-rechecked.jsonl','media-size-rechecked.jsonl']:
 for c in load(file):media[ident(c)]=c
keys={c['catalogUrl']:c for c in load('keys.jsonl')};backups={c['catalogUrl']:c for c in load('alternatives.jsonl')}
def reason(s):
 s=s.removeprefix('child_')
 if s.startswith('http_'):return {'400':'Provider rejected request; malformed parameters or provider requirements','401':'Authentication required','403':'Provider denied access; exact cause (region, session, policy) unproven','404':'Saved endpoint or segment not found','405':'Request method rejected','408':'Provider request timed out','429':'Provider rate limit','500':'Provider internal error','502':'Upstream/provider gateway error','503':'Provider temporarily unavailable','504':'Provider gateway timeout'}.get(s[5:],'Provider returned HTTP '+s[5:])
 return {'dns_failed':'Stream hostname did not resolve','timeout':'No usable response within the diagnostic timeout','connection_failed':'Connection could not be established','connection_reset':'Connection closed/reset','tls_certificate_failed':'HTTPS certificate validation failed','tls_handshake_failed':'TLS handshake failed','html_page':'A web page was returned instead of a direct stream','video_website_not_direct_stream':'Video website URL; current player explicitly rejects these','nested_m3u':'Channel playlist returned instead of an HLS media playlist','empty_body':'Empty response','empty_media':'Empty segment','child_empty_body':'Empty child playlist','unknown_content':'Returned content not recognized; needs inspection','unrecognized_media':'Segment format inconclusive; may be audio or another container','drm_requires_license':'DRM signaled; application has no license integration','credential_url_not_tested':'Account-style URL excluded from testing','credential_child_not_tested':'Account-style child URL excluded from testing','credential_media_not_tested':'Account-style media URL excluded from testing','network_error':'Network error; see raw diagnostics','manifest_too_large':'Manifest exceeded audit size allowance; not proof of failure'}.get(s,s)
def verdict(c):
 u=ident(c);s=c['status'];m=media.get(u);k=keys.get(u)
 if s in ['hls_master','hls_media']:
  if not m:return 'inconclusive','media_not_checked','Playlist reachable; media not checked'
  t=m['status']
  if t=='media_received':return 'media_available',t,'Recognizable media segment bytes received; decoding/TV not certified'
  if t=='encrypted_media_received':
   ks=k['status'] if k else 'key_not_checked'
   if ks=='public_aes_key_available':return 'media_available','aes_media_and_key_available','Encrypted HLS media plus ordinary public AES key received; decoding/TV not certified'
   if ks=='encryption_changed_to_clear':return 'inconclusive',ks,'Media received earlier; sampled playlist changed to clear content during key check'
   if ks.startswith('key_http_'):return 'source_failed',ks,reason(ks.removeprefix('key_'))+' for encryption key'
   return 'inconclusive',ks,'Encrypted media received; key/player check inconclusive'
  if 'credential' in t:return 'not_tested',t,reason(t)
  if t=='unrecognized_media':return 'inconclusive',t,reason(t)
  if t=='drm_requires_license':return 'player_integration_required',t,reason(t)
  return 'source_failed',t,reason(t)
 if s in ['transport_stream','mp4_media']:return 'media_available',s,'Recognizable media bytes received; decoding/TV not certified'
 if s=='dash_manifest':return 'player_check_required',s,'DASH manifest reachable; AVPlay supports DASH, but no DASH compatibility fallback is implemented'
 if 'credential' in s:return 'not_tested',s,reason(s)
 if s in ['unknown_content','media_headers_only','manifest_too_large']:return 'inconclusive',s,reason(s)
 return 'source_failed',s,reason(s)
rows=[]
for c in primary:
 u=ident(c);state,s,why=verdict(c);b=backups.get(u);has=b and b['status']=='backup_media_available';original=catalog[u]
 row={'channel':c['name'],'language':c['language'],'categories':c['group'],'primary_result':state,'failure_or_evidence':s,'explanation':why,'alternative_media_available':bool(has),'recoverable_candidate':bool(has and state not in ['media_available']),'source_host':urlsplit(u).hostname,'alternative_host':urlsplit(b['workingUrl']).hostname if has else '', 'saved_alternative_count':len(original.get('alternativeUrls',[]))}
 rows.append(row)
counts=Counter(r['primary_result'] for r in rows);summary={'checkedAt':datetime.now(timezone.utc).isoformat(),'catalogEntries':len(rows),'primaryResults':dict(counts),'rescueCandidates':sum(r['recoverable_candidate'] for r in rows),'failureCodes':dict(Counter(r['failure_or_evidence'] for r in rows if r['primary_result']=='source_failed')),'sports':dict(Counter(r['primary_result'] for r in rows if 'Sports' in r['categories'])),'persian':dict(Counter(r['primary_result'] for r in rows if r['language']=='Persian')),'keyResults':dict(Counter(k['status'] for k in keys.values()))}
BASE.joinpath('summary.json').write_text(json.dumps(summary,indent=2));BASE.joinpath('review-rows.json').write_text(json.dumps(rows,indent=2))
with open('Playback-Audit-2026-11-06.csv','w') as f:
 w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
print(json.dumps(summary,indent=2))
