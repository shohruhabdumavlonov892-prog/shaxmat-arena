import asyncio
import hashlib
import hmac
import json
import logging
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, Optional
from urllib.parse import parse_qsl

import asyncpg
from aiogram import Bot, Dispatcher, Router, types
from aiogram.filters import CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InlineQuery,
    InlineQueryResultArticle,
    InputTextMessageContent,
    WebAppInfo,
)
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("shaxmat_arena")

BOT_TOKEN = os.getenv("BOT_TOKEN", "")
DATABASE_URL = os.getenv("DATABASE_URL", "")
MINI_APP_URL = os.getenv("MINI_APP_URL", "https://shaxmat-arena.onrender.com")
BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"

STARTING_ELO = 1500
CROWN_WINS_STEP = 30

db_pool: Optional[asyncpg.Pool] = None
bot: Optional[Bot] = None
dp = Dispatcher()
router = Router()
dp.include_router(router)

# Jonli match xonalari uchun WebSocket ulanishlari: match_id -> {user_id: WebSocket}
active_sockets: Dict[str, Dict[int, WebSocket]] = {}


def crown_level_from_wins(live_wins: int) -> int:
    return max(0, (live_wins or 0) // CROWN_WINS_STEP)


def verify_init_data(init_data: str, bot_token: str) -> Optional[dict]:
    if not init_data or not bot_token:
        return None
    parsed = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = parsed.pop("hash", None)
    if not received_hash:
        return None

    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calculated_hash = hmac.new(
        secret_key, data_check_string.encode(), hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(calculated_hash, received_hash):
        return None

    user_raw = parsed.get("user")
    return json.loads(user_raw) if user_raw else None


def resolve_user_id(user_id: Optional[int], init_data: Optional[str]) -> int:
    verified = verify_init_data(init_data or "", BOT_TOKEN)
    if verified and verified.get("id"):
        return int(verified["id"])
    if user_id and int(user_id) > 0:
        return int(user_id)
    raise HTTPException(status_code=401, detail="Foydalanuvchi aniqlanmadi")


async def init_db_schema(pool: asyncpg.Pool) -> None:
    async with pool.acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                telegram_id BIGINT PRIMARY KEY,
                full_name TEXT NOT NULL DEFAULT 'Player',
                username TEXT,
                elo INTEGER NOT NULL DEFAULT 1500,
                live_wins INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0,
                is_online BOOLEAN NOT NULL DEFAULT TRUE,
                last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS challenges (
                id TEXT PRIMARY KEY,
                from_user_id BIGINT NOT NULL,
                to_user_id BIGINT NOT NULL,
                game_type TEXT NOT NULL DEFAULT 'chess',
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
                game_type TEXT NOT NULL DEFAULT 'chess',
                white_user_id BIGINT NOT NULL,
                black_user_id BIGINT NOT NULL,
                turn TEXT NOT NULL DEFAULT 'white',
                fen TEXT NOT NULL DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
                moves_json TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL DEFAULT 'active',
                winner_user_id BIGINT,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )


async def ensure_user_row(
    pool: asyncpg.Pool,
    telegram_id: int,
    full_name: str = "Player",
    username: Optional[str] = None,
) -> None:
    async with pool.acquire() as conn:
        await conn.execute(
            """
            INSERT INTO users (telegram_id, full_name, username, elo, live_wins, losses, is_online, last_seen)
            VALUES ($1, $2, $3, $4, 0, 0, TRUE, NOW())
            ON CONFLICT (telegram_id) DO UPDATE SET
                full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), users.full_name),
                username = COALESCE(EXCLUDED.username, users.username),
                is_online = TRUE,
                last_seen = NOW();
            """,
            telegram_id,
            full_name or "Player",
            username,
            STARTING_ELO,
        )


# --- Telegram Bot (aiogram) ---
def build_start_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="♟ Shaxmat / Chess",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/chess.html"),
                ),
                InlineKeyboardButton(
                    text="⚫ Shashka / Checkers",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/checkers.html"),
                ),
            ],
            [
                InlineKeyboardButton(
                    text="🏆 Reyting / Rating",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/chess.html#rating"),
                ),
                InlineKeyboardButton(
                    text="🟢 Onlayn / Online",
                    web_app=WebAppInfo(url=f"{MINI_APP_URL}/chess.html#online"),
                ),
            ],
            [
                InlineKeyboardButton(
                    text="👥 Do‘stni chatda chaqirish",
                    switch_inline_query="challenge",
                )
            ],
        ]
    )


