import asyncio
import json
import logging
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, Optional

import asyncpg
from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.types import (
    CallbackQuery,
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InlineQuery,
    InlineQueryResultArticle,
    InputTextMessageContent,
    Message,
    WebAppInfo,
)
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("shaxmat_arena")

BOT_TOKEN = os.getenv("BOT_TOKEN", "")
DATABASE_URL = os.getenv("DATABASE_URL", "")
MINI_APP_URL = os.getenv("MINI_APP_URL", "https://shaxmat-arena.onrender.com")
ADMIN_ID = int(os.getenv("ADMIN_ID", "9270821723"))
PAY_CARD = os.getenv("PAY_CARD", "4916990317052899")

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"
RECEIPTS_DIR = BASE_DIR / "uploads" / "receipts"
RECEIPTS_DIR.mkdir(parents=True, exist_ok=True)

STARTING_ELO = 1500
CROWN_MIN_WINS = 30
MAX_BOT_LEVEL = 10

db_pool: Optional[asyncpg.Pool] = None
bot: Optional[Bot] = None
dp = Dispatcher()
router = Router()
dp.include_router(router)

mem_users: Dict[int, dict] = {}
mem_queue: Dict[int, dict] = {}
mem_challenges: Dict[str, dict] = {}
mem_matches: Dict[str, dict] = {}
admin_pending: Dict[int, str] = {}

SHOP_ITEMS = {
    "board_wood": {"title": "Oddiy Doska", "price": 100, "kind": "board"},
    "board_emerald": {"title": "Zumrad Doska", "price": 100, "kind": "board"},
    "board_royal": {"title": "Qirollik Tungi Doska", "price": 100, "kind": "board"},
    "pieces_gold": {"title": "Oltin Hoshiyali Donolar", "price": 100, "kind": "pieces"},
    "pieces_neon": {"title": "Turnir Hoshiyali Donolar", "price": 100, "kind": "pieces"},
    "effect_trail": {"title": "Yorqin Yurish Izi", "price": 100, "kind": "effect"},
    "stickers_pack": {"title": "VIP Shaxmat Stikerlari", "price": 100, "kind": "stickers"},
    "tourney_pass": {"title": "Haftalik Jang Chiptasi", "price": 100, "kind": "pass"},
}

COIN_PACKAGES = {
    "coins_100": {"coins": 100, "uzs": "999 so‘m"},
    "coins_200": {"coins": 200, "uzs": "1 500 so‘m"},
    "coins_300": {"coins": 300, "uzs": "3 000 so‘m"},
    "coins_700": {"coins": 700, "uzs": "4 000 so‘m"},
    "coins_500": {"coins": 500, "uzs": "5 000 so‘m"},
}

PREMIUM_PLANS = {
    "prem_30": {"days": 30, "bonus_coins": 500, "uzs": "9 900 so‘m"},
}


def get_rank_title(elo: int) -> str:
    if elo >= 2500:
        return "GM"
    if elo >= 2300:
        return "IM"
    if elo >= 2100:
        return "FM"
    if elo >= 1900:
        return "CM"
    if elo >= 1750:
        return "I razryad"
    if elo >= 1600:
        return "II razryad"
    if elo >= 1450:
        return "III razryad"
    return "Yangi"


def compute_new_elo(my_elo: int, opp_elo: int, outcome: str) -> int:
    score = 1.0 if outcome == "win" else 0.5 if outcome == "draw" else 0.0
    expected = 1.0 / (1.0 + 10.0 ** ((opp_elo - my_elo) / 400.0))
    k = 16 if my_elo >= 2400 else 24
    return max(800, int(round(my_elo + k * (score - expected))))


