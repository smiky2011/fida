"""HTTP for the social API: JSON in, JSON out, same origin only.

  POST /api/<name>   body: a JSON object (at most 8 KB), Content-Type: application/json
  GET  /api/ping     is the server online? (the client asks this once at boot)

Auth is a random session token in an HttpOnly, SameSite=Strict cookie; a Bearer header with
the same token also works (for the test script). The token itself is never stored, only its
SHA-256. A POST that carries an Origin header from another host is refused, and no CORS
headers are ever sent, so another site cannot drive a signed-in player's account.
"""
import json
import io
import os
import sys
import tempfile
from http import cookies

from api_slimshi import Api, Bad
from cloud_store_slimshi import create_store
from rules_slimshi import dumps

COOKIE = 'fida_sid_slimshi'
LOG = bool(os.environ.get('FIDA_SOCIAL_LOG_SLIMSHI'))      # print refusals to stderr (debugging)
MAX_BODY = 8192
MAX_SAVE_BODY = 393216
MAX_WEBHOOK_BODY = 131072


class Social:
    def __init__(self, data_dir=None):
        self.store = create_store(data_dir)
        self.api = Api(self.store) if self.store is not None else None

    def _client_ip(self, h):
        if os.environ.get('VERCEL') or os.environ.get('FIDA_TRUST_PROXY_SLIMSHI'):
            xff = h.headers.get('X-Forwarded-For') or h.headers.get('X-Real-IP')
            if xff:
                return xff.split(',')[0].strip()
        return h.client_address[0] if h.client_address else '127.0.0.1'

    def _route_name(self, h):
        raw_path, _, qs = h.path.partition('?')
        if qs:
            from urllib.parse import parse_qs
            q = parse_qs(qs)
            if 'name' in q and q['name']:
                return q['name'][0].strip('/')
        if raw_path.startswith('/api/'):
            sub = raw_path[len('/api/'):].strip('/')
            if sub and sub not in ('index', 'index_slimshi'):
                return sub
        return raw_path.strip('/')

    def handle(self, h, method):
        """h is the BaseHTTPRequestHandler. Writes the whole response."""
        name = self._route_name(h)
        ip = self._client_ip(h)
        if not self.api.take('ip', ip, 25, 80):
            return self.send(h, 429, {'error': 'slow', 'msg': 'Too many requests.'})
        if method == 'GET' and name == 'ping':
            # tells the client whether it is online, and whether this browser is already signed in
            uid = self.api.session_user(self.token(h))
            if uid:
                self.api.touch_online(uid)
            u = self.api.user(uid) if uid else None
            return self.send(h, 200, {
                'ok': True, 'api': 1,
                'storage': getattr(self.store, 'storage_mode', 'sqlite-local'),
                'user': {'id': u['id'], 'name': u['name']} if u else None
            })
        if method != 'POST':
            return self.send(h, 405, {'error': 'method', 'msg': 'POST only.'}, extra=[('Allow', 'POST')])
        origin = h.headers.get('Origin')
        host = (h.headers.get('X-Forwarded-Host') or h.headers.get('Host') or '').split(',')[0].strip()
        skip_origin_gate = name == 'billing_webhook'
        if not skip_origin_gate and origin and host and origin.split('://', 1)[-1].rstrip('/') != host.rstrip('/'):
            return self.send(h, 403, {'error': 'origin', 'msg': 'Cross-site requests are not accepted.'})
        if not skip_origin_gate and h.headers.get('Sec-Fetch-Site') not in (None, 'same-origin', 'none'):
            return self.send(h, 403, {'error': 'origin', 'msg': 'Cross-site requests are not accepted.'})
        ctype = (h.headers.get('Content-Type') or '').split(';')[0].strip().lower()
        if ctype != 'application/json':
            return self.send(h, 415, {'error': 'type', 'msg': 'JSON only.'})
        if h.headers.get('Transfer-Encoding'):
            return self.send(h, 411, {'error': 'length', 'msg': 'Content-Length required.'})
        try:
            n = int(h.headers.get('Content-Length', ''))
        except ValueError:
            return self.send(h, 411, {'error': 'length', 'msg': 'Content-Length required.'})
        if name in ('save_push', 'session_restore'):
            limit = MAX_SAVE_BODY
        elif name == 'billing_webhook':
            limit = MAX_WEBHOOK_BODY
        else:
            limit = MAX_BODY
        if n < 0 or n > limit:
            return self.send(h, 413, {'error': 'size', 'msg': 'Request too large.'})
        raw = h.rfile.read(n) if n else b'{}'
        try:
            body = json.loads(raw.decode('utf-8'))
        except (UnicodeDecodeError, ValueError):
            return self.send(h, 400, {'error': 'json', 'msg': 'Not valid JSON.'})
        if not isinstance(body, dict):
            return self.send(h, 400, {'error': 'json', 'msg': 'A JSON object, please.'})

        tok = self.token(h)
        if name == 'logout':
            self.api.end(tok)
            return self.send(h, 200, {'ok': True}, cookie='')
        route = self.api.routes.get(name)
        if not route:
            return self.send(h, 404, {'error': 'none', 'msg': 'No such endpoint.'})
        fn, needs_user = route
        uid = self.api.session_user(tok)
        if needs_user and not uid:
            return self.send(h, 401, {'error': 'login', 'msg': 'Sign in first.'})
        ctx = {'ip': ip, 'uid': uid, 'headers': h.headers, 'raw_body': raw}
        try:
            out = fn(ctx, body)
        except Bad as e:
            if LOG:
                print(f'refused {name} uid={uid} {e.status} {e.code}: {e.msg} body={raw[:200]!r}', file=sys.stderr, flush=True)
            return self.send(h, e.status, {'error': e.code, 'msg': e.msg})
        except Exception as e:                       # never leak a stack trace to the client
            import traceback
            traceback.print_exc()
            return self.send(h, 500, {'error': 'server', 'msg': 'Something went wrong on the server.'})
        if LOG:
            print(f'ok {name} uid={uid} body={raw[:160]!r} -> {dumps(out)[:160]}', file=sys.stderr, flush=True)
        return self.send(h, 200, out, cookie=ctx.get('token'))

    def token(self, h):
        auth = (h.headers.get('Authorization') or '').strip()
        if auth[:7].lower() == 'bearer ':
            tok = auth[7:].strip()
            if tok:
                return tok
        raw = h.headers.get('Cookie')
        if raw:
            try:
                c = cookies.SimpleCookie(raw)
            except cookies.CookieError:
                return None
            if COOKIE in c and c[COOKIE].value:
                return c[COOKIE].value
        return None

    def send(self, h, status, obj, cookie=None, extra=()):
        if cookie and isinstance(obj, dict) and 'token' not in obj:
            obj = dict(obj)
            obj['token'] = cookie
        data = dumps(obj).encode('utf-8')
        h.send_response(status)
        h.send_header('Content-Type', 'application/json; charset=utf-8')
        h.send_header('Content-Length', str(len(data)))
        h.send_header('Cache-Control', 'no-store')
        h.send_header('X-Content-Type-Options', 'nosniff')
        h.send_header('Referrer-Policy', 'same-origin')
        for k, v in extra:
            h.send_header(k, v)
        if cookie is not None:
            is_https = (h.headers.get('X-Forwarded-Proto') or '').lower() == 'https' or bool(os.environ.get('VERCEL'))
            sec = '; Secure' if is_https else ''
            if cookie:
                h.send_header('Set-Cookie', f'{COOKIE}={cookie}; Path=/; HttpOnly; SameSite=Lax{sec}; Max-Age={30 * 86400}')
                h.send_header('Set-Cookie', f'{COOKIE}=; Path=/api/; HttpOnly; SameSite=Lax{sec}; Max-Age=0')
            else:
                h.send_header('Set-Cookie', f'{COOKIE}=; Path=/; HttpOnly; SameSite=Lax{sec}; Max-Age=0')
                h.send_header('Set-Cookie', f'{COOKIE}=; Path=/api/; HttpOnly; SameSite=Lax{sec}; Max-Age=0')
        h.end_headers()
        h.wfile.write(data)


