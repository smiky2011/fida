"""Server-authoritative billing helpers for Fida.

Pure stdlib only: order metadata signing, live checkout creation, webhook HMAC
verification, and the non-P2W SKU catalog shared by the API routes.
"""
import hashlib
import hmac
import json
import os
import secrets
import time
import urllib.parse
import urllib.request


STARTER_PACK_BONUS_COINS = 38000
STARTER_PACK_BONUS_CHUM = 15
MONTHLY_PASS_DAYS = 30
MONTHLY_PASS_DAILY_COINS = 6000
MONTHLY_PASS_DAILY_CHUM = 5
MONTHLY_PASS_CAPACITY_BONUS = 12


BILLING_SKUS = {
    'starter_pack_v1': {
        'sku': 'starter_pack_v1',
        'kind': 'starter',
        'once_per_account': True,
        'usd_minor': 99,
        'cny_minor': 600,
        'title_zh': '首充破冰纪念礼',
        'title_en': 'First Cast Memorial Pack',
        'hero_zh': '🎁 ¥6 / $0.99 首充破冰纪念包',
        'hero_en': '🎁 $0.99 First Cast Starter Pack',
        'desc_zh': '永久金章、柴犬竹斗笠、竹韵鎏金纪念涂装、宣纸金印框、窝料补给与铜钱启动礼。',
        'desc_en': 'Permanent founder title, Shiba bamboo hat, gilt bamboo rod skin, gold gyotaku frame, chum and coins.',
        'benefits': {
            'coins': STARTER_PACK_BONUS_COINS,
            'chum': STARTER_PACK_BONUS_CHUM,
            'starterPack': True,
            'cosmetics': {
                'title_yuanzhu_jinzhang': True,
                'pet_hat_bamboo': True,
                'rod_bamboo_gilt': True,
                'frame_gyotaku_gold': True,
            },
        },
        'bullets_zh': ['永久称号「院主金章」', '柴犬竹斗笠', '竹韵鎏金纪念涂装', '宣纸金印框', '窝料 +15', '铜钱 +38,000'],
        'bullets_en': ['Permanent title: Estate Gold Seal', 'Shiba bamboo hat', 'Bamboo Gilt rod skin', 'Gold gyotaku frame', 'Chum +15', 'Coins +38,000'],
    },
    'monthly_pass_30d': {
        'sku': 'monthly_pass_30d',
        'kind': 'pass',
        'once_per_account': False,
        'usd_minor': 499,
        'cny_minor': 3000,
        'title_zh': '江南渔隐月卡 · 30天',
        'title_en': 'Jiangnan Angler Monthly Pass · 30 Days',
        'hero_zh': '🌙 江南渔隐月卡（30天）',
        'hero_en': '🌙 Jiangnan Monthly Pass (30d)',
        'desc_zh': '30 天权益可续费叠加，立得窝料，开放每日一键领补给，并为鱼塘/巨缸扩容 +12。',
        'desc_en': 'Stacks cleanly for 30 more days, grants instant chum, a daily claim button, and +12 pond / tank capacity.',
        'benefits': {
            'chum': 20,
            'passDays': MONTHLY_PASS_DAYS,
            'capacityBonus': MONTHLY_PASS_CAPACITY_BONUS,
        },
        'daily_claim': {'coins': MONTHLY_PASS_DAILY_COINS, 'chum': MONTHLY_PASS_DAILY_CHUM},
        'bullets_zh': ['月卡有效期 +30 天', '鱼塘 / 巨缸容量 +12', '立得窝料 +20', '每日一键领取：窝料 x5 + 铜钱 6,000'],
        'bullets_en': ['+30 days pass time', '+12 pond / tank capacity', 'Instant chum +20', 'Daily claim: chum x5 + 6,000 coins'],
    },
    'season_pass_s1': {
        'sku': 'season_pass_s1',
        'kind': 'season',
        'once_per_account': True,
        'usd_minor': 699,
        'cny_minor': 4500,
        'title_zh': '四季垂钓手账 Pass',
        'title_en': 'Four Seasons Angler Pass',
        'hero_zh': '📔 四季垂钓手账 Pass',
        'hero_en': '📔 Four Seasons Angler Pass',
        'desc_zh': '解锁赛季收藏徽记、樱雪庭院、夜光翠玉拖尾与进阶窝料。',
        'desc_en': 'Unlocks the season collector badge, Sakura courtyard, jade glow trail, and extra chum.',
        'benefits': {
            'chum': 30,
            'seasonPassS1': True,
            'cosmetics': {
                'badge_season_s1': True,
                'courtyard_sakura': True,
                'trail_noctilucent_jade': True,
            },
        },
        'bullets_zh': ['赛季收藏徽记', '樱雪庭院主题', '夜光翠玉拖尾', '窝料 +30'],
        'bullets_en': ['Season collector badge', 'Sakura courtyard theme', 'Noctilucent jade trail', 'Chum +30'],
    },
    'cosmetic_pet_wardrobe': {
        'sku': 'cosmetic_pet_wardrobe',
        'kind': 'cosmetic',
        'once_per_account': True,
        'usd_minor': 299,
        'cny_minor': 1800,
        'title_zh': '六萌宠斗笠铃铛礼盒',
        'title_en': 'Six-Pet Hat & Bell Wardrobe',
        'hero_zh': '🐾 六萌宠斗笠铃铛礼盒',
        'hero_en': '🐾 Festive Pet Wardrobe',
        'desc_zh': '为 6 只萌宠解锁节庆斗笠与铃铛外观，并附窝料补给。',
        'desc_en': 'Unlock festive hats and bells for all 6 pets, plus a small chum bonus.',
        'benefits': {
            'chum': 10,
            'cosmetics': {
                'pet_wardrobe_festive': True,
            },
        },
        'bullets_zh': ['6 只萌宠统一节庆外观', '斗笠与铃铛礼盒', '窝料 +10'],
        'bullets_en': ['Festive wardrobe for all 6 pets', 'Bamboo hats and bells', 'Chum +10'],
    },
    'cosmetic_courtyard_lotus': {
        'sku': 'cosmetic_courtyard_lotus',
        'kind': 'cosmetic',
        'once_per_account': True,
        'usd_minor': 399,
        'cny_minor': 2800,
        'title_zh': '江南荷风庭院与金印包',
        'title_en': 'Lotus Courtyard & Gold Seal Pack',
        'hero_zh': '🎨 江南荷风庭院与金印包',
        'hero_en': '🎨 Lotus Courtyard & Seal Pack',
        'desc_zh': '解锁荷风灯影庭院主题、鱼拓博物馆金印，并附窝料。',
        'desc_en': 'Unlocks the lotus lantern courtyard theme, a gyotaku museum seal, and extra chum.',
        'benefits': {
            'chum': 12,
            'cosmetics': {
                'courtyard_lotus_lantern': True,
                'museum_seal_gold': True,
            },
        },
        'bullets_zh': ['荷风灯影庭院主题', '鱼拓博物馆金印', '窝料 +12'],
        'bullets_en': ['Lotus lantern courtyard theme', 'Gyotaku museum seal', 'Chum +12'],
    },
}