async def init_db(pool: asyncpg.Pool) -> None:
    async with pool.acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                telegram_id BIGINT PRIMARY KEY,
                full_name TEXT NOT NULL DEFAULT 'O‘yinchi',
                custom_name TEXT DEFAULT '',
                avatar_url TEXT DEFAULT '',
                region TEXT DEFAULT '',
                elo INTEGER NOT NULL DEFAULT 1500,
                online_wins INTEGER NOT NULL DEFAULT 0,
                online_losses INTEGER NOT NULL DEFAULT 0,
                online_draws INTEGER NOT NULL DEFAULT 0,
                coins INTEGER NOT NULL DEFAULT 0,
                is_premium BOOLEAN NOT NULL DEFAULT FALSE,
                hide_losses BOOLEAN NOT NULL DEFAULT FALSE,
                unlocked_bot_level INTEGER NOT NULL DEFAULT 1,
                owned_items_json TEXT NOT NULL DEFAULT '["board_wood"]',
                active_board TEXT NOT NULL DEFAULT 'board_wood',
                active_pieces TEXT NOT NULL DEFAULT 'pieces_classic',
                active_effect TEXT NOT NULL DEFAULT 'none',
                status TEXT NOT NULL DEFAULT 'online',
                last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS matchmaking_queue (
                user_id BIGINT PRIMARY KEY,
                minutes INTEGER NOT NULL DEFAULT 5,
                joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS challenges (
                id TEXT PRIMARY KEY,
                from_id BIGINT NOT NULL,
                to_id BIGINT NOT NULL,
                minutes INTEGER NOT NULL DEFAULT 5,
                status TEXT NOT NULL DEFAULT 'pending',
                match_id TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS matches (
                id TEXT PRIMARY KEY,
                white_id BIGINT NOT NULL,
                black_id BIGINT NOT NULL,
                minutes INTEGER NOT NULL DEFAULT 5,
                moves_json TEXT NOT NULL DEFAULT '[]',
                chat_json TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL DEFAULT 'active',
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )


def serialize_user(row: dict) -> dict:
    uid = int(row["telegram_id"])
    wins = int(row.get("online_wins") or 0)
    losses = int(row.get("online_losses") or 0)
    elo = int(row.get("elo") or STARTING_ELO)
    is_prem = bool(row.get("is_premium"))
    has_crown = wins >= CROWN_MIN_WINS
    crown_count = (wins // CROWN_MIN_WINS) if has_crown else 0

    custom_n = (row.get("custom_name") or "").strip()
    display_name = (custom_n if (is_prem and custom_n) else row.get("full_name")) or f"O‘yinchi #{uid}"

    owned_raw = row.get("owned_items_json")
    if isinstance(owned_raw, list):
        owned_items = owned_raw
    else:
        try:
            owned_items = json.loads(owned_raw or '["board_wood"]')
        except Exception:
            owned_items = ["board_wood"]

    hide_losses = bool(row.get("hide_losses")) if is_prem else False
    unlocked_bot = max(1, min(MAX_BOT_LEVEL, int(row.get("unlocked_bot_level") or 1)))

    return {
        "user_id": uid,
        "name": display_name,
        "full_name": row.get("full_name") or f"O‘yinchi #{uid}",
        "custom_name": custom_n,
        "avatar_url": (row.get("avatar_url") or "") if is_prem else "",
        "region": row.get("region") or "",
        "elo": elo,
        "rank_title": get_rank_title(elo),
        "online_wins": wins,
        "online_losses": None if hide_losses else losses,
        "online_draws": int(row.get("online_draws") or 0),
        "coins": int(row.get("coins") or 0),
        "is_premium": is_prem,
        "hide_losses": hide_losses,
        "unlocked_bot_level": unlocked_bot,
        "has_crown": has_crown,
        "crown_count": crown_count,
        "wins_to_crown": max(0, CROWN_MIN_WINS - wins),
        "owned_items": owned_items,
        "active_board": row.get("active_board") or "board_wood",
        "active_pieces": row.get("active_pieces") or "pieces_classic",
        "active_effect": row.get("active_effect") or "none",
        "status": row.get("status") or "online",
        "is_admin": uid == ADMIN_ID,
    }


async def upsert_user(
    user_id: int,
    full_name: Optional[str] = None,
    region: Optional[str] = None,
    status: str = "online",
) -> dict:
    if db_pool:
        async with db_pool.acquire() as conn:
            row = await conn.fetchrow(
                """
                INSERT INTO users (telegram_id, full_name, region, elo, status, last_seen)
                VALUES ($1, COALESCE(NULLIF($2, ''), $3), COALESCE($4, ''), $5, $6, NOW())
                ON CONFLICT (telegram_id) DO UPDATE SET
                    full_name = COALESCE(NULLIF($2, ''), users.full_name),
                    region = COALESCE($4, users.region),
                    status = $6,
                    last_seen = NOW()
                RETURNING *;
                """,
                user_id,
                (full_name or "").strip(),
                f"O‘yinchi #{user_id}",
                region,
                STARTING_ELO,
                status,
            )
            return serialize_user(dict(row))

    u = mem_users.get(user_id) or {
        "telegram_id": user_id,
        "full_name": f"O‘yinchi #{user_id}",
        "custom_name": "",
        "avatar_url": "",
        "region": "",
        "elo": STARTING_ELO,
        "online_wins": 0,
        "online_losses": 0,
        "online_draws": 0,
        "coins": 0,
        "is_premium": False,
        "hide_losses": False,
        "unlocked_bot_level": 1,
        "owned_items_json": ["board_wood"],
        "active_board": "board_wood",
        "active_pieces": "pieces_classic",
        "active_effect": "none",
        "status": "online",
    }
    if full_name and full_name.strip():
        u["full_name"] = full_name.strip()
    if region is not None:
        u["region"] = region
    u["status"] = status
    mem_users[user_id] = u
    return serialize_user(u)


async def grant_coins_and_premium(
    target_user_id: int,
    add_coins: int = 0,
    set_premium: Optional[bool] = None,
) -> dict:
    await upsert_user(target_user_id)
    if db_pool:
        async with db_pool.acquire() as conn:
            async with conn.transaction():
                row = await conn.fetchrow("SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE", target_user_id)
                cur_coins = max(0, int(row["coins"] or 0) + int(add_coins or 0))
                cur_prem = bool(row["is_premium"]) if set_premium is None else bool(set_premium)
                updated = await conn.fetchrow(
                    """
                    UPDATE users
                    SET coins = $1, is_premium = $2, last_seen = NOW()
                    WHERE telegram_id = $3
                    RETURNING *;
                    """,
                    cur_coins,
                    cur_prem,
                    target_user_id,
                )
                return serialize_user(dict(updated))

    u = mem_users[target_user_id]
    u["coins"] = max(0, int(u.get("coins") or 0) + int(add_coins or 0))
    if set_premium is not None:
        u["is_premium"] = bool(set_premium)
    return serialize_user(u)


async def create_match_record(white_id: int, black_id: int, minutes: int = 5) -> dict:
    match_id = f"m_{secrets.token_hex(6)}"
    w = await upsert_user(white_id, status="in_game")
    b = await upsert_user(black_id, status="in_game")

    match_obj = {
        "id": match_id,
        "white_id": white_id,
        "black_id": black_id,
        "white_name": w["name"],
        "black_name": b["name"],
        "white_elo": w["elo"],
        "black_elo": b["elo"],
        "white_has_crown": w["has_crown"],
        "black_has_crown": b["has_crown"],
        "white_is_premium": w["is_premium"],
        "black_is_premium": b["is_premium"],
        "minutes": minutes,
        "moves": [],
        "chat": [],
        "status": "active",
    }

    if db_pool:
        async with db_pool.acquire() as conn:
            await conn.execute(
                "UPDATE matches SET status = 'finished', updated_at = NOW() WHERE (white_id IN ($1, $2) OR black_id IN ($1, $2)) AND status = 'active';",
                white_id,
                black_id,
            )
            await conn.execute(
                """
                INSERT INTO matches (id, white_id, black_id, minutes, moves_json, chat_json, status, updated_at)
                VALUES ($1, $2, $3, $4, '[]', '[]', 'active', NOW());
                """,
                match_id,
                white_id,
                black_id,
                minutes,
            )
    else:
        for m in mem_matches.values():
            if m.get("status") == "active" and (
                m.get("white_id") in (white_id, black_id) or m.get("black_id") in (white_id, black_id)
            ):
                m["status"] = "finished"
        mem_matches[match_id] = match_obj

    return match_obj


async def fetch_match_record(match_id: str) -> Optional[dict]:
    if db_pool:
        async with db_pool.acquire() as conn:
            row = await conn.fetchrow("SELECT * FROM matches WHERE id = $1", match_id)
            if not row:
                return None
            w_row = await conn.fetchrow("SELECT * FROM users WHERE telegram_id = $1", row["white_id"])
            b_row = await conn.fetchrow("SELECT * FROM users WHERE telegram_id = $1", row["black_id"])
            w = serialize_user(dict(w_row)) if w_row else serialize_user({"telegram_id": row["white_id"]})
            b = serialize_user(dict(b_row)) if b_row else serialize_user({"telegram_id": row["black_id"]})
            return {
                "id": row["id"],
                "white_id": int(row["white_id"]),
                "black_id": int(row["black_id"]),
                "white_name": w["name"],
                "black_name": b["name"],
                "white_elo": w["elo"],
                "black_elo": b["elo"],
                "white_has_crown": w["has_crown"],
                "black_has_crown": b["has_crown"],
                "white_is_premium": w["is_premium"],
                "black_is_premium": b["is_premium"],
                "minutes": int(row["minutes"]),
                "moves": json.loads(row["moves_json"] or "[]"),
                "chat": [] if row["status"] != "active" else json.loads(row["chat_json"] or "[]"),
                "status": row["status"],
            }
    return mem_matches.get(match_id)


def start_menu_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="♟ O‘yin o‘ynash",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/chess.html?tab=game"),
                ),
                InlineKeyboardButton(
                    text="👑 Premium olish",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/chess.html?tab=menu"),
                ),
            ],
            [
                InlineKeyboardButton(
                    text="🏆 Reyting TOP-30",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/chess.html?tab=rating"),
                ),
                InlineKeyboardButton(
                    text="👥 Do‘stni chaqirish",
                    switch_inline_query="chess",
                ),
            ],
        ]
    )


