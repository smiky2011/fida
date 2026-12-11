"""Cloud database adapters for Fida Social & Player Save API.

Priority order (automatic, zero manual code changes):
  1. POSTGRES_URL or DATABASE_URL -> PgStore (Vercel Marketplace Neon / Supabase / standard Postgres)
  2. TURSO_DATABASE_URL           -> TursoStore (Turso libSQL HTTP v2 pipeline, zero pip deps)
  3. BLOB_READ_WRITE_TOKEN        -> BlobSqliteStore (Vercel 1st-party Blob persistent SQLite snapshot)
  4. Local / Vercel instant mode  -> Store (local SQLite in server_slimshi/data_slimshi, or /tmp on Vercel)
"""
import base64
import http.client
import json
import os
import re
import sqlite3
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlparse

from store_slimshi import SCHEMA, Store


class FlexRow:
    """Supports dict-key access (row['id']), positional index (row[0]), and dict(row)."""
    __slots__ = ('_cols', '_vals', '_map')

    def __init__(self, cols, vals):
        self._cols = tuple(cols)
        self._vals = tuple(vals)
        self._map = dict(zip(self._cols, self._vals))

    def __getitem__(self, key):
        if isinstance(key, int):
            return self._vals[key]
        return self._map[key]

    def get(self, key, default=None):
        return self._map.get(key, default)

    def keys(self):
        return self._cols

    def items(self):
        return self._map.items()

    def __iter__(self):
        return iter(self._cols)

    def __contains__(self, key):
        return key in self._map


class ExecResult:
    __slots__ = ('rows', 'lastrowid', 'rowcount')

    def __init__(self, rows=(), lastrowid=None, rowcount=0):
        self.rows = list(rows)
        self.lastrowid = lastrowid
        self.rowcount = rowcount

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return list(self.rows)


# ====================================================================
# 1. Vercel Postgres / Neon Adapter (psycopg v3)
# ====================================================================

