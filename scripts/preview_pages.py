"""Serve the GitHub Pages build locally, exactly as visitors get it, for checks before a release.

The public page reads the cloud API, which answers browsers only from the Pages origin. This
preview therefore fetches the public, read-only GET endpoints itself and hands them to the page.
Nothing is written anywhere and no credentials are involved.

    python -m scripts.preview_pages            # http://127.0.0.1:8010
"""
import json
import os
import re
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "outputs" / "github-pages"


def build():
    subprocess.run([sys.executable, "-m", "scripts.prepare_site", "--github-pages"], cwd=ROOT, check=True)
    html = (OUTPUT / "index.html").read_text(encoding="utf-8")
    config = json.loads(re.search(r'<script id="app-config" type="application/json">(.*?)</script>', html, re.S).group(1))
    return config["apiBase"]


class Handler(SimpleHTTPRequestHandler):
    api_base = ""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(OUTPUT), **kwargs)

    def do_GET(self):
        if self.path.startswith("/api/"):
            try:
                upstream = httpx.get(self.api_base + self.path, timeout=40)
                body, status, kind = upstream.content, upstream.status_code, upstream.headers.get("content-type", "application/json")
            except httpx.HTTPError:
                body, status, kind = b'{"error":"Cloud API not reachable from the preview"}', 502, "application/json"
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split("?")[0] in ("/", "/index.html"):
            # Same file as published, except that API calls go through this preview.
            body = (OUTPUT / "index.html").read_text(encoding="utf-8").replace(json.dumps(self.api_base), '""', 1).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format, *args):
        sys.stderr.write("%s\n" % (format % args))


def main():
    Handler.api_base = build()
    if not Handler.api_base.startswith("https://"):
        raise SystemExit("The Pages build names no HTTPS cloud API")
    port = int(os.getenv("PORT", "8010"))
    print(f"Pages build with live public data: http://127.0.0.1:{port}/", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
