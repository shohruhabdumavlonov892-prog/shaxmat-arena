import asyncio
import json
import math
import os
import random
import time
from typing import Dict, List, Optional, Tuple

import chess
import psycopg2
from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    WebAppInfo,
)
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

DATABASE_URL = os.getenv("DATABASE_URL", "")
BOT_TOKEN = os.getenv("BOT_TOKEN", "")
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://shaxmat-arena.onrender.com").strip()

app = FastAPI(title="ShaxmatArena API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if os.path.isdir("frontend"):
    app.mount("/static", StaticFiles(directory="frontend"), name="static")


# ---------------- FIDE ELO & UNVONLAR TIZIMI ----------------
INITIAL_ELO = 1500

BOT_PROFILES = [
    {"id": "abdusattorov", "name": "Nodirbek Abdusattorov", "title": "GM", "elo": 2765, "level": 7, "greeting": "Salom! Men bilan tezkor va aniq hisob-kitobga tayyormisiz?"},
    {"id": "sindarov", "name": "Javohir Sindarov", "title": "GM", "elo": 2715, "level": 7, "greeting": "Tayyorman! Taktik zarbalarga hushyor bo'ling."},
    {"id": "yakubboev", "name": "Nodirbek Yakubboev", "title": "GM", "elo": 2670, "level": 6, "greeting": "Qiziqarli partiya bo'lishiga ishonaman. Yurish sizdan!"},
    {"id": "erigaisi", "name": "Arjun Erigaisi", "title": "GM", "elo": 2780, "level": 7, "greeting": "Hujumkor o'yin boshlaymizmi? Taxtada ko'rishamiz!"},
    {"id": "praggnanandhaa", "name": "Rameshbabu Praggnanandhaa", "title": "GM", "elo": 2745, "level": 7, "greeting": "Har bir yurishda chuqur reja muhim. Boshladik!"},
    {"id": "nepomniachtchi", "name": "Ian Nepomniachtchi", "title": "GM", "elo": 2755, "level": 7, "greeting": "Tezkor va keskin kurashga tayyorman!"},
    {"id": "rapport", "name": "Richard Rapport", "title": "GM", "elo": 2720, "level": 6, "greeting": "Noaniq va ijodiy pozitsiyalar — mening sevimli muhitim!"},
    {"id": "aravindh", "name": "Aravindh Chithambaram", "title": "GM", "elo": 2660, "level": 6, "greeting": "Endshpilgacha sabr bilan kurashamiz!"},
    {"id": "maghsoodloo", "name": "Parham Maghsoodloo", "title": "GM", "elo": 2690, "level": 6, "greeting": "Markazni kim egallasa, tashabbus o'shanda bo'ladi."},
    {"id": "club_player", "name": "Klub Ustasi", "title": "I razryad", "elo": 2050, "level": 4, "greeting": "Reytingni ko'tarish uchun yaxshi sinov. Omad tilayman!"},
    {"id": "academy_bot", "name": "Shaxmat Maktabi", "title": "III razryad", "elo": 1650, "level": 2, "greeting": "Asosiy qoidalarni mustahkamlab olamiz!"},
    {"id": "beginner_bot", "name": "Boshlang'ich Bot", "title": "Yangi", "elo": 1500, "level": 1, "greeting": "Birga o'rganamiz va o'ynaymiz!"},
]


def get_title_by_elo(elo: int) -> Tuple[str, str]:
    if elo >= 2500:
        return "GM", "Grossmeyster"
    if elo >= 2400:
        return "IM", "Xalqaro usta"
    if elo >= 2300:
        return "FM", "FIDE ustasi"
    if elo >= 2200:
        return "CM", "Ustozlikka nomzod"
    if elo >= 2000:
        return "I razryad", "1-razryadli shaxmatchi"
    if elo >= 1800:
        return "II razryad", "2-razryadli shaxmatchi"
    if elo >= 1600:
        return "III razryad", "3-razryadli shaxmatchi"
    return "Yangi", "Havaskor o'yinchi"


def calculate_fide_elo(player_elo: int, opponent_elo: int, score: float, games_played: int = 30) -> Tuple[int, int]:
    """
    Haqiqiy FIDE uslubidagi ELO hisoblash:
    score: 1.0 (g'alaba), 0.5 (durang), 0.0 (mag'lubiyat)
    """
    expected = 1.0 / (1.0 + math.pow(10.0, (opponent_elo - player_elo) / 400.0))
    if player_elo >= 2400:
        k_factor = 10
    elif games_played < 30:
        k_factor = 40
    else:
        k_factor = 20

    delta = round(k_factor * (score - expected))
    if score == 1.0 and delta < 1:
        delta = 1
    elif score == 0.0 and delta > -1:
        delta = -1

    new_elo = max(100, player_elo + delta)
    return new_elo, delta


# ---------------- POSTGRESQL BAZA ----------------
def get_db_conn():
    if not DATABASE_URL:
        return None
    return psycopg2.connect(DATABASE_URL)


def init_db():
    conn = get_db_conn()
    if not conn:
        return
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS users (
                        user_id BIGINT PRIMARY KEY,
                        username TEXT,
                        full_name TEXT,
                        elo INT DEFAULT 1500,
                        wins INT DEFAULT 0,
                        losses INT DEFAULT 0,
                        draws INT DEFAULT 0,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS chat_messages (
                        id SERIAL PRIMARY KEY,
                        user_id BIGINT,
                        sender_name TEXT,
                        sender_title TEXT,
                        message TEXT,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
    finally:
        conn.close()


def ensure_user(user_id: int, username: str = "", full_name: str = "O'yinchi") -> dict:
    clean_name = (full_name or username or f"Player_{user_id}").strip()
    conn = get_db_conn()
    if not conn:
        badge, title_name = get_title_by_elo(INITIAL_ELO)
        return {
            "user_id": user_id,
            "username": username,
            "full_name": clean_name,
            "elo": INITIAL_ELO,
            "wins": 0,
            "losses": 0,
            "draws": 0,
            "title": badge,
            "title_name": title_name,
        }
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users (user_id, username, full_name, elo)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (user_id) DO UPDATE
                    SET username = COALESCE(NULLIF(EXCLUDED.username, ''), users.username),
                        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), users.full_name)
                    RETURNING user_id, username, full_name, elo, wins, losses, draws;
                    """,
                    (user_id, username, clean_name, INITIAL_ELO),
                )
                row = cur.fetchone()
    finally:
        conn.close()

    elo = int(row[3])
    badge, title_name = get_title_by_elo(elo)
    return {
        "user_id": int(row[0]),
        "username": row[1] or "",
        "full_name": row[2] or clean_name,
        "elo": elo,
        "wins": int(row[4]),
        "losses": int(row[5]),
        "draws": int(row[6]),
        "title": badge,
        "title_name": title_name,
    }


def record_game_result(user_id: int, opponent_elo: int, result: str) -> dict:
    """
    result: 'win' | 'loss' | 'draw'
    """
    user = ensure_user(user_id)
    games_played = user["wins"] + user["losses"] + user["draws"]

    if result == "win":
        score = 1.0
        w_inc, l_inc, d_inc = 1, 0, 0
    elif result == "draw":
        score = 0.5
        w_inc, l_inc, d_inc = 0, 0, 1
    else:
        score = 0.0
        w_inc, l_inc, d_inc = 0, 1, 0

    new_elo, delta = calculate_fide_elo(user["elo"], opponent_elo, score, games_played)
    badge, title_name = get_title_by_elo(new_elo)

    conn = get_db_conn()
    if conn:
        try:
            with conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE users
                        SET elo = %s,
                            wins = wins + %s,
                            losses = losses + %s,
                            draws = draws + %s,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE user_id = %s;
                        """,
                        (new_elo, w_inc, l_inc, d_inc, user_id),
                    )
        finally:
            conn.close()

    return {
        "old_elo": user["elo"],
        "new_elo": new_elo,
        "delta": delta,
        "title": badge,
        "title_name": title_name,
        "wins": user["wins"] + w_inc,
        "losses": user["losses"] + l_inc,
        "draws": user["draws"] + d_inc,
    }