PG_SCHEMA = [
    """CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, nkey TEXT NOT NULL UNIQUE,
      salt BYTEA NOT NULL, hash BYTEA NOT NULL, iters INTEGER NOT NULL,
      created DOUBLE PRECISION NOT NULL, is_dev INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS sessions (
      tok TEXT PRIMARY KEY, user_id BIGINT NOT NULL, created DOUBLE PRECISION NOT NULL, expires DOUBLE PRECISION NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)",
    """CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY, user_id BIGINT NOT NULL, species TEXT NOT NULL, kg DOUBLE PRECISION NOT NULL,
      cm DOUBLE PRECISION NOT NULL, q INTEGER NOT NULL, spot TEXT NOT NULL, mode TEXT NOT NULL,
      created DOUBLE PRECISION NOT NULL, state TEXT NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS tickets_user ON tickets(user_id, created)",
    """CREATE TABLE IF NOT EXISTS catches (
      id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, ticket TEXT NOT NULL UNIQUE, species TEXT NOT NULL,
      kg DOUBLE PRECISION NOT NULL, cm DOUBLE PRECISION NOT NULL, q INTEGER NOT NULL, spot TEXT NOT NULL,
      mode TEXT NOT NULL, at DOUBLE PRECISION NOT NULL, state TEXT NOT NULL, used TEXT,
      is_dev INTEGER NOT NULL DEFAULT 0)""",
    "CREATE INDEX IF NOT EXISTS catches_user ON catches(user_id, state, at)",
    "CREATE INDEX IF NOT EXISTS catches_at ON catches(state, at)",
    """CREATE TABLE IF NOT EXISTS pond (
      id BIGSERIAL PRIMARY KEY, owner_id BIGINT NOT NULL, catcher_id BIGINT NOT NULL, catch_id BIGINT,
      species TEXT NOT NULL, kg DOUBLE PRECISION NOT NULL, cm DOUBLE PRECISION NOT NULL, q INTEGER NOT NULL,
      kept DOUBLE PRECISION NOT NULL, state TEXT NOT NULL, guarded INTEGER NOT NULL DEFAULT 0,
      guard_at DOUBLE PRECISION NOT NULL DEFAULT 0, stolen_from BIGINT, gone_at DOUBLE PRECISION)""",
    "CREATE INDEX IF NOT EXISTS pond_owner ON pond(owner_id, state)",
    """CREATE TABLE IF NOT EXISTS carcasses (
      id BIGSERIAL PRIMARY KEY, holder_id BIGINT NOT NULL, victim_id BIGINT NOT NULL, pond_id BIGINT NOT NULL UNIQUE,
      species TEXT NOT NULL, kg DOUBLE PRECISION NOT NULL, q INTEGER NOT NULL, price INTEGER NOT NULL,
      at DOUBLE PRECISION NOT NULL, sold DOUBLE PRECISION)""",
    """CREATE TABLE IF NOT EXISTS raids (
      id BIGSERIAL PRIMARY KEY, raider_id BIGINT NOT NULL, owner_id BIGINT NOT NULL, kind TEXT NOT NULL,
      n INTEGER NOT NULL, at DOUBLE PRECISION NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS raids_pair ON raids(raider_id, owner_id, at)",
    "CREATE INDEX IF NOT EXISTS raids_owner ON raids(owner_id, at)",
    """CREATE TABLE IF NOT EXISTS dishes (
      id BIGSERIAL PRIMARY KEY, host_id BIGINT NOT NULL, catch_id BIGINT NOT NULL UNIQUE, kitchen TEXT NOT NULL,
      stars INTEGER NOT NULL, species TEXT NOT NULL, kg DOUBLE PRECISION NOT NULL, at DOUBLE PRECISION NOT NULL,
      eaten_by BIGINT, eaten_at DOUBLE PRECISION)""",
    "CREATE INDEX IF NOT EXISTS dishes_host ON dishes(host_id, eaten_by)",
    """CREATE TABLE IF NOT EXISTS kin (
      a BIGINT NOT NULL, b BIGINT NOT NULL, points DOUBLE PRECISION NOT NULL, PRIMARY KEY (a, b))""",
    """CREATE TABLE IF NOT EXISTS meals (
      id BIGSERIAL PRIMARY KEY, eater_id BIGINT NOT NULL, host_id BIGINT NOT NULL, dish_id BIGINT NOT NULL,
      hearts DOUBLE PRECISION NOT NULL, at DOUBLE PRECISION NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS meals_eater ON meals(eater_id, at)",
    """CREATE TABLE IF NOT EXISTS notices (
      id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, at DOUBLE PRECISION NOT NULL, kind TEXT NOT NULL,
      data TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0)""",
    "CREATE INDEX IF NOT EXISTS notices_user ON notices(user_id, id)",
    """CREATE TABLE IF NOT EXISTS saves (
      user_id BIGINT PRIMARY KEY, data TEXT NOT NULL, updated DOUBLE PRECISION NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS presence (
      user_id BIGINT PRIMARY KEY, seen_at DOUBLE PRECISION NOT NULL,
      spot TEXT, mode TEXT, report_json TEXT, report_at DOUBLE PRECISION NOT NULL DEFAULT 0,
      is_dev INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS billing_orders (
      order_id TEXT PRIMARY KEY, user_id BIGINT NOT NULL, provider TEXT NOT NULL,
      provider_checkout_id TEXT, provider_payment_id TEXT, sku TEXT NOT NULL, sku_type TEXT NOT NULL,
      client_channel TEXT NOT NULL, currency TEXT NOT NULL, amount_minor INTEGER NOT NULL,
      status TEXT NOT NULL, entitlement_payload TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE,
      country_code TEXT, created_at DOUBLE PRECISION NOT NULL, paid_at DOUBLE PRECISION,
      fulfilled_at DOUBLE PRECISION, refund_amount_minor INTEGER NOT NULL DEFAULT 0, fail_reason TEXT)""",
    "CREATE INDEX IF NOT EXISTS billing_orders_user_created ON billing_orders(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS billing_orders_provider_payment ON billing_orders(provider, provider_payment_id)",
    """CREATE TABLE IF NOT EXISTS user_entitlements (
      id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, order_id TEXT NOT NULL,
      grant_key TEXT NOT NULL, grant_type TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1,
      stack_mode TEXT NOT NULL DEFAULT 'replace', starts_at DOUBLE PRECISION NOT NULL,
      ends_at DOUBLE PRECISION, grant_payload TEXT NOT NULL DEFAULT '{}',
      granted_at DOUBLE PRECISION NOT NULL, revoked_at DOUBLE PRECISION,
      UNIQUE (user_id, order_id, grant_key))""",
    "CREATE INDEX IF NOT EXISTS user_entitlements_user_type ON user_entitlements(user_id, grant_type, granted_at DESC)",
    """CREATE TABLE IF NOT EXISTS webhook_events (
      id BIGSERIAL PRIMARY KEY, provider TEXT NOT NULL, provider_event_id TEXT NOT NULL,
      event_type TEXT NOT NULL, order_id TEXT, signature_ok INTEGER NOT NULL,
      payload_text TEXT NOT NULL, received_at DOUBLE PRECISION NOT NULL,
      processed_at DOUBLE PRECISION, process_status TEXT NOT NULL DEFAULT 'received',
      process_error TEXT, UNIQUE (provider, provider_event_id))""",
    "CREATE INDEX IF NOT EXISTS webhook_events_order ON webhook_events(order_id, received_at DESC)",
    """CREATE TABLE IF NOT EXISTS arena_rooms (
      room_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, host_id BIGINT NOT NULL,
      title TEXT NOT NULL, spot TEXT NOT NULL, mode TEXT NOT NULL, max_players INTEGER NOT NULL,
      duration_s INTEGER NOT NULL, win_rule TEXT NOT NULL, state TEXT NOT NULL,
      created_at DOUBLE PRECISION NOT NULL, started_at DOUBLE PRECISION,
      ends_at DOUBLE PRECISION, winner_id BIGINT)""",
    """CREATE TABLE IF NOT EXISTS arena_players (
      room_id TEXT NOT NULL, user_id BIGINT NOT NULL, user_name TEXT NOT NULL,
      ready INTEGER NOT NULL DEFAULT 0, joined_at DOUBLE PRECISION NOT NULL,
      total_kg DOUBLE PRECISION NOT NULL DEFAULT 0, best_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
      best_species TEXT, fish_count INTEGER NOT NULL DEFAULT 0,
      rod_tier INTEGER NOT NULL DEFAULT 1, bait_tier INTEGER NOT NULL DEFAULT 1,
      speed_tier INTEGER NOT NULL DEFAULT 1, chum_until DOUBLE PRECISION NOT NULL DEFAULT 0,
      last_catch_json TEXT, PRIMARY KEY (room_id, user_id))""",
    "CREATE INDEX IF NOT EXISTS arena_rooms_state_created ON arena_rooms(state, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS arena_players_user ON arena_players(user_id, joined_at DESC)",
]

PG_EVOLUTIONS = [
    "ALTER TABLE saves ADD COLUMN IF NOT EXISTS rev BIGINT NOT NULL DEFAULT 0",
    "ALTER TABLE saves ADD COLUMN IF NOT EXISTS saved_at DOUBLE PRECISION NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_dev INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE catches ADD COLUMN IF NOT EXISTS is_dev INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE presence ADD COLUMN IF NOT EXISTS spot TEXT",
    "ALTER TABLE presence ADD COLUMN IF NOT EXISTS mode TEXT",
    "ALTER TABLE presence ADD COLUMN IF NOT EXISTS report_json TEXT",
    "ALTER TABLE presence ADD COLUMN IF NOT EXISTS report_at DOUBLE PRECISION NOT NULL DEFAULT 0",
    "ALTER TABLE presence ADD COLUMN IF NOT EXISTS is_dev INTEGER NOT NULL DEFAULT 0",
]

SQLITE_EVOLUTIONS = [
    "CREATE TABLE IF NOT EXISTS presence (user_id INTEGER PRIMARY KEY, seen_at REAL NOT NULL, spot TEXT, mode TEXT, report_json TEXT, report_at REAL NOT NULL DEFAULT 0, is_dev INTEGER NOT NULL DEFAULT 0)",
    "ALTER TABLE saves ADD COLUMN rev INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE saves ADD COLUMN saved_at REAL NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN is_dev INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE catches ADD COLUMN is_dev INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE presence ADD COLUMN spot TEXT",
    "ALTER TABLE presence ADD COLUMN mode TEXT",
    "ALTER TABLE presence ADD COLUMN report_json TEXT",
    "ALTER TABLE presence ADD COLUMN report_at REAL NOT NULL DEFAULT 0",
    "ALTER TABLE presence ADD COLUMN is_dev INTEGER NOT NULL DEFAULT 0",
]

_AUTO_ID_TABLES = {'users', 'catches', 'pond', 'carcasses', 'raids', 'dishes', 'meals', 'notices', 'user_entitlements', 'webhook_events'}


def _run_best_effort_schema(session, statements):
    for idx, stmt in enumerate(statements):
        savepoint = None
        if getattr(session, 'conn', None) is not None:
            savepoint = f'fida_schema_{idx}'
            try:
                session.execute(f'SAVEPOINT {savepoint}')
            except Exception:
                savepoint = None
        try:
            session.execute(stmt)
        except Exception:
            if savepoint:
                try:
                    session.execute(f'ROLLBACK TO SAVEPOINT {savepoint}')
                except Exception:
                    pass
        finally:
            if savepoint:
                try:
                    session.execute(f'RELEASE SAVEPOINT {savepoint}')
                except Exception:
                    pass


def _evolve_store(store):
    if getattr(store, '_evolved', False):
        return store
    mode = str(getattr(store, 'storage_mode', '') or '')
    stmts = PG_EVOLUTIONS if mode in ('postgres', 'neon-http') else SQLITE_EVOLUTIONS
    try:
        with store.tx() as db:
            _run_best_effort_schema(db, stmts)
        store._evolved = True
    except Exception:
        pass
    return store


def _sqlite_to_pg(sql):
    """Translate api_slimshi.py's SQLite idioms into standard PostgreSQL."""
    s = sql.strip()
    s = re.sub(
        r"SELECT\s+user_id,\s*MAX\(kg\)\s+v,\s*species,\s*cm\s+FROM\s+catches\s+WHERE\s+([^\n]+?)\s+GROUP\s+BY\s+user_id",
        r"SELECT DISTINCT ON (user_id) user_id, kg AS v, species, cm FROM catches WHERE \1 ORDER BY user_id, kg DESC, id ASC",
        s,
        flags=re.I,
    )
    s = s.replace("SUM(state='landed')", "SUM(CASE WHEN state='landed' THEN 1 ELSE 0 END)")
    s = s.replace("SUM(state='lost')", "SUM(CASE WHEN state='lost' THEN 1 ELSE 0 END)")
    s = s.replace("SUM(kind='steal' AND at>=?)", "SUM(CASE WHEN kind='steal' AND at>=? THEN 1 ELSE 0 END)")
    s = s.replace("VALUES (?,?,MIN(?,?))", "VALUES (?,?,LEAST(?,?))")
    s = s.replace("SET points=MIN(?, points+excluded.points)", "SET points=LEAST(?, kin.points+EXCLUDED.points)")
    s = s.replace('?', '%s')
    m = re.match(r'^INSERT\s+INTO\s+(\w+)\b', s, flags=re.I)
    returning_id = False
    if m and m.group(1).lower() in _AUTO_ID_TABLES and 'RETURNING' not in s.upper():
        s = s.rstrip(';') + ' RETURNING id'
        returning_id = True
    return s, returning_id


def _sqlite_to_pg_numbered(sql):
    """Same as _sqlite_to_pg, but uses $1, $2... positional placeholders for Neon HTTPS /sql."""
    pg_sql, ret_id = _sqlite_to_pg(sql)
    idx = 0

    def repl(_m):
        nonlocal idx
        idx += 1
        return f'${idx}'

    return re.sub(r'%s', repl, pg_sql), ret_id


def _neon_encode_arg(v):
    if isinstance(v, (bytes, bytearray, memoryview)):
        return '\\x' + bytes(v).hex()
    return v


def _neon_decode_val(v, oid=None, field=None):
    if v is None:
        return None
    if oid == 17 or field in ('salt', 'hash'):
        if isinstance(v, bytes):
            return v
        if isinstance(v, (bytearray, memoryview)):
            return bytes(v)
        if isinstance(v, dict) and v.get('type') == 'Buffer' and isinstance(v.get('data'), list):
            try:
                return bytes(int(x) & 255 for x in v['data'])
            except (TypeError, ValueError):
                return v
        if isinstance(v, str) and v.startswith('\\x'):
            try:
                return bytes.fromhex(v[2:])
            except ValueError:
                return v
        if isinstance(v, str) and len(v) % 2 == 0 and re.fullmatch(r'[0-9a-fA-F]+', v):
            try:
                return bytes.fromhex(v)
            except ValueError:
                return v
    if oid in (20, 21, 23):
        try:
            return int(v)
        except (TypeError, ValueError):
            return v
    if oid in (700, 701, 1700):
        try:
            return float(v)
        except (TypeError, ValueError):
            return v
    if oid == 16 and not isinstance(v, bool):
        return str(v).lower() in ('t', 'true', '1')
    return v


_NEON_HTTP_LOCAL = threading.local()
_PG_READY_PROBE_SQL = """
SELECT
  (SELECT COUNT(DISTINCT table_name) FROM information_schema.tables
   WHERE table_schema = current_schema()
     AND table_name IN ('users','sessions','tickets','catches','pond','carcasses','raids','dishes','kin','meals','notices','saves','presence','billing_orders','user_entitlements','webhook_events','arena_rooms','arena_players')) AS tc,
  (SELECT COUNT(DISTINCT table_name || '.' || column_name) FROM information_schema.columns
   WHERE table_schema = current_schema()
     AND ((table_name = 'users' AND column_name = 'is_dev')
       OR (table_name = 'catches' AND column_name = 'is_dev')
       OR (table_name = 'saves' AND column_name IN ('rev', 'saved_at'))
       OR (table_name = 'presence' AND column_name IN ('spot', 'mode', 'report_json', 'report_at', 'is_dev'))
       OR (table_name = 'notices' AND column_name = 'seen'))) AS cc
""".strip()


def _neon_post_json(endpoint, payload_bytes, headers, timeout=10):
    parsed = urlparse(endpoint)
    scheme = (parsed.scheme or '').lower()
    host = parsed.hostname
    if scheme != 'https' or not host:
        req = urllib.request.Request(endpoint, data=payload_bytes, headers=headers, method='POST')
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode('utf-8'))

    port = parsed.port or 443
    path = parsed.path or '/sql'
    if parsed.query:
        path = f'{path}?{parsed.query}'
    conns = getattr(_NEON_HTTP_LOCAL, 'conns', None)
    if conns is None:
        conns = {}
        _NEON_HTTP_LOCAL.conns = conns
    key = (host, port)
    req_headers = dict(headers)
    req_headers['Connection'] = 'keep-alive'

    for attempt in range(2):
        conn = conns.get(key)
        if conn is None:
            conn = http.client.HTTPSConnection(host, port, timeout=timeout, context=ssl.create_default_context())
            conns[key] = conn
        else:
            conn.timeout = timeout
        try:
            conn.request('POST', path, body=payload_bytes, headers=req_headers)
            resp = conn.getresponse()
            raw = resp.read()
            if 200 <= resp.status < 300:
                return json.loads(raw.decode('utf-8'))
            if resp.status >= 500:
                try:
                    conn.close()
                except Exception:
                    pass
                conns.pop(key, None)
            msg = raw.decode('utf-8', errors='replace')[:240]
            raise RuntimeError(f'Neon HTTP {resp.status}: {msg}')
        except (http.client.HTTPException, OSError, ssl.SSLError, EOFError):
            try:
                conn.close()
            except Exception:
                pass
            conns.pop(key, None)
            if attempt == 1:
                raise


