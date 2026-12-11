"""End-to-end checks for the social server, run against a live one on a spare port.

  python3 tools_slimshi/social_test_slimshi.py [--url http://127.0.0.1:8848] [--game GAME_DIR] [--running]

It starts its own server on that port with an empty records folder (and stops it after),
unless --running says one is already up there.

Every endpoint is called, and the checks that matter are called wrongly on purpose: a bad
PIN, a name that reads like another, a flooded login, a forged catch with no ticket, a
catch that changes after it was hooked, an expired ticket, a double steal, a protected fish,
a replayed dish, a blob for a body, a body that is too large, a cross-site request.
Exit status 0 means every check passed; the summary says how many ran.
"""
import concurrent.futures
import hashlib
import hmac
import json
import os
import re
import shutil
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.cookies import SimpleCookie

URL = 'http://127.0.0.1:8848'
if '--url' in sys.argv:
    URL = sys.argv[sys.argv.index('--url') + 1]
HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)                  # this file lives in GAME/tools_slimshi
API_SERVER = os.path.join(GAME, 'server_slimshi', 'api_slimshi.py')
SOCIAL_WORK_ROOT = os.path.join(GAME, 'tmp_work_slimshi', 'w3a_arena_slimshi', 'social_test_runtime_slimshi')
SERVER_DATA_DIR = None
STRIPE_SECRET_KEY = 'sk_test_fida_slimshi'
STRIPE_WEBHOOK_SECRET = 'whsec_fida_slimshi'
PADDLE_WEBHOOK_SECRET = 'paddle_whsec_fida_slimshi'
sys.path.insert(0, os.path.join(GAME, 'server_slimshi'))
import billing_slimshi as BILLING
import rules_slimshi as R          # the same table the server uses, to build honest catches

checks = []


class Client:
    def __init__(self, dev=None):
        self.cookie = None
        self.token = None
        self.user_id = None
        self.account = None
        self.dev = dev

    def post(self, name, body=None, headers=None, raw=None, token=None):
        data = raw if raw is not None else json.dumps(body or {}).encode()
        req = urllib.request.Request(URL + '/api/' + name, data=data, method='POST')
        req.add_header('Content-Type', 'application/json')
        tok = token if token is not None else self.token
        if tok:
            req.add_header('Authorization', 'Bearer ' + tok)
        if self.dev is not None:
            req.add_header('X-Fida-Dev', '1' if self.dev else '0')
        for k, v in (headers or {}).items():
            req.add_header(k, v)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                out = json.loads(r.read() or b'{}')
                sc = r.headers.get('Set-Cookie')
                if sc:
                    c = SimpleCookie()
                    c.load(sc)
                    if 'fida_sid_slimshi' in c:
                        self.cookie = c['fida_sid_slimshi'].value
                        if self.cookie:
                            self.token = self.cookie
                return r.status, out
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b'{}')

    def get(self, path):
        try:
            with urllib.request.urlopen(URL + path, timeout=20) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()


def check(label, cond, detail=''):
    checks.append((label, bool(cond), detail))
    print(('ok   ' if cond else 'FAIL ') + label + (f'   [{detail}]' if detail and not cond else ''))


def name(prefix):
    return prefix + str(int(time.time() * 1000) % 10 ** 9)[-6:] + str(len(checks))


def register(cls, label=None, dev=None):
    c = Client(dev=dev)
    payload = {'account': cls, 'name': cls, 'password': 'trout42x', 'pin': 'trout42x'}
    if dev is not None:
        payload['devMode'] = bool(dev)
    st, out = c.post('register', payload)
    if st == 429 and isinstance(out, dict) and out.get('error') == 'slow':
        st, out = c.post('session_restore', {**payload, 'save': {'aquarium': []}, 'pond': [], 'catches': []})
    if st == 200 and isinstance(out, dict):
        c.user_id = out.get('user', {}).get('id')
        c.account = cls
    check(f'register {cls}', st == 200 and out.get('user', {}).get('name') == cls, f'{st} {out}')
    return c


def catch_valid(c, species='crucian', spot='reservoir', mode='tai'):
    """A catch the server should believe: species, a length inside its range, matching weight and q."""
    sp = R.CONTENT.species[species]
    lo, hi = sp['len']
    cm = round(lo + (hi - lo) * 0.45, 1)
    kg = round(R.weight_kg(sp, cm), 2)
    q = int(round(100 * ((cm - lo) / (hi - lo)) ** (1 / 0.9)))
    cm = max(lo, min(hi, lo + (hi - lo) * (q / 100) ** 0.9))
    kg = round(R.weight_kg(sp, cm), 2)
    return {'species': species, 'cm': round(cm, 1), 'kg': kg, 'q': q, 'spot': spot, 'mode': mode}


def fish(c, species='crucian', spot='reservoir', mode='tai', wait=True, dev=True):
    """hook + land, with the wait the server asks for (unless dev says it was a quick fish)."""
    f = catch_valid(c, species, spot, mode)
    st, out = c.post('hook', f)
    if st != 200:
        return st, out, None
    tk = out['ticket']
    if wait:
        time.sleep(2.2)
    st, out = c.post('land', {**f, 'ticket': tk, 'dev': dev})
    return st, out, tk


def keep_fish(c, species='crucian', spot='reservoir', mode='tai', wait=True, dev=True):
    st, out, _ = fish(c, species=species, spot=spot, mode=mode, wait=wait, dev=dev)
    if st != 200 or not out.get('catch'):
        return st, out, None
    st_k, out_k = c.post('keep', {'catch': out['catch']})
    return st_k, out_k, out.get('catch')


def pond_snapshot(c, user=None):
    body = {} if user is None else {'user': user}
    st, out = c.post('pond', body)
    return st, out


def alive_count(c, user=None):
    st, out = pond_snapshot(c, user=user)
    if st != 200:
        return st, None, out
    return st, len(out.get('fish', [])), out


def save_push_aquarium(c, items):
    return c.post('save_push', {'save': {'aquarium': items}})


def save_pull_aquarium(c):
    st, out = c.post('save_pull', {})
    aq = out.get('save', {}).get('aquarium', []) if st == 200 and isinstance(out.get('save'), dict) else []
    return st, aq, out


def save_pull_full(c):
    st, out = c.post('save_pull', {})
    return st, out.get('save', {}) if st == 200 and isinstance(out.get('save'), dict) else {}, out


def stripe_sig(raw, secret, ts=None):
    ts = int(time.time() if ts is None else ts)
    mac = hmac.new(secret.encode('utf-8'), f'{ts}.'.encode('ascii') + raw, hashlib.sha256).hexdigest()
    return f't={ts},v1={mac}'


def paddle_sig(raw, secret, ts=None):
    ts = int(time.time() if ts is None else ts)
    mac = hmac.new(secret.encode('utf-8'), f'{ts}:'.encode('ascii') + raw, hashlib.sha256).hexdigest()
    return f'ts={ts};h1={mac}'


def insert_billing_order(user_id, sku, provider, idem_key):
    order_id = f'ord_{provider}_{int(time.time() * 1000)}_{user_id}_{sku}'
    payload = json.dumps(BILLING.BILLING_SKUS[sku]['benefits'], ensure_ascii=False, separators=(',', ':'))
    db_exec(
        '''INSERT INTO billing_orders
           (order_id, user_id, provider, provider_checkout_id, provider_payment_id, sku, sku_type, client_channel,
            currency, amount_minor, status, entitlement_payload, idempotency_key, country_code, created_at,
            paid_at, fulfilled_at, refund_amount_minor, fail_reason)
           VALUES (?, ?, ?, NULL, NULL, ?, ?, 'test', 'USD', ?, 'created', ?, ?, '', ?, NULL, NULL, 0, NULL)''',
        (
            order_id, user_id, provider, sku, BILLING.BILLING_SKUS[sku]['kind'],
            int(BILLING.BILLING_SKUS[sku]['usd_minor']), payload, idem_key, time.time(),
        ),
    )
    return order_id


def aquarium_entry_from_pond_row(row, catch_id=None):
    item = {
        'kind': 'fish',
        'id': row.get('species'),
        'weightKg': row.get('kg'),
        'q': row.get('q'),
        'pondId': row.get('id'),
        'guarded': bool(row.get('guarded')),
    }
    if catch_id:
        item['serverCatch'] = catch_id
    return item


def db_path():
    if not SERVER_DATA_DIR:
        raise RuntimeError('server data dir is unavailable')
    return os.path.join(SERVER_DATA_DIR, 'social_slimshi.db')


def db_exec(sql, args=()):
    con = sqlite3.connect(db_path())
    try:
        cur = con.cursor()
        cur.execute(sql, args)
        con.commit()
        return cur.fetchall()
    finally:
        con.close()


def force_presence_age(uid, seconds_ago):
    seen_at = time.time() - float(seconds_ago)
    db_exec('UPDATE presence SET seen_at=? WHERE user_id=?', (seen_at, uid))


def total_alive_for(user_ids):
    rows = db_exec(
        'SELECT owner_id, COUNT(*) FROM pond WHERE state=\'alive\' AND owner_id IN (%s) GROUP BY owner_id'
        % ','.join('?' * len(user_ids)),
        tuple(user_ids),
    ) if user_ids else []
    counts = {int(uid): int(cnt) for uid, cnt in rows}
    return sum(counts.values()), counts


def _split_top_level_csv(src):
    parts, cur, depth = [], [], 0
    for ch in src:
        if ch == '(':
            depth += 1
        elif ch == ')' and depth > 0:
            depth -= 1
        if ch == ',' and depth == 0:
            part = ''.join(cur).strip()
            if part:
                parts.append(part)
            cur = []
            continue
        cur.append(ch)
    tail = ''.join(cur).strip()
    if tail:
        parts.append(tail)
    return parts


def _parse_create_columns(stmt):
    flat = ' '.join((stmt or '').split())
    m = re.search(r'CREATE TABLE IF NOT EXISTS (\w+)\s*\((.*)\)\s*$', flat, flags=re.I)
    if not m:
        return None, []
    table = m.group(1).lower()
    cols = []
    for part in _split_top_level_csv(m.group(2)):
        bits = part.strip().split()
        if not bits:
            continue
        head = bits[0].strip('"').lower()
        if head in ('primary', 'constraint', 'unique', 'foreign', 'check'):
            continue
        cols.append(head)
    return table, cols


def _pg_schema_columns(CS):
    cols = {}
    for stmt in CS.PG_SCHEMA:
        table, names = _parse_create_columns(stmt)
        if table:
            cols.setdefault(table, set()).update(names)
    for stmt in CS.PG_EVOLUTIONS:
        flat = ' '.join(stmt.split())
        m = re.match(r'ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+)\b', flat, flags=re.I)
        if m:
            cols.setdefault(m.group(1).lower(), set()).add(m.group(2).lower())
    return {f'{table}.{col}' for table, names in cols.items() for col in names}


def _store_schema_columns(SS):
    root = os.path.join(GAME, 'tmp_work_slimshi', 'social_test_pg_parity_slimshi')
    os.makedirs(root, exist_ok=True)
    tmpdir = os.path.join(root, f'store_cols_{int(time.time() * 1000)}_{os.getpid()}_slimshi')
    os.makedirs(tmpdir, exist_ok=True)
    store = SS.Store(tmpdir, mode='sqlite-local')
    try:
        tables = [
            row[0] for row in store.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
            ).fetchall()
        ]
        out = set()
        for table in tables:
            for col in store.db.execute(f'PRAGMA table_info({table})').fetchall():
                out.add(f'{table.lower()}.{str(col[1]).lower()}')
        return out
    finally:
        try:
            store.db.close()
        except Exception:
            pass
        shutil.rmtree(tmpdir, ignore_errors=True)


def _probe_column_pairs(sql):
    flat = ' '.join((sql or '').split())
    pairs = {
        (table.lower(), col.lower())
        for table, col in re.findall(
            r"table_name\s*=\s*'([^']+)'\s+AND\s+column_name\s*=\s*'([^']+)'",
            flat,
            flags=re.I,
        )
    }
    for table, raw_cols in re.findall(
        r"table_name\s*=\s*'([^']+)'\s+AND\s+column_name\s+IN\s*\(([^)]*)\)",
        flat,
        flags=re.I,
    ):
        for col in re.findall(r"'([^']+)'", raw_cols):
            pairs.add((table.lower(), col.lower()))
    return pairs


def _simulate_neon_probe_miss(CS):
    probe_sql = ' '.join(CS._PG_READY_PROBE_SQL.split())
    user_alter = ' '.join("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_dev INTEGER NOT NULL DEFAULT 0".split())
    original_tx = CS._NeonHttpTx
    calls = []

    class ProbeTx:
        def __init__(self, endpoint, dsn, timeout=10):
            self.calls = []
            calls.append(self.calls)

        def execute(self, sql, args=()):
            norm_sql = ' '.join(str(sql).split())
            self.calls.append((norm_sql, tuple(args)))
            if norm_sql == probe_sql:
                return CS.ExecResult([CS.FlexRow(('tc', 'cc'), (16, 8))])
            return CS.ExecResult(())

    store = object.__new__(CS.NeonHttpStore)
    store.endpoint = 'https://unit-test.invalid/sql'
    store.dsn = 'postgres://unit-test'
    store._inited = False
    store._evolved = False
    try:
        CS._NeonHttpTx = ProbeTx
        CS.NeonHttpStore._ensure_schema(store)
    finally:
        CS._NeonHttpTx = original_tx
    sqls = [sql for group in calls for sql, _ in group]
    return {
        'sqls': sqls,
        'ran_schema': len(sqls) > 1,
        'has_user_alter': user_alter in sqls,
        'inited': bool(getattr(store, '_inited', False)),
        'evolved': bool(getattr(store, '_evolved', False)),
    }