# ---------------- MINIMAX AI ENGINE ----------------
PIECE_VALUES = {
    chess.PAWN: 100,
    chess.KNIGHT: 320,
    chess.BISHOP: 330,
    chess.ROOK: 500,
    chess.QUEEN: 900,
    chess.KING: 20000,
}


def evaluate_board(board: chess.Board) -> int:
    if board.is_checkmate():
        return -99999 if board.turn == chess.WHITE else 99999
    if board.is_stalemate() or board.is_insufficient_material():
        return 0

    score = 0
    for sq, piece in board.piece_map().items():
        val = PIECE_VALUES.get(piece.piece_type, 0)
        # Markaz maydonlariga kichik bonus
        file_idx = chess.square_file(sq)
        rank_idx = chess.square_rank(sq)
        center_bonus = (3 - abs(3.5 - file_idx)) * 4 + (3 - abs(3.5 - rank_idx)) * 4
        if piece.color == chess.WHITE:
            score += val + int(center_bonus)
        else:
            score -= val + int(center_bonus)
    return score


def minimax(board: chess.Board, depth: int, alpha: int, beta: int, maximizing: bool) -> int:
    if depth == 0 or board.is_game_over():
        return evaluate_board(board)

    moves = list(board.legal_moves)
    # Yurishlarni tartiblash (avval urish yurishlari)
    moves.sort(key=lambda m: 1 if board.is_capture(m) else 0, reverse=True)

    if maximizing:
        max_eval = -10**9
        for move in moves:
            board.push(move)
            ev = minimax(board, depth - 1, alpha, beta, False)
            board.pop()
            if ev > max_eval:
                max_eval = ev
            alpha = max(alpha, ev)
            if beta <= alpha:
                break
        return max_eval
    else:
        min_eval = 10**9
        for move in moves:
            board.push(move)
            ev = minimax(board, depth - 1, alpha, beta, True)
            board.pop()
            if ev < min_eval:
                min_eval = ev
            beta = min(beta, ev)
            if beta <= alpha:
                break
        return min_eval