class _NeonHttpTx:
    def __init__(self, endpoint, dsn, timeout=10):
        self.endpoint = endpoint
        self.dsn = dsn
        self.timeout = timeout

    def execute(self, sql, args=()):
        pg_sql, ret_id = _sqlite_to_pg_numbered(sql)
        payload = json.dumps({
            'query': pg_sql,
            'params': [_neon_encode_arg(a) for a in args],
        }).encode('utf-8')
        headers = {
            'Content-Type': 'application/json',
            'Neon-Connection-String': self.dsn,
            'Neon-Array-Mode': 'true',
            'Neon-Pool-Opt-In': 'true',
        }
        out = _neon_post_json(self.endpoint, payload, headers, timeout=self.timeout)
        rowcount = int(out.get('rowCount') or 0)
        raw_rows = out.get('rows') or []
        raw_fields = out.get('fields') or ()
        fields = [f.get('name', f'c{i}') for i, f in enumerate(raw_fields)]
        oids = [f.get('dataTypeID') for i, f in enumerate(raw_fields)]
        if ret_id:
            lid = int(raw_rows[0][0]) if raw_rows and raw_rows[0] and raw_rows[0][0] is not None else None
            return ExecResult((), lastrowid=lid, rowcount=rowcount)
        rows = [
            FlexRow(fields, [
                _neon_decode_val(cell, oids[i] if i < len(oids) else None, fields[i] if i < len(fields) else None)
                for i, cell in enumerate(rr)
            ])
            for rr in raw_rows
        ]
        return ExecResult(rows, rowcount=rowcount)


