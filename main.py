import asyncio
import json
import os
import time
import urllib.parse
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, List, Optional

import psycopg2
from psycopg2.extras import RealDictCursor
from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import CommandStart
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)
from dotenv import load_dotenv
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://shaxmat-arena.onrender.com").strip()
BOT_USERNAME = os.getenv("BOT_USERNAME", "shaxmatarena_bot").strip().lstrip("@")
CHANNEL_USERNAME = os.getenv("CHANNEL_USERNAME", "").strip().lstrip("@")

BASE_DIR = Path(__file__).resolve().parent
INDEX_HTML_PATH = BASE_DIR / "frontend" / "index.html"
ONLINE_TTL_SECONDS = 25


# =========================================================
# 1. FIDE ELO VA UNVON TIZIMI
# =========================================================
def get_title_by_elo(elo: int) -> str:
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


def calculate_fide_elo(my_elo: int, opp_elo: int, outcome: str) -> int:
    score_map = {"win": 1.0, "draw": 0.5, "loss": 0.0}
    score = score_map.get(outcome, 0.0)
    expected = 1.0 / (1.0 + 10.0 ** ((opp_elo - my_elo) / 400.0))
    k_factor = 16 if my_elo >= 2400 else 24
    delta = round(k_factor * (score - expected))
    return max(800, my_elo + delta)


# =========================================================
# 2. POSTGRESQL (NEON) BAZA BOSHQARUVI
# =========================================================
def get_db_connection():
    if not DATABASE_URL:
        return None
    dsn = DATABASE_URL
    if "neon.tech" in dsn and "sslmode=" not in dsn:
        sep = "&" if "?" in dsn else "?"
        dsn = f"{dsn}{sep}sslmode=require"
    return psycopg2.connect(dsn, cursor_factory=RealDictCursor)


def init_db():
    if not DATABASE_URL:
        print("⚠️ DATABASE_URL topilmadi, xotira rejimida ishlaydi.")
        return
    conn = None
    try:
        conn = get_db_connection()
        if not conn:
            return
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS users (
                        user_id BIGINT PRIMARY KEY,
                        username VARCHAR(120) DEFAULT '',
                        full_name VARCHAR(200) DEFAULT 'O''yinchi',
                        elo INTEGER NOT NULL DEFAULT 1500,
                        title VARCHAR(50) NOT NULL DEFAULT 'Yangi',
                        wins INTEGER NOT NULL DEFAULT 0,
                        losses INTEGER NOT NULL DEFAULT 0,
                        draws INTEGER NOT NULL DEFAULT 0,
                        bonus_points INTEGER NOT NULL DEFAULT 0,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
                cur.execute(
                    """
                    ALTER TABLE users
                    ADD COLUMN IF NOT EXISTS bonus_points INTEGER NOT NULL DEFAULT 0;
                    """
                )
        print("✅ Neon PostgreSQL `users` jadvali tayyor.")
    except Exception as e:
        print(f"❌ Baza init xatosi: {e}")
    finally:
        if conn:
            conn.close()


memory_users: Dict[int, dict] = {}
daily_bonus_claims: Dict[int, str] = {}


def upsert_user(user_id: int, username: str = "", full_name: str = "O'yinchi") -> dict:
    clean_name = (full_name or "O'yinchi").strip() or "O'yinchi"
    clean_user = (username or "").strip()

    if not DATABASE_URL:
        if user_id not in memory_users:
            memory_users[user_id] = {
                "user_id": user_id,
                "username": clean_user,
                "full_name": clean_name,
                "elo": 1500,
                "title": "Yangi",
                "wins": 0,
                "losses": 0,
                "draws": 0,
                "bonus_points": 0,
            }
        else:
            memory_users[user_id]["full_name"] = clean_name
            if clean_user:
                memory_users[user_id]["username"] = clean_user
        return memory_users[user_id]

    conn = None
    try:
        conn = get_db_connection()
        if not conn:
            raise RuntimeError("DB ulanmadi")
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users (user_id, username, full_name, elo, title)
                    VALUES (%s, %s, %s, 1500, 'Yangi')
                    ON CONFLICT (user_id) DO UPDATE
                    SET full_name = EXCLUDED.full_name,
                        username = CASE
                            WHEN EXCLUDED.username <> '' THEN EXCLUDED.username
                            ELSE users.username
                        END
                    RETURNING user_id, username, full_name, elo, title, wins, losses, draws, bonus_points;
                    """,
                    (user_id, clean_user, clean_name),
                )
                row = cur.fetchone()
        return dict(row)
    except Exception as e:
        print(f"❌ upsert_user xatosi: {e}")
        return {
            "user_id": user_id,
            "username": clean_user,
            "full_name": clean_name,
            "elo": 1500,
            "title": "Yangi",
            "wins": 0,
            "losses": 0,
            "draws": 0,
            "bonus_points": 0,
        }
    finally:
        if conn:
            conn.close()


def add_bonus_points(user_id: int, points: int = 50) -> int:
    user = upsert_user(user_id)
    if not DATABASE_URL:
        user["bonus_points"] = int(user.get("bonus_points", 0)) + points
        memory_users[user_id] = user
        return user["bonus_points"]

    conn = None
    try:
        conn = get_db_connection()
        if not conn:
            return int(user.get("bonus_points", 0))
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE users
                    SET bonus_points = bonus_points + %s
                    WHERE user_id = %s
                    RETURNING bonus_points;
                    """,
                    (points, user_id),
                )
                row = cur.fetchone()
        return int(row["bonus_points"]) if row else 0
    except Exception as e:
        print(f"❌ add_bonus_points xatosi: {e}")
        return int(user.get("bonus_points", 0))
    finally:
        if conn:
            conn.close()