def admin_panel_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="👑 Premium berish", callback_data="adm_give_prem"),
                InlineKeyboardButton(text="🪙 Tanga berish", callback_data="adm_give_coins"),
            ],
            [
                InlineKeyboardButton(text="🚫 Premiumni olish", callback_data="adm_rev_prem"),
            ],
        ]
    )


@router.message(CommandStart())
async def cmd_start(message: Message) -> None:
    user = message.from_user
    name = (user.full_name if user else None) or "Do‘stim"
    if user:
        await upsert_user(user.id, full_name=user.full_name, status="online")

    text = (
        f"Salom, <b>{name}</b>! 👋\n\n"
        "♟ <b>Shaxmat Arena</b>ga xush kelibsiz — faqat <b>Shaxmat</b> olami.\n"
        "• Yagona reyting: <b>1500 ELO</b> (<b>TOP-30</b> jadval)\n"
        "• <b>30 ta onlayn g‘alaba</b> = avtomatik <b>👑 Toj</b> (raqibga ko‘rinadi)\n"
        "• <b>VIP Premium</b>, <b>100 🪙 do‘kon</b> va <b>ketma-ket VIP botlar</b>\n\n"
        "Boshlash uchun tugmani tanlang:"
    )
    await message.answer(text, reply_markup=start_menu_keyboard(), parse_mode="HTML")


@router.message(Command("admin"))
async def cmd_admin(message: Message) -> None:
    if not message.from_user or message.from_user.id != ADMIN_ID:
        return
    await message.answer(
        "🛠 <b>Admin Boshqaruvi (9270821723)</b>\n\n"
        "• <b>Premium berish / olish:</b> <code>USER_ID</code> yuboring\n"
        "• <b>Tanga berish:</b> <code>USER_ID MIQDOR</code> yuboring (masalan: <code>123456789 500</code>)",
        reply_markup=admin_panel_keyboard(),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("adm_"))
async def on_admin_cb(callback: CallbackQuery) -> None:
    if not callback.from_user or callback.from_user.id != ADMIN_ID:
        await callback.answer("Ruxsat yo‘q", show_alert=True)
        return
    admin_pending[callback.from_user.id] = callback.data
    prompts = {
        "adm_give_prem": "Kimni <b>VIP Premium</b> qilmoqchisiz? <code>USER_ID</code> yuboring:",
        "adm_rev_prem": "Kimdan <b>VIP Premium</b>ni olmoqchisiz? <code>USER_ID</code> yuboring:",
        "adm_give_coins": "Kimga qancha <b>Tanga</b> bermoqchisiz? <code>USER_ID MIQDOR</code> yuboring:",
    }
    if callback.message:
        await callback.message.answer(prompts[callback.data], parse_mode="HTML")
    await callback.answer()


@router.callback_query(F.data.startswith("pay_req:"))
async def on_pay_approve(callback: CallbackQuery) -> None:
    if not callback.from_user or callback.from_user.id != ADMIN_ID:
        await callback.answer("Faqat admin", show_alert=True)
        return
    parts = (callback.data or "").split(":")
    if len(parts) < 5:
        return
    decision, kind, target_str, code = parts[1], parts[2], parts[3], parts[4]
    target_uid = int(target_str)

    if decision == "reject":
        if callback.message:
            try:
                await callback.message.edit_caption(f"❌ <code>{target_uid}</code> so‘rovi rad etildi.", parse_mode="HTML")
            except Exception:
                await callback.message.edit_text(f"❌ <code>{target_uid}</code> so‘rovi rad etildi.", parse_mode="HTML")
        await callback.answer("Rad etildi")
        return

    if kind == "prem" and code in PREMIUM_PLANS:
        plan = PREMIUM_PLANS[code]
        await grant_coins_and_premium(target_uid, add_coins=plan["bonus_coins"], set_premium=True)
        msg_done = f"✅ <code>{target_uid}</code> ga <b>VIP Premium</b> + <b>{plan['bonus_coins']} 🪙</b> berildi!"
    elif kind == "coins" and code in COIN_PACKAGES:
        pkg = COIN_PACKAGES[code]
        u = await grant_coins_and_premium(target_uid, add_coins=pkg["coins"], set_premium=None)
        msg_done = f"✅ <code>{target_uid}</code> ga <b>{pkg['coins']} 🪙</b> berildi! (Balans: {u['coins']} 🪙)"
    else:
        return

    if callback.message:
        try:
            await callback.message.edit_caption(msg_done, parse_mode="HTML")
        except Exception:
            await callback.message.edit_text(msg_done, parse_mode="HTML")
    if bot:
        try:
            await bot.send_message(target_uid, "🎉 To‘lovingiz tasdiqlandi! <b>Shaxmat Arena</b> hisobingiz yangilandi.", parse_mode="HTML")
        except Exception:
            pass
    await callback.answer("Tasdiqlandi")