class NeonHttpStore:
    """Zero-dependency PostgreSQL adapter over Neon's official HTTPS /sql endpoint."""
    storage_mode = 'neon-http'

    def __init__(self, dsn):
        parsed = urlparse(dsn)
        if not parsed.hostname:
            raise ValueError('Invalid POSTGRES_URL hostname')
        self.dsn = dsn
        override_ep = os.environ.get('FIDA_NEON_HTTP_ENDPOINT_SLIMSHI')
        self.endpoint = override_ep.strip() if override_ep else f'https://{parsed.hostname}/sql'
        self._inited = False
        self._evolved = False
        self._ensure_schema()

    def _ensure_schema(self):
        if self._inited:
            return
        tx = _NeonHttpTx(self.endpoint, self.dsn)
        try:
            probe = tx.execute(_PG_READY_PROBE_SQL).fetchone()
            if probe and int(probe[0] or 0) >= 18 and int(probe[1] or 0) >= 10:
                self._inited = True
                self._evolved = True
                return
        except Exception:
            pass
        for stmt in PG_SCHEMA:
            tx.execute(stmt)
        _run_best_effort_schema(tx, PG_EVOLUTIONS)
        self._inited = True
        self._evolved = True

    @contextmanager
    def tx(self):
        self._ensure_schema()
        yield _NeonHttpTx(self.endpoint, self.dsn)

    def all(self, sql, args=()):
        self._ensure_schema()
        res = _NeonHttpTx(self.endpoint, self.dsn).execute(sql, args)
        return [dict(r) for r in res.rows]

    def one(self, sql, args=()):
        self._ensure_schema()
        r = _NeonHttpTx(self.endpoint, self.dsn).execute(sql, args).fetchone()
        return dict(r) if r else None

    def val(self, sql, args=(), dflt=0):
        self._ensure_schema()
        r = _NeonHttpTx(self.endpoint, self.dsn).execute(sql, args).fetchone()
        return r[0] if r and r[0] is not None else dflt


