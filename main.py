import asyncio
import json
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, Optional

import psycopg2
from psycopg2.extras import RealDictCursor
from aiogram import Bot, Dispatcher, Router
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://shaxmat-arena.onrender.com").strip()

BASE_DIR = Path(__file__).resolve().parent
INDEX_HTML_PATH = BASE_DIR / "frontend" / "index.html"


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
# 2. POSTGRESQL (NEON) BAZA BOSHQAURVI
# =========================================================
def get_db_connection():
    if not DATABASE_URL:
        return None
    return psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor)


def init_db():
    if not DATABASE_URL:
        print("⚠️ DATABASE_URL topilmadi, xotira rejimida ishlaydi.")
        return
    try:
        conn = get_db_connection()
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
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
        conn.close()
        print("✅ Neon PostgreSQL `users` jadvali tayyor.")
    except Exception as e:
        print(f"❌ Baza init xatosi: {e}")


# Fallback xotira (agar DATABASE_URL vaqtincha bo'lmasa)
memory_users: Dict[int, dict] = {}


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
            }
        else:
            memory_users[user_id]["full_name"] = clean_name
            if clean_user:
                memory_users[user_id]["username"] = clean_user
        return memory_users[user_id]

    try:
        conn = get_db_connection()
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
                    RETURNING user_id, username, full_name, elo, title, wins, losses, draws;
                    """,
                    (user_id, clean_user, clean_name),
                )
                row = cur.fetchone()
        conn.close()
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
        }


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

    try:
        conn = get_db_connection()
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
                    RETURNING user_id, username, full_name, elo, title, wins, losses, draws;
                    """,
                    (new_elo, new_title, w_inc, l_inc, d_inc, user_id),
                )
                row = cur.fetchone()
        conn.close()
        return dict(row)
    except Exception as e:
        print(f"❌ apply_match_result xatosi: {e}")
        return user


def fetch_leaderboard(limit: int = 20) -> list:
    if not DATABASE_URL:
        return sorted(memory_users.values(), key=lambda x: x["elo"], reverse=True)[:limit]
    try:
        conn = get_db_connection()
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
        conn.close()
        return [dict(r) for r in rows]
    except Exception as e:
        print(f"❌ fetch_leaderboard xatosi: {e}")
        return []


# =========================================================
# 3. WEBSOCKET JONLI O'YIN VA CHAT MENEJERI
# =========================================================
connected_sockets: Dict[int, WebSocket] = {}
waiting_queue: Dict[str, dict] = {}  # time_control -> player_info
rooms: Dict[str, dict] = {}          # room_id -> {"w": uid, "b": uid, "tc": tc}
user_to_room: Dict[int, str] = {}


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
# 4. AIOGRAM TELEGRAM BOT
# =========================================================
bot_router = Router()
bot_instance: Optional[Bot] = None
dp_instance: Optional[Dispatcher] = None
polling_task: Optional[asyncio.Task] = None


@bot_router.message(CommandStart())
async def cmd_start(message: Message):
    user = message.from_user
    if user:
        full_name = f"{user.first_name or ''} {user.last_name or ''}".strip() or "O'yinchi"
        upsert_user(user.id, user.username or "", full_name)

    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="♟ ShaxmatArena'ni ochish",
                    web_app=WebAppInfo(url=WEBAPP_URL),
                )
            ]
        ]
    )
    await message.answer(
        "Assalomu alaykum! <b>ShaxmatArena</b> platformasiga xush kelibsiz.\n\n"
        "• Boshlang'ich reyting: <b>1500 ELO</b> (<b>Yangi</b>)\n"
        "• 7 darajali botlar va jonli multiplayer\n"
        "• FIDE uslubidagi reyting va unvonlar\n\n"
        "O'yinni boshlash uchun quyidagi tugmani bosing:",
        reply_markup=keyboard,
        parse_mode="HTML",
    )


async def start_bot_polling():
    global bot_instance, dp_instance
    if not BOT_TOKEN:
        print("⚠️ BOT_TOKEN topilmadi, Telegram bot ishga tushmadi.")
        return

    bot_instance = Bot(token=BOT_TOKEN)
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
    username = data.get("username", "")
    full_name = data.get("full_name", "O'yinchi")
    user = upsert_user(user_id, username, full_name)
    return JSONResponse(user)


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
                if text:
                    for uid, sock in list(connected_sockets.items()):
                        if uid != user_id:
                            await safe_send(
                                sock,
                                {"type": "chat", "sender": sender, "text": text},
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