@router.message()
async def on_admin_msg(message: Message) -> None:
    if not message.from_user or message.from_user.id != ADMIN_ID:
        return
    act = admin_pending.get(message.from_user.id)
    if not act or not message.text:
        return
    parts = message.text.strip().split()
    try:
        target_uid = int(parts[0])
    except Exception:
        await message.answer("ID noto‘g‘ri. Masalan: <code>123456789</code>", parse_mode="HTML")
        return

    if act == "adm_give_prem":
        u = await grant_coins_and_premium(target_uid, add_coins=500, set_premium=True)
        admin_pending.pop(message.from_user.id, None)
        await message.answer(f"✅ <b>{u['name']}</b> (<code>{target_uid}</code>) <b>VIP</b> bo‘ldi (+500 🪙).", parse_mode="HTML")
    elif act == "adm_rev_prem":
        u = await grant_coins_and_premium(target_uid, add_coins=0, set_premium=False)
        admin_pending.pop(message.from_user.id, None)
        await message.answer(f"ℹ️ <b>{u['name']}</b> (<code>{target_uid}</code>) dan VIP olindi.", parse_mode="HTML")
    elif act == "adm_give_coins":
        if len(parts) < 2:
            await message.answer("Tanga miqdorini yozing: <code>123456789 300</code>", parse_mode="HTML")
            return
        amt = int(parts[1])
        u = await grant_coins_and_premium(target_uid, add_coins=amt, set_premium=None)
        admin_pending.pop(message.from_user.id, None)
        await message.answer(f"✅ <b>{u['name']}</b> ga <b>+{amt} 🪙</b> berildi! (Jami: {u['coins']} 🪙)", parse_mode="HTML")


@router.inline_query()
async def inline_invite(inline_query: InlineQuery) -> None:
    sender = inline_query.from_user.full_name or "Do‘stingiz"
    sender_id = inline_query.from_user.id
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="♟ Shaxmat partiyasiga kirish",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/chess.html?invite_from={sender_id}"),
                )
            ]
        ]
    )
    article = InlineQueryResultArticle(
        id="shaxmat_arena_invite",
        title="Shaxmatga chaqirish",
        description=f"{sender} sizni onlayn shaxmatga chorlaydi",
        input_message_content=InputTextMessageContent(
            message_text=f"♟ <b>{sender}</b> sizni <b>Shaxmat Arena</b>da o‘ynashga chaqirdi!",
            parse_mode="HTML",
        ),
        reply_markup=kb,
    )
    await inline_query.answer([article], cache_time=5, is_personal=True)