@router.message(CommandStart())
async def cmd_start(message: types.Message) -> None:
    if db_pool and message.from_user:
        await ensure_user_row(
            db_pool,
            message.from_user.id,
            message.from_user.full_name or "Player",
            message.from_user.username,
        )

    text = (
        "♟ <b>Shaxmat — onlayn o‘ynang, reytingingizni oshiring.</b>\n"
        "Do‘stingiz bilan chatda o‘ynash: istalgan chatda "
        "<code>@shaxmatarena_bot challenge</code> deb yozing va xabarni yuboring.\n\n"
        "♟ <b>Chess — play online and raise your rating.</b>\n"
        "Play with a friend right in a chat: type "
        "<code>@shaxmatarena_bot challenge</code> in any chat and send the message."
    )
    await message.answer(text, reply_markup=build_start_keyboard(), parse_mode="HTML")


@router.inline_query()
async def inline_challenge(inline_query: InlineQuery) -> None:
    sender = inline_query.from_user.full_name or "Do‘stingiz"
    sender_id = inline_query.from_user.id

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="♟ Partiyani qabul qilish / Accept",
                    web_app=WebAppInfo(
                        url=f"{MINI_APP_URL}/chess.html?invite_from={sender_id}"
                    ),
                )
            ]
        ]
    )

    article = InlineQueryResultArticle(
        id="shaxmat_arena_invite",
        title="Shaxmat partiyasiga chaqirish",
        description=f"{sender} sizni onlayn shaxmatga chorlaydi",
        input_message_content=InputTextMessageContent(
            message_text=(
                f"♟ <b>{sender}</b> sizni <b>Shaxmat Arena</b>da o‘ynashga chaqirdi!\n"
                "Boshlash uchun pastdagi tugmani bosing."
            ),
            parse_mode="HTML",
        ),
        reply_markup=kb,
    )
    await inline_query.answer([article], cache_time=5, is_personal=True)


async def run_bot_polling() -> None:
    if not BOT_TOKEN:
        logger.warning("BOT_TOKEN topilmadi, bot polling ishga tushirilmadi.")
        return
    try:
        await bot.delete_webhook(drop_pending_updates=False)
        await dp.start_polling(bot, handle_signals=False)
    except asyncio.CancelledError:
        pass
    except Exception as exc:
        logger.error("Bot polling xatosi: %s", exc)


# --- Lifespan (DB + Bot) ---
@asynccontextmanager
async def lifespan(app: FastAPI):
    global db_pool, bot
    if DATABASE_URL:
        db_pool = await asyncpg.create_pool(dsn=DATABASE_URL, min_size=1, max_size=10)
        await init_db_schema(db_pool)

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

if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


# --- Pydantic modellar ---
class AuthRequest(BaseModel):
    init_data: Optional[str] = None
    user_id: Optional[int] = None
    full_name: Optional[str] = None
    username: Optional[str] = None


class ChallengeCreateRequest(BaseModel):
    to_user_id: int
    from_user_id: Optional[int] = None
    init_data: Optional[str] = None
    game_type: str = "chess"


class ChallengeRespondRequest(BaseModel):
    challenge_id: str
    accept: bool = True
    user_id: Optional[int] = None
    init_data: Optional[str] = None


class BoardMoveRequest(BaseModel):
    match_id: str
    user_id: int
    fromR: int
    fromC: int
    toR: int
    toC: int
    label: Optional[str] = None


# --- Sahifa va statik fayl marshrutlari ---
def serve_html(filename: str) -> HTMLResponse:
    file_path = FRONTEND_DIR / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail=f"{filename} topilmadi")
    return HTMLResponse(content=file_path.read_text(encoding="utf-8"))


def serve_asset(filename: str, media_type: str) -> FileResponse:
    file_path = FRONTEND_DIR / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail=f"{filename} topilmadi")
    return FileResponse(path=str(file_path), media_type=media_type)


@app.get("/")
async def root_page():
    return serve_html("chess.html")


@app.get("/chess.html")
async def chess_page():
    return serve_html("chess.html")


@app.get("/checkers.html")
async def checkers_page():
    return serve_html("checkers.html")


@app.get("/app.js")
async def app_js():
    return serve_asset("app.js", "application/javascript")


@app.get("/style.css")
async def style_css():
    return serve_asset("style.css", "text/css")


