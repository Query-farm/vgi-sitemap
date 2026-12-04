#!/usr/bin/env python3
"""Authored sitemap tree for SQL and packaged-artifact verification."""
import contextlib
import gzip
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        base = 'http://127.0.0.1:' + str(self.server.server_address[1])
        index = lambda paths: '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + ''.join('<sitemap><loc>'+base+p+'</loc></sitemap>' for p in paths) + '</sitemapindex>'
        if self.path == '/root.xml': body = index(['/pages.xml.gz','/nested.xml','/pages.xml.gz','/missing.xml'])
        elif self.path == '/nested.xml': body = index(['/root.xml','/empty.xml'])
        elif self.path == '/empty.xml': body = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>'
        elif self.path == '/pages.xml.gz':
            body = '''<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:x="http://www.w3.org/1999/xhtml"><url><loc>https://example.test/a</loc><lastmod>2026-12-01</lastmod><priority>0.7</priority><x:link rel="alternate" hreflang="de" href="https://example.test/de/a"/></url><url><loc>https://example.test/b</loc></url><url><loc>https://example.test/a</loc></url></urlset>'''
        else:
            self.send_response(404); self.end_headers(); return
        data=body.encode()
        if self.path.endswith('.gz'): data=gzip.compress(data,mtime=0)
        self.send_response(200);self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)

if __name__ == '__main__':
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    print(f'PORT:{server.server_address[1]}',flush=True)
    with contextlib.suppress(KeyboardInterrupt): server.serve_forever()