async def run_bot_polling() -> None:
    if not BOT_TOKEN:
        return
    try:
        await bot.delete_webhook(drop_pending_updates=False)
        await dp.start_polling(bot, handle_signals=False)
    except asyncio.CancelledError:
        pass
    except Exception as exc:
        logger.error("Polling xatosi: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global db_pool, bot
    if DATABASE_URL:
        db_pool = await asyncpg.create_pool(dsn=DATABASE_URL, min_size=1, max_size=10)
        await init_db(db_pool)

    polling_task = None
    if BOT_TOKEN:
        bot = Bot(token=BOT_TOKEN)
        polling_task = asyncio.create_task(run_bot_polling())

    try:
        yield
    finally:
        if polling_task:
            polling_task.cancel()
            await asyncio.gather(polling_task, return_exceptions=True)
        if bot:
            await bot.session.close()
        if db_pool:
            await db_pool.close()


app = FastAPI(title="Shaxmat Arena", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PresenceReq(BaseModel):
    user_id: int
    name: Optional[str] = None
    region: Optional[str] = None


class ProfileUpdateReq(BaseModel):
    user_id: int
    region: Optional[str] = None
    custom_name: Optional[str] = None
    avatar_url: Optional[str] = None
    hide_losses: Optional[bool] = None


class ShopBuyReq(BaseModel):
    user_id: int
    item_key: str


class EquipItemReq(BaseModel):
    user_id: int
    kind: str
    item_key: str


class AdminGrantReq(BaseModel):
    admin_id: int
    target_user_id: int
    add_coins: int = 0
    set_premium: Optional[bool] = None


class ChallengeSendReq(BaseModel):
    from_id: int
    to_id: int
    minutes: int = 5


class ChallengeRespondReq(BaseModel):
    challenge_id: str
    user_id: int
    action: str


class QuickMatchReq(BaseModel):
    user_id: int
    minutes: int = 5


class MoveReq(BaseModel):
    match_id: str
    user_id: int
    fromR: int
    fromC: int
    toR: int
    toC: int
    label: Optional[str] = None


class ChatMsgReq(BaseModel):
    match_id: str
    user_id: int
    text: str
    kind: str = "text"


class ResultReq(BaseModel):
    user_id: int
    match_id: Optional[str] = None
    outcome: str
    opp_elo: int = 1500
    is_online_match: bool = False
    bot_level_played: Optional[int] = None


@app.get("/")
@app.get("/chess.html")
@app.get("/index.html")
async def serve_chess():
    return HTMLResponse((FRONTEND_DIR / "chess.html").read_text(encoding="utf-8"))


@app.get("/app.js")
async def serve_app_js():
    return FileResponse(str(FRONTEND_DIR / "app.js"), media_type="application/javascript")


@app.get("/style.css")
async def serve_style_css():
    return FileResponse(str(FRONTEND_DIR / "style.css"), media_type="text/css")


@app.post("/api/presence")
async def api_presence(req: PresenceReq):
    me = await upsert_user(req.user_id, full_name=req.name, region=req.region, status="online")
    online_players = []
    incoming_challenges = []
    active_match = None

    if db_pool:
        async with db_pool.acquire() as conn:
            rows = await conn.fetch(
                """
                SELECT * FROM users
                WHERE telegram_id <> $1
                  AND last_seen >= NOW() - INTERVAL '5 minutes'
                ORDER BY elo DESC, online_wins DESC
                LIMIT 50;
                """,
                req.user_id,
            )
            online_players = [serialize_user(dict(r)) for r in rows]

            ch_rows = await conn.fetch(
                """
                SELECT c.*, u.full_name AS from_name, u.custom_name AS from_custom,
                       u.elo AS from_elo, u.online_wins AS from_wins, u.is_premium AS from_prem
                FROM challenges c
                LEFT JOIN users u ON u.telegram_id = c.from_id
                WHERE c.to_id = $1 AND c.status = 'pending'
                ORDER BY c.created_at DESC;
                """,
                req.user_id,
            )
            for r in ch_rows:
                fw = int(r["from_wins"] or 0)
                fprem = bool(r["from_prem"])
                fname = (r["from_custom"].strip() if (fprem and r["from_custom"]) else r["from_name"]) or f"O‘yinchi #{r['from_id']}"
                incoming_challenges.append(
                    {
                        "id": r["id"],
                        "from_id": int(r["from_id"]),
                        "to_id": int(r["to_id"]),
                        "from_name": fname,
                        "from_elo": int(r["from_elo"] or STARTING_ELO),
                        "from_has_crown": fw >= CROWN_MIN_WINS,
                        "from_is_premium": fprem,
                        "minutes": int(r["minutes"]),
                    }
                )

            m_row = await conn.fetchrow(
                """
                SELECT id FROM matches
                WHERE (white_id = $1 OR black_id = $1) AND status = 'active'
                ORDER BY updated_at DESC LIMIT 1;
                """,
                req.user_id,
            )
            if m_row:
                active_match = await fetch_match_record(m_row["id"])
    else:
        for uid, u in mem_users.items():
            if uid != req.user_id:
                online_players.append(serialize_user(u))
        for c in mem_challenges.values():
            if c["to_id"] == req.user_id and c["status"] == "pending":
                incoming_challenges.append(c)
        for m in mem_matches.values():
            if m["status"] == "active" and (m["white_id"] == req.user_id or m["black_id"] == req.user_id):
                active_match = m

    return {
        "ok": True,
        "me": me,
        "pay_card": PAY_CARD,
        "online_players": online_players,
        "incoming_challenges": incoming_challenges,
        "active_match": active_match,
    }


@app.post("/api/profile/update")
async def api_profile_update(req: ProfileUpdateReq):
    me = await upsert_user(req.user_id, region=req.region)
    is_prem = bool(me["is_premium"])

    next_custom = me["custom_name"]
    next_avatar = me["avatar_url"]
    next_hide = me["hide_losses"]

    if req.custom_name is not None:
        if not is_prem:
            raise HTTPException(status_code=403, detail="Erkin ism o‘zgartirish faqat VIP obunachilar uchun")
        next_custom = req.custom_name.strip()[:28]

    if req.avatar_url is not None:
        if not is_prem:
            raise HTTPException(status_code=403, detail="Profil rasmi qo‘yish faqat VIP obunachilar uchun")
        next_avatar = req.avatar_url.strip()[:300]

    if req.hide_losses is not None:
        if not is_prem:
            raise HTTPException(status_code=403, detail="Mag‘lubiyatni yashirish faqat VIP obunachilar uchun")
        next_hide = bool(req.hide_losses)

    if db_pool:
        async with db_pool.acquire() as conn:
            row = await conn.fetchrow(
                """
                UPDATE users
                SET region = COALESCE($1, region),
                    custom_name = $2,
                    avatar_url = $3,
                    hide_losses = $4
                WHERE telegram_id = $5
                RETURNING *;
                """,
                req.region,
                next_custom,
                next_avatar,
                next_hide,
                req.user_id,
            )
            return {"ok": True, "me": serialize_user(dict(row))}

    u = mem_users[req.user_id]
    if req.region is not None:
        u["region"] = req.region
    u["custom_name"] = next_custom
    u["avatar_url"] = next_avatar
    u["hide_losses"] = next_hide
    return {"ok": True, "me": serialize_user(u)}


@app.post("/api/shop/buy")
async def api_shop_buy(req: ShopBuyReq):
    item = SHOP_ITEMS.get(req.item_key)
    if not item:
        raise HTTPException(status_code=404, detail="Tovar topilmadi")
    price = int(item["price"])
    me = await upsert_user(req.user_id)
    if me["coins"] < price:
        raise HTTPException(status_code=400, detail=f"Tanga yetarli emas ({price} 🪙 kerak)")

    if db_pool:
        async with db_pool.acquire() as conn:
            async with conn.transaction():
                row = await conn.fetchrow("SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE", req.user_id)
                cur_coins = int(row["coins"] or 0)
                if cur_coins < price:
                    raise HTTPException(status_code=400, detail="Tanga yetarli emas")
                owned = json.loads(row["owned_items_json"] or '["board_wood"]')
                if req.item_key not in owned:
                    owned.append(req.item_key)
                act_board = req.item_key if item["kind"] == "board" else row["active_board"]
                act_pieces = req.item_key if item["kind"] == "pieces" else row["active_pieces"]
                act_effect = req.item_key if item["kind"] == "effect" else row["active_effect"]
                updated = await conn.fetchrow(
                    """
                    UPDATE users
                    SET coins = $1,
                        owned_items_json = $2,
                        active_board = $3,
                        active_pieces = $4,
                        active_effect = $5
                    WHERE telegram_id = $6
                    RETURNING *;
                    """,
                    cur_coins - price,
                    json.dumps(owned),
                    act_board,
                    act_pieces,
                    act_effect,
                    req.user_id,
                )
                return {"ok": True, "me": serialize_user(dict(updated))}

    u = mem_users[req.user_id]
    u["coins"] = int(u["coins"]) - price
    owned = list(u.get("owned_items_json") or ["board_wood"])
    if req.item_key not in owned:
        owned.append(req.item_key)
    u["owned_items_json"] = owned
    if item["kind"] == "board":
        u["active_board"] = req.item_key
    elif item["kind"] == "pieces":
        u["active_pieces"] = req.item_key
    elif item["kind"] == "effect":
        u["active_effect"] = req.item_key
    return {"ok": True, "me": serialize_user(u)}


@app.post("/api/shop/equip")
async def api_shop_equip(req: EquipItemReq):
    me = await upsert_user(req.user_id)
    allowed_defaults = {
        "board": {"board_wood", "board_emerald", "board_royal"},
        "pieces": {"pieces_classic", "pieces_gold", "pieces_neon"},
        "effect": {"none", "effect_trail"},
    }
    if not (req.item_key in allowed_defaults.get(req.kind, set()) or req.item_key in (me.get("owned_items") or [])):
        raise HTTPException(status_code=403, detail="Avval ushbu uslubni sotib oling")

    if db_pool:
        async with db_pool.acquire() as conn:
            col = {"board": "active_board", "pieces": "active_pieces", "effect": "active_effect"}.get(req.kind)
            if not col:
                raise HTTPException(status_code=400, detail="Noto‘g‘ri tur")
            row = await conn.fetchrow(
                f"UPDATE users SET {col} = $1 WHERE telegram_id = $2 RETURNING *;",
                req.item_key,
                req.user_id,
            )
            return {"ok": True, "me": serialize_user(dict(row))}

    u = mem_users[req.user_id]
    if req.kind == "board":
        u["active_board"] = req.item_key
    elif req.kind == "pieces":
        u["active_pieces"] = req.item_key
    elif req.kind == "effect":
        u["active_effect"] = req.item_key
    return {"ok": True, "me": serialize_user(u)}


@app.post("/api/payment/upload-receipt")
async def api_payment_upload_receipt(
    user_id: int = Form(...),
    user_name: str = Form(""),
    kind: str = Form(...),
    code: str = Form(...),
    method: str = Form("Uzum Visa"),
    receipt: UploadFile = File(...),
):
    me = await upsert_user(int(user_id), full_name=user_name or None)

    if kind == "prem" and code in PREMIUM_PLANS:
        plan = PREMIUM_PLANS[code]
        desc = f"👑 VIP Premium ({plan['days']} kun + {plan['bonus_coins']} 🪙) — {plan['uzs']}"
    elif kind == "coins" and code in COIN_PACKAGES:
        pkg = COIN_PACKAGES[code]
        desc = f"🪙 Tanga paketi ({pkg['coins']} 🪙) — {pkg['uzs']}"
    else:
        raise HTTPException(status_code=400, detail="Noto‘g‘ri paket")

    raw_bytes = await receipt.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Chek rasmi bo‘sh")
    if len(raw_bytes) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Rasm hajmi 8 MB dan oshmasin")

    ext = Path(receipt.filename or "receipt.jpg").suffix.lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        ext = ".jpg"

    saved_path = RECEIPTS_DIR / f"rcp_{user_id}_{secrets.token_hex(6)}{ext}"
    saved_path.write_bytes(raw_bytes)

    caption = (
        f"💳 <b>Yangi to‘lov cheki</b>\n"
        f"Usul: <b>{method}</b>\n"
        f"Karta: <code>{PAY_CARD}</code>\n"
        f"O‘yinchi: <b>{me['name']}</b> (<code>{user_id}</code>)\n"
        f"Paket: <b>{desc}</b>"
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ Tasdiqlash", callback_data=f"pay_req:approve:{kind}:{user_id}:{code}"),
                InlineKeyboardButton(text="❌ Rad etish", callback_data=f"pay_req:reject:{kind}:{user_id}:{code}"),
            ]
        ]
    )

    if bot:
        try:
            await bot.send_photo(
                chat_id=ADMIN_ID,
                photo=FSInputFile(str(saved_path)),
                caption=caption,
                reply_markup=kb,
                parse_mode="HTML",
            )
        except Exception as exc:
            logger.error("Adminga chek rasmi yuborilmadi: %s", exc)
            raise HTTPException(status_code=500, detail="Adminga chek yuborishda xatolik")

    return {"ok": True, "message": "Chek rasmi adminga yuborildi! Tasdiqlangach hisobingiz yangilanadi."}