def choose_ai_move(fen: str, level: int) -> Optional[str]:
    board = chess.Board(fen)
    moves = list(board.legal_moves)
    if not moves:
        return None

    level = max(1, min(7, int(level or 3)))
    if level == 1 and random.random() < 0.65:
        return random.choice(moves).uci()

    depth_map = {1: 1, 2: 2, 3: 2, 4: 3, 5: 3, 6: 3, 7: 4}
    depth = depth_map[level]
    ai_is_white = board.turn == chess.WHITE

    scored_moves: List[Tuple[int, chess.Move]] = []
    for move in moves:
        board.push(move)
        val = minimax(board, depth - 1, -10**9, 10**9, not ai_is_white)
        board.pop()
        if level <= 3:
            val += random.randint(-45, 45)
        scored_moves.append((val, move))

    scored_moves.sort(key=lambda x: x[0], reverse=ai_is_white)
    top_pool = scored_moves[:2] if level in (2, 4, 6) and len(scored_moves) > 1 else [scored_moves[0]]
    chosen = random.choice(top_pool)[1]
    return chosen.uci()


# ---------------- WEBSOCKET MATCHMAKING & ROOMS ----------------
class ConnectionManager:
    def __init__(self):
        # time_control -> list of waiting entries
        self.queues: Dict[str, List[dict]] = {}
        # room_id -> room dict
        self.rooms: Dict[str, dict] = {}
        # user_id -> WebSocket
        self.sockets: Dict[int, WebSocket] = {}

    async def register(self, user_id: int, ws: WebSocket):
        self.sockets[user_id] = ws

    def unregister(self, user_id: int):
        self.sockets.pop(user_id, None)
        for q in self.queues.values():
            q[:] = [item for item in q if item["user_id"] != user_id]

    async def send_to_user(self, user_id: int, payload: dict):
        ws = self.sockets.get(user_id)
        if ws:
            try:
                await ws.send_json(payload)
            except Exception:
                self.unregister(user_id)

    async def enqueue(self, user: dict, time_control: str):
        self.unregister(user["user_id"])
        q = self.queues.setdefault(time_control, [])
        if q:
            opponent = q.pop(0)
            if opponent["user_id"] == user["user_id"]:
                q.append(opponent)
                return

            room_id = f"room_{opponent['user_id']}_{user['user_id']}_{int(time.time())}"
            parts = time_control.split("+")
            base_min = int(parts[0]) if parts[0].isdigit() else 5
            inc_sec = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0

            room = {
                "room_id": room_id,
                "time_control": time_control,
                "increment": inc_sec,
                "white": opponent,
                "black": user,
                "fen": chess.Board().fen(),
                "white_time": base_min * 60,
                "black_time": base_min * 60,
                "last_tick": time.time(),
                "turn": "w",
            }
            self.rooms[room_id] = room

            await self.send_to_user(
                opponent["user_id"],
                {
                    "type": "match_found",
                    "room_id": room_id,
                    "color": "white",
                    "time_control": time_control,
                    "opponent": user,
                    "fen": room["fen"],
                    "white_time": room["white_time"],
                    "black_time": room["black_time"],
                },
            )
            await self.send_to_user(
                user["user_id"],
                {
                    "type": "match_found",
                    "room_id": room_id,
                    "color": "black",
                    "time_control": time_control,
                    "opponent": opponent,
                    "fen": room["fen"],
                    "white_time": room["white_time"],
                    "black_time": room["black_time"],
                },
            )
        else:
            q.append(user)
            await self.send_to_user(user["user_id"], {"type": "searching", "time_control": time_control})


