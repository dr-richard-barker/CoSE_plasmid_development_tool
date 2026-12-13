#!/usr/bin/env python3
"""Static file server for the Interactive Report.

`python3 -m http.server` cannot be used here: it evaluates os.getcwd() while
building its argument parser, which the sandbox refuses for this path. This
binds the directory explicitly instead.

    python3 serve.py [port]        # explicit port
    PORT=1234 python3 serve.py     # port from the environment

The environment variable takes precedence so the preview harness can assign a
free port automatically. Pinning this to 8412 is what let a stale orphan
process — one whose own script had since been deleted — block the server from
starting at all.
"""
import functools
import http.server
import os
import socketserver
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT") or (sys.argv[1] if len(sys.argv) > 1 else 8432))

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("", PORT), handler) as httpd:
    print(f"serving {ROOT} on http://localhost:{PORT}", flush=True)
    httpd.serve_forever()