# --- API Endpointlar ---
@app.post("/api/auth")
async def api_auth(req: AuthRequest):
    verified = verify_init_data(req.init_data or "", BOT_TOKEN)
    uid = resolve_user_id(
        verified.get("id") if verified else req.user_id,
        req.init_data,
    )
    name = (
        (verified.get("first_name") if verified else None)
        or req.full_name
        or f"Player_{uid}"
    )
    uname = verified.get("username") if verified else req.username

    if db_pool:
        await ensure_user_row(db_pool, uid, name, uname)
        async with db_pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT telegram_id, full_name, username, elo, live_wins, losses, is_online FROM users WHERE telegram_id = $1",
                uid,
            )
            data = dict(row)
    else:
        data = {
            "telegram_id": uid,
            "full_name": name,
            "username": uname,
            "elo": STARTING_ELO,
            "live_wins": 0,
            "losses": 0,
            "is_online": True,
        }

    data["crown_level"] = crown_level_from_wins(data.get("live_wins", 0))
    return {"ok": True, "user": data}


@app.get("/api/online-players")
async def get_online_players(exclude_user_id: Optional[int] = None):
    if not db_pool:
        return {"players": []}
    async with db_pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT telegram_id, full_name, username, elo, live_wins, losses
            FROM users
            WHERE is_online = TRUE
              AND last_seen >= NOW() - INTERVAL '5 minutes'
              AND ($1::BIGINT IS NULL OR telegram_id <> $1)
            ORDER BY elo DESC, live_wins DESC
            LIMIT 50;
            """,
            exclude_user_id,
        )
    players = []
    for r in rows:
        item = dict(r)
        item["crown_level"] = crown_level_from_wins(item.get("live_wins", 0))
        players.append(item)
    return {"players": players}


@app.get("/api/leaderboard")
async def get_leaderboard():
    if not db_pool:
        return {"leaderboard": []}
    async with db_pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT telegram_id, full_name, username, elo, live_wins, losses, is_online
            FROM users
            ORDER BY elo DESC, live_wins DESC
            LIMIT 50;
            """
        )
    board = []
    for idx, r in enumerate(rows, start=1):
        item = dict(r)
        item["rank"] = idx
        item["crown_level"] = crown_level_from_wins(item.get("live_wins", 0))
        board.append(item)
    return {"leaderboard": board}


@app.post("/api/challenges/create")
async def create_challenge(req: ChallengeCreateRequest):
    from_id = resolve_user_id(req.from_user_id, req.init_data)
    if from_id == req.to_user_id:
        raise HTTPException(status_code=400, detail="O‘zingizga taklif yubora olmaysiz")
    if not db_pool:
        raise HTTPException(status_code=503, detail="Baza ulanmagan")

    await ensure_user_row(db_pool, from_id)
    await ensure_user_row(db_pool, req.to_user_id)

    challenge_id = f"ch_{secrets.token_hex(6)}"
    async with db_pool.acquire() as conn:
        await conn.execute(
            """
            INSERT INTO challenges (id, from_user_id, to_user_id, game_type, status)
            VALUES ($1, $2, $3, $4, 'pending');
            """,
            challenge_id,
            from_id,
            req.to_user_id,
            req.game_type,
        )
    return {"ok": True, "challenge_id": challenge_id, "status": "pending"}