@app.post("/api/admin/grant")
async def api_admin_grant(req: AdminGrantReq):
    if int(req.admin_id) != ADMIN_ID:
        raise HTTPException(status_code=403, detail="Faqat admin uchun")
    updated = await grant_coins_and_premium(
        target_user_id=int(req.target_user_id),
        add_coins=int(req.add_coins or 0),
        set_premium=req.set_premium,
    )
    return {"ok": True, "target": updated}


@app.post("/api/challenge/send")
async def api_challenge_send(req: ChallengeSendReq):
    if req.from_id == req.to_id:
        raise HTTPException(status_code=400, detail="O‘zingizga taklif yubora olmaysiz")
    sender = await upsert_user(req.from_id)
    ch_id = f"ch_{secrets.token_hex(5)}"
    item = {
        "id": ch_id,
        "from_id": req.from_id,
        "to_id": req.to_id,
        "from_name": sender["name"],
        "from_elo": sender["elo"],
        "from_has_crown": sender["has_crown"],
        "from_is_premium": sender["is_premium"],
        "minutes": req.minutes,
        "status": "pending",
    }
    if db_pool:
        async with db_pool.acquire() as conn:
            await conn.execute(
                "UPDATE challenges SET status = 'expired' WHERE from_id = $1 AND to_id = $2 AND status = 'pending';",
                req.from_id,
                req.to_id,
            )
            await conn.execute(
                "INSERT INTO challenges (id, from_id, to_id, minutes, status) VALUES ($1, $2, $3, $4, 'pending');",
                ch_id,
                req.from_id,
                req.to_id,
                req.minutes,
            )
    else:
        for old_ch in mem_challenges.values():
            if old_ch.get("from_id") == req.from_id and old_ch.get("to_id") == req.to_id and old_ch.get("status") == "pending":
                old_ch["status"] = "expired"
        mem_challenges[ch_id] = item
    return {"ok": True, "challenge_id": ch_id}