def _normalized_sql(sql):
    return ' '.join(str(sql or '').split())


def _run_postgres_parity_checks():
    import cloud_store_slimshi as CS
    import store_slimshi as SS

    store_cols = _store_schema_columns(SS)
    pg_cols = _pg_schema_columns(CS)
    store_tables = sorted({col.split('.', 1)[0] for col in store_cols})
    pg_tables = sorted({col.split('.', 1)[0] for col in pg_cols})
    missing_in_store = sorted(pg_cols - store_cols)
    missing_in_pg = sorted(store_cols - pg_cols)
    check(
        'PG schema/evolutions match SQLite store columns 1:1',
        not missing_in_store and not missing_in_pg,
        json.dumps({'missingInStore': missing_in_store, 'missingInPg': missing_in_pg}, ensure_ascii=True),
    )
    check(
        'PG schema expands to 18 tables',
        len(pg_tables) == 18,
        json.dumps(pg_tables),
    )
    check(
        'SQLite schema expands to 18 tables',
        len(store_tables) == 18,
        json.dumps(store_tables),
    )
    check(
        'billing tables exist on both SQLite and Postgres schemas',
        all(name in pg_tables and name in store_tables for name in ('billing_orders', 'user_entitlements', 'webhook_events')),
        json.dumps({'pg': pg_tables, 'sqlite': store_tables}),
    )
    check(
        '_AUTO_ID_TABLES includes billing entitlement tables',
        'user_entitlements' in CS._AUTO_ID_TABLES and 'webhook_events' in CS._AUTO_ID_TABLES,
        json.dumps(sorted(CS._AUTO_ID_TABLES)),
    )
    check(
        'schema parity includes users.is_dev on both stores',
        'users.is_dev' in pg_cols and 'users.is_dev' in store_cols,
        json.dumps({'pgHas': 'users.is_dev' in pg_cols, 'sqliteHas': 'users.is_dev' in store_cols}),
    )
    check(
        'schema parity includes catches.is_dev on both stores',
        'catches.is_dev' in pg_cols and 'catches.is_dev' in store_cols,
        json.dumps({'pgHas': 'catches.is_dev' in pg_cols, 'sqliteHas': 'catches.is_dev' in store_cols}),
    )

    probe_pairs = _probe_column_pairs(CS._PG_READY_PROBE_SQL)
    check(
        '_PG_READY_PROBE_SQL probes exactly 10 evolved columns',
        len(probe_pairs) == 10,
        json.dumps(sorted(f'{table}.{col}' for table, col in probe_pairs)),
    )
    check(
        '_PG_READY_PROBE_SQL probes users.is_dev explicitly',
        ('users', 'is_dev') in probe_pairs,
        json.dumps(sorted(f'{table}.{col}' for table, col in probe_pairs)),
    )
    check(
        '_PG_READY_PROBE_SQL probes catches.is_dev explicitly',
        ('catches', 'is_dev') in probe_pairs,
        json.dumps(sorted(f'{table}.{col}' for table, col in probe_pairs)),
    )

    sim = _simulate_neon_probe_miss(CS)
    check(
        'Neon cc=9 probe miss reruns schema instead of early return',
        sim['ran_schema'] and sim['inited'] and sim['evolved'],
        json.dumps(sim, ensure_ascii=True),
    )
    check(
        'Neon cc=9 rerun includes ALTER TABLE users ... is_dev',
        sim['has_user_alter'],
        json.dumps(sim, ensure_ascii=True),
    )
    check(
        'Neon cc=9 rerun includes ALTER TABLE catches ... is_dev',
        any('ALTER TABLE catches ADD COLUMN IF NOT EXISTS is_dev' in sql for sql in sim['sqls']),
        json.dumps(sim, ensure_ascii=True),
    )

    catch_sql, catch_ret = CS._sqlite_to_pg_numbered(
        "INSERT INTO catches (user_id,ticket,species,kg,cm,q,spot,mode,at,state,used,is_dev) VALUES (?,?,?,?,?,?,?,?,?,'landed','dish',0)"
    )
    catch_sql = _normalized_sql(catch_sql)
    check(
        'Neon translator handles catches INSERT RETURNING id',
        catch_ret is True and catch_sql.endswith('RETURNING id') and '$9' in catch_sql and "'dish',0" in catch_sql,
        catch_sql,
    )

    presence_sql, presence_ret = CS._sqlite_to_pg_numbered(
        """INSERT INTO presence (user_id, seen_at, spot, mode, report_json, report_at, is_dev)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             seen_at=excluded.seen_at,
             spot=COALESCE(excluded.spot, presence.spot),
             mode=COALESCE(excluded.mode, presence.mode),
             report_json=COALESCE(excluded.report_json, presence.report_json),
             report_at=CASE WHEN excluded.report_at > 0 THEN excluded.report_at ELSE presence.report_at END,
             is_dev=excluded.is_dev"""
    )
    presence_sql = _normalized_sql(presence_sql)
    check(
        'Neon translator preserves presence ON CONFLICT upsert',
        presence_ret is False and 'ON CONFLICT(user_id) DO UPDATE SET' in presence_sql and 'excluded.is_dev' in presence_sql and '$7' in presence_sql,
        presence_sql,
    )

    pulse_sql, pulse_ret = CS._sqlite_to_pg_numbered(
        '''SELECT pr.user_id, pr.spot, pr.mode, pr.seen_at, pr.is_dev, u.name
           FROM presence pr JOIN users u ON u.id=pr.user_id
           WHERE pr.seen_at>=? AND COALESCE(pr.is_dev, 0)=?
             AND pr.spot IS NOT NULL AND pr.spot<>?'''
    )
    pulse_sql = _normalized_sql(pulse_sql)
    check(
        'Neon translator numbers presence_pulse live-spot SELECT',
        pulse_ret is False and '$1' in pulse_sql and '$2' in pulse_sql and '$3' in pulse_sql and 'COALESCE(pr.is_dev, 0)=' in pulse_sql,
        pulse_sql,
    )

    trophy_sql, trophy_ret = CS._sqlite_to_pg_numbered(
        '''SELECT c.id, c.user_id, u.name, c.species, c.kg, c.spot, c.at
           FROM catches c JOIN users u ON u.id=c.user_id
           WHERE c.state=? AND c.at>=? AND c.kg>=? AND COALESCE(c.is_dev, 0)=?
           ORDER BY c.at DESC, c.id DESC
           LIMIT 8'''
    )
    trophy_sql = _normalized_sql(trophy_sql)
    check(
        'Neon translator numbers presence_pulse trophy SELECT with is_dev isolation',
        trophy_ret is False and '$4' in trophy_sql and 'COALESCE(c.is_dev, 0)=' in trophy_sql and 'LIMIT 8' in trophy_sql,
        trophy_sql,
    )

    login_sql, login_ret = CS._sqlite_to_pg_numbered(
        'SELECT id,name,salt,hash,iters FROM users WHERE nkey=?'
    )
    login_sql = _normalized_sql(login_sql)
    check(
        'Neon translator preserves login lookup placeholders',
        login_ret is False and login_sql.endswith('WHERE nkey=$1'),
        login_sql,
    )

    board_sql, board_ret = CS._sqlite_to_pg_numbered(
        """SELECT s.*, u.name
           FROM (SELECT user_id, COUNT(*) v, NULL species, NULL cm FROM catches WHERE state='landed' AND at>=? AND COALESCE(is_dev, 0)=? GROUP BY user_id) s
           JOIN users u ON u.id=s.user_id
           ORDER BY s.v DESC, u.id"""
    )
    board_sql = _normalized_sql(board_sql)
    check(
        'Neon translator preserves board dev-filter query',
        board_ret is False and 'COALESCE(is_dev, 0)=$2' in board_sql and '$1' in board_sql,
        board_sql,
    )

    ponds_sql, ponds_ret = CS._sqlite_to_pg_numbered(
        """SELECT u.id, u.name, u.created,
                 (SELECT COUNT(*) FROM pond p WHERE p.owner_id=u.id AND p.state='alive') alive,
                 (SELECT COUNT(*) FROM pond p WHERE p.owner_id=u.id AND p.state='alive' AND p.guarded=1) guarded,
                 (SELECT COUNT(*) FROM dishes d WHERE d.host_id=u.id AND d.eaten_by IS NULL AND d.at>?) dishes,
                 COALESCE((SELECT points FROM kin k WHERE (k.a=u.id AND k.b=?) OR (k.b=u.id AND k.a=?)), 0) kin,
                 (SELECT COUNT(*) FROM catches c WHERE c.user_id=u.id AND c.state='landed') landed,
                 COALESCE(u.is_dev, 0) AS "isDev"
           FROM users u
           WHERE (? = 1 OR (? = 0 OR u.id <> ?))
           LIMIT 100"""
    )
    ponds_sql = _normalized_sql(ponds_sql)
    check(
        'Neon translator preserves ponds directory placeholders',
        ponds_ret is False and '$6' in ponds_sql and 'COALESCE(u.is_dev, 0) AS "isDev"' in ponds_sql,
        ponds_sql,
    )

    cook_sql, cook_ret = CS._sqlite_to_pg_numbered(
        """INSERT INTO catches (user_id,ticket,species,kg,cm,q,spot,mode,at,state,used,is_dev)
           VALUES (?,?,?,?,?,?,'reservoir','tai',?,'hospitality','dish',0)"""
    )
    cook_sql = _normalized_sql(cook_sql)
    check(
        'Neon translator handles cook hospitality catch INSERT RETURNING id',
        cook_ret is True and "VALUES ($1,$2,$3,$4,$5,$6,'reservoir','tai',$7,'hospitality','dish',0) RETURNING id" in cook_sql,
        cook_sql,
    )

    dish_sql, dish_ret = CS._sqlite_to_pg_numbered(
        'INSERT INTO dishes (host_id,catch_id,kitchen,stars,species,kg,at) VALUES (?,?,?,?,?,?,?)'
    )
    dish_sql = _normalized_sql(dish_sql)
    check(
        'Neon translator handles cook dishes INSERT RETURNING id',
        dish_ret is True and dish_sql.endswith('RETURNING id') and '$7' in dish_sql,
        dish_sql,
    )

    notice_sql, notice_ret = CS._sqlite_to_pg_numbered(
        'INSERT INTO notices (user_id,at,kind,data,seen) VALUES (?,?,?,?,1)'
    )
    notice_sql = _normalized_sql(notice_sql)
    check(
        'Neon translator handles seen=1 actor notice INSERT RETURNING id',
        notice_ret is True and '$1,$2,$3,$4,1' in notice_sql and notice_sql.endswith('RETURNING id'),
        notice_sql,
    )


