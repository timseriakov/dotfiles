import atexit, http.client, json, re, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit


def start(target, public):
    src = urlsplit(target)
    if (src.scheme != 'https' or not re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net', src.hostname or '')
            or src.username is not None or src.fragment or src.query or src.path not in ('', '/')):
        raise ValueError('Нужен корневой HTTPS URL отдельной аннотации *.ts.net, не ссылка на Inbox или папку')

    def fetch(path, body=None):
        conn = http.client.HTTPSConnection(src.hostname, src.port, timeout=12)
        try:
            conn.request('GET' if body is None else 'POST', path, body,
                         {'Content-Type': 'application/json'} if body else {})
            response = conn.getresponse()
            if response.status != 200:
                raise ValueError(f'Ответ Plannotator: {response.status}')
            return response.read(), response.getheader('Content-Type', 'application/octet-stream')
        finally:
            conn.close()

    def plan():
        data = json.loads(fetch('/api/plan')[0])
        if (not isinstance(data, dict) or data.get('mode') != 'annotate' or data.get('renderAs') != 'markdown'
                or data.get('gate') or not data.get('serverSession') or not isinstance(data.get('plan'), str)
                or (data.get('sourceSave') or {}).get('scope') != 'single-file'):
            raise ValueError('Разрешена только отдельная Markdown-аннотация без согласования, не Inbox')
        return data['serverSession'], data['plan']

    session, text = plan()
    root = fetch('/')
    payload = json.dumps(dict(mode='annotate', renderAs='markdown', plan=text, filePath='brief.md',
                              serverConfig={'firstRunSeen': True}, sharingEnabled=False,
                              clientLease={'enabled': False})).encode()
    closed = threading.Event()
    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, body, mime):
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('Content-Security-Policy', "connect-src 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:")
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            path = self.path.partition('?')[0]
            if closed.is_set():
                return self.send_error(410)
            if path == '/':
                return self.reply(*root)
            if path == '/api/plan':
                return self.reply(payload, 'application/json')
            if re.fullmatch(r'/assets/[A-Za-z0-9_-]+\.(js|css|woff2)|/favicon\.ico', path):
                try:
                    return self.reply(*fetch(path))
                except (ValueError, OSError, http.client.HTTPException):
                    return self.send_error(502)
            self.send_error(404)

        def do_POST(self):
            if self.path.partition('?')[0] != '/api/feedback' or self.headers.get('Origin') != public:
                return self.send_error(403)
            if self.headers.get_content_type() != 'application/json':
                return self.send_error(415)
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if not 0 < size <= 2_000_000:
                    return self.send_error(413)
                feedback = json.loads(self.rfile.read(size))['feedback']
                if not isinstance(feedback, str) or not feedback.strip():
                    return self.send_error(400)
            except (ValueError, TypeError, KeyError):
                return self.send_error(400)
            with lock:
                try:
                    if closed.is_set() or plan() != (session, text):
                        return self.send_error(409)
                    result = json.loads(fetch('/api/feedback', json.dumps({'feedback': feedback, 'annotations': []}).encode())[0])
                    if result.get('ok') is not True:
                        return self.send_error(502)
                    closed.set()
                except (ValueError, OSError, http.client.HTTPException):
                    return self.send_error(502)
            self.reply(b'{"ok":true}', 'application/json')

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    atexit.register(server.server_close)
    return server.server_port