IAA_SLOTS = {
    'chum_refill': {
        'slot': 'chum_refill',
        'limit_per_day': 3,
        'title_zh': '窝料补给',
        'title_en': 'Chum Refill',
        'reward': {'chum': 4},
    },
    'pond_shield_ext': {
        'slot': 'pond_shield_ext',
        'limit_per_day': 2,
        'title_zh': '护塘延时',
        'title_en': 'Pond Shield Extension',
        'reward': {'pondShieldExt': 1},
    },
    'daily_task_refresh': {
        'slot': 'daily_task_refresh',
        'limit_per_day': 2,
        'title_zh': '每日任务刷新',
        'title_en': 'Daily Task Refresh',
        'reward': {'dailyTaskRefresh': 1},
    },
}


def default_entitlements():
    return {
        'starterPack': False,
        'monthlyPassUntil': 0,
        'seasonPassS1': False,
        'cosmetics': {},
        'lastDailyPassClaim': '',
        'iaa': {
            'day': '',
            'claims': {slot: 0 for slot in IAA_SLOTS},
            'pondShieldExt': 0,
            'dailyTaskRefresh': 0,
        },
    }


def ensure_entitlements(raw):
    base = default_entitlements()
    src = raw if isinstance(raw, dict) else {}
    out = {
        'starterPack': bool(src.get('starterPack')),
        'monthlyPassUntil': int(float(src.get('monthlyPassUntil') or 0) or 0),
        'seasonPassS1': bool(src.get('seasonPassS1')),
        'cosmetics': dict(src.get('cosmetics') or {}),
        'lastDailyPassClaim': str(src.get('lastDailyPassClaim') or ''),
    }
    iaa_src = src.get('iaa') if isinstance(src.get('iaa'), dict) else {}
    claims_src = iaa_src.get('claims') if isinstance(iaa_src.get('claims'), dict) else {}
    out['iaa'] = {
        'day': str(iaa_src.get('day') or ''),
        'claims': {slot: int(claims_src.get(slot) or 0) for slot in IAA_SLOTS},
        'pondShieldExt': int(iaa_src.get('pondShieldExt') or 0),
        'dailyTaskRefresh': int(iaa_src.get('dailyTaskRefresh') or 0),
    }
    base.update(out)
    return base