def apply_match_result(user_id: int, outcome: str, opp_elo: int = 1500) -> dict:
    user = upsert_user(user_id)
    new_elo = calculate_fide_elo(int(user["elo"]), int(opp_elo), outcome)
    new_title = get_title_by_elo(new_elo)

    w_inc = 1 if outcome == "win" else 0
    l_inc = 1 if outcome == "loss" else 0
    d_inc = 1 if outcome == "draw" else 0

    if not DATABASE_URL:
        user["elo"] = new_elo
        user["title"] = new_title
        user["wins"] += w_inc
        user["losses"] += l_inc
        user["draws"] += d_inc
        memory_users[user_id] = user
        return user

    conn = None
    try:
        conn = get_db_connection()
        if not conn:
            return user
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE users
                    SET elo = %s,
                        title = %s,
                        wins = wins + %s,
                        losses = losses + %s,
                        draws = draws + %s
                    WHERE user_id = %s
                    RETURNING user_id, username, full_name, elo, title, wins, losses, draws, bonus_points;
                    """,
                    (new_elo, new_title, w_inc, l_inc, d_inc, user_id),
                )
                row = cur.fetchone()
        return dict(row) if row else user
    except Exception as e:
        print(f"❌ apply_match_result xatosi: {e}")
        return user
    finally:
        if conn:
            conn.close()


def fetch_leaderboard(limit: int = 20) -> list:
    if not DATABASE_URL:
        return sorted(memory_users.values(), key=lambda x: x["elo"], reverse=True)[:limit]
    conn = None
    try:
        conn = get_db_connection()
        if not conn:
            return []
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT user_id, username, full_name, elo, title, wins, losses, draws
                    FROM users
                    ORDER BY elo DESC, wins DESC
                    LIMIT %s;
                    """,
                    (limit,),
                )
                rows = cur.fetchall()
        return [dict(r) for r in rows]
    except Exception as e:
        print(f"❌ fetch_leaderboard xatosi: {e}")
        return []
    finally:
        if conn:
            conn.close()