manager = ConnectionManager()


# ---------------- REST API MODELS & ENDPOINTS ----------------
class AuthPayload(BaseModel):
    user_id: int
    username: Optional[str] = ""
    full_name: Optional[str] = "O'yinchi"


class AIMovePayload(BaseModel):
    fen: str
    move_uci: Optional[str] = None
    level: int = 3


class GameResultPayload(BaseModel):
    user_id: int
    opponent_elo: int = 1500
    result: str  # win | loss | draw


class ChatPayload(BaseModel):
    user_id: int
    sender_name: str
    sender_title: str = "Yangi"
    message: str


@app.get("/")
async def serve_index():
    if os.path.exists("frontend/index.html"):
        return FileResponse("frontend/index.html")
    return JSONResponse({"status": "ShaxmatArena is running"})


@app.get("/health")
async def health_check():
    return {"status": "ok", "app": "ShaxmatArena"}


@app.post("/api/auth")
async def api_auth(payload: AuthPayload):
    user = ensure_user(payload.user_id, payload.username or "", payload.full_name or "O'yinchi")
    return {"user": user, "bots": BOT_PROFILES}


@app.get("/api/bots")
async def api_bots():
    return {"bots": BOT_PROFILES}


@app.post("/api/ai/move")
async def api_ai_move(payload: AIMovePayload):
    board = chess.Board(payload.fen)
    if payload.move_uci:
        try:
            move = chess.Move.from_uci(payload.move_uci)
            if move not in board.legal_moves:
                return JSONResponse({"error": "Noqonuniy yurish"}, status_code=400)
            board.push(move)
        except Exception:
            return JSONResponse({"error": "Yurish formati noto'g'ri"}, status_code=400)

    status = "active"
    winner = None
    if board.is_checkmate():
        status = "finished"
        winner = "white" if board.turn == chess.BLACK else "black"
    elif board.is_game_over():
        status = "finished"
        winner = "draw"

    ai_move_uci = None
    if status == "active":
        ai_move_uci = choose_ai_move(board.fen(), payload.level)
        if ai_move_uci:
            board.push(chess.Move.from_uci(ai_move_uci))
            if board.is_checkmate():
                status = "finished"
                winner = "white" if board.turn == chess.BLACK else "black"
            elif board.is_game_over():
                status = "finished"
                winner = "draw"

    return {
        "fen": board.fen(),
        "ai_move": ai_move_uci,
        "status": status,
        "winner": winner,
        "is_check": board.is_check(),
    }


@app.post("/api/game/result")
async def api_game_result(payload: GameResultPayload):
    res = record_game_result(payload.user_id, payload.opponent_elo, payload.result)
    return res


@app.get("/api/leaderboard")
async def api_leaderboard():
    conn = get_db_conn()
    if not conn:
        return {"leaders": []}
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT user_id, full_name, elo, wins, losses, draws
                    FROM users
                    ORDER BY elo DESC, wins DESC
                    LIMIT 30;
                    """
                )
                rows = cur.fetchall()
    finally:
        conn.close()

    leaders = []
    for idx, r in enumerate(rows, start=1):
        elo = int(r[2])
        badge, title_name = get_title_by_elo(elo)
        leaders.append(
            {
                "rank": idx,
                "user_id": int(r[0]),
                "full_name": r[1] or f"Player_{r[0]}",
                "elo": elo,
                "wins": int(r[3]),
                "losses": int(r[4]),
                "draws": int(r[5]),
                "title": badge,
                "title_name": title_name,
            }
        )
    return {"leaders": leaders}


@app.get("/api/chat")
async def api_get_chat():
    conn = get_db_conn()
    if not conn:
        return {"messages": []}
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT sender_name, sender_title, message
                    FROM chat_messages
                    ORDER BY id DESC
                    LIMIT 40;
                    """
                )
                rows = cur.fetchall()
    finally:
        conn.close()

    msgs = [{"sender_name": r[0], "sender_title": r[1], "message": r[2]} for r in reversed(rows)]
    return {"messages": msgs}


