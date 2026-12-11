"""Shared competitive angling arena helpers for the social API."""

import json
import secrets
import time


ARENA_WIN_RULES = ('total_weight', 'biggest_single', 'total_count')
ARENA_DURATIONS = (180, 300, 480)
ARENA_ROOM_STATES = ('waiting', 'active', 'finished')
ARENA_MODE_IDS = ('tai', 'lure', 'sea', 'fly', 'ice')
ARENA_SOLO_DEV_ROOM = '__allow_solo_dev__'
ARENA_MAX_OPEN_ROOMS = 24
ARENA_DEFAULT_COINS = 700


def _now():
    return round(time.time(), 3)


def _id(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    iv = int(v)
    return iv if float(v) == iv and iv > 0 else None


def _int(v, lo=None, hi=None):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    iv = int(round(float(v)))
    if lo is not None and iv < lo:
        return None
    if hi is not None and iv > hi:
        return None
    return iv


def _num(v, lo=None, hi=None):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    fv = float(v)
    if lo is not None and fv < lo:
        return None
    if hi is not None and fv > hi:
        return None
    return fv


def _word(v, max_len=48, ascii_only=True):
    if not isinstance(v, str):
        return None
    s = v.strip()
    if not s or len(s) > max_len:
        return None
    if ascii_only:
        if not s.isascii():
            return None
        slim = s.replace('_', '').replace('-', '')
        if not slim.isalnum():
            return None
    return s


def _text(v, max_len=48):
    if not isinstance(v, str):
        return None
    s = ' '.join(v.split()).strip()
    if not s or len(s) > max_len:
        return None
    return s


def _row_get(row, key, dflt=None):
    if row is None:
        return dflt
    if isinstance(row, dict):
        return row.get(key, dflt)
    try:
        val = row[key]
    except Exception:
        return dflt
    return dflt if val is None else val


def _loads_json(raw, dflt=None):
    if dflt is None:
        dflt = {}
    if not raw:
        return dflt
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return dflt
    return data if isinstance(data, type(dflt)) else dflt


def _dumps_json(obj):
    return json.dumps(obj, ensure_ascii=True, separators=(',', ':'))


def _room_code():
    alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    return 'FD' + ''.join(secrets.choice(alphabet) for _ in range(4))


def _display_code(code):
    code = str(code or '').strip().upper()
    return f'{code[:2]}-{code[2:]}' if len(code) == 6 else code


def _room_pool(duration_s, player_count):
    return max(2400, int(player_count) * 2200 + int(duration_s) * 9)


def _podium_shares(n):
    if n <= 1:
        return (1.0,)
    if n == 2:
        return (0.65, 0.35)
    return (0.55, 0.30, 0.15)


class ArenaManager:
    def __init__(self, api, rules_mod, bad_cls):
        self.api = api
        self.rules = rules_mod
        self.Bad = bad_cls

    def _raise(self, status, code, msg):
        raise self.Bad(status, code, msg)

    def _touch(self, ctx, body):
        uid = ctx.get('uid') or 0
        if uid:
            self.api.touch_online(
                uid,
                presence=self.api._presence_payload(body if isinstance(body, dict) else {}, ctx=ctx),
                is_dev=self.api._extract_is_dev(ctx, body if isinstance(body, dict) else {}),
            )

    def _validate_room_target(self, body):
        room_id = _word((body or {}).get('roomId') or '', 64)
        code = _word((body or {}).get('code') or '', 6)
        if code:
            code = code.upper()
        return room_id, code

    def _live_room_for_user(self, db, uid):
        return db.execute(
            '''SELECT r.room_id, r.state
               FROM arena_players ap
               JOIN arena_rooms r ON r.room_id=ap.room_id
               WHERE ap.user_id=? AND r.state IN ('waiting','active')
               ORDER BY r.created_at DESC
               LIMIT 1''',
            (uid,),
        ).fetchone()

    def _room_row(self, db, room_id=None, code=None):
        if room_id:
            return db.execute('SELECT * FROM arena_rooms WHERE room_id=?', (room_id,)).fetchone()
        if code:
            return db.execute('SELECT * FROM arena_rooms WHERE code=?', (code,)).fetchone()
        return None

    def _player_rows(self, db, room_id):
        return db.execute(
            '''SELECT ap.*, COALESCE(pr.seen_at, 0) AS seen_at, pr.spot AS live_spot
               FROM arena_players ap
               LEFT JOIN presence pr ON pr.user_id=ap.user_id
               WHERE ap.room_id=?
               ORDER BY ap.joined_at ASC, ap.user_id ASC''',
            (room_id,),
        ).fetchall()

    def _score_value(self, room, player):
        win_rule = _row_get(room, 'win_rule') or 'total_weight'
        if win_rule == 'biggest_single':
            return round(float(_row_get(player, 'best_kg', 0) or 0), 3)
        if win_rule == 'total_count':
            return int(_row_get(player, 'fish_count', 0) or 0)
        return round(float(_row_get(player, 'total_kg', 0) or 0), 3)

    def _sorted_players(self, room, players):
        def sort_key(p):
            return (
                -float(self._score_value(room, p) or 0),
                -float(_row_get(p, 'best_kg', 0) or 0),
                -int(_row_get(p, 'fish_count', 0) or 0),
                float(_row_get(p, 'joined_at', 0) or 0),
                int(_row_get(p, 'user_id', 0) or 0),
            )

        return sorted(players, key=sort_key)

    def _award_coins(self, db, uid, delta):
        delta = int(delta or 0)
        if not uid or not delta:
            return 0
        row = db.execute('SELECT data, updated, rev, saved_at FROM saves WHERE user_id=?', (uid,)).fetchone()
        save_obj = _loads_json(_row_get(row, 'data') or '', {})
        if not isinstance(save_obj, dict):
            save_obj = {}
        raw_coins = save_obj.get('coins')
        cur = int(raw_coins) if isinstance(raw_coins, (int, float)) and not isinstance(raw_coins, bool) else ARENA_DEFAULT_COINS
        nxt = cur + delta
        if nxt < 0:
            self._raise(409, 'coins', 'Not enough personal coins.')
        save_obj['coins'] = nxt
        save_obj['cloudUid'] = uid
        save_obj['saveRev'] = int(max(int(save_obj.get('saveRev') or 0), int(_row_get(row, 'rev', 0) or 0)) + 1)
        save_obj['savedAt'] = round(_now(), 3)
        raw = _dumps_json(save_obj)
        t_now = _now()
        if row:
            db.execute(
                'UPDATE saves SET data=?, updated=?, rev=?, saved_at=? WHERE user_id=?',
                (raw, t_now, int(save_obj['saveRev']), float(save_obj['savedAt']), uid),
            )
        else:
            db.execute(
                'INSERT INTO saves (user_id, data, updated, rev, saved_at) VALUES (?, ?, ?, ?, ?)',
                (uid, raw, t_now, int(save_obj['saveRev']), float(save_obj['savedAt'])),
            )
        return nxt

    def _settle_expired(self, db, room_id=None, t_now=None):
        t_now = round(float(t_now if t_now is not None else _now()), 3)
        if room_id:
            rows = db.execute(
                "SELECT room_id FROM arena_rooms WHERE room_id=? AND state='active' AND COALESCE(ends_at, 0)>0 AND ends_at<=?",
                (room_id, t_now),
            ).fetchall()
        else:
            rows = db.execute(
                "SELECT room_id FROM arena_rooms WHERE state='active' AND COALESCE(ends_at, 0)>0 AND ends_at<=?",
                (t_now,),
            ).fetchall()
        for row in rows:
            self._finish_room(db, _row_get(row, 'room_id'), t_now=t_now)

    def _finish_room(self, db, room_id, t_now=None):
        t_now = round(float(t_now if t_now is not None else _now()), 3)
        room = self._room_row(db, room_id=room_id)
        if not room:
            return None
        players = self._player_rows(db, room_id)
        ranked = self._sorted_players(room, players)
        winner_id = _row_get(ranked[0], 'user_id') if ranked else None
        if _row_get(room, 'state') != 'finished':
            db.execute(
                'UPDATE arena_rooms SET state=?, ends_at=COALESCE(ends_at, ?), winner_id=? WHERE room_id=?',
                ('finished', t_now, winner_id, room_id),
            )
            pool = _room_pool(_row_get(room, 'duration_s', 180) or 180, len(ranked))
            shares = _podium_shares(len(ranked))
            for idx, player in enumerate(ranked[:len(shares)]):
                prize = int(round(pool * shares[idx]))
                self._award_coins(db, _row_get(player, 'user_id'), prize)
        return self._room_summary(db, room_id, viewer_uid=None, t_now=t_now)

    def _room_summary(self, db, room_id, viewer_uid=None, t_now=None):
        room = self._room_row(db, room_id=room_id)
        if not room:
            return None
        t_now = round(float(t_now if t_now is not None else _now()), 3)
        players = self._player_rows(db, room_id)
        ranked = self._sorted_players(room, players)
        win_rule = _row_get(room, 'win_rule') or 'total_weight'
        prev_score, rank_no = None, 0
        out_players = []
        for idx, player in enumerate(ranked):
            score = self._score_value(room, player)
            if prev_score is None or score != prev_score:
                rank_no = idx + 1
                prev_score = score
            seen_at = float(_row_get(player, 'seen_at', 0) or 0)
            meta = _loads_json(_row_get(player, 'last_catch_json') or '', {})
            last_catch = meta.get('lastCatch') if isinstance(meta, dict) else None
            out_players.append({
                'user': int(_row_get(player, 'user_id', 0) or 0),
                'name': _row_get(player, 'user_name') or '?',
                'ready': bool(int(_row_get(player, 'ready', 0) or 0)),
                'joinedAt': round(float(_row_get(player, 'joined_at', 0) or 0), 3),
                'totalKg': round(float(_row_get(player, 'total_kg', 0) or 0), 3),
                'bestKg': round(float(_row_get(player, 'best_kg', 0) or 0), 3),
                'bestSpecies': _row_get(player, 'best_species') or None,
                'fishCount': int(_row_get(player, 'fish_count', 0) or 0),
                'rodTier': int(_row_get(player, 'rod_tier', 1) or 1),
                'baitTier': int(_row_get(player, 'bait_tier', 1) or 1),
                'speedTier': int(_row_get(player, 'speed_tier', 1) or 1),
                'chumUntil': round(float(_row_get(player, 'chum_until', 0) or 0), 3),
                'lastCatch': last_catch if isinstance(last_catch, dict) else None,
                'rank': rank_no,
                'score': round(float(score), 3) if win_rule != 'total_count' else int(score),
                'online': bool(seen_at > 0 and (t_now - seen_at) <= 180),
                'lastSeenAt': round(seen_at, 3),
                'spot': _row_get(player, 'live_spot'),
            })
        player_count = len(out_players)
        pool = _room_pool(_row_get(room, 'duration_s', 180) or 180, player_count)
        shares = _podium_shares(player_count)
        podium = []
        for idx, player in enumerate(out_players[:len(shares)]):
            podium.append({
                'rank': idx + 1,
                'user': player['user'],
                'name': player['name'],
                'score': player['score'],
                'prizeCoins': int(round(pool * shares[idx])),
            })
        me = None
        if viewer_uid:
            me = next((p for p in out_players if p['user'] == viewer_uid), None)
        ready_count = sum(1 for p in out_players if p['ready'])
        return {
            'roomId': _row_get(room, 'room_id'),
            'code': _row_get(room, 'code'),
            'codeDisplay': _display_code(_row_get(room, 'code')),
            'hostId': int(_row_get(room, 'host_id', 0) or 0),
            'title': _row_get(room, 'title') or 'Arena Room',
            'spot': _row_get(room, 'spot'),
            'mode': _row_get(room, 'mode'),
            'maxPlayers': int(_row_get(room, 'max_players', 2) or 2),
            'durationS': int(_row_get(room, 'duration_s', 180) or 180),
            'winRule': win_rule,
            'state': _row_get(room, 'state') or 'waiting',
            'createdAt': round(float(_row_get(room, 'created_at', 0) or 0), 3),
            'startedAt': round(float(_row_get(room, 'started_at', 0) or 0), 3) if _row_get(room, 'started_at') else None,
            'endsAt': round(float(_row_get(room, 'ends_at', 0) or 0), 3) if _row_get(room, 'ends_at') else None,
            'winnerId': _id(_row_get(room, 'winner_id')),
            'players': out_players,
            'playerCount': player_count,
            'readyCount': ready_count,
            'prizePoolCoins': pool,
            'podium': podium,
            'me': me,
            'serverTime': t_now,
        }

    def list_rooms(self, ctx, body):
        self._touch(ctx, body)
        t_now = _now()
        with self.api.store.tx() as db:
            self._settle_expired(db, t_now=t_now)
            rows = db.execute(
                '''SELECT r.*, u.name AS host_name,
                          (SELECT COUNT(*) FROM arena_players ap WHERE ap.room_id=r.room_id) AS player_count,
                          (SELECT COUNT(*) FROM arena_players ap WHERE ap.room_id=r.room_id AND ap.ready=1) AS ready_count
                   FROM arena_rooms r
                   JOIN users u ON u.id=r.host_id
                   WHERE r.state IN ('waiting','active')
                   ORDER BY CASE WHEN r.state='active' THEN 0 ELSE 1 END, r.created_at DESC
                   LIMIT ?''',
                (ARENA_MAX_OPEN_ROOMS,),
            ).fetchall()
            live_room = None
            if ctx.get('uid'):
                mine = self._live_room_for_user(db, ctx['uid'])
                if mine:
                    live_room = self._room_summary(db, _row_get(mine, 'room_id'), viewer_uid=ctx['uid'], t_now=t_now)
        return {
            'rooms': [
                {
                    'roomId': _row_get(r, 'room_id'),
                    'code': _row_get(r, 'code'),
                    'codeDisplay': _display_code(_row_get(r, 'code')),
                    'hostId': int(_row_get(r, 'host_id', 0) or 0),
                    'hostName': _row_get(r, 'host_name') or '?',
                    'title': _row_get(r, 'title') or 'Arena Room',
                    'spot': _row_get(r, 'spot'),
                    'mode': _row_get(r, 'mode'),
                    'maxPlayers': int(_row_get(r, 'max_players', 2) or 2),
                    'durationS': int(_row_get(r, 'duration_s', 180) or 180),
                    'winRule': _row_get(r, 'win_rule') or 'total_weight',
                    'state': _row_get(r, 'state') or 'waiting',
                    'playerCount': int(_row_get(r, 'player_count', 0) or 0),
                    'readyCount': int(_row_get(r, 'ready_count', 0) or 0),
                    'createdAt': round(float(_row_get(r, 'created_at', 0) or 0), 3),
                }
                for r in rows
            ],
            'myRoom': live_room,
            'serverTime': round(t_now, 3),
        }

    def create_room(self, ctx, body):
        uid = ctx['uid']
        self._touch(ctx, body)
        title = _text((body or {}).get('title') or '', 36)
        spot = _word((body or {}).get('spot') or '', 24)
        mode = _word((body or {}).get('mode') or '', 16)
        max_players = _int((body or {}).get('maxPlayers'), 2, 8)
        duration_s = _int((body or {}).get('duration_s') or (body or {}).get('durationS'), 180, 480)
        win_rule = _word((body or {}).get('win_rule') or (body or {}).get('winRule') or '', 24)
        if duration_s not in ARENA_DURATIONS or win_rule not in ARENA_WIN_RULES or mode not in ARENA_MODE_IDS:
            self._raise(400, 'arena_bad', 'Bad arena room settings.')
        spot_def = self.rules.CONTENT.reload().spots.get(spot)
        if not spot_def or mode not in (spot_def.get('modes') or ()) or mode == 'raid':
            self._raise(400, 'arena_water', 'That arena water or method is unavailable.')
        with self.api.store.tx() as db:
            mine = self._live_room_for_user(db, uid)
            if mine:
                return {'ok': True, 'room': self._room_summary(db, _row_get(mine, 'room_id'), viewer_uid=uid)}
            user_row = db.execute('SELECT name FROM users WHERE id=?', (uid,)).fetchone()
            if not user_row:
                self._raise(404, 'login', 'Sign in first.')
            room_id = 'arena_' + secrets.token_hex(10)
            code = None
            for _ in range(16):
                cand = _room_code()
                if not db.execute('SELECT 1 FROM arena_rooms WHERE code=?', (cand,)).fetchone():
                    code = cand
                    break
            if not code:
                self._raise(503, 'arena_busy', 'Could not mint an arena room code.')
            t_now = _now()
            room_title = title or f'{spot_def.get("zh", spot)} {mode}'
            db.execute(
                '''INSERT INTO arena_rooms
                   (room_id, code, host_id, title, spot, mode, max_players, duration_s, win_rule, state, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?)''',
                (room_id, code, uid, room_title, spot, mode, max_players, duration_s, win_rule, t_now),
            )
            db.execute(
                '''INSERT INTO arena_players
                   (room_id, user_id, user_name, ready, joined_at)
                   VALUES (?, ?, ?, 0, ?)''',
                (room_id, uid, _row_get(user_row, 'name') or '?', t_now),
            )
            room = self._room_summary(db, room_id, viewer_uid=uid, t_now=t_now)
        return {'ok': True, 'room': room}

    def join_room(self, ctx, body):
        uid = ctx['uid']
        self._touch(ctx, body)
        room_id, code = self._validate_room_target(body or {})
        if not room_id and not code:
            self._raise(400, 'arena_room', 'Pick a room to join.')
        with self.api.store.tx() as db:
            self._settle_expired(db, room_id=room_id, t_now=_now())
            room = self._room_row(db, room_id=room_id, code=code)
            if not room:
                self._raise(404, 'arena_none', 'No such arena room.')
            if _row_get(room, 'state') != 'waiting':
                self._raise(409, 'arena_started', 'This arena room already started.')
            mine = self._live_room_for_user(db, uid)
            if mine and _row_get(mine, 'room_id') != _row_get(room, 'room_id'):
                self._raise(409, 'arena_joined', 'Leave your other arena room first.')
            existing = db.execute('SELECT 1 FROM arena_players WHERE room_id=? AND user_id=?', (_row_get(room, 'room_id'), uid)).fetchone()
            if not existing:
                player_count = int(db.execute('SELECT COUNT(*) FROM arena_players WHERE room_id=?', (_row_get(room, 'room_id'),)).fetchone()[0] or 0)
                if player_count >= int(_row_get(room, 'max_players', 2) or 2):
                    self._raise(409, 'arena_full', 'That arena room is full.')
                user_row = db.execute('SELECT name FROM users WHERE id=?', (uid,)).fetchone()
                if not user_row:
                    self._raise(404, 'login', 'Sign in first.')
                db.execute(
                    '''INSERT INTO arena_players
                       (room_id, user_id, user_name, ready, joined_at)
                       VALUES (?, ?, ?, 0, ?)''',
                    (_row_get(room, 'room_id'), uid, _row_get(user_row, 'name') or '?', _now()),
                )
            out = self._room_summary(db, _row_get(room, 'room_id'), viewer_uid=uid, t_now=_now())
        return {'ok': True, 'room': out}

    def leave_room(self, ctx, body):
        uid = ctx['uid']
        self._touch(ctx, body)
        room_id, code = self._validate_room_target(body or {})
        with self.api.store.tx() as db:
            room = self._room_row(db, room_id=room_id, code=code)
            if not room:
                self._raise(404, 'arena_none', 'No such arena room.')
            if not db.execute('SELECT 1 FROM arena_players WHERE room_id=? AND user_id=?', (_row_get(room, 'room_id'), uid)).fetchone():
                self._raise(404, 'arena_none', 'You are not in that room.')
            state = _row_get(room, 'state') or 'waiting'
            if state == 'active':
                self._raise(409, 'arena_live', 'Leave is disabled once the match has started.')
            db.execute('DELETE FROM arena_players WHERE room_id=? AND user_id=?', (_row_get(room, 'room_id'), uid))
            survivors = db.execute(
                'SELECT user_id FROM arena_players WHERE room_id=? ORDER BY joined_at ASC, user_id ASC',
                (_row_get(room, 'room_id'),),
            ).fetchall()
            if not survivors:
                db.execute('DELETE FROM arena_rooms WHERE room_id=?', (_row_get(room, 'room_id'),))
                return {'ok': True, 'roomId': _row_get(room, 'room_id'), 'closed': True}
            if int(_row_get(room, 'host_id', 0) or 0) == uid:
                db.execute('UPDATE arena_rooms SET host_id=? WHERE room_id=?', (_row_get(survivors[0], 'user_id'), _row_get(room, 'room_id')))
            out = self._room_summary(db, _row_get(room, 'room_id'), viewer_uid=uid, t_now=_now())
        return {'ok': True, 'room': out}

    def ready_room(self, ctx, body):
        uid = ctx['uid']
        self._touch(ctx, body)
        room_id, code = self._validate_room_target(body or {})
        want = body.get('ready') if isinstance(body, dict) else None
        if want is not None and not isinstance(want, bool):
            self._raise(400, 'arena_ready', 'Ready must be true or false.')
        with self.api.store.tx() as db:
            room = self._room_row(db, room_id=room_id, code=code)
            if not room:
                self._raise(404, 'arena_none', 'No such arena room.')
            if _row_get(room, 'state') != 'waiting':
                self._raise(409, 'arena_started', 'That arena room already started.')
            row = db.execute('SELECT ready FROM arena_players WHERE room_id=? AND user_id=?', (_row_get(room, 'room_id'), uid)).fetchone()
            if not row:
                self._raise(404, 'arena_none', 'You are not in that room.')
            ready = int(bool(want)) if want is not None else (0 if int(_row_get(row, 'ready', 0) or 0) else 1)
            db.execute('UPDATE arena_players SET ready=? WHERE room_id=? AND user_id=?', (ready, _row_get(room, 'room_id'), uid))
            out = self._room_summary(db, _row_get(room, 'room_id'), viewer_uid=uid, t_now=_now())
        return {'ok': True, 'room': out}

    def start_room(self, ctx, body):
        uid = ctx['uid']
        self._touch(ctx, body)
        room_id, code = self._validate_room_target(body or {})
        allow_solo = bool((body or {}).get('allowSoloTest')) and bool(self.api._extract_is_dev(ctx, body or {}))
        with self.api.store.tx() as db:
            room = self._room_row(db, room_id=room_id, code=code)
            if not room:
                self._raise(404, 'arena_none', 'No such arena room.')
            if _row_get(room, 'state') != 'waiting':
                self._raise(409, 'arena_started', 'That arena room already started.')
            if int(_row_get(room, 'host_id', 0) or 0) != uid:
                self._raise(403, 'arena_host', 'Only the host can start the match.')
            players = self._player_rows(db, _row_get(room, 'room_id'))
            real_count = len(players)
            if real_count < 2 and not allow_solo:
                self._raise(409, 'arena_need_two', 'Need at least two real anglers to start.')
            if real_count >= 2 and any(not bool(int(_row_get(p, 'ready', 0) or 0)) for p in players):
                self._raise(409, 'arena_unready', 'Everyone must ready up before the host starts.')
            t_now = _now()
            db.execute(
                'UPDATE arena_rooms SET state=?, started_at=?, ends_at=?, winner_id=NULL WHERE room_id=?',
                ('active', t_now, t_now + int(_row_get(room, 'duration_s', 180) or 180), _row_get(room, 'room_id')),
            )
            out = self._room_summary(db, _row_get(room, 'room_id'), viewer_uid=uid, t_now=t_now)
        return {'ok': True, 'room': out}

    def room_state(self, ctx, body):
        self._touch(ctx, body)
        room_id, code = self._validate_room_target(body or {})
        with self.api.store.tx() as db:
            if not room_id and not code and ctx.get('uid'):
                mine = self._live_room_for_user(db, ctx['uid'])
                if mine:
                    room_id = _row_get(mine, 'room_id')
            room = self._room_row(db, room_id=room_id, code=code)
            if not room:
                return {'room': None, 'serverTime': round(_now(), 3)}
            self._settle_expired(db, room_id=_row_get(room, 'room_id'), t_now=_now())
            room = self._room_summary(db, _row_get(room, 'room_id'), viewer_uid=ctx.get('uid') or 0, t_now=_now())
        return {'room': room, 'serverTime': round(_now(), 3)}

    def catch_fish(self, ctx, body):
        uid = ctx['uid']
        self._touch(ctx, body)
        room_id, code = self._validate_room_target(body or {})
        catch_id = _id((body or {}).get('catchId') or (body or {}).get('catch'))
        with self.api.store.tx() as db:
            room = self._room_row(db, room_id=room_id, code=code)
            if not room:
                self._raise(404, 'arena_none', 'No such arena room.')
            if _row_get(room, 'state') != 'active':
                self._raise(409, 'arena_idle', 'That arena room is not live.')
            t_now = _now()
            if float(_row_get(room, 'ends_at', 0) or 0) <= t_now:
                settled = self._finish_room(db, _row_get(room, 'room_id'), t_now=t_now)
                return {'ok': True, 'room': settled, 'finished': True}
            player = db.execute('SELECT * FROM arena_players WHERE room_id=? AND user_id=?', (_row_get(room, 'room_id'), uid)).fetchone()
            if not player:
                self._raise(404, 'arena_none', 'You are not in that room.')
            meta = _loads_json(_row_get(player, 'last_catch_json') or '', {})
            used_ids = meta.get('usedCatchIds') if isinstance(meta.get('usedCatchIds'), list) else []
            if catch_id:
                catch_row = db.execute(
                    '''SELECT id, species, kg, cm, q, spot, mode, at
                       FROM catches
                       WHERE id=? AND user_id=? AND state='landed' ''',
                    (catch_id, uid),
                ).fetchone()
                if not catch_row:
                    self._raise(404, 'arena_catch', 'That landed fish is unavailable.')
                if int(catch_id) in {int(x) for x in used_ids if isinstance(x, (int, float))}:
                    self._raise(409, 'arena_repeat', 'That fish was already counted in this room.')
                if float(_row_get(catch_row, 'at', 0) or 0) + 0.001 < float(_row_get(room, 'started_at', 0) or 0):
                    self._raise(409, 'arena_old', 'That fish was landed before this match started.')
                if _row_get(catch_row, 'spot') != _row_get(room, 'spot') or _row_get(catch_row, 'mode') != _row_get(room, 'mode'):
                    self._raise(409, 'arena_water', 'That fish was landed outside this arena water or method.')
                species = _row_get(catch_row, 'species')
                kg = round(float(_row_get(catch_row, 'kg', 0) or 0), 3)
                cm = round(float(_row_get(catch_row, 'cm', 0) or 0), 1)
                q = int(_row_get(catch_row, 'q', 0) or 0)
            else:
                if not bool(self.api._extract_is_dev(ctx, body or {})) or not bool((body or {}).get('allowSoloTest')):
                    self._raise(400, 'arena_catch', 'A real landed catch id is required.')
                vf = self.api._valid_restore_fish(body or {})
                if not vf:
                    self._raise(400, 'arena_catch', 'That manual preview fish is invalid.')
                species, cm, kg, q, spot, mode = vf
                if spot != _row_get(room, 'spot') or mode != _row_get(room, 'mode'):
                    self._raise(409, 'arena_water', 'That preview fish does not match the room.')
                catch_id = 0
            total_kg = round(float(_row_get(player, 'total_kg', 0) or 0) + kg, 3)
            fish_count = int(_row_get(player, 'fish_count', 0) or 0) + 1
            best_kg = round(max(float(_row_get(player, 'best_kg', 0) or 0), kg), 3)
            best_species = species if kg >= float(_row_get(player, 'best_kg', 0) or 0) - 0.0005 else (_row_get(player, 'best_species') or species)
            if catch_id:
                used_ids = (used_ids + [int(catch_id)])[-120:]
            meta = {
                'usedCatchIds': used_ids,
                'lastCatch': {
                    'catchId': int(catch_id) if catch_id else None,
                    'species': species,
                    'kg': kg,
                    'cm': cm,
                    'q': q,
                    'at': t_now,
                },
            }
            db.execute(
                '''UPDATE arena_players
                   SET total_kg=?, best_kg=?, best_species=?, fish_count=?, last_catch_json=?
                   WHERE room_id=? AND user_id=?''',
                (total_kg, best_kg, best_species, fish_count, _dumps_json(meta), _row_get(room, 'room_id'), uid),
            )
            out = self._room_summary(db, _row_get(room, 'room_id'), viewer_uid=uid, t_now=t_now)
        return {'ok': True, 'room': out}

    def upgrade(self, ctx, body):
        uid = ctx['uid']
        self._touch(ctx, body)
        room_id, code = self._validate_room_target(body or {})
        kind = _word((body or {}).get('upgrade') or '', 24)
        pay_with = _word((body or {}).get('payWith') or '', 16)
        costs = {
            'rod': {'coins': 1800, 'kg': 4.0},
            'bait': {'coins': 900, 'kg': 2.0},
            'speed': {'coins': 1200, 'kg': 3.0},
            'chum': {'coins': 600, 'fish': 1},
        }
        if kind not in costs or pay_with not in ('fish', 'coins'):
            self._raise(400, 'arena_shop', 'Unknown arena upgrade.')
        with self.api.store.tx() as db:
            room = self._room_row(db, room_id=room_id, code=code)
            if not room:
                self._raise(404, 'arena_none', 'No such arena room.')
            if _row_get(room, 'state') != 'active':
                self._raise(409, 'arena_idle', 'That arena room is not live.')
            t_now = _now()
            if float(_row_get(room, 'ends_at', 0) or 0) <= t_now:
                settled = self._finish_room(db, _row_get(room, 'room_id'), t_now=t_now)
                return {'ok': True, 'room': settled, 'finished': True}
            player = db.execute('SELECT * FROM arena_players WHERE room_id=? AND user_id=?', (_row_get(room, 'room_id'), uid)).fetchone()
            if not player:
                self._raise(404, 'arena_none', 'You are not in that room.')
            updates = {
                'rod_tier': int(_row_get(player, 'rod_tier', 1) or 1),
                'bait_tier': int(_row_get(player, 'bait_tier', 1) or 1),
                'speed_tier': int(_row_get(player, 'speed_tier', 1) or 1),
                'chum_until': round(float(_row_get(player, 'chum_until', 0) or 0), 3),
                'total_kg': round(float(_row_get(player, 'total_kg', 0) or 0), 3),
                'fish_count': int(_row_get(player, 'fish_count', 0) or 0),
            }
            if kind == 'rod':
                if updates['rod_tier'] >= 3:
                    self._raise(409, 'arena_shop', 'Rod is already maxed.')
                updates['rod_tier'] += 1
            elif kind == 'bait':
                if updates['bait_tier'] >= 3:
                    self._raise(409, 'arena_shop', 'Bait is already maxed.')
                updates['bait_tier'] += 1
            elif kind == 'speed':
                if updates['speed_tier'] >= 3:
                    self._raise(409, 'arena_shop', 'Speed is already maxed.')
                updates['speed_tier'] += 1
            else:
                updates['chum_until'] = max(updates['chum_until'], t_now) + 60.0
            coins_after = None
            if pay_with == 'coins':
                coins_after = self._award_coins(db, uid, -int(costs[kind]['coins']))
            elif kind == 'chum':
                need_fish = int(costs[kind]['fish'])
                if updates['fish_count'] < need_fish:
                    self._raise(409, 'arena_shop', 'Need one arena fish to buy chum.')
                updates['fish_count'] -= need_fish
            else:
                need_kg = float(costs[kind]['kg'])
                if updates['total_kg'] + 0.0005 < need_kg:
                    self._raise(409, 'arena_shop', 'Not enough arena fish weight.')
                updates['total_kg'] = round(max(0.0, updates['total_kg'] - need_kg), 3)
            db.execute(
                '''UPDATE arena_players
                   SET total_kg=?, fish_count=?, rod_tier=?, bait_tier=?, speed_tier=?, chum_until=?
                   WHERE room_id=? AND user_id=?''',
                (
                    updates['total_kg'],
                    updates['fish_count'],
                    updates['rod_tier'],
                    updates['bait_tier'],
                    updates['speed_tier'],
                    updates['chum_until'],
                    _row_get(room, 'room_id'),
                    uid,
                ),
            )
            out = self._room_summary(db, _row_get(room, 'room_id'), viewer_uid=uid, t_now=t_now)
        return {'ok': True, 'room': out, 'coinsAfter': coins_after}