@app.post("/api/challenge/respond")
async def api_challenge_respond(req: ChallengeRespondReq):
    if req.action not in {"accept", "decline"}:
        raise HTTPException(status_code=400, detail="Noto‘g‘ri amal")
    if db_pool:
        async with db_pool.acquire() as conn:
            async with conn.transaction():
                row = await conn.fetchrow("SELECT * FROM challenges WHERE id = $1 FOR UPDATE", req.challenge_id)
                if not row:
                    raise HTTPException(status_code=404, detail="Taklif topilmadi")
                if int(row["to_id"]) != req.user_id:
                    raise HTTPException(status_code=403, detail="Ruxsat yo‘q")
                if row["status"] != "pending":
                    return {"ok": True, "status": row["status"], "match": None}
                if req.action == "decline":
                    await conn.execute("UPDATE challenges SET status = 'declined' WHERE id = $1", req.challenge_id)
                    return {"ok": True, "status": "declined"}
                match = await create_match_record(int(row["from_id"]), int(row["to_id"]), int(row["minutes"]))
                await conn.execute(
                    "UPDATE challenges SET status = 'accepted', match_id = $1 WHERE id = $2",
                    match["id"],
                    req.challenge_id,
                )
                return {"ok": True, "status": "accepted", "match": match}

    ch = mem_challenges.get(req.challenge_id)
    if not ch:
        raise HTTPException(status_code=404, detail="Taklif topilmadi")
    if ch.get("status") != "pending":
        return {"ok": True, "status": ch.get("status"), "match": None}
    if req.action == "decline":
        ch["status"] = "declined"
        return {"ok": True, "status": "declined"}
    match = await create_match_record(ch["from_id"], ch["to_id"], ch["minutes"])
    ch["status"] = "accepted"
    ch["match_id"] = match["id"]
    return {"ok": True, "status": "accepted", "match": match}


@app.post("/api/quick-match")
async def api_quick_match(req: QuickMatchReq):
    await upsert_user(req.user_id)
    if db_pool:
        async with db_pool.acquire() as conn:
            async with conn.transaction():
                opp = await conn.fetchrow(
                    """
                    SELECT user_id, minutes FROM matchmaking_queue
                    WHERE user_id <> $1
                    ORDER BY joined_at ASC LIMIT 1 FOR UPDATE;
                    """,
                    req.user_id,
                )
                if not opp:
                    await conn.execute(
                        """
                        INSERT INTO matchmaking_queue (user_id, minutes, joined_at)
                        VALUES ($1, $2, NOW())
                        ON CONFLICT (user_id) DO UPDATE SET minutes = $2, joined_at = NOW();
                        """,
                        req.user_id,
                        req.minutes,
                    )
                    return {"ok": True, "matched": False}
                await conn.execute("DELETE FROM matchmaking_queue WHERE user_id IN ($1, $2)", req.user_id, opp["user_id"])
                match = await create_match_record(int(opp["user_id"]), req.user_id, int(opp["minutes"] or req.minutes))
                return {"ok": True, "matched": True, "match": match}

    for waiting_uid, info in list(mem_queue.items()):
        if waiting_uid != req.user_id:
            mem_queue.pop(waiting_uid, None)
            mem_queue.pop(req.user_id, None)
            match = await create_match_record(waiting_uid, req.user_id, info.get("minutes", req.minutes))
            return {"ok": True, "matched": True, "match": match}

    mem_queue[req.user_id] = {"minutes": req.minutes}
    return {"ok": True, "matched": False}


@app.get("/api/match/{match_id}")
async def api_get_match(match_id: str):
    match = await fetch_match_record(match_id)
    if not match:
        raise HTTPException(status_code=404, detail="Match topilmadi")
    return {"ok": True, "match": match}


@app.post("/api/match/move")
async def api_match_move(req: MoveReq):
    move_obj = {
        "user_id": int(req.user_id),
        "fromR": int(req.fromR),
        "fromC": int(req.fromC),
        "toR": int(req.toR),
        "toC": int(req.toC),
        "label": req.label or "",
    }
    if db_pool:
        async with db_pool.acquire() as conn:
            async with conn.transaction():
                row = await conn.fetchrow("SELECT id, status, moves_json FROM matches WHERE id = $1 FOR UPDATE", req.match_id)
                if not row:
                    raise HTTPException(status_code=404, detail="Match topilmadi")
                if row["status"] != "active":
                    return {"ok": True, "moves": json.loads(row["moves_json"] or "[]")}
                moves = json.loads(row["moves_json"] or "[]")
                moves.append(move_obj)
                await conn.execute("UPDATE matches SET moves_json = $1, updated_at = NOW() WHERE id = $2", json.dumps(moves), req.match_id)
                return {"ok": True, "moves": moves}

    m = mem_matches.get(req.match_id)
    if not m:
        raise HTTPException(status_code=404, detail="Match topilmadi")
    if m.get("status") != "active":
        return {"ok": True, "moves": m["moves"]}
    m["moves"].append(move_obj)
    return {"ok": True, "moves": m["moves"]}