# =========================================================
# 3. JONLI LOBBI, VIZOVLAR VA WEBSOCKET MENEJERI
# =========================================================
presence_users: Dict[int, dict] = {}
challenges: List[dict] = []
quick_queue: List[dict] = []
matches: Dict[str, dict] = {}
user_active_match: Dict[int, str] = {}

connected_sockets: Dict[int, WebSocket] = {}
waiting_queue: Dict[str, dict] = {}
rooms: Dict[str, dict] = {}
user_to_room: Dict[int, str] = {}


def cleanup_stale_lobby():
    now = time.time()
    for uid, u in list(presence_users.items()):
        if now - u.get("last_seen", 0) > ONLINE_TTL_SECONDS:
            presence_users.pop(uid, None)
            quick_queue[:] = [q for q in quick_queue if q["user_id"] != uid]
    challenges[:] = [c for c in challenges if c["status"] == "pending" and now - c["created_at"] < 120]


def create_http_match(p1: dict, p2: dict, mode: str, minutes: int) -> dict:
    match_id = str(uuid.uuid4())[:8]
    elo1 = p1.get("chess_elo", 1500) if mode == "chess" else p1.get("checkers_elo", 1500)
    elo2 = p2.get("chess_elo", 1500) if mode == "chess" else p2.get("checkers_elo", 1500)
    match = {
        "id": match_id,
        "mode": mode,
        "minutes": minutes,
        "white_id": p1["user_id"],
        "white_name": p1["name"],
        "white_elo": elo1,
        "black_id": p2["user_id"],
        "black_name": p2["name"],
        "black_elo": elo2,
        "moves": [],
        "status": "active",
    }
    matches[match_id] = match
    user_active_match[p1["user_id"]] = match_id
    user_active_match[p2["user_id"]] = match_id
    if p1["user_id"] in presence_users:
        presence_users[p1["user_id"]]["status"] = "in_game"
    if p2["user_id"] in presence_users:
        presence_users[p2["user_id"]]["status"] = "in_game"
    return match


async def safe_send(ws: Optional[WebSocket], payload: dict):
    if not ws:
        return
    try:
        await ws.send_text(json.dumps(payload))
    except Exception:
        pass


def cleanup_player_queue(user_id: int):
    for tc, info in list(waiting_queue.items()):
        if info.get("user_id") == user_id:
            del waiting_queue[tc]


# =========================================================
# 4. AIOGRAM TELEGRAM BOT (YAGONA NUQTA)
# =========================================================
bot_router = Router()
bot_instance: Optional[Bot] = None
dp_instance: Optional[Dispatcher] = None
polling_task: Optional[asyncio.Task] = None


def build_webapp_url(mode: str = "chess", screen: Optional[str] = None, invite_code: Optional[str] = None) -> str:
    sep = "&" if "?" in WEBAPP_URL else "?"
    url = f"{WEBAPP_URL}{sep}mode={urllib.parse.quote(mode)}"
    if screen:
        url += f"&screen={urllib.parse.quote(screen)}"
    if invite_code:
        url += f"&invite={urllib.parse.quote(invite_code)}"
    return url