def merge_entitlements(a, b, preferred=None):
    left = ensure_entitlements(a)
    right = ensure_entitlements(b)
    pref = ensure_entitlements(preferred if isinstance(preferred, dict) else {})
    out = ensure_entitlements(pref)
    out['starterPack'] = left['starterPack'] or right['starterPack'] or out['starterPack']
    out['seasonPassS1'] = left['seasonPassS1'] or right['seasonPassS1'] or out['seasonPassS1']
    out['monthlyPassUntil'] = max(
        int(left.get('monthlyPassUntil') or 0),
        int(right.get('monthlyPassUntil') or 0),
        int(out.get('monthlyPassUntil') or 0),
    )
    merged_cos = {}
    for src in (left.get('cosmetics') or {}, right.get('cosmetics') or {}, out.get('cosmetics') or {}):
        for key, enabled in src.items():
            if enabled:
                merged_cos[str(key)] = True
    out['cosmetics'] = merged_cos
    out['lastDailyPassClaim'] = max(
        str(left.get('lastDailyPassClaim') or ''),
        str(right.get('lastDailyPassClaim') or ''),
        str(out.get('lastDailyPassClaim') or ''),
    )
    out_iaa = ensure_entitlements(out).get('iaa') or {}
    left_iaa = left.get('iaa') or {}
    right_iaa = right.get('iaa') or {}
    out_iaa['day'] = max(str(left_iaa.get('day') or ''), str(right_iaa.get('day') or ''), str(out_iaa.get('day') or ''))
    out_iaa['pondShieldExt'] = max(int(left_iaa.get('pondShieldExt') or 0), int(right_iaa.get('pondShieldExt') or 0), int(out_iaa.get('pondShieldExt') or 0))
    out_iaa['dailyTaskRefresh'] = max(int(left_iaa.get('dailyTaskRefresh') or 0), int(right_iaa.get('dailyTaskRefresh') or 0), int(out_iaa.get('dailyTaskRefresh') or 0))
    claims = {}
    for slot in IAA_SLOTS:
        claims[slot] = max(
            int((left_iaa.get('claims') or {}).get(slot) or 0),
            int((right_iaa.get('claims') or {}).get(slot) or 0),
            int((out_iaa.get('claims') or {}).get(slot) or 0),
        )
    out_iaa['claims'] = claims
    out['iaa'] = out_iaa
    return out


def utc_day(ts=None):
    return time.strftime('%Y-%m-%d', time.gmtime(float(time.time() if ts is None else ts)))


