"""Regression checks for large/compressed manifests and concurrent diagnostic requests."""
import concurrent.futures,gzip,importlib.util,threading,unittest
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
s=importlib.util.spec_from_file_location('audit',Path(__file__).resolve().parents[1]/'scripts/audit-catalog.py');audit=importlib.util.module_from_spec(s);s.loader.exec_module(audit)
MASTER=b'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100\nmedia.m3u8\n'
LARGE=b'#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:1\n'+b'#EXTINF:2,\nchunk.ts\n'*20000
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path=='/missing':self.send_error(404);return
  body=gzip.compress(MASTER) if self.path=='/gzip' else LARGE if self.path=='/large' else MASTER
  self.send_response(200);self.send_header('Content-Length',str(len(body)));self.send_header('Content-Type','application/vnd.apple.mpegurl')
  if self.path=='/gzip':self.send_header('Content-Encoding','gzip')
  self.end_headers();self.wfile.write(body)
class AuditTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.server=ThreadingHTTPServer(('127.0.0.1',0),Handler);cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start();cls.url='http://127.0.0.1:'+str(cls.server.server_port)
 @classmethod
 def tearDownClass(cls):cls.server.shutdown();cls.server.server_close()
 def test_large_dvr_manifest_is_not_connection_failure(self):self.assertEqual(audit.probe(self.url+'/large',use_range=False)['status'],'hls_media')
 def test_gzip_manifest_is_not_unknown_binary(self):self.assertEqual(audit.probe(self.url+'/gzip')['status'],'hls_master')
 def test_http_failure_is_preserved(self):self.assertEqual(audit.probe(self.url+'/missing')['status'],'http_404')
 def test_identical_concurrent_requests_do_not_share_temporary_files(self):
  with concurrent.futures.ThreadPoolExecutor(max_workers=4) as p:rs=list(p.map(lambda _:audit.probe(self.url+'/gzip'),range(8)))
  self.assertTrue(all(r['status']=='hls_master' for r in rs))
if __name__=='__main__':unittest.main()