def main():
    u = (int(time.time()) % 1000)
    with open(API_SERVER, 'r', encoding='utf-8') as fh:
        api_source = fh.read()
    check('api_slimshi no longer uses CASE WHEN ? = 1 in touch_online',
          'CASE WHEN ? = 1' not in api_source, 'legacy presence upsert branch still present')
    check('api_slimshi no longer uses ambiguous kinship upsert SQL',
          '? < ?' not in api_source and 'points+excluded.points' not in api_source,
          'legacy Neon-incompatible kinship SQL still present')
    A, Bn = name('alice'), name('bob')
    a = register(A)
    b = register(Bn)

    # --- names and PINs
    st, out = Client().post('register', {'account': A.upper(), 'name': A.upper(), 'password': 'another42', 'pin': 'another42'})
    check('a name that reads the same is refused', st == 409, f'{st} {out}')
    st, out = Client().post('register', {'account': A.replace('a', '@'), 'name': A.replace('a', '@'), 'password': 'another42', 'pin': 'another42'})
    check('a name with odd characters is refused', st in (400, 409), f'{st} {out}')
    st, out = Client().post('register', {'account': 'x', 'name': 'x', 'password': 'another42', 'pin': 'another42'})
    check('a one-letter name is refused', st == 400, f'{st} {out}')
    st, out = Client().post('login', {'account': A, 'name': A, 'password': 'wrongpin', 'pin': 'wrongpin'})
    check('a wrong PIN is refused', st == 401, f'{st} {out}')
    st, out = Client().post('login', {'account': ' nobody at all ', 'name': ' nobody at all ', 'password': 'wrongpin', 'pin': 'wrongpin'})
    check('a missing name is refused cleanly', st in (401, 404), f'{st} {out}')
    st, out = Client().post('login', {'account': A, 'name': A, 'password': 'trout42x', 'pin': 'trout42x'})
    check('the right PIN signs in', st == 200 and out.get('user', {}).get('id'), f'{st} {out}')
    # repeated wrong-password attempts must stay rejected; some deployments also 429-rate-limit them
    codes = [Client().post('login', {'account': Bn, 'name': Bn, 'password': 'nope' + str(i), 'pin': 'nope' + str(i)})[0] for i in range(8)]
    check('wrong-password retries stay rejected', all(code in (401, 429) for code in codes), str(codes))

    st, out = a.post('me', {})
    check('me answers with a name', st == 200 and out['user']['name'] == A, f'{st} {out}')
    check('me carries the kinship bonus', st == 200 and 'bonus' in out.get('luck', {}), str(out)[:200])
    anon = Client()
    st, out = anon.post('me', {})
    check('me needs a session', st == 401, f'{st} {out}')

    # --- catches
    st, out = a.post('hook', {'species': 'carp', 'cm': 500, 'kg': 999, 'q': 99, 'spot': 'reservoir', 'mode': 'tai'})
    check('a hook outside the species range is refused', st == 422, f'{st} {out}')
    st, out = a.post('hook', {'species': 'marlin', 'cm': 200, 'kg': 32, 'q': 50, 'spot': 'reservoir', 'mode': 'tai'})
    check('a sea fish cannot be hooked in a reservoir', st == 422, f'{st} {out}')
    st, out = a.post('hook', {**catch_valid(a), 'mode': 'sea'})
    check('a method the swim does not use is refused', st == 400, f'{st} {out}')
    st, out = a.post('land', {**catch_valid(a), 'ticket': 'f' * 32})
    check('landing without a real ticket is refused', st in (404, 409), f'{st} {out}')

    f = catch_valid(a)
    st, out = a.post('hook', f)
    check('a fair hook is ticketed', st == 200 and len(out.get('ticket', '')) == 32, f'{st} {out}')
    tk = out['ticket']
    st, out = a.post('land', {**f, 'ticket': tk})
    check('landing too fast is refused', st == 422, f'{st} {out}')
    time.sleep(2.4)
    st, out = a.post('land', {**f, 'ticket': tk, 'cm': f['cm'] + 6})
    check('a catch that changes after it was hooked is refused', st == 422, f'{st} {out}')
    st, out = a.post('land', {**f, 'ticket': tk})
    check('the changed ticket does not land later either', st in (409, 422), f'{st} {out}')

    st, out, tk1 = fish(a)
    check('a fair catch lands', st == 200 and out.get('catch'), f'{st} {out}')
    cid1 = out.get('catch') if st == 200 else None
    st, out = a.post('land', {**catch_valid(a), 'ticket': tk1})
    check('the same ticket cannot be redeemed twice', st == 409, f'{st} {out}')

    # a forged catch with no ticket at all, then one with a made-up ticket
    st, out = a.post('land', catch_valid(a))
    check('a catch with no ticket is refused', st == 400, f'{st} {out}')
    st, out = a.post('hook', catch_valid(a, 'koi', 'villa', 'tai'))
    koi_ticket = out.get('ticket')
    st, out = a.post('hook', catch_valid(a, 'koi', 'villa', 'tai'))
    expired = out.get('ticket')
    # the test server runs with a 5 s ticket life (FIDA_TICKET_TTL_SLIMSHI), so this is quick
    time.sleep(5.5)
    st, out = a.post('land', {**catch_valid(a, 'koi', 'villa', 'tai'), 'ticket': expired})
    check('an expired ticket cannot be landed', st == 410, f'{st} {out}')
    st, out = a.post('land', {**catch_valid(a, 'koi', 'villa', 'tai'), 'ticket': expired})
    check('an expired ticket stays dead', st == 409, f'{st} {out}')
    st, out = a.post('lost', {'ticket': koi_ticket})
    check('a fish can be reported lost', st == 200 and out.get('ok'), f'{st} {out}')
    st, out = a.post('me', {})
    check('the loss shows on the boards data', st == 200 and out['all']['lost'] >= 1, str(out.get('all')))

    # --- pond
    st, out = a.post('keep', {'catch': cid1})
    check('a kept catch goes into the pond', st == 200 and out.get('fish'), f'{st} {out}')
    f1 = out.get('fish')
    st, out = a.post('keep', {'catch': cid1})
    check('the same catch cannot be kept twice', st == 409, f'{st} {out}')
    # a second fish, so the pond has something to protect and something to take
    st, out, _ = fish(a)
    cid2 = out.get('catch')
    st, out = a.post('keep', {'catch': cid2})
    f2 = out.get('fish')
    st, out = a.post('pond', {})
    check('the pond lists its fish', st == 200 and len(out.get('fish', [])) >= 2, f'{st} {out}')
    st, out = a.post('guard', {'fish': f1, 'on': True})
    check('a fish can be protected', st == 200 and out.get('guarded'), f'{st} {out}')
    st, out = a.post('guard', {'fish': f1, 'on': True})
    check('protecting twice is harmless', st == 200 and out.get('guarded'), f'{st} {out}')
    # taking protection off is always allowed; putting it back on waits ten minutes, so it
    # cannot be flicked on only while a raider is looking
    st, out = a.post('guard', {'fish': f2, 'on': True})
    st, out = a.post('guard', {'fish': f2, 'on': False})
    check('protection can be taken off', st == 200 and out.get('guarded') is False, f'{st} {out}')
    st, out = a.post('guard', {'fish': f2, 'on': True})
    check('protection cannot be flicked straight back on', st == 429, f'{st} {out}')
    st, out = a.post('pond', {})
    check('the pond shows which fish are protected', st == 200 and out.get('guarded') == 1 and out.get('slots', 0) >= 2,
          str({k: out.get(k) for k in ('guarded', 'slots')}))

    # a stranger (bob) needs three catches before he may raid
    st, out = b.post('steal', {'owner': a.user_id, 'fish': f1})
    check('a new account cannot raid yet', st in (400, 403), f'{st} {out}')
    for i in range(3):
        fish(b, dev=True)
    st, out = b.post('pond', {'user': a.user_id})
    check('someone else can visit the pond', st == 200 and out.get('owner', {}).get('name') == A, f'{st} {out}')
    st, out = b.post('steal', {'owner': a.user_id, 'fish': f1})
    check('a protected fish cannot be stolen', st == 403, f'{st} {out}')

    st, out = a.post('pond', {})
    victim_pond_before = {x['id']: x for x in out.get('fish', [])} if st == 200 else {}
    check('victim pond starts with 2 live fish before steal', st == 200 and len(out.get('fish', [])) == 2, f'{st} {out}')
    st, out = a.post('save_push', {'save': {'aquarium': [
        {'kind': 'fish', 'id': victim_pond_before.get(f1, {}).get('species'), 'weightKg': victim_pond_before.get(f1, {}).get('kg'), 'q': victim_pond_before.get(f1, {}).get('q'),
         'serverCatch': cid1, 'pondId': f1, 'guarded': True},
        {'kind': 'fish', 'id': victim_pond_before.get(f2, {}).get('species'), 'weightKg': victim_pond_before.get(f2, {}).get('kg'), 'q': victim_pond_before.get(f2, {}).get('q'),
         'serverCatch': cid2, 'guarded': False},
    ]}})
    check('victim cloud save can hold a fish without pondId', st == 200, f'{st} {out}')
    st, out = a.post('save_pull', {})
    save_before = out.get('save', {}).get('aquarium', []) if st == 200 and isinstance(out.get('save'), dict) else []
    check('victim save_pull heals missing pondId and shows 2 authoritative pond fish before steal',
          st == 200 and len(save_before) == 2 and all((item.get('pondId') or 0) > 0 for item in save_before if isinstance(item, dict))
          and out.get('authoritativeAliveCount') == 2,
          f'{st} {out}')
    st, out = b.post('ponds', {})
    victim_dir_before = next((p for p in out.get('ponds', []) if p.get('id') == a.user_id), {}) if st == 200 else {}
    check('victim /api/ponds alive count starts at 2', st == 200 and victim_dir_before.get('alive') == 2, f'{st} {out}')
    st, out = b.post('steal', {'owner': a.user_id, 'fish': f2})
    check('an unprotected fish is stolen with live counts',
          st == 200 and out.get('ok') and out.get('ownerAlive') == 1 and out.get('raiderAlive') == 1, f'{st} {out}')
    st, out = b.post('steal', {'owner': a.user_id, 'fish': f2})
    check('the same fish cannot be stolen twice', st in (409, 429), f'{st} {out}')
    st, out = a.post('pond', {})
    check("the stolen fish left the owner's pond immediately", st == 200 and len(out.get('fish', [])) == 1 and all(x['id'] != f2 for x in out.get('fish', [])), str(out)[:300])
    st, out = b.post('ponds', {})
    victim_dir_after = next((p for p in out.get('ponds', []) if p.get('id') == a.user_id), {}) if st == 200 else {}
    check('victim /api/ponds alive count drops to 1 after steal', st == 200 and victim_dir_after.get('alive') == 1, f'{st} {out}')
    st, out = a.post('save_pull', {})
    save_after_steal = out.get('save', {}).get('aquarium', []) if st == 200 and isinstance(out.get('save'), dict) else []
    check('victim cloud save prunes the stolen fish without pondId',
          st == 200 and len(save_after_steal) == 1
          and all(item.get('serverCatch') != cid2 and item.get('pondId') != f2 for item in save_after_steal if isinstance(item, dict)),
          f'{st} {out}')
    st, out = a.post('notices', {})
    kinds = [n['kind'] for n in out.get('notices', [])]
    check('the owner is told about the raid', 'stolen' in kinds, str(kinds))
    stolen_notice = next((n for n in out.get('notices', []) if n.get('kind') == 'stolen'), None)
    sdata = stolen_notice.get('data', {}) if isinstance(stolen_notice, dict) else {}
    check('the stolen notice keeps raider id, species and kg',
          bool(stolen_notice) and sdata.get('byId') and sdata.get('species') and sdata.get('kg') and not stolen_notice.get('seen'),
          str(stolen_notice)[:220])

    # a race: two raiders press on the same fish at the same instant; it can change hands once
    c = register(name('carl'))
    for i in range(3):
        fish(c, dev=True)
    d = register(name('dina'))
    for i in range(3):
        fish(d, dev=True)
    st, out, _ = fish(a)
    st, out = a.post('keep', {'catch': out.get('catch')})
    target = out.get('fish')
    import threading
    for round_ in range(4):
        res = {}
        go = threading.Event()

        def grab(who, cl):
            go.wait()
            res[who] = cl.post('steal', {'owner': a.user_id, 'fish': target})
        ts = [threading.Thread(target=grab, args=(k, cl)) for k, cl in (('carl', c), ('dina', d))]
        [t.start() for t in ts]
        go.set()
        [t.join() for t in ts]
        wins = [k for k, (st, out) in res.items() if st == 200 and out.get('ok')]
        if wins:
            break
        time.sleep(0.2)
    check('two raiders racing for one fish: it changes hands once', len(wins) == 1, str(res))
    loser = d if wins == ['carl'] else c
    time.sleep(21)
    st, out = loser.post('steal', {'owner': a.user_id, 'fish': target})
    check('the loser of the race finds it gone', st == 409, f'{st} {out}')
    st, out = (c if wins == ['carl'] else d).post('pond', {})
    check('the winner has it in their own pond', any(x['id'] == target for x in out.get('fish', [])), str(out)[:300])

    # blast
    st, out, _ = fish(a, species='koi', spot='villa', mode='tai')
    cid3 = out.get('catch')
    st, out = a.post('keep', {'catch': cid3})
    f3 = out.get('fish')
    st, out = a.post('pond', {})
    victim_after_restock = {x['id']: x for x in out.get('fish', [])} if st == 200 else {}
    check('victim pond returns to 2 live fish before blast', st == 200 and len(out.get('fish', [])) == 2, f'{st} {out}')
    st, out = a.post('save_push', {'save': {'aquarium': [
        {'kind': 'fish', 'id': victim_after_restock.get(f1, {}).get('species'), 'weightKg': victim_after_restock.get(f1, {}).get('kg'), 'q': victim_after_restock.get(f1, {}).get('q'),
         'serverCatch': cid1, 'pondId': f1, 'guarded': True},
        {'kind': 'fish', 'id': victim_after_restock.get(f3, {}).get('species'), 'weightKg': victim_after_restock.get(f3, {}).get('kg'), 'q': victim_after_restock.get(f3, {}).get('q'),
         'guarded': False},
    ]}})
    check('victim cloud save can hold a fish with only species and weight', st == 200, f'{st} {out}')
    st, out = b.post('blast', {'owner': a.user_id})
    check('a charge kills an unprotected fish and returns live counts',
          st == 200 and out.get('dead') and out.get('ownerAlive') == 1 and out.get('raiderAlive') == 1, f'{st} {out}')
    dead = out.get('dead', []) if st == 200 else []
    if dead:
        st, out = a.post('save_pull', {})
        save_after_blast = out.get('save', {}).get('aquarium', []) if st == 200 and isinstance(out.get('save'), dict) else []
        check('victim cloud save prunes a blasted fish by species and weight fallback',
              st == 200 and len(save_after_blast) == 1
              and all(item.get('id') != victim_after_restock.get(f3, {}).get('species') for item in save_after_blast if isinstance(item, dict)),
              f'{st} {out}')
        st, out = b.post('blast', {'owner': 1})
        check('another charge so soon is refused', st == 429, f'{st} {out}')
        price = dead[0]['price']
        st, out = b.post('sell', {'carcass': dead[0]['carcass']})
        check('the blasted fish sells', st == 200 and out.get('coins') == price, f'{st} {out}')
        st, out = b.post('sell', {'carcass': dead[0]['carcass']})
        check('a blasted fish cannot be sold twice', st == 409, f'{st} {out}')
        st, out = a.post('notices', {})
        check('the owner is told about the blast', 'blasted' in [n['kind'] for n in out.get('notices', [])], str(out)[:300])

    # --- cooking and eating
    st, out, _ = fish(a)
    cid4 = out.get('catch')
    st, out = a.post('cook', {'catch': cid4, 'kitchen': 'taomilao'})
    check('a catch can be cooked', st == 200 and out.get('dish'), f'{st} {out}')
    dish = out.get('dish')
    st, out = a.post('cook', {'catch': cid4, 'kitchen': 'taomilao'})
    check('the same catch cannot be cooked twice', st == 409, f'{st} {out}')
    st, out = b.post('pond', {'user': a.user_id})
    check('the dish is on the owner\'s table', st == 200 and any(d['id'] == dish for d in out.get('dishes', [])), str(out)[:300])
    st, out = b.post('eat', {'dish': dish})
    check('a guest can eat at the home', st == 200 and out.get('hearts', 0) > 0, f'{st} {out}')
    check('/api/eat returns kinship cleanly on success',
          st == 200 and out.get('kinship', 0) >= out.get('hearts', 0) and 'bonus' in out and 'luck' in out,
          f'{st} {out}')
    first_hearts = out.get('hearts', 0) if st == 200 else 0
    st, out = b.post('eat', {'dish': dish})
    check('the same dish cannot be eaten twice', st == 409, f'{st} {out}')
    st, out = a.post('eat', {'dish': dish})
    check('the host cannot eat their own dish', st in (400, 409), f'{st} {out}')
    st, out = b.post('me', {})
    check('kinship raises the luck bonus', st == 200 and out['luck']['bonus'] > 0 and out['luck']['friend'] == A,
          str(out.get('luck')))

    st, out, _ = fish(a, species='crucian', spot='reservoir', mode='tai')
    pond_cid1 = out.get('catch') if st == 200 else None
    st, out = a.post('keep', {'catch': pond_cid1})
    check('a self-caught pond fish can be kept for pondId cooking', st == 200 and out.get('fish'), f'{st} {out}')
    pond_fid1 = out.get('fish') if st == 200 else None

    st, out, _ = fish(a, species='carp', spot='reservoir', mode='tai')
    pond_cid2 = out.get('catch') if st == 200 else None
    st, out = a.post('keep', {'catch': pond_cid2})
    check('a second self-caught pond fish can be kept for catch=pond cooking', st == 200 and out.get('fish'), f'{st} {out}')
    pond_fid2 = out.get('fish') if st == 200 else None

    st, out = a.post('pond', {})
    my_pond_rows = {x['id']: x for x in out.get('fish', [])} if st == 200 else {}
    seed_items = []
    if pond_fid1 in my_pond_rows:
        seed_items.append(aquarium_entry_from_pond_row(my_pond_rows[pond_fid1], pond_cid1))
    if pond_fid2 in my_pond_rows:
        seed_items.append(aquarium_entry_from_pond_row(my_pond_rows[pond_fid2], pond_cid2))
    st, out = save_push_aquarium(a, seed_items)
    check('the owner cloud aquarium can seed both kept pond fish before pond cooking checks', st == 200, f'{st} {out}')

    st_before, alive_before, _ = alive_count(a)
    st, out = a.post('cook', {'pondId': pond_fid1, 'kitchen': 'siji'})
    pond_dish1 = out.get('dish') if st == 200 else None
    check('a self-kept pond fish cooks via pondId', st == 200 and pond_dish1, f'{st} {out}')
    st_after, alive_after, _ = alive_count(a)
    check('pondId cooking drops the owner alive pond count by 1',
          st_before == 200 and st_after == 200 and alive_after == alive_before - 1,
          f'before={alive_before} after={alive_after}')
    st, out = a.post('pond', {})
    check('pondId cooking creates a live dish on the owner table',
          st == 200 and any(d.get('id') == pond_dish1 for d in out.get('dishes', [])),
          str(out)[:320])
    st, aq_after_pond_id, out = save_pull_aquarium(a)
    check('pondId cooking prunes the cooked fish from save_pull aquarium',
          st == 200 and all(
              item.get('pondId') != pond_fid1 and item.get('serverCatch') != pond_cid1
              for item in aq_after_pond_id if isinstance(item, dict)
          ),
          f'{st} {out}')
    used_rows = db_exec('SELECT used FROM catches WHERE id=?', (pond_cid1,))
    check('pondId cooking marks the original catch as dish-used',
          bool(used_rows) and used_rows[0][0] == 'dish', str(used_rows))

    st_before, alive_before, _ = alive_count(a)
    st, out = a.post('cook', {'catch': pond_cid2, 'kitchen': 'taomilao'})
    pond_dish2 = out.get('dish') if st == 200 else None
    check('a self-kept pond fish cooks via catch when catches.used is pond', st == 200 and pond_dish2, f'{st} {out}')
    st_after, alive_after, _ = alive_count(a)
    check('catch=pond cooking drops the owner alive pond count by 1',
          st_before == 200 and st_after == 200 and alive_after == alive_before - 1,
          f'before={alive_before} after={alive_after}')
    st, aq_after_catch, out = save_pull_aquarium(a)
    check('catch=pond cooking prunes the cooked fish from save_pull aquarium',
          st == 200 and all(
              item.get('pondId') != pond_fid2 and item.get('serverCatch') != pond_cid2
              for item in aq_after_catch if isinstance(item, dict)
          ),
          f'{st} {out}')
    used_rows = db_exec('SELECT used FROM catches WHERE id=?', (pond_cid2,))
    check('catch=pond cooking marks the catch as dish-used',
          bool(used_rows) and used_rows[0][0] == 'dish', str(used_rows))

    st_before, alive_before, _ = alive_count(b)
    st, out = b.post('cook', {'pondId': f2, 'kitchen': 'siji'})
    check('a stolen pond fish cooks via pondId for the raider', st == 200 and out.get('dish'), f'{st} {out}')
    st_after, alive_after, _ = alive_count(b)
    check('stolen pondId cooking drops the raider alive pond count by 1',
          st_before == 200 and st_after == 200 and alive_after == alive_before - 1,
          f'before={alive_before} after={alive_after}')

    st, out, _ = fish(a, species='crucian', spot='reservoir', mode='tai')
    release_cid = out.get('catch') if st == 200 else None
    st, out = a.post('keep', {'catch': release_cid})
    check('a fresh pond fish can be kept for release pruning checks', st == 200 and out.get('fish'), f'{st} {out}')
    release_fid = out.get('fish') if st == 200 else None
    st, out = a.post('pond', {})
    release_rows = {x['id']: x for x in out.get('fish', [])} if st == 200 else {}
    release_seed = [aquarium_entry_from_pond_row(release_rows[release_fid], release_cid)] if release_fid in release_rows else []
    st, out = save_push_aquarium(a, release_seed)
    check('the owner cloud aquarium can seed a kept fish before release pruning', st == 200, f'{st} {out}')
    st, out = a.post('release', {'fish': release_fid})
    check('releasing a pond fish succeeds', st == 200 and out.get('ok'), f'{st} {out}')
    st, aq_after_release, out = save_pull_aquarium(a)
    check('release prunes the fish from save_pull aquarium so it never resurrects',
          st == 200 and all(
              item.get('pondId') != release_fid and item.get('serverCatch') != release_cid
              for item in aq_after_release if isinstance(item, dict)
          ),
          f'{st} {out}')

    # --- once-per-process save->catches backfill before the first public board/ponds request
    backfill = register(name('bfill'))
    bf_black = catch_valid(backfill, species='blackcarp', spot='reservoir', mode='tai')
    bf_giant = catch_valid(backfill, species='giant', spot='harbor', mode='sea')
    bf_bass = catch_valid(backfill, species='bass', spot='villa', mode='lure')
    st, out = backfill.post('save_push', {'save': {
        'coins': 4321,
        'dex': {
            'blackcarp': {'count': 3, 'best': {'kg': bf_black['kg'], 'cm': bf_black['cm'], 'q': bf_black['q']}},
            'giant': {'count': 2, 'best': {'kg': bf_giant['kg'], 'cm': bf_giant['cm'], 'q': bf_giant['q']}},
            'bass': {'count': 4, 'best': {'kg': bf_bass['kg'], 'cm': bf_bass['cm'], 'q': bf_bass['q']}},
        }
    }})
    check('save_push seeds blackcarp giant bass dex history for backfill',
          st == 200 and isinstance(out.get('save', {}).get('dex'), dict),
          f'{st} {out}')
    db_exec('DELETE FROM catches WHERE user_id=?', (backfill.user_id,))
    counts_after_purge = db_exec('SELECT COUNT(*) FROM catches WHERE user_id=?', (backfill.user_id,))
    check('backfill test account catches can be purged to simulate historical saves-only player',
          bool(counts_after_purge) and counts_after_purge[0][0] == 0,
          str(counts_after_purge))
    st, out = backfill.post('board', {'board': 'biggest', 'scope': 'all', 'species': 'giant', 'page': 0, 'size': 10})
    giant_row = next((r for r in out.get('rows', []) if r.get('user') == backfill.user_id), None) if st == 200 else None
    check('board auto-backfills saves into catches for giant historical PB',
          st == 200 and giant_row and abs(float(giant_row.get('value') or 0) - bf_giant['kg']) < 0.02,
          f'{st} {out}')
    st, out = backfill.post('board', {'board': 'biggest', 'scope': 'all', 'species': 'blackcarp', 'page': 0, 'size': 10})
    black_row = next((r for r in out.get('rows', []) if r.get('user') == backfill.user_id), None) if st == 200 else None
    check('board auto-backfills blackcarp historical PB that was previously legacy-blocked',
          st == 200 and black_row and abs(float(black_row.get('value') or 0) - bf_black['kg']) < 0.02,
          f'{st} {out}')
    st, out = backfill.post('board', {'board': 'biggest', 'scope': 'all', 'species': 'bass', 'page': 0, 'size': 10})
    bass_row = next((r for r in out.get('rows', []) if r.get('user') == backfill.user_id), None) if st == 200 else None
    check('board auto-backfills bass historical PB that was previously legacy-blocked',
          st == 200 and bass_row and abs(float(bass_row.get('value') or 0) - bf_bass['kg']) < 0.02,
          f'{st} {out}')
    st, out = backfill.post('ponds', {'includeSelf': True})
    backfill_me = next((p for p in out.get('ponds', []) if p.get('id') == backfill.user_id), None) if st == 200 else None
    check('ponds directory reflects auto-backfilled species richness and best fish',
          st == 200 and backfill_me and backfill_me.get('speciesCount', 0) >= 3 and backfill_me.get('bestKg', 0) >= bf_giant['kg'] - 0.02,
          f'{st} {out}')

    # --- boards
    for kind in ('total', 'biggest', 'species', 'lost'):
        for scope in ('all', 'week'):
            st, out = a.post('board', {'board': kind, 'scope': scope, 'page': 0, 'size': 10})
            check(f'board {kind}/{scope} answers', st == 200 and isinstance(out.get('rows'), list), f'{st} {out}')
    st, out = a.post('board', {'board': 'biggest', 'species': 'crucian'})
    check('a per-species board answers', st == 200 and out.get('count', 0) >= 1, f'{st} {out}')
    st, out = a.post('board', {'board': 'total', 'page': 1, 'size': 5})
    check('the board pages', st == 200 and len(out.get('rows', [])) <= 5, f'{st} {out}')
    st, out = a.post('board', {'board': 'nonsense'})
    check('an unknown board is refused', st == 400, f'{st} {out}')

    st, out = b.post('ponds', {})
    check('the pond list names other players', st == 200 and any(p['name'] == A for p in out.get('ponds', [])), str(out)[:200])

    # --- Wave-4: Dev<->Dev zero-wait blast/steal, Strict 403 dev_sandbox isolation,
    #             Normal<->Normal cooldowns, Mutual dining + kinship + bilateral history notices
    time.sleep(0.8)
    dev_a_name, dev_b_name = name('deva'), name('devb')
    norm_e_name, norm_f_name = name('norme'), name('normf')
    dev_a = register(dev_a_name, dev=True)
    dev_b = register(dev_b_name, dev=True)
    norm_e = register(norm_e_name, dev=False)
    norm_f = register(norm_f_name, dev=False)

    # Verify /api/me, /api/ponds & /api/pond expose isDev accurately
    st, out = dev_a.post('me', {'presence': {'spot': 'villa', 'mode': 'tai', 'devMode': True}})
    check('dev account me exposes isDev=True', st == 200 and out.get('user', {}).get('isDev') is True, f'{st} {out}')
    st, out = norm_e.post('me', {'presence': {'spot': 'reservoir', 'mode': 'tai', 'devMode': False}})
    check('normal account me exposes isDev=False', st == 200 and out.get('user', {}).get('isDev') is False, f'{st} {out}')

    st, out = dev_b.post('ponds', {'includeSelf': True})
    ponds_by_id = {p['id']: p for p in out.get('ponds', [])} if st == 200 else {}
    check('/api/ponds marks dev_a as isDev=True and spot=villa',
          st == 200 and ponds_by_id.get(dev_a.user_id, {}).get('isDev') is True
          and ponds_by_id.get(dev_a.user_id, {}).get('spot') == 'villa',
          str(ponds_by_id.get(dev_a.user_id)))
    check('/api/ponds marks norm_e as isDev=False and spot=reservoir',
          st == 200 and ponds_by_id.get(norm_e.user_id, {}).get('isDev') is False
          and ponds_by_id.get(norm_e.user_id, {}).get('spot') == 'reservoir',
          str(ponds_by_id.get(norm_e.user_id)))

    # Stock dev_a's pond with 6 unprotected fish so consecutive Dev<->Dev blasts & steals have targets
    dev_a_pond_ids = []
    for _ in range(6):
        st_f, out_f, _ = fish(dev_a)
        if st_f == 200 and out_f.get('catch'):
            st_k, out_k = dev_a.post('keep', {'catch': out_f['catch']})
            if st_k == 200 and out_k.get('fish'):
                dev_a_pond_ids.append(out_k['fish'])
    check('dev_a stocked 6 fish in pond', len(dev_a_pond_ids) == 6, str(dev_a_pond_ids))

    # Stock norm_e's pond with 3 fish, and give norm_f 3 landed catches so norm_f qualifies for Normal<->Normal raids
    norm_e_pond_ids = []
    for _ in range(3):
        st_f, out_f, _ = fish(norm_e)
        if st_f == 200 and out_f.get('catch'):
            st_k, out_k = norm_e.post('keep', {'catch': out_f['catch']})
            if st_k == 200 and out_k.get('fish'):
                norm_e_pond_ids.append(out_k['fish'])
    check('norm_e stocked 3 fish in pond', len(norm_e_pond_ids) == 3, str(norm_e_pond_ids))

    # Before norm_f lands 3 catches, Normal<->Normal raid is still blocked by needCatches
    st, out = norm_f.post('steal', {'owner': norm_e.user_id, 'fish': norm_e_pond_ids[0]})
    check('normal player with 0 catches still blocked from normal raid (403 new)',
          st == 403 and out.get('error') == 'new', f'{st} {out}')

    # Notice dev_b currently has 0 catches — yet Dev<->Dev sets needCatches == 0!
    st, out = dev_b.post('pond', {'user': dev_a.user_id})
    raid_dd = out.get('raid', {}) if st == 200 else {}
    check('Dev<->Dev pond visit shows owner.isDev=True, needCatches=0, blastWait=0, stealWait=0',
          st == 200 and out.get('owner', {}).get('isDev') is True
          and raid_dd.get('needCatches') == 0 and raid_dd.get('blastWait') == 0
          and raid_dd.get('stealWait') == 0 and raid_dd.get('sandboxBlocked') is False,
          f'{st} {out}')

    # 1) Dev<->Dev zero-wait consecutive blasts succeed!
    st1, out1 = dev_b.post('blast', {'owner': dev_a.user_id})
    check('Dev<->Dev first blast succeeds with 0 prior catches',
          st1 == 200 and len(out1.get('dead', [])) >= 1, f'{st1} {out1}')
    st_mid, out_mid = dev_b.post('pond', {'user': dev_a.user_id})
    check('Dev<->Dev blastWait remains 0 immediately after first blast',
          st_mid == 200 and out_mid.get('raid', {}).get('blastWait') == 0, f'{st_mid} {out_mid}')
    st2, out2 = dev_b.post('blast', {'owner': dev_a.user_id})
    check('Dev<->Dev consecutive back-to-back blast succeeds immediately',
          st2 == 200 and isinstance(out2.get('dead'), list) and len(out2.get('dead', [])) >= 1, f'{st2} {out2}')

    # Restock 2 fish into dev_a's pond to test Dev<->Dev steal + Normal->Dev 403 dev_sandbox
    dev_a_fresh_ids = []
    for _ in range(2):
        st_k, out_k, catch = keep_fish(dev_a)
        if st_k != 200 or not out_k.get('fish'):
            st_k, out_k, catch = keep_fish(dev_a)
        if st_k != 200 or not out_k.get('fish'):
            raise AssertionError(f'dev restock keep failed: {st_k} {out_k} catch={catch}')
        dev_a_fresh_ids.append(out_k['fish'])

    # Dev<->Dev steal now succeeds deterministically with zero cooldown
    st_s, out_s = dev_b.post('steal', {'owner': dev_a.user_id, 'fish': dev_a_fresh_ids[0]})
    check('Dev<->Dev steal succeeds with zero cooldown',
          st_s == 200 and out_s.get('ok') and out_s.get('ownerAlive') == 1 and out_s.get('raiderAlive') == 1,
          f'{st_s} {out_s}')

    # 2) Strict Sandbox Isolation: Dev -> Normal MUST return 403 dev_sandbox!
    st, out = dev_b.post('pond', {'user': norm_e.user_id})
    check('Dev visiting Normal pond sees owner.isDev=False and raid.sandboxBlocked=True',
          st == 200 and out.get('owner', {}).get('isDev') is False
          and out.get('raid', {}).get('sandboxBlocked') is True, f'{st} {out}')
    st, out = dev_b.post('steal', {'owner': norm_e.user_id, 'fish': norm_e_pond_ids[0]})
    check('Dev->Normal steal is strictly forbidden with 403 dev_sandbox',
          st == 403 and out.get('error') == 'dev_sandbox', f'{st} {out}')
    st, out = dev_b.post('blast', {'owner': norm_e.user_id})
    check('Dev->Normal blast is strictly forbidden with 403 dev_sandbox',
          st == 403 and out.get('error') == 'dev_sandbox', f'{st} {out}')

    # Give norm_f 3 real catches so norm_f is a full raid-qualified Normal player
    for _ in range(3):
        fish(norm_f)

    # Normal -> Dev MUST ALSO return 403 dev_sandbox!
    st, out = norm_f.post('pond', {'user': dev_a.user_id})
    check('Normal visiting Dev pond sees owner.isDev=True and raid.sandboxBlocked=True',
          st == 200 and out.get('owner', {}).get('isDev') is True
          and out.get('raid', {}).get('sandboxBlocked') is True, f'{st} {out}')
    st, out = norm_f.post('steal', {'owner': dev_a.user_id, 'fish': dev_a_fresh_ids[1]})
    check('Normal->Dev steal is strictly forbidden with 403 dev_sandbox',
          st == 403 and out.get('error') == 'dev_sandbox', f'{st} {out}')
    st, out = norm_f.post('blast', {'owner': dev_a.user_id})
    check('Normal->Dev blast is strictly forbidden with 403 dev_sandbox',
          st == 403 and out.get('error') == 'dev_sandbox', f'{st} {out}')

    # 3) Normal<->Normal preserves normal cooldowns!
    st, out = norm_f.post('pond', {'user': norm_e.user_id})
    check('Normal<->Normal pond visit has sandboxBlocked=False and blastWait=0 initially',
          st == 200 and out.get('raid', {}).get('sandboxBlocked') is False
          and out.get('raid', {}).get('blastWait') == 0, f'{st} {out}')
    st, out = norm_f.post('blast', {'owner': norm_e.user_id})
    check('Normal<->Normal first blast succeeds', st == 200 and len(out.get('dead', [])) >= 1, f'{st} {out}')
    st, out = norm_f.post('pond', {'user': norm_e.user_id})
    check('Normal<->Normal sets positive blastWait cooldown after blast',
          st == 200 and out.get('raid', {}).get('blastWait', 0) > 3600, f'{st} {out}')
    st, out = norm_f.post('blast', {'owner': norm_e.user_id})
    check('Normal<->Normal consecutive blast is refused with 429 wait',
          st == 429 and out.get('error') == 'wait', f'{st} {out}')

    # 4) Mutual cook -> eat kinship gain + 1-click hospitality banquet + bilateral notices!
    time.sleep(0.6)
    st_f, out_f, _ = fish(norm_e)
    st_c, out_c = norm_e.post('cook', {'catch': out_f['catch'], 'kitchen': 'taomilao'})
    check('norm_e cooks a 5-star dish for guests', st_c == 200 and out_c.get('dish'), f'{st_c} {out_c}')
    dish_e1 = out_c.get('dish')

    # 1-click hospitality dish (no catch id needed, must NOT inflate landed leaderboard count!)
    st_me_before, out_me_before = norm_f.post('me', {})
    landed_before = out_me_before.get('all', {}).get('landed', 0)
    st_h, out_h = norm_f.post('cook', {'kitchen': 'siji', 'hospitality': True, 'species': 'crucian'})
    check('1-click hospitality banquet dish succeeds without consuming a landed catch',
          st_h == 200 and out_h.get('dish') and out_h.get('hospitality') is True, f'{st_h} {out_h}')
    dish_f1 = out_h.get('dish')
    st_me_after, out_me_after = norm_f.post('me', {})
    check('hospitality dish does not inflate landed catch count',
          st_me_after == 200 and out_me_after.get('all', {}).get('landed') == landed_before,
          f'{landed_before} vs {out_me_after.get("all")}')

    # Mutual eating: norm_f eats norm_e's dish, and norm_e eats norm_f's hospitality dish!
    st_e1, out_e1 = norm_f.post('eat', {'dish': dish_e1})
    check('norm_f eats norm_e dish and gains kinship',
          st_e1 == 200 and out_e1.get('hearts', 0) > 0 and out_e1.get('kinship', 0) >= 8, f'{st_e1} {out_e1}')
    st_e2, out_e2 = norm_e.post('eat', {'dish': dish_f1})
    check('norm_e mutually eats norm_f hospitality dish and shared kinship compounds',
          st_e2 == 200 and out_e2.get('hearts', 0) > 0 and out_e2.get('kinship', 0) > out_e1.get('kinship', 0),
          f'{st_e2} {out_e2}')

    # Check host pond view exposes recentGuests & kinFriends
    st_p, out_p = norm_e.post('pond', {})
    check('own pond exposes recentGuests with eater name and kinship',
          st_p == 200 and any(g.get('name') == norm_f_name and g.get('kinship', 0) >= 14 for g in out_p.get('recentGuests', [])),
          str(out_p.get('recentGuests')))
    check('own pond exposes kinFriends summary',
          st_p == 200 and any(kf.get('name') == norm_f_name and kf.get('kinship', 0) >= 14 for kf in out_p.get('kinFriends', [])),
          str(out_p.get('kinFriends')))

    # Verify bilateral history notices:
    # - dev_b has my_steal & my_blast (with seen=1 so unseen stays 0!)
    st_me_db, out_me_db = dev_b.post('me', {})
    check('actor outbound notices (my_steal/my_blast) have seen=1 and do not spam unseen count',
          st_me_db == 200 and out_me_db.get('unseen') == 0, f'{st_me_db} {out_me_db}')
    st_nb, out_nb = dev_b.post('notices', {})
    nb_list = out_nb.get('notices', []) if st_nb == 200 else []
    my_steal_n = next((n for n in nb_list if n.get('kind') == 'my_steal'), None)
    my_blast_n = next((n for n in nb_list if n.get('kind') == 'my_blast'), None)
    check('raider receives my_steal actor history notice with target & species & seen=1',
          bool(my_steal_n) and my_steal_n.get('seen') == 1
          and my_steal_n.get('data', {}).get('target') == dev_a_name
          and bool(my_steal_n.get('data', {}).get('species')),
          str(my_steal_n))
    check('blaster receives my_blast actor history notice with target & count & seen=1',
          bool(my_blast_n) and my_blast_n.get('seen') == 1
          and my_blast_n.get('data', {}).get('target') == dev_a_name
          and my_blast_n.get('data', {}).get('count', 0) >= 1,
          str(my_blast_n))

    # - dev_a received victim notices ('stolen' & 'blasted' with seen=0)
    st_na, out_na = dev_a.post('notices', {})
    na_kinds = {n.get('kind') for n in out_na.get('notices', [])} if st_na == 200 else set()
    check('victim dev_a receives stolen and blasted notices',
          'stolen' in na_kinds and 'blasted' in na_kinds, str(na_kinds))

    # - norm_e and norm_f BOTH have 'meal' (host notice, seen=0) AND 'my_meal' (actor history, seen=1)!
    st_ne, out_ne = norm_e.post('notices', {})
    ne_list = out_ne.get('notices', []) if st_ne == 200 else []
    ne_meal = next((n for n in ne_list if n.get('kind') == 'meal'), None)
    ne_my_meal = next((n for n in ne_list if n.get('kind') == 'my_meal'), None)
    check('norm_e receives host meal notice (seen=0) when norm_f eats',
          bool(ne_meal) and ne_meal.get('seen') == 0 and ne_meal.get('data', {}).get('by') == norm_f_name,
          str(ne_meal))
    check('norm_e receives actor my_meal notice (seen=1) when eating at norm_f pond',
          bool(ne_my_meal) and ne_my_meal.get('seen') == 1
          and ne_my_meal.get('data', {}).get('target') == norm_f_name
          and ne_my_meal.get('data', {}).get('hearts', 0) > 0,
          str(ne_my_meal))

    st_nf, out_nf = norm_f.post('notices', {})
    nf_list = out_nf.get('notices', []) if st_nf == 200 else []
    nf_meal = next((n for n in nf_list if n.get('kind') == 'meal'), None)
    nf_my_meal = next((n for n in nf_list if n.get('kind') == 'my_meal'), None)
    nf_my_blast = next((n for n in nf_list if n.get('kind') == 'my_blast'), None)
    check('norm_f receives both host meal (seen=0), actor my_meal (seen=1), and actor my_blast (seen=1)',
          bool(nf_meal) and nf_meal.get('seen') == 0
          and bool(nf_my_meal) and nf_my_meal.get('seen') == 1 and nf_my_meal.get('data', {}).get('target') == norm_e_name
          and bool(nf_my_blast) and nf_my_blast.get('seen') == 1 and nf_my_blast.get('data', {}).get('target') == norm_e_name,
          str([n.get('kind') for n in nf_list]))

    # Verify Neon/Postgres schema parity, ready-probe coverage, and numbered SQL translation.
    _run_postgres_parity_checks()
    time.sleep(0.6)

    # --- Wave-2B: billing catalog, sandbox fulfillment, monthly pass stacking, webhook HMAC
    st, out = a.post('billing_catalog', {})
    check('billing_catalog exposes sandbox compliance mode by default',
          st == 200 and out.get('mode') == 'sandbox' and len(out.get('catalog', [])) == 5,
          f'{st} {out}')
    check('billing_catalog exposes pass claim reward and iaa limits',
          st == 200 and out.get('dailyClaim', {}).get('reward', {}).get('coins') == 6000
          and out.get('iaa', {}).get('limits', {}).get('chum_refill') == 3,
          f'{st} {out}')

    idem = f'idem_{int(time.time() * 1000)}'
    st1, out1 = a.post('order_create', {'sku': 'starter_pack_v1', 'idempotency_key': idem, 'client_channel': 'social_test'})
    st2, out2 = a.post('order_create', {'sku': 'starter_pack_v1', 'idempotency_key': idem, 'client_channel': 'social_test'})
    starter_order = out1.get('order', {}).get('orderId') if st1 == 200 else None
    check('order_create is idempotent for the same key',
          st1 == 200 and st2 == 200 and starter_order and starter_order == out2.get('order', {}).get('orderId'),
          f'{st1} {out1} / {st2} {out2}')

    st, out = a.post('order_complete_sandbox', {'order_id': starter_order})
    check('starter pack sandbox completion fulfills and grants rewards',
          st == 200 and out.get('order', {}).get('status') == 'fulfilled'
          and out.get('grants', {}).get('coins') == 38000
          and out.get('grants', {}).get('chum') == 15
          and out.get('entitlements', {}).get('starterPack') is True,
          f'{st} {out}')
    st, save_after_starter, out = save_pull_full(a)
    starter_ent = save_after_starter.get('entitlements', {}) if isinstance(save_after_starter, dict) else {}
    check('starter pack persists into cloud save entitlements',
          st == 200 and starter_ent.get('starterPack') is True
          and (starter_ent.get('cosmetics') or {}).get('rod_bamboo_gilt') is True,
          f'{st} {out}')
    st, out = a.post('order_create', {'sku': 'starter_pack_v1', 'idempotency_key': idem + '_second'})
    check('starter pack is limited to one purchase per account',
          st == 409 and out.get('error') == 'owned',
          f'{st} {out}')

    st, save_before_pass, out = save_pull_full(a)
    pass_before = int((save_before_pass.get('entitlements') or {}).get('monthlyPassUntil') or 0)
    st, out = a.post('order_create', {'sku': 'monthly_pass_30d', 'idempotency_key': idem + '_pass1'})
    pass_order_1 = out.get('order', {}).get('orderId') if st == 200 else None
    st, out = a.post('order_complete_sandbox', {'order_id': pass_order_1})
    pass_until_1 = int((out.get('entitlements') or {}).get('monthlyPassUntil') or 0) if st == 200 else 0
    st, out = a.post('order_create', {'sku': 'monthly_pass_30d', 'idempotency_key': idem + '_pass2'})
    pass_order_2 = out.get('order', {}).get('orderId') if st == 200 else None
    st, out = a.post('order_complete_sandbox', {'order_id': pass_order_2})
    pass_until_2 = int((out.get('entitlements') or {}).get('monthlyPassUntil') or 0) if st == 200 else 0
    check('monthly pass stacks by a full second 30-day block',
          pass_until_1 > int(time.time()) and pass_until_2 >= pass_until_1 + (30 * 86400) - 5 and pass_until_1 >= pass_before,
          json.dumps({'before': pass_before, 'after1': pass_until_1, 'after2': pass_until_2}))

    st, save_before_claim, out = save_pull_full(a)
    coins_before_claim = int(save_before_claim.get('coins') or 0)
    chum_before_claim = int(save_before_claim.get('chum') or 0)
    st, out = a.post('billing_claim_daily', {})
    check('billing_claim_daily pays out once while monthly pass is active',
          st == 200 and out.get('reward', {}).get('coins') == 6000
          and out.get('reward', {}).get('chum') == 5
          and out.get('entitlements', {}).get('lastDailyPassClaim'),
          f'{st} {out}')
    st, save_after_claim, out = save_pull_full(a)
    check('daily pass claim persists to cloud save wallet and claim day',
          st == 200
          and int(save_after_claim.get('coins') or 0) >= coins_before_claim + 6000
          and int(save_after_claim.get('chum') or 0) >= chum_before_claim + 5
          and (save_after_claim.get('entitlements') or {}).get('lastDailyPassClaim') == BILLING.utc_day(),
          f'{st} {out}')
    st, out = a.post('billing_claim_daily', {})
    check('billing_claim_daily rejects a second claim on the same UTC day',
          st == 409 and out.get('error') == 'claimed',
          f'{st} {out}')

    st, out = a.post('iaa_reward_claim', {'slot': 'chum_refill'})
    check('iaa_reward_claim grants voluntary chum supply',
          st == 200 and out.get('reward', {}).get('chum') == 4 and out.get('usedToday') == 1,
          f'{st} {out}')

    stripe_order = insert_billing_order(a.user_id, 'season_pass_s1', 'stripe', f'stripe_{int(time.time() * 1000)}')
    stripe_mode = {
        'provider': 'stripe',
        'mode': 'stripe',
        'secret_key': STRIPE_SECRET_KEY,
        'webhook_secret': STRIPE_WEBHOOK_SECRET,
    }
    stripe_meta = BILLING.sign_checkout_metadata(stripe_order, a.user_id, 'season_pass_s1', stripe_mode)
    stripe_payload = {
        'id': f'evt_stripe_{int(time.time() * 1000)}',
        'type': 'checkout.session.completed',
        'data': {
            'object': {
                'id': 'cs_test_stripe_1',
                'payment_intent': 'pi_test_stripe_1',
                'payment_status': 'paid',
                'client_reference_id': stripe_order,
                'metadata': stripe_meta,
            }
        }
    }
    stripe_raw = json.dumps(stripe_payload, separators=(',', ':')).encode('utf-8')
    st, out = Client().post('billing_webhook', raw=stripe_raw, headers={'Stripe-Signature': stripe_sig(stripe_raw, STRIPE_WEBHOOK_SECRET)})
    check('Stripe webhook HMAC validates and fulfills season pass order',
          st == 200 and out.get('processed') is True and out.get('duplicate') is False
          and out.get('entitlements', {}).get('seasonPassS1') is True,
          f'{st} {out}')
    st, out = Client().post('billing_webhook', raw=stripe_raw, headers={'Stripe-Signature': stripe_sig(stripe_raw, STRIPE_WEBHOOK_SECRET)})
    check('Stripe webhook replay is rejected as a duplicate event',
          st == 200 and out.get('duplicate') is True and out.get('processed') is False,
          f'{st} {out}')
    st, out = Client().post('billing_webhook', raw=stripe_raw, headers={'Stripe-Signature': 't=1,v1=deadbeef'})
    check('Stripe webhook with forged signature is refused',
          st == 403 and out.get('error') == 'sig',
          f'{st} {out}')

    paddle_order = insert_billing_order(a.user_id, 'cosmetic_pet_wardrobe', 'paddle', f'paddle_{int(time.time() * 1000)}')
    paddle_mode = {
        'provider': 'paddle',
        'mode': 'paddle',
        'api_key': os.environ.get('PADDLE_API_KEY', ''),
        'webhook_secret': PADDLE_WEBHOOK_SECRET,
    }
    paddle_meta = BILLING.sign_checkout_metadata(paddle_order, a.user_id, 'cosmetic_pet_wardrobe', paddle_mode)
    paddle_payload = {
        'event_id': f'evt_paddle_{int(time.time() * 1000)}',
        'event_type': 'transaction.paid',
        'data': {
            'id': 'txn_paddle_1',
            'status': 'paid',
            'custom_data': paddle_meta,
        }
    }
    paddle_raw = json.dumps(paddle_payload, separators=(',', ':')).encode('utf-8')
    st, out = Client().post('billing_webhook', raw=paddle_raw, headers={'Paddle-Signature': paddle_sig(paddle_raw, PADDLE_WEBHOOK_SECRET)})
    check('Paddle webhook HMAC validates and fulfills cosmetic order',
          st == 200 and out.get('processed') is True and (out.get('entitlements', {}).get('cosmetics') or {}).get('pet_wardrobe_festive') is True,
          f'{st} {out}')
    st, out = Client().post('billing_webhook', raw=paddle_raw, headers={'Paddle-Signature': paddle_sig(paddle_raw, PADDLE_WEBHOOK_SECRET)})
    check('Paddle webhook replay is rejected as a duplicate event',
          st == 200 and out.get('duplicate') is True and out.get('processed') is False,
          f'{st} {out}')
    st, out = Client().post('billing_webhook', raw=paddle_raw, headers={'Paddle-Signature': 'ts=1;h1=deadbeef'})
    check('Paddle webhook with forged signature is refused',
          st == 403 and out.get('error') == 'sig',
          f'{st} {out}')

    # --- chaos: stale save resurrection guard after steal / blast
    stale_owner = register(name('staleo'))
    stale_raider = register(name('staler'))
    for _ in range(3):
        fish(stale_raider)
    st, out, stale_catch = keep_fish(stale_owner, species='crucian', spot='reservoir', mode='tai')
    stale_fish = out.get('fish') if st == 200 else None
    st, own_pond = stale_owner.post('pond', {})
    stale_row = next((x for x in own_pond.get('fish', []) if x.get('id') == stale_fish), {}) if st == 200 else {}
    stale_item = {
        'kind': 'fish',
        'id': stale_row.get('species'),
        'weightKg': stale_row.get('kg'),
        'q': stale_row.get('q'),
        'serverCatch': stale_catch,
        'pondId': stale_fish,
        'guarded': False,
    }
    st, out = save_push_aquarium(stale_owner, [stale_item])
    check('stale-owner save_push seeds 1 pond fish cleanly',
          st == 200 and out.get('authoritativeAliveCount') == 1 and stale_fish in out.get('authoritativeAlivePondIds', []),
          f'{st} {out}')
    st, out = stale_raider.post('steal', {'owner': stale_owner.user_id, 'fish': stale_fish})
    check('stale-owner victim fish can be stolen before stale save replay', st == 200 and out.get('ok'), f'{st} {out}')
    st, out = save_push_aquarium(stale_owner, [dict(stale_item)])
    check('stale save_push after steal prunes robbed fish and reports authority',
          st == 200
          and out.get('authoritativeAliveCount') == 0
          and stale_fish in out.get('prunedPondIds', [])
          and stale_catch in out.get('prunedCatchIds', [])
          and len(out.get('save', {}).get('aquarium', [])) == 0,
          f'{st} {out}')
    st, out = stale_owner.post('save_pull', {})
    check('save_pull stays pruned after stale steal replay attempt',
          st == 200 and len(out.get('save', {}).get('aquarium', [])) == 0 and out.get('authoritativeAliveCount') == 0,
          f'{st} {out}')

    blast_owner = register(name('blasto'), dev=True)
    blast_raider = register(name('blastr'), dev=True)
    st, out, blast_catch = keep_fish(blast_owner, species='koi', spot='villa', mode='tai')
    blast_fish = out.get('fish') if st == 200 else None
    st, own_pond = blast_owner.post('pond', {})
    blast_row = next((x for x in own_pond.get('fish', []) if x.get('id') == blast_fish), {}) if st == 200 else {}
    blast_item = {
        'kind': 'fish',
        'id': blast_row.get('species'),
        'weightKg': blast_row.get('kg'),
        'q': blast_row.get('q'),
        'serverCatch': blast_catch,
        'pondId': blast_fish,
        'guarded': False,
    }
    st, out = save_push_aquarium(blast_owner, [blast_item])
    check('blast-owner save_push reports 1 authoritative pond fish before blast', st == 200 and out.get('authoritativeAliveCount') == 1, f'{st} {out}')
    st, out = blast_raider.post('blast', {'owner': blast_owner.user_id})
    blast_dead = out.get('dead', []) if st == 200 else []
    check('blast-owner fish can be blasted before stale save replay', st == 200 and len(blast_dead) == 1, f'{st} {out}')
    st, out = save_push_aquarium(blast_owner, [dict(blast_item)])
    check('stale save_push after blast prunes dead fish and reports authority',
          st == 200
          and out.get('authoritativeAliveCount') == 0
          and blast_fish in out.get('prunedPondIds', [])
          and blast_catch in out.get('prunedCatchIds', [])
          and len(out.get('save', {}).get('aquarium', [])) == 0,
          f'{st} {out}')

    # --- chaos: account-switch / stale cross-account save isolation
    iso_a = register(name('isoa'))
    iso_b = register(name('isob'))
    st, out = iso_b.post('save_push', {'save': {'cloudUid': iso_b.user_id, 'cloudAccount': iso_b.account, 'coins': 22, 'aquarium': []}})
    check('baseline save_push for account-switch isolation succeeds', st == 200, f'{st} {out}')
    st, out = iso_b.post('save_push', {'save': {'cloudUid': iso_a.user_id, 'cloudAccount': iso_a.account, 'coins': 7777, 'aquarium': []}})
    check('cross-account stale save is blocked server-side', st == 409 and out.get('error') == 'account_mismatch', f'{st} {out}')
    st, out = iso_b.post('save_pull', {})
    check('blocked cross-account stale save leaves target account intact',
          st == 200 and out.get('save', {}).get('cloudUid') == iso_b.user_id and out.get('save', {}).get('cloudUid') != iso_a.user_id,
          f'{st} {out}')

    # --- chaos: 10-thread simultaneous steal race on one fish (dev sandbox, zero cooldown)
    race_owner = register(name('raceo'), dev=True)
    raiders = [register(name(f'race{i}'), dev=True) for i in range(10)]
    st, out, _ = keep_fish(race_owner, species='crucian', spot='reservoir', mode='tai')
    race_fish = out.get('fish') if st == 200 else None
    go = threading.Event()
    def steal_once(cl):
        go.wait()
        return cl.post('steal', {'owner': race_owner.user_id, 'fish': race_fish})
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        futures = [ex.submit(steal_once, cl) for cl in raiders]
        go.set()
        steal_results = [f.result() for f in futures]
    win_count = sum(1 for st_i, out_i in steal_results if st_i == 200 and out_i.get('ok'))
    miss_count = sum(1 for st_i, out_i in steal_results if st_i == 409 and out_i.get('error') == 'gone')
    check('10-thread steal race has exactly 1 winner', win_count == 1, str(steal_results))
    check('10-thread steal race has 9 clean misses', miss_count == 9, str(steal_results))
    check('10-thread steal race returns no 5xx or malformed responses',
          all(st_i in (200, 409) for st_i, _ in steal_results),
          str([st_i for st_i, _ in steal_results]))
    alive_sum, alive_map = total_alive_for([race_owner.user_id] + [cl.user_id for cl in raiders])
    check('10-thread steal race conserves total alive fish exactly', alive_sum == 1, str(alive_map))

    # --- chaos: simultaneous steal vs blast serialization on one fish
    duel_owner = register(name('duelo'), dev=True)
    duel_steal = register(name('duels'), dev=True)
    duel_blast = register(name('duelb'), dev=True)
    st, out, _ = keep_fish(duel_owner, species='koi', spot='villa', mode='tai')
    duel_fish = out.get('fish') if st == 200 else None
    go = threading.Event()
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        fs = ex.submit(lambda: (go.wait(), duel_steal.post('steal', {'owner': duel_owner.user_id, 'fish': duel_fish}))[1])
        fb = ex.submit(lambda: (go.wait(), duel_blast.post('blast', {'owner': duel_owner.user_id}))[1])
        go.set()
        steal_r = fs.result()
        blast_r = fb.result()
    steal_win = steal_r[0] == 200 and steal_r[1].get('ok')
    blast_kill = blast_r[0] == 200 and len(blast_r[1].get('dead', [])) == 1
    check('steal-vs-blast race serializes to exactly one fish outcome',
          int(bool(steal_win)) + int(bool(blast_kill)) == 1,
          f'steal={steal_r} blast={blast_r}')
    check('steal-vs-blast race returns no 500s',
          steal_r[0] in (200, 409) and blast_r[0] in (200, 409),
          f'steal={steal_r[0]} blast={blast_r[0]}')

    # --- chaos: presence / spot isolation, migration, stale TTL, catch broadcast sync
    swim_a = register(name('swima'))
    swim_b = register(name('swimb'))
    swim_c = register(name('swimc'))
    swim_d = register(name('swimd'))
    def touch_presence(cl, spot, mode='tai', report=None):
        body = {'presence': {'spot': spot, 'mode': mode, 'devMode': bool(cl.dev)}}
        if report:
            body['presence']['report'] = report
        return cl.post('me', body)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        results = list(ex.map(lambda args: touch_presence(*args), [
            (swim_a, 'reservoir', 'tai', None),
            (swim_b, 'reservoir', 'fly', None),
            (swim_c, 'harbor', 'sea', None),
            (swim_d, 'ditch', 'tai', None),
        ]))
    check('4 anglers can publish concurrent presence without 500s', all(st == 200 for st, _ in results), str(results))
    st, out = touch_presence(swim_a, 'reservoir', 'tai')
    live_others = out.get('live', {}).get('others', []) if st == 200 else []
    live_ids = {x.get('id') for x in live_others}
    check('reservoir live view includes same-spot angler and excludes harbor/ditch anglers',
          st == 200 and swim_b.user_id in live_ids and swim_c.user_id not in live_ids and swim_d.user_id not in live_ids,
          f'{st} {out}')
    st, out = touch_presence(swim_b, 'harbor', 'sea')
    check('spot switch migration updates mover to harbor immediately', st == 200 and out.get('live', {}).get('spot') == 'harbor', f'{st} {out}')
    st, out = touch_presence(swim_a, 'reservoir', 'tai')
    live_ids = {x.get('id') for x in out.get('live', {}).get('others', [])} if st == 200 else set()
    check('reservoir live view drops switched angler immediately', st == 200 and swim_b.user_id not in live_ids, f'{st} {out}')
    st, out = touch_presence(swim_c, 'harbor', 'sea')
    harbor_ids = {x.get('id') for x in out.get('live', {}).get('others', [])}
    check('harbor live view picks up migrated angler only in harbor', st == 200 and out.get('live', {}).get('count') == 2 and swim_b.user_id in harbor_ids, f'{st} {out}')
    force_presence_age(swim_b.user_id, 400)
    st, out = touch_presence(swim_c, 'harbor', 'sea')
    check('stale presence ages out of live harbor view cleanly', st == 200 and out.get('live', {}).get('count') == 1, f'{st} {out}')
    touch_presence(swim_d, 'reservoir', 'fly')
    touch_presence(swim_a, 'reservoir', 'tai', {'species': 'carp', 'kg': 4.2, 'spot': 'reservoir', 'mode': 'tai'})
    st, out = touch_presence(swim_d, 'reservoir', 'fly')
    recent = out.get('live', {}).get('recent', {}) if st == 200 else {}
    check('same-room catch report broadcasts to another angler in that room',
          st == 200 and recent.get('userId') == swim_a.user_id and recent.get('species') == 'carp' and abs(float(recent.get('kg') or 0) - 4.2) < 0.01,
          f'{st} {out}')
    st, out = touch_presence(swim_c, 'harbor', 'sea')
    harbor_recent = out.get('live', {}).get('recent') if st == 200 else None
    check('cross-room catch report never leaks into another spot', st == 200 and not harbor_recent, f'{st} {out}')

    # --- chaos: leaderboard fairness + dev/public isolation
    board_owner = register(name('boardo'))
    board_raider = register(name('boardr'))
    board_dev = register(name('boardd'), dev=True)
    for _ in range(3):
        fish(board_raider)
    st, out, _ = fish(board_owner, species='marlin', spot='harbor', mode='sea')
    board_catch = out.get('catch') if st == 200 else None
    owner_biggest = catch_valid(board_owner, species='marlin', spot='harbor', mode='sea')['kg']
    st, out = board_owner.post('keep', {'catch': board_catch})
    board_fish = out.get('fish') if st == 200 else None
    st, out = board_raider.post('steal', {'owner': board_owner.user_id, 'fish': board_fish})
    check('leaderboard fairness setup steal succeeds', st == 200 and out.get('ok'), f'{st} {out}')
    st, out = board_raider.post('board', {'board': 'biggest', 'scope': 'all', 'page': 0, 'size': 20})
    owner_row = next((r for r in out.get('rows', []) if r.get('user') == board_owner.user_id), None) if st == 200 else None
    raider_row = next((r for r in out.get('rows', []) if r.get('user') == board_raider.user_id), None) if st == 200 else None
    check('stealing a giant fish does not forge raider personal-best leaderboard rank',
          st == 200 and owner_row and abs(float(owner_row.get('value') or 0) - owner_biggest) < 0.02
          and (not raider_row or float(raider_row.get('value') or 0) < owner_biggest - 0.01),
          f'{st} owner={owner_row} raider={raider_row}')
    st, out, _ = fish(board_dev, species='bluefin', spot='harbor', mode='sea')
    check('dev account can still land a sandbox fish for dev-only boards', st == 200 and out.get('catch'), f'{st} {out}')
    st, out = board_owner.post('board', {'board': 'biggest', 'scope': 'all', 'page': 0, 'size': 30})
    pub_names = [r.get('name') for r in out.get('rows', [])] if st == 200 else []
    check('public leaderboard hides dev-sandbox anglers from normal players', st == 200 and board_dev.account not in pub_names, f'{st} {out}')
    board_owner_dev_view = Client(dev=True)
    board_owner_dev_view.token = board_owner.token
    st, out = board_owner_dev_view.post('board', {'board': 'biggest', 'scope': 'all', 'page': 0, 'size': 30, 'boardMode': 'public'})
    owner_public_dev_view = next((r for r in out.get('rows', []) if r.get('user') == board_owner.user_id), None) if st == 200 else None
    check('public leaderboard keeps a normal player visible even when that player later opens dev mode',
          st == 200 and owner_public_dev_view and abs(float(owner_public_dev_view.get('value') or 0) - owner_biggest) < 0.02,
          f'{st} {out}')
    st, out = board_dev.post('board', {'board': 'biggest', 'scope': 'all', 'page': 0, 'size': 30})
    dev_names = [r.get('name') for r in out.get('rows', [])] if st == 200 else []
    check('dev leaderboard view keeps sandbox anglers visible inside dev mode', st == 200 and board_dev.account in dev_names, f'{st} {out}')
    st, out = board_dev.post('board', {'board': 'biggest', 'scope': 'all', 'page': 0, 'size': 30, 'boardMode': 'public'})
    dev_pub_names = [r.get('name') for r in out.get('rows', [])] if st == 200 else []
    check('explicit public boardMode hides dev sandbox anglers even inside dev mode',
          st == 200 and board_dev.account not in dev_pub_names,
          f'{st} {out}')
    st, out = board_dev.post('board', {'board': 'biggest', 'scope': 'all', 'page': 0, 'size': 30, 'boardMode': 'dev'})
    dev_explicit_names = [r.get('name') for r in out.get('rows', [])] if st == 200 else []
    check('explicit dev boardMode keeps sandbox anglers visible inside dev mode',
          st == 200 and board_dev.account in dev_explicit_names,
          f'{st} {out}')

    # --- Wave-3A: real-player 3-seat arena lifecycle
    arena_a = register(name('arenaa'))
    arena_b = register(name('arenab'))
    arena_c = register(name('arenac'))
    st, out = arena_a.post('arena_create', {
        'title': 'Reservoir Triple',
        'spot': 'reservoir',
        'mode': 'tai',
        'maxPlayers': 3,
        'durationS': 180,
        'winRule': 'total_weight'
    })
    room = out.get('room', {}) if st == 200 else {}
    room_id = room.get('roomId')
    room_code = room.get('code')
    check('arena_create opens a 3-player reservoir room',
          st == 200 and room_id and room_code and room.get('maxPlayers') == 3 and room.get('playerCount') == 1,
          f'{st} {out}')
    st, out = arena_b.post('arena_join', {'code': room_code})
    check('arena_join accepts friend #1 into the host room',
          st == 200 and out.get('room', {}).get('playerCount') == 2,
          f'{st} {out}')
    st, out = arena_c.post('arena_join', {'roomId': room_id})
    check('arena_join accepts friend #2 into the host room',
          st == 200 and out.get('room', {}).get('playerCount') == 3,
          f'{st} {out}')
    st, out = arena_a.post('arena_list', {})
    list_room = next((r for r in out.get('rooms', []) if r.get('roomId') == room_id), None) if st == 200 else None
    check('arena_list advertises the waiting room publicly',
          st == 200 and list_room and list_room.get('playerCount') == 3 and list_room.get('state') == 'waiting',
          f'{st} {out}')
    st, out = arena_a.post('arena_ready', {'roomId': room_id, 'ready': True})
    check('arena_ready marks the host ready', st == 200 and out.get('room', {}).get('readyCount') >= 1, f'{st} {out}')
    st, out = arena_b.post('arena_ready', {'roomId': room_id, 'ready': True})
    check('arena_ready marks friend #1 ready', st == 200 and out.get('room', {}).get('readyCount') >= 2, f'{st} {out}')
    st, out = arena_c.post('arena_ready', {'roomId': room_id, 'ready': True})
    check('arena_ready marks friend #2 ready', st == 200 and out.get('room', {}).get('readyCount') == 3, f'{st} {out}')
    st, out = arena_a.post('arena_start', {'roomId': room_id})
    started_room = out.get('room', {}) if st == 200 else {}
    check('arena_start launches the room once all three players are ready',
          st == 200 and started_room.get('state') == 'active' and started_room.get('playerCount') == 3,
          f'{st} {out}')

    st_a, out_a, _ = fish(arena_a, species='blackcarp', spot='reservoir', mode='tai')
    st_b, out_b, _ = fish(arena_b, species='carp', spot='reservoir', mode='tai')
    st_c, out_c, _ = fish(arena_c, species='crucian', spot='reservoir', mode='tai')
    catch_a = out_a.get('catch') if st_a == 200 else None
    catch_b = out_b.get('catch') if st_b == 200 else None
    catch_c = out_c.get('catch') if st_c == 200 else None
    check('arena fish landings succeed for all 3 real players',
          st_a == 200 and st_b == 200 and st_c == 200 and catch_a and catch_b and catch_c,
          f'a={st_a} {out_a} b={st_b} {out_b} c={st_c} {out_c}')

    st, out = arena_a.post('arena_catch', {'roomId': room_id, 'catchId': catch_a})
    room_after_a = out.get('room', {}) if st == 200 else {}
    me_a = room_after_a.get('me') or {}
    check('arena_catch counts the host landed fish into live match standings',
          st == 200 and me_a.get('fishCount') == 1 and me_a.get('totalKg', 0) > 0,
          f'{st} {out}')
    st, out = arena_b.post('arena_catch', {'roomId': room_id, 'catchId': catch_b})
    room_after_b = out.get('room', {}) if st == 200 else {}
    me_b = room_after_b.get('me') or {}
    check('arena_catch counts friend #1 landed fish into live match standings',
          st == 200 and me_b.get('fishCount') == 1 and me_b.get('totalKg', 0) > 0,
          f'{st} {out}')
    st, out = arena_c.post('arena_catch', {'roomId': room_id, 'catchId': catch_c})
    room_after_c = out.get('room', {}) if st == 200 else {}
    me_c = room_after_c.get('me') or {}
    check('arena_catch counts friend #2 landed fish into live match standings',
          st == 200 and me_c.get('fishCount') == 1 and me_c.get('totalKg', 0) > 0,
          f'{st} {out}')

    st, out = arena_a.post('arena_upgrade', {'roomId': room_id, 'upgrade': 'chum', 'payWith': 'fish'})
    me_after_fish_upgrade = out.get('room', {}).get('me', {}) if st == 200 else {}
    check('arena_upgrade can buy a tactical chum pulse using one arena fish',
          st == 200 and me_after_fish_upgrade.get('chumUntil', 0) > 0 and me_after_fish_upgrade.get('fishCount') == 0,
          f'{st} {out}')
    st, out = arena_b.post('arena_upgrade', {'roomId': room_id, 'upgrade': 'chum', 'payWith': 'coins'})
    me_after_coin_upgrade = out.get('room', {}).get('me', {}) if st == 200 else {}
    check('arena_upgrade can buy a tactical chum pulse using personal cloud coins',
          st == 200 and me_after_coin_upgrade.get('chumUntil', 0) > 0 and int(out.get('coinsAfter') or 0) < 700,
          f'{st} {out}')

    db_exec('UPDATE arena_rooms SET ends_at=? WHERE room_id=?', (time.time() - 1, room_id))
    st, out = arena_a.post('arena_state', {'roomId': room_id})
    settled_room = out.get('room', {}) if st == 200 else {}
    check('arena_state auto-settles the room once ends_at has elapsed',
          st == 200 and settled_room.get('state') == 'finished' and settled_room.get('winnerId') == arena_a.user_id,
          f'{st} {out}')
    st, save_after_arena_a, out = save_pull_full(arena_a)
    check('arena winner settlement writes prize coins back into the cloud save',
          st == 200 and int(save_after_arena_a.get('coins') or 0) > 700,
          f'{st} {out}')
    check('arena finished room keeps a 3-player podium summary',
          st == 200 and len(settled_room.get('podium', [])) == 3,
          f'{st} {settled_room}')
    st, out = arena_a.post('arena_leave', {'roomId': room_id})
    check('arena_leave can close out a finished room cleanly', st == 200 and out.get('ok'), f'{st} {out}')

    # Let the shared per-IP request bucket refill before protocol / logout hardening checks.
    time.sleep(26.0)

    # --- protocol
    # hooking faster than fish bite
    codes = [a.post('hook', catch_valid(a))[0] for _ in range(16)]
    check('hook endpoint stays stable under repeated calls', all(code in (200, 429) for code in codes), str(codes))

    st, out = a.post('me', raw=b'not json')
    check('a body that is not JSON is refused', st == 400, f'{st} {out}')
    st, out = a.post('me', raw=json.dumps({'x': 'y' * 20000}).encode())
    check('an oversized body is refused', st == 413, f'{st} {out}')
    st, out = a.post('me', {}, headers={'Origin': 'http://evil.example'})
    check('a cross-site request is refused', st == 403, f'{st} {out}')
    st, out = a.post('me', {}, headers={'Content-Type': 'text/plain'})
    check('a form POST is refused', st == 415, f'{st} {out}')
    st, out = a.post('nope', {})
    check('an unknown endpoint is a JSON 404', st == 404 and 'error' in out, f'{st} {out}')
    tok = a.token
    st, out = a.post('logout', {})
    check('logout ends the session', st == 200, f'{st} {out}')
    st, out = Client().post('me', {}, token=tok)
    check('the token is dead after logout', st == 401, f'{st} {out}')

    # --- SW v30 presence_pulse: real players, is_dev isolation, zero bots, trophy feed
    VALID_PULSE_SPOTS = {'ditch', 'reservoir', 'villa', 'surge', 'harbor', 'stream', 'ice', 'coast'}
    guest_st, guest_out = Client().post('presence_pulse', {})
    guest_spots = guest_out.get('spots') or {}
    guest_names = [t.get('userName') for t in (guest_out.get('recentTrophies') or [])]
    check(
        'unauthenticated presence_pulse fail-opens with zero bots and no same-spot peers',
        guest_st == 200 and guest_out.get('ok') is True
        and guest_out.get('sameSpotPeers') == []
        and set(guest_spots).issubset(VALID_PULSE_SPOTS)
        and all(isinstance(n, str) and n and not re.search(r'bot|npc|dummy|fake|robot', n, re.I) for n in guest_names),
        f'{guest_st} {guest_out}',
    )
    pulse_a = register(name('plsa'))
    pulse_b = register(name('plsb'))
    st, before = pulse_a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    check('presence_pulse answers ok for a signed-in angler', st == 200 and before.get('ok') is True, f'{st} {before}')
    n_before = int((before.get('spots') or {}).get('reservoir') or 0)
    st, _ = pulse_b.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    st, out = pulse_a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    spots = out.get('spots') or {}
    peers = out.get('sameSpotPeers') or []
    peer_ids = {p.get('id') for p in peers}
    peer_names = [p.get('name') for p in peers]
    check(
        'presence_pulse reservoir count includes both new real anglers',
        st == 200 and int(spots.get('reservoir') or 0) >= n_before + 1 and set(spots).issubset(VALID_PULSE_SPOTS),
        f'{st} n_before={n_before} {out}',
    )
    check(
        'sameSpotPeers lists the other real player and zero bots',
        pulse_b.user_id in peer_ids and pulse_a.user_id not in peer_ids
        and all(isinstance(n, str) and n and not re.search(r'bot|npc|dummy|fake|robot', n, re.I) for n in peer_names),
        f'{st} {out}',
    )
    st, out = pulse_a.post('presence_pulse', {'spot': 'neighbor', 'mode': 'raid'})
    check(
        'presence_pulse ignores raid/neighbor spots (no fake occupancy)',
        st == 200 and out.get('ok') is True and 'neighbor' not in (out.get('spots') or {}),
        f'{st} {out}',
    )
    pulse_a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    st, snap = pulse_a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    n_norm = int((snap.get('spots') or {}).get('reservoir') or 0)
    st, dout = board_dev.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai', 'devMode': True})
    check(
        'dev presence_pulse is sandboxed away from normal reservoir anglers',
        st == 200 and dout.get('ok') is True
        and all(p.get('id') != pulse_a.user_id and p.get('id') != pulse_b.user_id for p in (dout.get('sameSpotPeers') or [])),
        f'{st} {dout}',
    )
    st, out = pulse_a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    check(
        'normal presence_pulse does not count the dev sandbox angler',
        st == 200 and int((out.get('spots') or {}).get('reservoir') or 0) == n_norm
        and all(p.get('id') != board_dev.user_id for p in (out.get('sameSpotPeers') or [])),
        f'{st} {out}',
    )
    st, land_out, _ = fish(pulse_b, species='grasscarp', spot='reservoir', mode='tai', wait=True, dev=False)
    check('presence trophy setup lands a real grasscarp', st == 200 and land_out.get('catch'), f'{st} {land_out}')
    trophy_id = land_out.get('catch') if st == 200 else None
    st, out = pulse_a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    trophies = out.get('recentTrophies') or []
    hit = next((t for t in trophies if t.get('catchId') == trophy_id), None)
    check(
        'presence_pulse broadcasts the real-player trophy to the same sandbox',
        st == 200 and hit and hit.get('userId') == pulse_b.user_id
        and hit.get('species') == 'grasscarp' and float(hit.get('weightKg') or 0) >= 3.0
        and len([t for t in trophies if t.get('catchId') == trophy_id]) == 1,
        f'{st} {out}',
    )
    st, land_dev, _ = fish(board_dev, species='grasscarp', spot='reservoir', mode='tai', wait=True)
    check('dev sandbox can still land a trophy grasscarp', st == 200 and land_dev.get('catch'), f'{st} {land_dev}')
    st, out = pulse_a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai'})
    trophies = out.get('recentTrophies') or []
    check(
        'normal presence_pulse hides dev-sandbox trophy catches',
        st == 200 and all(t.get('userId') != board_dev.user_id and t.get('catchId') != land_dev.get('catch') for t in trophies),
        f'{st} {out}',
    )
    st, out = board_dev.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai', 'devMode': True})
    trophies = out.get('recentTrophies') or []
    check(
        'dev presence_pulse sees only sandbox trophies',
        st == 200 and any(t.get('catchId') == land_dev.get('catch') for t in trophies)
        and all(t.get('catchId') != trophy_id for t in trophies),
        f'{st} {out}',
    )

    st, body = a.get('/server_slimshi/data_slimshi/social_slimshi.db')
    check('the server records are not served', st == 404, str(st))
    st, body = a.get('/server_slimshi/api_slimshi.py')
    check('the server code is not served', st == 404, str(st))
    st, body = a.get('/.hidden')
    check('dotfiles are not served', st == 404, str(st))

    # a request flood from one address gets 429 before it reaches the store
    codes = [Client().get('/api/ping')[0] for _ in range(160)]
    check('a request flood is cut off', 429 in codes, str(sorted(set(codes))))

    bad = [c for c in checks if not c[1]]
    print(f'\n{len(checks) - len(bad)}/{len(checks)} checks passed')
    for label, _, detail in bad:
        print('  FAILED:', label, detail)
    return 1 if bad else 0