class _PgTx:
    def __init__(self, conn):
        self.conn = conn

    def execute(self, sql, args=()):
        pg_sql, ret_id = _sqlite_to_pg(sql)
        with self.conn.cursor() as cur:
            cur.execute(pg_sql, tuple(args))
            rowcount = cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else 0
            if ret_id:
                r = cur.fetchone()
                return ExecResult((), lastrowid=r[0] if r else None, rowcount=rowcount)
            if cur.description:
                cols = [d.name for d in cur.description]
                raw_rows = cur.fetchall()
                rows = [
                    FlexRow(cols, [bytes(v) if isinstance(v, memoryview) else v for v in rr])
                    for rr in raw_rows
                ]
                return ExecResult(rows, rowcount=rowcount)
            return ExecResult((), rowcount=rowcount)


class PgStore:
    storage_mode = 'postgres'

    def __init__(self, dsn):
        import psycopg
        self._psycopg = psycopg
        self.dsn = dsn
        self._inited = False
        self._evolved = False
        self._ensure_schema()

    def _connect(self):
        return self._psycopg.connect(self.dsn, autocommit=False, connect_timeout=8)

    def _ensure_schema(self):
        if self._inited:
            return
        with self._connect() as conn:
            with conn.cursor() as cur:
                try:
                    cur.execute(_PG_READY_PROBE_SQL)
                    probe = cur.fetchone()
                    if probe and int(probe[0] or 0) >= 18 and int(probe[1] or 0) >= 10:
                        conn.commit()
                        self._inited = True
                        self._evolved = True
                        return
                except Exception:
                    conn.rollback()
                for stmt in PG_SCHEMA:
                    cur.execute(stmt)
                _run_best_effort_schema(_PgTx(conn), PG_EVOLUTIONS)
            conn.commit()
        self._inited = True
        self._evolved = True

    @contextmanager
    def tx(self):
        self._ensure_schema()
        with self._connect() as conn:
            try:
                yield _PgTx(conn)
            except BaseException:
                conn.rollback()
                raise
            else:
                conn.commit()

    def all(self, sql, args=()):
        self._ensure_schema()
        with self._connect() as conn:
            res = _PgTx(conn).execute(sql, args)
            conn.commit()
            return [dict(r) for r in res.rows]

    def one(self, sql, args=()):
        self._ensure_schema()
        with self._connect() as conn:
            res = _PgTx(conn).execute(sql, args)
            conn.commit()
            r = res.fetchone()
            return dict(r) if r else None

    def val(self, sql, args=(), dflt=0):
        self._ensure_schema()
        with self._connect() as conn:
            res = _PgTx(conn).execute(sql, args)
            conn.commit()
            r = res.fetchone()
            return r[0] if r and r[0] is not None else dflt