@app.post("/api/match/chat")
async def api_match_chat(req: ChatMsgReq):
    sender = await upsert_user(req.user_id)
    if req.kind == "sticker" and not sender["is_premium"]:
        raise HTTPException(status_code=403, detail="Stiker yuborish faqat VIP obunachilar uchun")

    msg_obj = {
        "user_id": int(req.user_id),
        "sender_name": sender["name"],
        "is_premium": sender["is_premium"],
        "has_crown": sender["has_crown"],
        "kind": req.kind,
        "text": (req.text or "").strip()[:140],
    }
    if not msg_obj["text"]:
        raise HTTPException(status_code=400, detail="Bo‘sh xabar")

    if db_pool:
        async with db_pool.acquire() as conn:
            async with conn.transaction():
                row = await conn.fetchrow("SELECT id, status, chat_json FROM matches WHERE id = $1 FOR UPDATE", req.match_id)
                if not row:
                    raise HTTPException(status_code=404, detail="Match topilmadi")
                if row["status"] != "active":
                    return {"ok": True, "chat": []}
                chat = json.loads(row["chat_json"] or "[]")
                if not sender["is_premium"] and req.kind == "text":
                    prior_texts = [x for x in chat if int(x.get("user_id") or 0) == int(req.user_id) and x.get("kind") == "text"]
                    if len(prior_texts) >= 2:
                        raise HTTPException(status_code=403, detail="Oddiy o‘yinchiga 2 ta xabar limiti tugadi. VIP oling!")
                chat.append(msg_obj)
                await conn.execute("UPDATE matches SET chat_json = $1, updated_at = NOW() WHERE id = $2", json.dumps(chat[-60:]), req.match_id)
                return {"ok": True, "chat": chat[-60:]}

    m = mem_matches.get(req.match_id)
    if not m:
        raise HTTPException(status_code=404, detail="Match topilmadi")
    if m.get("status") != "active":
        return {"ok": True, "chat": []}
    if not sender["is_premium"] and req.kind == "text":
        prior_texts = [x for x in m["chat"] if int(x.get("user_id") or 0) == int(req.user_id) and x.get("kind") == "text"]
        if len(prior_texts) >= 2:
            raise HTTPException(status_code=403, detail="Oddiy o‘yinchiga 2 ta xabar limiti tugadi. VIP oling!")
    m["chat"].append(msg_obj)
    return {"ok": True, "chat": m["chat"][-60:]}


@app.post("/api/result")
async def api_result(req: ResultReq):
    if req.outcome not in {"win", "loss", "draw"}:
        raise HTTPException(status_code=400, detail="Noto‘g‘ri natija")

    if db_pool:
        async with db_pool.acquire() as conn:
            async with conn.transaction():
                if req.match_id:
                    await conn.execute(
                        "UPDATE matches SET status = 'finished', chat_json = '[]', updated_at = NOW() WHERE id = $1;",
                        str(req.match_id),
                    )
                await conn.execute(
                    "UPDATE matches SET status = 'finished', chat_json = '[]', updated_at = NOW() WHERE (white_id = $1 OR black_id = $1) AND status = 'active';",
                    req.user_id,
                )

                row = await conn.fetchrow("SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE", req.user_id)
                if not row:
                    await upsert_user(req.user_id)
                    row = await conn.fetchrow("SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE", req.user_id)

                old_elo = int(row["elo"] or STARTING_ELO)
                new_elo = compute_new_elo(old_elo, req.opp_elo, req.outcome)
                wins = int(row["online_wins"] or 0)
                losses = int(row["online_losses"] or 0)
                draws = int(row["online_draws"] or 0)
                unlocked = max(1, min(MAX_BOT_LEVEL, int(row["unlocked_bot_level"] or 1)))

                if req.is_online_match:
                    if req.outcome == "win":
                        wins += 1
                    elif req.outcome == "loss":
                        losses += 1
                    else:
                        draws += 1

                if (
                    bool(row["is_premium"])
                    and req.outcome == "win"
                    and req.bot_level_played is not None
                    and int(req.bot_level_played) == unlocked
                    and unlocked < MAX_BOT_LEVEL
                ):
                    unlocked += 1

                updated = await conn.fetchrow(
                    """
                    UPDATE users
                    SET elo = $1,
                        online_wins = $2,
                        online_losses = $3,
                        online_draws = $4,
                        unlocked_bot_level = $5,
                        status = 'online',
                        last_seen = NOW()
                    WHERE telegram_id = $6
                    RETURNING *;
                    """,
                    new_elo,
                    wins,
                    losses,
                    draws,
                    unlocked,
                    req.user_id,
                )
                return {"ok": True, "me": serialize_user(dict(updated))}

    if req.match_id and str(req.match_id) in mem_matches:
        mem_matches[str(req.match_id)]["status"] = "finished"
        mem_matches[str(req.match_id)]["chat"] = []
    for m in mem_matches.values():
        if m.get("status") == "active" and (m.get("white_id") == req.user_id or m.get("black_id") == req.user_id):
            m["status"] = "finished"
            m["chat"] = []

    u = mem_users.get(req.user_id)
    if not u:
        await upsert_user(req.user_id)
        u = mem_users[req.user_id]
    u["elo"] = compute_new_elo(u["elo"], req.opp_elo, req.outcome)
    if req.is_online_match:
        if req.outcome == "win":
            u["online_wins"] += 1
        elif req.outcome == "loss":
            u["online_losses"] += 1
        else:
            u["online_draws"] += 1
    unlocked = max(1, min(MAX_BOT_LEVEL, int(u.get("unlocked_bot_level") or 1)))
    if (
        bool(u.get("is_premium"))
        and req.outcome == "win"
        and req.bot_level_played is not None
        and int(req.bot_level_played) == unlocked
        and unlocked < MAX_BOT_LEVEL
    ):
        unlocked += 1
    u["unlocked_bot_level"] = unlocked
    u["status"] = "online"
    return {"ok": True, "me": serialize_user(u)}


@app.get("/api/leaderboard")
async def api_leaderboard():
    if db_pool:
        async with db_pool.acquire() as conn:
            rows = await conn.fetch(
                """
                SELECT * FROM users
                ORDER BY elo DESC, online_wins DESC
                LIMIT 30;
                """
            )
            top30 = [serialize_user(dict(r)) for r in rows]
            return {"ok": True, "top30": top30}

    ranked = sorted(
        [serialize_user(u) for u in mem_users.values()],
        key=lambda x: (x["elo"], x["online_wins"]),
        reverse=True,
    )[:30]
    return {"ok": True, "top30": ranked}


@app.get("/{full_path:path}")
async def spa_fallback(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint topilmadi")
    return HTMLResponse((FRONTEND_DIR / "chess.html").read_text(encoding="utf-8"))