def serve():
    global URL, SERVER_DATA_DIR
    port = int(URL.rsplit(':', 1)[1].strip('/'))
    with socket.socket() as so:
        if so.connect_ex(('127.0.0.1', port)) == 0:
            if '--url' in sys.argv:
                raise SystemExit('port is already in use: pick a free one, or pass --running')
            with socket.socket() as free_so:
                free_so.bind(('127.0.0.1', 0))
                port = free_so.getsockname()[1]
            URL = f'http://127.0.0.1:{port}'
    """Start our own server on the port in URL with an empty records folder; stop it after."""
    game = GAME
    if '--game' in sys.argv:
        game = sys.argv[sys.argv.index('--game') + 1]
    work_root = SOCIAL_WORK_ROOT if game == GAME else os.path.join(game, 'tmp_work_slimshi', 'w3a_arena_slimshi', 'social_test_runtime_slimshi')
    if os.path.isdir(work_root):
        shutil.rmtree(work_root, ignore_errors=True)
    os.makedirs(work_root, exist_ok=True)
    data = os.path.join(work_root, f'data_{int(time.time() * 1000)}_{os.getpid()}_slimshi')
    os.makedirs(data, exist_ok=True)
    SERVER_DATA_DIR = data
    env = dict(
        os.environ,
        FIDA_TICKET_TTL_SLIMSHI='5',
        FIDA_BILLING_MODE_SLIMSHI='sandbox',
        STRIPE_SECRET_KEY=STRIPE_SECRET_KEY,
        STRIPE_WEBHOOK_SECRET=STRIPE_WEBHOOK_SECRET,
        PADDLE_WEBHOOK_SECRET=PADDLE_WEBHOOK_SECRET,
        PYTHONPYCACHEPREFIX=os.path.join(work_root, 'pycache_slimshi'),
    )
    p = subprocess.Popen([sys.executable, os.path.join(game, 'tools_slimshi', 'serve_slimshi.py'), str(port), '127.0.0.1',
                          '--social', '--data', data], env=env)
    for _ in range(50):
        try:
            urllib.request.urlopen(URL + '/api/ping', timeout=1)
            break
        except Exception:
            time.sleep(0.1)
    return p, work_root


if __name__ == '__main__':
    if '--running' in sys.argv:          # test a server someone else started
        sys.exit(main())
    proc, work_root = serve()
    try:
        code = main()
    finally:
        proc.terminate()
        proc.wait(5)
        shutil.rmtree(work_root, ignore_errors=True)
    sys.exit(code)