def price_id_env(provider, sku):
    return f'{provider.upper()}_PRICE_{str(sku or "").upper()}'


def _mode_missing(provider, reason):
    return {
        'mode': 'sandbox',
        'requested_mode': provider,
        'provider': 'sandbox',
        'live': False,
        'reason': reason,
        'badge_zh': '🧪 演示沙盒模式 · 免付真钱直接体验权益发货',
        'badge_en': '🧪 Sandbox demo mode · preview delivery without real-money payment',
    }


def resolve_billing_mode():
    requested = str(os.environ.get('FIDA_BILLING_MODE_SLIMSHI', 'sandbox') or 'sandbox').strip().lower()
    if requested not in ('sandbox', 'paddle', 'stripe', 'disabled'):
        requested = 'sandbox'
    if requested == 'disabled':
        return {
            'mode': 'disabled',
            'requested_mode': 'disabled',
            'provider': 'disabled',
            'live': False,
            'badge_zh': '⏸️ 计费入口已关闭',
            'badge_en': '⏸️ Billing is disabled',
        }
    if requested == 'sandbox':
        return {
            'mode': 'sandbox',
            'requested_mode': 'sandbox',
            'provider': 'sandbox',
            'live': False,
            'badge_zh': '🧪 演示沙盒模式 · 免付真钱直接体验权益发货',
            'badge_en': '🧪 Sandbox demo mode · preview delivery without real-money payment',
        }
    if requested == 'paddle':
        webhook_secret = (os.environ.get('PADDLE_WEBHOOK_SECRET') or '').strip()
        checkout_url = (os.environ.get('PADDLE_CHECKOUT_URL') or '').strip()
        api_key = (os.environ.get('PADDLE_API_KEY') or '').strip()
        price_ids = {sku: (os.environ.get(price_id_env('paddle', sku)) or '').strip() for sku in BILLING_SKUS}
        if not webhook_secret:
            return _mode_missing('paddle', 'missing_paddle_webhook_secret')
        if not api_key and not checkout_url:
            return _mode_missing('paddle', 'missing_paddle_checkout')
        return {
            'mode': 'paddle',
            'requested_mode': 'paddle',
            'provider': 'paddle',
            'live': True,
            'webhook_secret': webhook_secret,
            'api_key': api_key,
            'checkout_url': checkout_url or 'https://pay.paddle.com/checkout',
            'price_ids': price_ids,
            'badge_zh': '🔒 安全加密收银台 (Paddle)',
            'badge_en': '🔒 Secure encrypted checkout (Paddle)',
        }
    secret_key = (os.environ.get('STRIPE_SECRET_KEY') or '').strip()
    webhook_secret = (os.environ.get('STRIPE_WEBHOOK_SECRET') or '').strip()
    price_ids = {sku: (os.environ.get(price_id_env('stripe', sku)) or '').strip() for sku in BILLING_SKUS}
    if not secret_key or not webhook_secret:
        return _mode_missing('stripe', 'missing_stripe_secrets')
    return {
        'mode': 'stripe',
        'requested_mode': 'stripe',
        'provider': 'stripe',
        'live': True,
        'secret_key': secret_key,
        'webhook_secret': webhook_secret,
        'success_url': (os.environ.get('STRIPE_SUCCESS_URL') or '').strip(),
        'cancel_url': (os.environ.get('STRIPE_CANCEL_URL') or '').strip(),
        'price_ids': price_ids,
        'badge_zh': '🔒 安全加密收银台 (Stripe)',
        'badge_en': '🔒 Secure encrypted checkout (Stripe)',
    }


def metadata_secret(mode_info):
    explicit = (os.environ.get('FIDA_BILLING_METADATA_SECRET_SLIMSHI') or '').strip()
    if explicit:
        return explicit
    if not isinstance(mode_info, dict):
        return 'fida_billing_slimshi'
    return (
        mode_info.get('webhook_secret')
        or mode_info.get('secret_key')
        or mode_info.get('api_key')
        or 'fida_billing_slimshi'
    )