@app.get("/api/challenges/incoming")
async def get_incoming_challenges(user_id: int = Query(...)):
    if not db_pool:
        return {"challenges": []}
    async with db_pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT c.id, c.from_user_id, c.to_user_id, c.game_type, c.status, c.match_id,
                   u.full_name AS from_name, u.elo AS from_elo
            FROM challenges c
            LEFT JOIN users u ON u.telegram_id = c.from_user_id
            WHERE c.to_user_id = $1 AND c.status = 'pending'
            ORDER BY c.created_at DESC;
            """,
            user_id,
        )
    return {"challenges": [dict(r) for r in rows]}


@app.get("/api/challenges/status")
async def get_challenge_status(challenge_id: str = Query(...)):
    if not db_pool:
        raise HTTPException(status_code=503, detail="Baza ulanmagan")
    async with db_pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT id, from_user_id, to_user_id, game_type, status, match_id FROM challenges WHERE id = $1",
            challenge_id,
        )
    if not row:
        raise HTTPException(status_code=404, detail="Taklif topilmadi")
    return dict(row)


@app.post("/api/challenges/respond")
async def respond_challenge(req: ChallengeRespondRequest):
    actor_id = resolve_user_id(req.user_id, req.init_data)
    if not db_pool:
        raise HTTPException(status_code=503, detail="Baza ulanmagan")

    async with db_pool.acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                "SELECT * FROM challenges WHERE id = $1 FOR UPDATE",
                req.challenge_id,
            )
            if not row:
                raise HTTPException(status_code=404, detail="Taklif topilmadi")
            if int(row["to_user_id"]) != actor_id:
                raise HTTPException(status_code=403, detail="Bu taklifga javob berish huquqingiz yo‘q")

            if not req.accept:
                await conn.execute(
                    "UPDATE challenges SET status = 'declined' WHERE id = $1",
                    req.challenge_id,
                )
                return {"ok": True, "status": "declined"}

            match_id = row["match_id"] or f"m_{secrets.token_hex(6)}"
            white_id = int(row["from_user_id"])
            black_id = int(row["to_user_id"])

            await conn.execute(
                """
                INSERT INTO matches (id, game_type, white_user_id, black_user_id, turn, status)
                VALUES ($1, $2, $3, $4, 'white', 'active')
                ON CONFLICT (id) DO NOTHING;
                """,
                match_id,
                row["game_type"],
                white_id,
                black_id,
            )
            await conn.execute(
                "UPDATE challenges SET status = 'accepted', match_id = $1 WHERE id = $2",
                match_id,
                req.challenge_id,
            )

    return {
        "ok": True,
        "status": "accepted",
        "match_id": match_id,
        "white_user_id": white_id,
        "black_user_id": black_id,
    }


@app.get("/api/match/{match_id}")
async def get_match_state(match_id: str):
    if not db_pool:
        raise HTTPException(status_code=503, detail="Baza ulanmagan")
    async with db_pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM matches WHERE id = $1", match_id)
    if not row:
        raise HTTPException(status_code=404, detail="Match topilmadi")
    data = dict(row)
    data["moves"] = json.loads(data.get("moves_json") or "[]")
    return {"ok": True, "match": data, **data}


async def broadcast_match_event(match_id: str, payload: dict) -> None:
    peers = active_sockets.get(match_id, {})
    dead_uids = []
    for uid, ws in peers.items():
        try:
            await ws.send_json(payload)
        except Exception:
            dead_uids.append(uid)
    for uid in dead_uids:
        peers.pop(uid, None)


@app.post("/api/match/move")
async def make_board_move(req: BoardMoveRequest):
    if not db_pool:
        raise HTTPException(status_code=503, detail="Baza ulanmagan")

    async with db_pool.acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                "SELECT id, moves_json, status FROM matches WHERE id = $1 FOR UPDATE",
                req.match_id,
            )
            if not row:
                raise HTTPException(status_code=404, detail="Match topilmadi")
            if row["status"] != "active":
                raise HTTPException(status_code=400, detail="O‘yin yakunlangan")

            moves = json.loads(row["moves_json"] or "[]")
            move_obj = {
                "user_id": int(req.user_id),
                "fromR": int(req.fromR),
                "fromC": int(req.fromC),
                "toR": int(req.toR),
                "toC": int(req.toC),
                "label": req.label or f"{req.fromR},{req.fromC}->{req.toR},{req.toC}",
            }
            moves.append(move_obj)

            await conn.execute(
                "UPDATE matches SET moves_json = $1, updated_at = NOW() WHERE id = $2",
                json.dumps(moves),
                req.match_id,
            )

    payload = {"type": "move", "match_id": req.match_id, "move": move_obj, "moves": moves}
    await broadcast_match_event(req.match_id, payload)
    return {"ok": True, **payload}


@app.websocket("/ws/match/{match_id}")
async def match_websocket(websocket: WebSocket, match_id: str, user_id: int = Query(...)):
    await websocket.accept()
    active_sockets.setdefault(match_id, {})[user_id] = websocket
    try:
        if db_pool:
            async with db_pool.acquire() as conn:
                row = await conn.fetchrow("SELECT * FROM matches WHERE id = $1", match_id)
            if row:
                data = dict(row)
                data["moves"] = json.loads(data.get("moves_json") or "[]")
                await websocket.send_json({"type": "sync", **data})

        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        room = active_sockets.get(match_id)
        if room:
            room.pop(user_id, None)
            if not room:
                active_sockets.pop(match_id, None)
