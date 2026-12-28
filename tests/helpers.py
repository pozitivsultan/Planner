import threading, http.server, socketserver, os, functools, pathlib
ROOT = str(pathlib.Path(__file__).resolve().parent.parent)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
Quiet.extensions_map.update({'.webmanifest': 'application/manifest+json', '.js': 'text/javascript', '.mjs': 'text/javascript'})
class Srv(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True
def serve(port=8765):
    h = functools.partial(Quiet, directory=ROOT)
    s = Srv(('127.0.0.1', port), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s
URL = 'http://localhost:8765/index.html'
def new_ctx(p, **kw):
    b = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ru-RU', timezone_id='Europe/Berlin', **kw)
    return b, c