def main_menu_keyboard(user_id: int) -> InlineKeyboardMarkup:
    invite_link = f"https://t.me/{BOT_USERNAME}?startapp=inv_{user_id}"
    share_url = (
        f"https://t.me/share/url?url={urllib.parse.quote(invite_link, safe='')}"
        f"&text={urllib.parse.quote('Shaxmat Arena da birga o‘ynaymiz!')}"
    )
    rows = [
        [
            InlineKeyboardButton(
                text="♟ Shaxmat boshlash",
                web_app=WebAppInfo(url=build_webapp_url("chess")),
            ),
            InlineKeyboardButton(
                text="⚫ Shashka boshlash",
                web_app=WebAppInfo(url=build_webapp_url("checkers")),
            ),
        ],
        [
            InlineKeyboardButton(
                text="🤖 Bot bilan o‘ynash (10 daraja)",
                web_app=WebAppInfo(url=build_webapp_url("chess", screen="bots")),
            ),
        ],
        [
            InlineKeyboardButton(
                text="👥 Do‘stni taklif qilish",
                url=share_url,
            ),
            InlineKeyboardButton(
                text="🎁 Kunlik bonus",
                callback_data="daily_bonus",
            ),
        ],
    ]
    if CHANNEL_USERNAME:
        rows.append(
            [
                InlineKeyboardButton(
                    text="📢 Kanalga qo‘shilish",
                    url=f"https://t.me/{CHANNEL_USERNAME}",
                )
            ]
        )
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def is_channel_member(user_id: int) -> bool:
    if not CHANNEL_USERNAME or not bot_instance:
        return True
    try:
        member = await bot_instance.get_chat_member(chat_id=f"@{CHANNEL_USERNAME}", user_id=user_id)
        return member.status in {"member", "administrator", "creator"}
    except Exception:
        return True


@bot_router.message(CommandStart())
async def cmd_start(message: Message):
    user = message.from_user
    name = "O‘yinchi"
    user_id = 0
    if user:
        user_id = user.id
        name = f"{user.first_name or ''} {user.last_name or ''}".strip() or "O‘yinchi"
        upsert_user(user.id, user.username or "", name)

    payload = ""
    if message.text and len(message.text.split(maxsplit=1)) > 1:
        payload = message.text.split(maxsplit=1)[1].strip()

    extra_note = ""
    if payload.startswith("inv_"):
        inviter_id = payload.replace("inv_", "", 1)
        extra_note = f"\n🤝 <b>Do‘st taklifi qabul qilindi</b> (ID: <code>{inviter_id}</code>). O‘yinni hoziroq boshlang!"

    text = (
        f"Assalomu alaykum, <b>{name}</b>! 👋\n\n"
        f"<b>Shaxmat Arena</b> — Telegram ichida <b>Shaxmat</b> va <b>Shashka</b> o‘ynash platformasi.{extra_note}\n\n"
        f"• <b>Onlayn o‘ynash:</b> Jonli raqiblar va tezkor vizovlar\n"
        f"• <b>Bot bilan o‘ynash:</b> Boshlang‘ichdan Jahon Chempionigacha 10 pog‘ona\n"
        f"• <b>FIDE reyting:</b> Boshlang‘ich 1500 ELO va unvonlar"
    )

    if bot_instance:
        try:
            await bot_instance.set_chat_menu_button(
                chat_id=message.chat.id,
                menu_button=MenuButtonWebApp(
                    text="O‘ynash",
                    web_app=WebAppInfo(url=build_webapp_url("chess")),
                ),
            )
        except Exception:
            pass

    await message.answer(text, reply_markup=main_menu_keyboard(user_id))


@bot_router.callback_query(F.data == "daily_bonus")
async def on_daily_bonus(callback: CallbackQuery):
    user_id = callback.from_user.id
    if not await is_channel_member(user_id):
        await callback.answer(
            "Avval kanalga obuna bo‘ling, keyin bonusni oling!",
            show_alert=True,
        )
        return

    today_key = time.strftime("%Y-%m-%d", time.gmtime())
    if daily_bonus_claims.get(user_id) == today_key:
        await callback.answer("Bugungi kunlik bonusni allaqachon olgansiz! Ertaga yana keling.", show_alert=True)
        return

    daily_bonus_claims[user_id] = today_key
    total_points = add_bonus_points(user_id, 50)
    await callback.answer(
        f"🎁 +50 bonus ball qo‘shildi! Jami ballaringiz: {total_points}",
        show_alert=True,
    )