def _canon(obj):
    return json.dumps(obj, separators=(',', ':'), sort_keys=True, ensure_ascii=False)


def sign_checkout_metadata(order_id, user_id, sku, mode_info):
    meta = {
        'order_id': str(order_id or ''),
        'user_id': str(int(user_id or 0)),
        'sku': str(sku or ''),
    }
    sig = hmac.new(metadata_secret(mode_info).encode('utf-8'), _canon(meta).encode('utf-8'), hashlib.sha256).hexdigest()
    meta['sig'] = sig
    return meta


def verify_checkout_metadata(meta, mode_info):
    if not isinstance(meta, dict):
        return False
    given = str(meta.get('sig') or '')
    if not given:
        return False
    base = {
        'order_id': str(meta.get('order_id') or ''),
        'user_id': str(meta.get('user_id') or ''),
        'sku': str(meta.get('sku') or ''),
    }
    expected = hmac.new(metadata_secret(mode_info).encode('utf-8'), _canon(base).encode('utf-8'), hashlib.sha256).hexdigest()
    return hmac.compare_digest(given, expected)


def _sku_price_minor(sku, currency='USD'):
    spec = BILLING_SKUS[sku]
    return int(spec['usd_minor'] if str(currency).upper() != 'CNY' else spec['cny_minor'])


def build_order_row(order_id, user_id, sku, idempotency_key, mode_info, client_channel='web', country_code=''):
    if sku not in BILLING_SKUS:
        raise ValueError('unknown sku')
    spec = BILLING_SKUS[sku]
    t = round(time.time(), 3)
    currency = 'USD'
    amount_minor = _sku_price_minor(sku, currency)
    return {
        'order_id': order_id,
        'user_id': int(user_id),
        'provider': str((mode_info or {}).get('provider') or 'sandbox'),
        'provider_checkout_id': None,
        'provider_payment_id': None,
        'sku': sku,
        'sku_type': spec['kind'],
        'client_channel': str(client_channel or 'web')[:32],
        'currency': currency,
        'amount_minor': amount_minor,
        'status': 'created',
        'entitlement_payload': json.dumps(spec['benefits'], ensure_ascii=False, separators=(',', ':')),
        'idempotency_key': str(idempotency_key or ''),
        'country_code': str(country_code or '')[:8].upper(),
        'created_at': t,
        'paid_at': None,
        'fulfilled_at': None,
        'refund_amount_minor': 0,
        'fail_reason': None,
    }


def _post_json(url, payload, headers=None, timeout=12):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json', **(headers or {})},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode('utf-8') or '{}')


def _post_form(url, data, headers=None, timeout=12):
    body = urllib.parse.urlencode(data, doseq=True).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=body,
        headers={'Content-Type': 'application/x-www-form-urlencoded', **(headers or {})},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode('utf-8') or '{}')