# ====================================================================
# 2. Turso / libSQL HTTPS Pipeline Adapter (100% SQLite dialect, 0 deps)
# ====================================================================

def _turso_arg(v):
    if v is None:
        return {'type': 'null'}
    if isinstance(v, bool):
        return {'type': 'integer', 'value': '1' if v else '0'}
    if isinstance(v, int):
        return {'type': 'integer', 'value': str(v)}
    if isinstance(v, float):
        return {'type': 'float', 'value': v}
    if isinstance(v, (bytes, bytearray, memoryview)):
        return {'type': 'blob', 'base64': base64.b64encode(bytes(v)).decode('ascii')}
    return {'type': 'text', 'value': str(v)}


def _turso_val(cell):
    t = cell.get('type')
    if t == 'null' or t is None:
        return None
    if t == 'integer':
        return int(cell['value'])
    if t == 'float':
        return float(cell['value'])
    if t == 'blob':
        return base64.b64decode(cell.get('base64', ''))
    return cell.get('value')


class _TursoSession:
    def __init__(self, endpoint, token):
        self.endpoint = endpoint
        self.token = token
        self.baton = None

    def send(self, requests):
        payload = {'requests': requests}
        if self.baton:
            payload['baton'] = self.baton
        req = urllib.request.Request(
            self.endpoint,
            data=json.dumps(payload).encode('utf-8'),
            headers={
                'Content-Type': 'application/json',
                'Authorization': f'Bearer {self.token}' if self.token else '',
            },
            method='POST',
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            out = json.loads(resp.read().decode('utf-8'))
        self.baton = out.get('baton')
        results = out.get('results') or []
        for item in results:
            if item.get('type') == 'error':
                err = item.get('error') or {}
                raise RuntimeError(err.get('message') or 'Turso query error')
        return results

    def execute(self, sql, args=(), close=False):
        reqs = [{'type': 'execute', 'stmt': {'sql': sql, 'args': [_turso_arg(a) for a in args]}}]
        if close:
            reqs.append({'type': 'close'})
        res = self.send(reqs)[0]['response']['result']
        cols = [c['name'] for c in res.get('cols', [])]
        rows = [FlexRow(cols, [_turso_val(c) for c in r]) for r in res.get('rows', [])]
        lid = res.get('last_insert_rowid')
        return ExecResult(rows, lastrowid=int(lid) if lid is not None else None, rowcount=int(res.get('affected_row_count') or 0))


class TursoStore:
    storage_mode = 'turso'

    def __init__(self, url, token=''):
        u = url.strip().rstrip('/')
        if u.startswith('libsql://'):
            u = 'https://' + u[len('libsql://'):]
        self.endpoint = u + '/v2/pipeline'
        self.token = token.strip()
        self._inited = False
        self._ensure_schema()

    def _ensure_schema(self):
        if self._inited:
            return
        stmts = [s.strip() for s in re.sub(r'--[^\n]*', '', SCHEMA).split(';') if s.strip()]
        sess = _TursoSession(self.endpoint, self.token)
        reqs = [{'type': 'execute', 'stmt': {'sql': st}} for st in stmts]
        sess.send(reqs)
        _run_best_effort_schema(sess, SQLITE_EVOLUTIONS)
        try:
            sess.send([{'type': 'close'}])
        except Exception:
            pass
        self._inited = True

    @contextmanager
    def tx(self):
        self._ensure_schema()
        sess = _TursoSession(self.endpoint, self.token)
        sess.execute('BEGIN IMMEDIATE')
        try:
            yield sess
        except BaseException:
            try:
                sess.send([{'type': 'execute', 'stmt': {'sql': 'ROLLBACK'}}, {'type': 'close'}])
            except Exception:
                pass
            raise
        else:
            sess.send([{'type': 'execute', 'stmt': {'sql': 'COMMIT'}}, {'type': 'close'}])

    def all(self, sql, args=()):
        self._ensure_schema()
        r = _TursoSession(self.endpoint, self.token).execute(sql, args, close=True)
        return [dict(x) for x in r.rows]

    def one(self, sql, args=()):
        self._ensure_schema()
        r = _TursoSession(self.endpoint, self.token).execute(sql, args, close=True).fetchone()
        return dict(r) if r else None

    def val(self, sql, args=(), dflt=0):
        self._ensure_schema()
        r = _TursoSession(self.endpoint, self.token).execute(sql, args, close=True).fetchone()
        return r[0] if r and r[0] is not None else dflt


# ====================================================================
# 3. Vercel Blob Persistent SQLite Adapter (BLOB_READ_WRITE_TOKEN, 0 deps)
# ====================================================================

class BlobSqliteStore:
    """Persists the SQLite database file in Vercel Blob Storage across serverless cold starts."""
    storage_mode = 'blob-sqlite'
    BLOB_KEY = 'fida_state_slimshi/social_slimshi.sqlite3'

    def __init__(self, token, folder='/tmp/fida_blob_slimshi'):
        self.token = token.strip()
        self.folder = Path(folder)
        self.folder.mkdir(parents=True, exist_ok=True)
        self.path = self.folder / 'social_slimshi.db'
        self.lock = threading.RLock()
        self._last_pull = 0.0
        self._pull_from_blob(force=True)
        self._open_db()

    def _open_db(self):
        self.db = sqlite3.connect(str(self.path), check_same_thread=False, isolation_level=None, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA journal_mode=DELETE')
        self.db.execute('PRAGMA synchronous=NORMAL')
        self.db.executescript(SCHEMA)
        for stmt in SQLITE_EVOLUTIONS:
            try:
                self.db.execute(stmt)
            except Exception:
                pass

    def _pull_from_blob(self, force=False):
        now_t = time.time()
        if not force and now_t - self._last_pull < 8.0:
            return
        try:
            list_url = f'https://blob.vercel-storage.com?prefix={self.BLOB_KEY}&limit=5'
            req = urllib.request.Request(list_url, headers={'Authorization': f'Bearer {self.token}'})
            with urllib.request.urlopen(req, timeout=8) as resp:
                listing = json.loads(resp.read().decode('utf-8'))
            blobs = listing.get('blobs') or []
            match = next((b for b in blobs if b.get('pathname') == self.BLOB_KEY), blobs[0] if blobs else None)
            dl_url = match and (match.get('downloadUrl') or match.get('url'))
            if dl_url:
                dreq = urllib.request.Request(dl_url, headers={'Authorization': f'Bearer {self.token}'})
                with urllib.request.urlopen(dreq, timeout=10) as dresp:
                    raw = dresp.read()
                if raw and raw[:15] == b'SQLite format 3':
                    if hasattr(self, 'db') and self.db:
                        self.db.close()
                    tmp = self.path.with_suffix('.tmp')
                    tmp.write_bytes(raw)
                    tmp.replace(self.path)
                    if hasattr(self, 'db'):
                        self._open_db()
            self._last_pull = now_t
        except Exception:
            self._last_pull = now_t

    def _push_to_blob(self):
        try:
            raw = self.path.read_bytes()
            put_url = f'https://blob.vercel-storage.com/{self.BLOB_KEY}'
            req = urllib.request.Request(
                put_url,
                data=raw,
                headers={
                    'Authorization': f'Bearer {self.token}',
                    'Content-Type': 'application/octet-stream',
                    'x-add-random-suffix': '0',
                    'x-cache-control-max-age': '0',
                },
                method='PUT',
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                resp.read()
            self._last_pull = time.time()
        except Exception:
            pass

    @contextmanager
    def tx(self):
        with self.lock:
            self._pull_from_blob(force=False)
            self.db.execute('BEGIN IMMEDIATE')
            try:
                yield self.db
            except BaseException:
                self.db.execute('ROLLBACK')
                raise
            else:
                self.db.execute('COMMIT')
                self._push_to_blob()

    def all(self, sql, args=()):
        with self.lock:
            self._pull_from_blob(force=False)
            return [dict(r) for r in self.db.execute(sql, args).fetchall()]

    def one(self, sql, args=()):
        with self.lock:
            self._pull_from_blob(force=False)
            r = self.db.execute(sql, args).fetchone()
            return dict(r) if r else None

    def val(self, sql, args=(), dflt=0):
        with self.lock:
            self._pull_from_blob(force=False)
            r = self.db.execute(sql, args).fetchone()
            return r[0] if r and r[0] is not None else dflt


# ====================================================================
# Factory
# ====================================================================

def _is_neon_http_compatible(dsn):
    from urllib.parse import urlparse
    host = (urlparse(dsn).hostname or '').lower()
    return (
        '.neon.tech' in host
        or '.vercel-storage.com' in host
        or 'neon.' in host
        or bool(os.environ.get('NEON_DATABASE_URL'))
        or bool(os.environ.get('FIDA_NEON_HTTP_ENDPOINT_SLIMSHI'))
    )


def create_store(default_dir=None):
    pg_url = (
        os.environ.get('POSTGRES_URL')
        or os.environ.get('NEON_DATABASE_URL')
        or os.environ.get('POSTGRES_URL_NON_POOLING')
        or os.environ.get('DATABASE_URL')
        or os.environ.get('POSTGRES_PRISMA_URL')
    )
    if pg_url:
        try:
            import psycopg  # noqa: F401
            return _evolve_store(PgStore(pg_url))
        except ImportError:
            if _is_neon_http_compatible(pg_url):
                return _evolve_store(NeonHttpStore(pg_url))
            sys.stderr.write(
                '[fida-cloud] Postgres URL found without psycopg and non-Neon host; falling back.\n'
            )

    turso_url = os.environ.get('TURSO_DATABASE_URL')
    if turso_url:
        return _evolve_store(TursoStore(turso_url, os.environ.get('TURSO_AUTH_TOKEN', '')))

    blob_token = os.environ.get('BLOB_READ_WRITE_TOKEN')
    if blob_token:
        return _evolve_store(BlobSqliteStore(blob_token))

    is_vercel = bool(os.environ.get('VERCEL'))
    target = default_dir or os.environ.get('FIDA_DATA_DIR_SLIMSHI') or '/tmp/fida_social_slimshi'
    return _evolve_store(Store(target, mode='sqlite-ephemeral' if is_vercel else 'sqlite-local'))