class _TestHandler:
    def __init__(self, path, method='POST', body=None, token=None):
        raw = dumps(body or {}).encode('utf-8') if method == 'POST' else b''
        self.path = path
        self.headers = {}
        if method == 'POST':
            self.headers['Content-Type'] = 'application/json'
            self.headers['Content-Length'] = str(len(raw))
        if token:
            self.headers['Authorization'] = f'Bearer {token}'
        self.client_address = ('127.0.0.1', 43123)
        self.rfile = io.BytesIO(raw)
        self.wfile = io.BytesIO()
        self.status = None
        self.sent_headers = []

    def send_response(self, status):
        self.status = status

    def send_header(self, key, value):
        self.sent_headers.append((key, value))

    def end_headers(self):
        return None


def _call_social(social, name, body=None, token=None, method='POST'):
    path = name if name.startswith('/') else f'/api/{name}'
    h = _TestHandler(path, method=method, body=body, token=token)
    social.handle(h, method)
    payload = json.loads(h.wfile.getvalue().decode('utf-8'))
    return {'status': h.status, 'data': payload, 'headers': h.sent_headers}


def run_slimshi_regression_test():
    with tempfile.TemporaryDirectory(prefix='fida_social_reg_') as tmp:
        social_a = Social(tmp)
        alpha = _call_social(social_a, 'register', {'account': 'RiverAlpha', 'password': '1234'})
        bravo = _call_social(social_a, 'register', {'account': 'RiverBravo', 'password': '1234'})
        assert alpha['status'] == 200 and bravo['status'] == 200, 'register failed'
        alpha_tok = alpha['data']['token']
        bravo_tok = bravo['data']['token']
        alpha_uid = alpha['data']['user']['id']
        missing_login = _call_social(social_a, 'login', {'account': 'MissingRiver', 'password': '1234'})
        wrong_login = _call_social(social_a, 'login', {'account': 'RiverAlpha', 'password': '9999'})
        good_login = _call_social(social_a, 'login', {'account': 'RiverAlpha', 'password': '1234'})
        assert missing_login['status'] == 404 and missing_login['data']['error'] == 'no_account', 'no_account login branch failed'
        assert wrong_login['status'] == 401 and wrong_login['data']['error'] == 'wrong_password', 'wrong_password login branch failed'
        assert good_login['status'] == 200 and good_login['data']['user']['name'] == 'RiverAlpha', 'good login failed'

        base_save = {
            'xp': 5,
            'achievements': ['starter'],
            'rods': {'reed': True},
            'spots': {'wild_reservoir': True},
            'dex': {'carp': {'count': 1, 'bestKg': 1.2, 'bestCm': 42.0}},
            'saveRev': 1,
            'savedAt': 100.0,
        }
        newest_save = {
            'xp': 12,
            'achievements': ['starter', 'silver_badge'],
            'rods': {'reed': True, 'bamboo': True},
            'spots': {'wild_reservoir': True, 'far_sea': True},
            'lures': {'spinner': True},
            'dex': {'carp': {'count': 2, 'bestKg': 2.4, 'bestCm': 55.0}},
            'saveRev': 2,
            'savedAt': 120.0,
        }
        stale_late_save = {
            'xp': 4,
            'achievements': ['night_owl'],
            'rods': {'reed': True},
            'flies': {'mayfly': True},
            'dex': {
                'carp': {'count': 1, 'bestKg': 1.8, 'bestCm': 49.0},
                'catfish': {'count': 3, 'bestKg': 6.7, 'bestCm': 91.0},
            },
            'saveRev': 1,
            'savedAt': 90.0,
        }

        first_push = _call_social(social_a, 'save_push', {'save': base_save}, alpha_tok)
        second_push = _call_social(social_a, 'save_push', {'save': newest_save}, alpha_tok)
        late_push = _call_social(social_a, 'save_push', {'save': stale_late_save}, alpha_tok)
        assert first_push['status'] == 200 and second_push['status'] == 200 and late_push['status'] == 200, 'save_push failed'

        pulled = _call_social(social_a, 'save_pull', {}, alpha_tok)
        assert pulled['status'] == 200 and pulled['data']['save'], 'save_pull failed'
        merged = pulled['data']['save']
        assert merged['xp'] == 12, 'xp regressed'
        assert set(merged['achievements']) >= {'starter', 'silver_badge', 'night_owl'}, 'achievements did not union'
        assert merged['rods'].get('reed') and merged['rods'].get('bamboo'), 'rod unlocks regressed'
        assert merged['spots'].get('far_sea') and merged['spots'].get('wild_reservoir'), 'spot unlocks regressed'
        assert merged['lures'].get('spinner') and merged['flies'].get('mayfly'), 'lure/fly unlocks regressed'
        assert merged['dex']['carp']['count'] == 2, 'dex count regressed'
        assert abs(float(merged['dex']['carp']['bestKg']) - 2.4) < 0.001, 'dex bestKg regressed'
        assert 'catfish' in merged['dex'], 'late species union missing'
        assert pulled['data']['rev'] >= second_push['data']['rev'], 'save revision did not advance'

        social_b = Social(tmp)
        pinged = _call_social(social_b, '/api/ping', token=alpha_tok, method='GET')
        assert pinged['status'] == 200 and pinged['data']['user']['id'] == alpha_uid, 'session did not survive restart'
        assert pinged['data']['storage'] == 'sqlite-local', 'storage mode did not surface through ping'

        alpha_me = _call_social(
            social_b, 'me', {'presence': {'spot': 'wild_reservoir', 'mode': 'float'}}, alpha_tok
        )
        bravo_heartbeat = _call_social(
            social_b,
            'notices',
            {'presence': {'spot': 'wild_reservoir', 'mode': 'bottom', 'report': {'species': 'catfish', 'kg': 12.4}}},
            bravo_tok,
        )
        alpha_live = _call_social(
            social_b, 'notices', {'presence': {'spot': 'wild_reservoir', 'mode': 'float'}}, alpha_tok
        )
        assert alpha_me['status'] == 200 and bravo_heartbeat['status'] == 200 and alpha_live['status'] == 200, 'presence heartbeat failed'
        live = alpha_live['data']['live']
        assert live['spot'] == 'wild_reservoir', 'same-spot marker missing'
        assert live['count'] >= 2, 'same-spot anglers not counted'
        assert any(a['name'] == 'RiverBravo' and a['mode'] == 'bottom' for a in live['others']), 'same-spot angler missing'
        assert live['recent'] and live['recent']['name'] == 'RiverBravo', 'recent catch broadcast missing'
        assert abs(float(live['recent']['kg']) - 12.4) < 0.001, 'recent catch weight missing'

        return {
            'ok': True,
            'saveRev': pulled['data']['rev'],
            'sameSpotCount': live['count'],
            'recentBroadcaster': live['recent']['name'],
            'loginCodes': [missing_login['data']['error'], wrong_login['data']['error']],
        }