def create_checkout_session(order_row, mode_info):
    if not isinstance(order_row, dict):
        raise ValueError('order row required')
    mode = str((mode_info or {}).get('mode') or 'sandbox')
    if mode in ('sandbox', 'disabled'):
        return {'checkout_id': None, 'checkout_url': None, 'provider_payment_id': None}
    sku = order_row['sku']
    price_id = str(((mode_info or {}).get('price_ids') or {}).get(sku) or '')
    meta = sign_checkout_metadata(order_row['order_id'], order_row['user_id'], sku, mode_info)
    if mode == 'stripe':
        if not price_id:
            raise RuntimeError(f'missing Stripe price id for {sku}')
        data = {
            'mode': 'payment',
            'client_reference_id': order_row['order_id'],
            'line_items[0][price]': price_id,
            'line_items[0][quantity]': '1',
            'metadata[order_id]': meta['order_id'],
            'metadata[user_id]': meta['user_id'],
            'metadata[sku]': meta['sku'],
            'metadata[sig]': meta['sig'],
        }
        success_url = str((mode_info or {}).get('success_url') or '')
        cancel_url = str((mode_info or {}).get('cancel_url') or '')
        if success_url:
            data['success_url'] = success_url
        if cancel_url:
            data['cancel_url'] = cancel_url
        out = _post_form(
            'https://api.stripe.com/v1/checkout/sessions',
            data,
            headers={'Authorization': f'Bearer {mode_info["secret_key"]}'},
        )
        return {
            'checkout_id': out.get('id'),
            'checkout_url': out.get('url'),
            'provider_payment_id': out.get('payment_intent'),
        }
    if not price_id:
        raise RuntimeError(f'missing Paddle price id for {sku}')
    if (mode_info or {}).get('api_key'):
        out = _post_json(
            'https://api.paddle.com/transactions',
            {
                'items': [{'price_id': price_id, 'quantity': 1}],
                'custom_data': meta,
            },
            headers={'Authorization': f'Bearer {mode_info["api_key"]}'},
        )
        data = out.get('data') or {}
        checkout = data.get('checkout') or {}
        return {
            'checkout_id': data.get('id'),
            'checkout_url': checkout.get('url') or data.get('checkout_url'),
            'provider_payment_id': data.get('id'),
        }
    query = {
        'price_id': price_id,
        'quantity': '1',
        'custom_data': _canon(meta),
    }
    url = str((mode_info or {}).get('checkout_url') or 'https://pay.paddle.com/checkout')
    sep = '&' if '?' in url else '?'
    return {
        'checkout_id': None,
        'checkout_url': f'{url}{sep}{urllib.parse.urlencode(query)}',
        'provider_payment_id': None,
    }


def detect_provider(headers):
    if not headers:
        return None
    if header_get(headers, 'Stripe-Signature'):
        return 'stripe'
    if header_get(headers, 'Paddle-Signature'):
        return 'paddle'
    return None


def header_get(headers, name, default=None):
    if not headers:
        return default
    if hasattr(headers, 'get'):
        direct = headers.get(name)
        if direct is not None:
            return direct
    target = str(name or '').lower()
    if hasattr(headers, 'items'):
        for key, value in headers.items():
            if isinstance(key, str) and key.lower() == target:
                return value
    return default


def _parse_signature_header(header, pair_sep=',', item_sep='='):
    out = {}
    for chunk in str(header or '').split(pair_sep):
        part = chunk.strip()
        if not part or item_sep not in part:
            continue
        key, val = part.split(item_sep, 1)
        out.setdefault(key.strip(), []).append(val.strip())
    return out


def verify_stripe_signature(header, raw_body, secret, tolerance_s=600, now_ts=None):
    if not secret:
        return False, 'missing_secret'
    parts = _parse_signature_header(header, pair_sep=',', item_sep='=')
    try:
        ts = int((parts.get('t') or [None])[0])
    except (TypeError, ValueError):
        return False, 'bad_timestamp'
    signed = (str(ts).encode('ascii') + b'.' + bytes(raw_body or b''))
    expected = hmac.new(secret.encode('utf-8'), signed, hashlib.sha256).hexdigest()
    if not any(hmac.compare_digest(expected, cand) for cand in (parts.get('v1') or [])):
        return False, 'bad_signature'
    now_val = int(time.time() if now_ts is None else now_ts)
    if abs(now_val - ts) > int(tolerance_s):
        return False, 'expired_signature'
    return True, None


def verify_paddle_signature(header, raw_body, secret, tolerance_s=600, now_ts=None):
    if not secret:
        return False, 'missing_secret'
    parts = _parse_signature_header(str(header or '').replace(';', ','), pair_sep=',', item_sep='=')
    try:
        ts = int((parts.get('ts') or [None])[0])
    except (TypeError, ValueError):
        return False, 'bad_timestamp'
    signed = (str(ts).encode('ascii') + b':' + bytes(raw_body or b''))
    expected = hmac.new(secret.encode('utf-8'), signed, hashlib.sha256).hexdigest()
    if not any(hmac.compare_digest(expected, cand) for cand in (parts.get('h1') or [])):
        return False, 'bad_signature'
    now_val = int(time.time() if now_ts is None else now_ts)
    if abs(now_val - ts) > int(tolerance_s):
        return False, 'expired_signature'
    return True, None