async def start_bot_polling():
    global bot_instance, dp_instance
    if not BOT_TOKEN:
        print("⚠️ BOT_TOKEN topilmadi, Telegram bot ishga tushmadi.")
        return

    bot_instance = Bot(
        token=BOT_TOKEN,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    dp_instance = Dispatcher()
    dp_instance.include_router(bot_router)

    try:
        await bot_instance.delete_webhook(drop_pending_updates=True)
    except Exception as e:
        print(f"⚠️ delete_webhook ogohlantirishi: {e}")

    print("🤖 ShaxmatArena Telegram Bot ishga tushdi!")
    await dp_instance.start_polling(
        bot_instance,
        handle_signals=False,
        allowed_updates=dp_instance.resolve_used_update_types(),
    )


# =========================================================
# 5. FASTAPI ILOVASI VA LIFESPAN
# =========================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    global polling_task
    init_db()
    if BOT_TOKEN:
        polling_task = asyncio.create_task(start_bot_polling())
    yield
    if polling_task and not polling_task.done():
        polling_task.cancel()
        try:
            await polling_task
        except asyncio.CancelledError:
            pass
    if bot_instance:
        await bot_instance.session.close()


app = FastAPI(title="ShaxmatArena", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def serve_index():
    if INDEX_HTML_PATH.exists():
        return FileResponse(INDEX_HTML_PATH)
    return HTMLResponse("<h1>ShaxmatArena ishlamoqda</h1><p>frontend/index.html topilmadi.</p>")


@app.post("/api/auth")
async def api_auth(request: Request):
    data = await request.json()
    user_id = int(data.get("user_id", 0))
    if not user_id:
        return JSONResponse({"error": "user_id majburiy"}, status_code=400)
    user = upsert_user(user_id, data.get("username", ""), data.get("full_name", "O'yinchi"))
    return JSONResponse(user)


@app.post("/api/presence")
async def api_presence(request: Request):
    cleanup_stale_lobby()
    data = await request.json()
    user_id = int(data.get("user_id", 0))
    if not user_id:
        return JSONResponse({"detail": "user_id majburiy"}, status_code=400)

    name = (data.get("name") or f"O'yinchi #{user_id}").strip()
    username = (data.get("username") or "").strip()
    mode = data.get("mode", "chess")

    db_user = upsert_user(user_id, username, name)
    active_id = user_active_match.get(user_id)
    active_match = matches.get(active_id) if active_id else None
    current_status = "in_game" if (active_match and active_match["status"] == "active") else "online"

    now = time.time()
    me = {
        "user_id": user_id,
        "name": name,
        "username": username,
        "chess_elo": int(db_user.get("elo", 1500)),
        "checkers_elo": int(db_user.get("elo", 1500)),
        "title": db_user.get("title", "Yangi"),
        "bonus_points": int(db_user.get("bonus_points", 0)),
        "mode": mode,
        "status": current_status,
        "last_seen": now,
    }
    presence_users[user_id] = me

    online_players = []
    for uid, u in presence_users.items():
        if uid == user_id:
            continue
        online_players.append({
            "user_id": u["user_id"],
            "name": u["name"],
            "username": u["username"],
            "elo": u["chess_elo"] if mode == "chess" else u["checkers_elo"],
            "status": u["status"],
            "is_friend": False,
        })

    incoming = [c for c in challenges if c["to_id"] == user_id and c["status"] == "pending"]

    return JSONResponse({
        "me": me,
        "online_players": online_players,
        "incoming_challenges": incoming,
        "active_match": active_match if (active_match and active_match["status"] == "active") else None,
    })


@app.post("/api/challenge/send")
async def api_challenge_send(request: Request):
    cleanup_stale_lobby()
    data = await request.json()
    from_id = int(data.get("from_id", 0))
    to_id = int(data.get("to_id", 0))
    mode = data.get("mode", "chess")
    minutes = int(data.get("minutes", 5))

    sender = presence_users.get(from_id)
    target = presence_users.get(to_id)
    if not sender or not target:
        return JSONResponse({"detail": "Foydalanuvchi topilmadi yoki offline"}, status_code=404)

    ch = {
        "id": str(uuid.uuid4())[:8],
        "from_id": from_id,
        "from_name": sender["name"],
        "from_elo": sender["chess_elo"] if mode == "chess" else sender["checkers_elo"],
        "to_id": to_id,
        "mode": mode,
        "minutes": minutes,
        "status": "pending",
        "created_at": time.time(),
    }
    challenges.append(ch)
    return JSONResponse({"ok": True, "challenge": ch})


@app.post("/api/challenge/respond")
async def api_challenge_respond(request: Request):
    data = await request.json()
    challenge_id = data.get("challenge_id")
    user_id = int(data.get("user_id", 0))
    action = data.get("action")

    ch = next((c for c in challenges if c["id"] == challenge_id and c["to_id"] == user_id), None)
    if not ch:
        return JSONResponse({"detail": "Taklif topilmadi"}, status_code=404)

    if action == "decline":
        ch["status"] = "declined"
        return JSONResponse({"ok": True})

    if action == "accept":
        ch["status"] = "accepted"
        p1 = presence_users.get(ch["from_id"])
        p2 = presence_users.get(ch["to_id"])
        if not p1 or not p2:
            return JSONResponse({"detail": "Raqib tarmoqdan chiqib ketgan"}, status_code=400)
        match = create_http_match(p1, p2, ch["mode"], ch["minutes"])
        return JSONResponse({"ok": True, "match": match})

    return JSONResponse({"detail": "Noto'g'ri amal"}, status_code=400)


@app.post("/api/quick-match")
async def api_quick_match(request: Request):
    cleanup_stale_lobby()
    data = await request.json()
    user_id = int(data.get("user_id", 0))
    mode = data.get("mode", "chess")
    minutes = int(data.get("minutes", 5))

    me = presence_users.get(user_id)
    if not me:
        return JSONResponse({"detail": "Avval /api/presence orqali ulaning"}, status_code=404)

    for idx, item in enumerate(quick_queue):
        if item["user_id"] != user_id and item["mode"] == mode and item["minutes"] == minutes:
            other = presence_users.get(item["user_id"])
            if other:
                quick_queue.pop(idx)
                match = create_http_match(other, me, mode, minutes)
                return JSONResponse({"matched": True, "match": match})

    if not any(q["user_id"] == user_id for q in quick_queue):
        quick_queue.append({
            "user_id": user_id,
            "mode": mode,
            "minutes": minutes,
            "joined_at": time.time(),
        })

    return JSONResponse({"matched": False})


@app.post("/api/match/move")
async def api_match_move(request: Request):
    data = await request.json()
    match_id = data.get("match_id")
    match = matches.get(match_id)
    if not match or match["status"] != "active":
        return JSONResponse({"ok": False})
    match["moves"].append({
        "user_id": data.get("user_id"),
        "move": data.get("move_label"),
        "ts": time.time(),
    })
    return JSONResponse({"ok": True})


@app.post("/api/match/resign")
async def api_match_resign(request: Request):
    data = await request.json()
    match_id = data.get("match_id")
    match = matches.get(match_id)
    if not match:
        return JSONResponse({"ok": False})
    match["status"] = "finished"
    for uid in (match["white_id"], match["black_id"]):
        if user_active_match.get(uid) == match["id"]:
            user_active_match.pop(uid, None)
        if uid in presence_users:
            presence_users[uid]["status"] = "online"
    return JSONResponse({"ok": True})


@app.post("/api/result")
async def api_result(request: Request):
    data = await request.json()
    user_id = int(data.get("user_id", 0))
    outcome = data.get("outcome", "draw")
    opp_elo = int(data.get("opp_elo", 1500))
    if not user_id:
        return JSONResponse({"error": "user_id majburiy"}, status_code=400)
    updated = apply_match_result(user_id, outcome, opp_elo)
    return JSONResponse(updated)


@app.get("/api/leaderboard")
async def api_leaderboard():
    users = fetch_leaderboard(20)
    return JSONResponse({"users": users})


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int):
    await websocket.accept()
    connected_sockets[user_id] = websocket

    try:
        while True:
            raw = await websocket.receive_text()
            msg = json.loads(raw)
            msg_type = msg.get("type")

            if msg_type == "find_match":
                tc = msg.get("time_control", "3+0")
                name = msg.get("name", "O'yinchi")
                elo = int(msg.get("elo", 1500))
                cleanup_player_queue(user_id)

                opponent = waiting_queue.get(tc)
                if opponent and opponent.get("user_id") != user_id:
                    del waiting_queue[tc]
                    opp_id = int(opponent["user_id"])
                    room_id = f"room_{uuid.uuid4().hex[:10]}"
                    rooms[room_id] = {"w": opp_id, "b": user_id, "tc": tc}
                    user_to_room[opp_id] = room_id
                    user_to_room[user_id] = room_id

                    await safe_send(
                        connected_sockets.get(opp_id),
                        {
                            "type": "matched",
                            "room_id": room_id,
                            "color": "w",
                            "time_control": tc,
                            "opponent_name": name,
                            "opponent_elo": elo,
                        },
                    )
                    await safe_send(
                        websocket,
                        {
                            "type": "matched",
                            "room_id": room_id,
                            "color": "b",
                            "time_control": tc,
                            "opponent_name": opponent.get("name", "Jonli raqib"),
                            "opponent_elo": opponent.get("elo", 1500),
                        },
                    )
                else:
                    waiting_queue[tc] = {
                        "user_id": user_id,
                        "name": name,
                        "elo": elo,
                    }

            elif msg_type == "cancel_match":
                cleanup_player_queue(user_id)

            elif msg_type == "move":
                room_id = msg.get("room_id") or user_to_room.get(user_id)
                room = rooms.get(room_id)
                if room:
                    opp_id = room["b"] if room["w"] == user_id else room["w"]
                    await safe_send(
                        connected_sockets.get(opp_id),
                        {
                            "type": "move",
                            "room_id": room_id,
                            "move": msg.get("move"),
                            "fen": msg.get("fen"),
                        },
                    )

            elif msg_type == "resign":
                room_id = msg.get("room_id") or user_to_room.get(user_id)
                room = rooms.get(room_id)
                if room:
                    opp_id = room["b"] if room["w"] == user_id else room["w"]
                    await safe_send(
                        connected_sockets.get(opp_id),
                        {"type": "opponent_left", "room_id": room_id},
                    )
                    rooms.pop(room_id, None)
                    user_to_room.pop(room["w"], None)
                    user_to_room.pop(room["b"], None)

            elif msg_type == "chat":
                sender = msg.get("sender", "O'yinchi")
                text = (msg.get("text") or "").strip()
                room_id = msg.get("room_id") or user_to_room.get(user_id)
                room = rooms.get(room_id) if room_id else None
                if text and room:
                    opp_id = room["b"] if room["w"] == user_id else room["w"]
                    await safe_send(
                        connected_sockets.get(opp_id),
                        {"type": "chat", "room_id": room_id, "sender": sender, "text": text},
                    )

    except WebSocketDisconnect:
        pass
    finally:
        connected_sockets.pop(user_id, None)
        cleanup_player_queue(user_id)
        room_id = user_to_room.pop(user_id, None)
        if room_id and room_id in rooms:
            room = rooms.pop(room_id)
            opp_id = room["b"] if room["w"] == user_id else room["w"]
            user_to_room.pop(opp_id, None)
            await safe_send(
                connected_sockets.get(opp_id),
                {"type": "opponent_left", "room_id": room_id},
            )