@app.post("/api/chat")
async def api_post_chat(payload: ChatPayload):
    text = (payload.message or "").strip()
    if not text:
        return JSONResponse({"error": "Xabar bo'sh bo'lmasligi kerak"}, status_code=400)
    text = text[:250]
    conn = get_db_conn()
    if conn:
        try:
            with conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO chat_messages (user_id, sender_name, sender_title, message)
                        VALUES (%s, %s, %s, %s);
                        """,
                        (payload.user_id, payload.sender_name[:60], payload.sender_title[:25], text),
                    )
        finally:
            conn.close()
    return {"ok": True}


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int):
    await websocket.accept()
    user = ensure_user(user_id)
    await manager.register(user_id, websocket)

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "find_match":
                tc = data.get("time_control", "5+0")
                await manager.enqueue(user, tc)

            elif msg_type == "cancel_match":
                manager.unregister(user_id)
                await manager.register(user_id, websocket)
                await manager.send_to_user(user_id, {"type": "cancelled"})

            elif msg_type == "move":
                room_id = data.get("room_id")
                move_uci = data.get("move")
                room = manager.rooms.get(room_id)
                if not room:
                    continue

                board = chess.Board(room["fen"])
                move = chess.Move.from_uci(move_uci)
                if move not in board.legal_moves:
                    continue

                now = time.time()
                elapsed = max(0.0, now - room["last_tick"])
                if room["turn"] == "w":
                    room["white_time"] = max(0.0, room["white_time"] - elapsed + room["increment"])
                else:
                    room["black_time"] = max(0.0, room["black_time"] - elapsed + room["increment"])
                room["last_tick"] = now

                board.push(move)
                room["fen"] = board.fen()
                room["turn"] = "w" if board.turn == chess.WHITE else "b"

                game_over = None
                if board.is_checkmate():
                    game_over = {"winner": "white" if board.turn == chess.BLACK else "black", "reason": "checkmate"}
                elif board.is_game_over():
                    game_over = {"winner": "draw", "reason": "draw"}

                payload = {
                    "type": "move",
                    "room_id": room_id,
                    "move": move_uci,
                    "fen": room["fen"],
                    "white_time": round(room["white_time"], 1),
                    "black_time": round(room["black_time"], 1),
                    "game_over": game_over,
                }
                await manager.send_to_user(room["white"]["user_id"], payload)
                await manager.send_to_user(room["black"]["user_id"], payload)

            elif msg_type == "resign":
                room_id = data.get("room_id")
                room = manager.rooms.get(room_id)
                if room:
                    resigner_color = "white" if room["white"]["user_id"] == user_id else "black"
                    winner_color = "black" if resigner_color == "white" else "white"
                    payload = {"type": "game_over", "winner": winner_color, "reason": "resign"}
                    await manager.send_to_user(room["white"]["user_id"], payload)
                    await manager.send_to_user(room["black"]["user_id"], payload)

    except WebSocketDisconnect:
        manager.unregister(user_id)
    except Exception:
        manager.unregister(user_id)


# ---------------- TELEGRAM BOT (AIOGRAM) ----------------
bot_router = Router()


@bot_router.message(CommandStart())
async def cmd_start(message: Message):
    u = message.from_user
    ensure_user(u.id, u.username or "", u.full_name or "O'yinchi")
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="♟ ShaxmatArena — O'yinni boshlash", web_app=WebAppInfo(url=WEBAPP_URL))]
        ]
    )
    await message.answer(
        f"Assalomu alaykum, <b>{u.full_name}</b>!\n\n"
        f"<b>ShaxmatArena</b> platformasiga xush kelibsiz:\n"
        f"• Boshlang'ich reyting: <b>1500 ELO</b> (Yangi)\n"
        f"• Haqiqiy FIDE uslubida reyting va unvonlar (III, II, I razryad, CM, FM, IM, GM)\n"
        f"• Grossmeyster botlar va jonli 1v1 multiplayer\n\n"
        f"Boshlash uchun pastdagi tugmani bosing:",
        reply_markup=kb,
        parse_mode="HTML",
    )


async def run_bot():
    if not BOT_TOKEN:
        print("⚠️ BOT_TOKEN topilmadi, bot ishga tushmadi.")
        return
    bot = Bot(token=BOT_TOKEN)
    dp = Dispatcher()
    dp.include_router(bot_router)
    print("🤖 ShaxmatArena Telegram Bot ishga tushdi!")
    await dp.start_polling(bot, handle_signals=False)


@app.on_event("startup")
async def on_startup():
    init_db()
    asyncio.create_task(run_bot())