def verify_webhook(provider, headers, raw_body, mode_info, tolerance_s=600, now_ts=None):
    if provider == 'stripe':
        return verify_stripe_signature(header_get(headers, 'Stripe-Signature'), raw_body, (mode_info or {}).get('webhook_secret', ''), tolerance_s=tolerance_s, now_ts=now_ts)
    if provider == 'paddle':
        return verify_paddle_signature(header_get(headers, 'Paddle-Signature'), raw_body, (mode_info or {}).get('webhook_secret', ''), tolerance_s=tolerance_s, now_ts=now_ts)
    return False, 'unknown_provider'


def extract_event(provider, payload):
    if provider == 'stripe':
        obj = (((payload or {}).get('data') or {}).get('object') or {})
        meta = obj.get('metadata') or {}
        return {
            'provider': 'stripe',
            'event_id': str((payload or {}).get('id') or ''),
            'event_type': str((payload or {}).get('type') or ''),
            'order_id': str(meta.get('order_id') or obj.get('client_reference_id') or ''),
            'provider_payment_id': str(obj.get('payment_intent') or obj.get('id') or ''),
            'provider_checkout_id': str(obj.get('id') or ''),
            'metadata': meta,
            'paid': str(obj.get('payment_status') or '').lower() in ('paid', 'complete')
            or str((payload or {}).get('type') or '') in ('checkout.session.completed', 'checkout.session.async_payment_succeeded'),
        }
    data = ((payload or {}).get('data') or {})
    meta = data.get('custom_data') or (payload or {}).get('custom_data') or {}
    status = str(data.get('status') or (payload or {}).get('status') or '').lower()
    event_type = str((payload or {}).get('event_type') or (payload or {}).get('type') or '')
    return {
        'provider': 'paddle',
        'event_id': str((payload or {}).get('event_id') or (payload or {}).get('notification_id') or (payload or {}).get('id') or ''),
        'event_type': event_type,
        'order_id': str(meta.get('order_id') or ''),
        'provider_payment_id': str(data.get('id') or (payload or {}).get('id') or ''),
        'provider_checkout_id': str(data.get('transaction_id') or data.get('id') or ''),
        'metadata': meta,
        'paid': status in ('paid', 'completed', 'complete') or event_type in ('transaction.paid', 'transaction.completed'),
    }


def public_catalog(mode_info, owned=None):
    ent = ensure_entitlements(owned)
    out = []
    now_ts = int(time.time())
    for sku, spec in BILLING_SKUS.items():
        item = {
            'sku': sku,
            'kind': spec['kind'],
            'oncePerAccount': bool(spec.get('once_per_account')),
            'usdMinor': int(spec['usd_minor']),
            'cnyMinor': int(spec['cny_minor']),
            'titleZh': spec['title_zh'],
            'titleEn': spec['title_en'],
            'heroZh': spec['hero_zh'],
            'heroEn': spec['hero_en'],
            'descZh': spec['desc_zh'],
            'descEn': spec['desc_en'],
            'bulletsZh': list(spec.get('bullets_zh') or []),
            'bulletsEn': list(spec.get('bullets_en') or []),
        }
        if sku == 'starter_pack_v1':
            item['owned'] = bool(ent.get('starterPack'))
        elif sku == 'monthly_pass_30d':
            item['activeUntil'] = int(ent.get('monthlyPassUntil') or 0)
            item['active'] = int(ent.get('monthlyPassUntil') or 0) > now_ts
        elif sku == 'season_pass_s1':
            item['owned'] = bool(ent.get('seasonPassS1'))
        else:
            item['owned'] = any(bool((ent.get('cosmetics') or {}).get(key)) for key in (spec.get('benefits') or {}).get('cosmetics', {}))
        out.append(item)
    return out
