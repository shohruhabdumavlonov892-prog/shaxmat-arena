import asyncio
from contextlib import asynccontextmanager
import json
import os
import random
from typing import Dict, List
from backend.bot import start_bot
import chess
from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import psycopg2
from psycopg2.extras import RealDictCursor
from pydantic import BaseModel

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")


def get_db_connection():
    return psycopg2.connect(DATABASE_URL)


def init_db():
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            telegram_id BIGINT PRIMARY KEY,
            nickname VARCHAR(64),
            elo INTEGER DEFAULT 1000,
            max_elo INTEGER DEFAULT 1000,
            wins INTEGER DEFAULT 0,
            losses INTEGER DEFAULT 0,
            draws INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS chat_messages (
            id SERIAL PRIMARY KEY,
            nickname VARCHAR(64),
            elo INTEGER DEFAULT 1000,
            message TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    """)
    conn.commit()
    cur.close()
    conn.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    bot_task = asyncio.create_task(start_bot())
    print("✅ Shaxmat Arena (ELO + Multiplayer + Chat + Bot) ishga tushdi!")
    yield
    bot_task.cancel()


app = FastAPI(title="Shaxmat Arena", lifespan=lifespan)
os.makedirs("frontend", exist_ok=True)
app.mount("/static", StaticFiles(directory="frontend"), name="static")

# --- ELO HISOBLASH TIZIMI ---


def calculate_elo(player_elo: int, opponent_elo: int, result: float, k: int = 32) -> int:
    expected = 1 / (1 + 10 ** ((opponent_elo - player_elo) / 400))
    new_elo = round(player_elo + k * (result - expected))
    return max(100, new_elo)


# --- SHAXMAT AI VA BAHOLASH DVIGATELI ---

PIECE_VALUES = {
    chess.PAWN: 100, chess.KNIGHT: 320, chess.BISHOP: 330,
    chess.ROOK: 500, chess.QUEEN: 900, chess.KING: 20000,
}

PAWN_PST = [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
]

KNIGHT_PST = [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
]


def evaluate_board(board: chess.Board) -> int:
    if board.is_checkmate():
        return -99999 if board.turn == chess.WHITE else 99999
    if board.is_stalemate() or board.is_insufficient_material() or board.can_claim_threefold_repetition():
        return 0
    score = 0
    for square, piece in board.piece_map().items():
        val = PIECE_VALUES[piece.piece_type]
        pst_idx = chess.square_mirror(square) if piece.color == chess.WHITE else square
        if piece.piece_type == chess.PAWN:
            val += PAWN_PST[pst_idx]
        elif piece.piece_type == chess.KNIGHT:
            val += KNIGHT_PST[pst_idx]
        score += val if piece.color == chess.WHITE else -val
    return score


def minimax(board: chess.Board, depth: int, alpha: int, beta: int, maximizing: bool) -> int:
    if depth == 0 or board.is_game_over():
        return evaluate_board(board)
    moves = list(board.legal_moves)
    moves.sort(key=lambda m: board.is_capture(m), reverse=True)
    if maximizing:
        max_eval = -100000
        for move in moves:
            board.push(move)
            ev = minimax(board, depth - 1, alpha, beta, False)
            board.pop()
            max_eval = max(max_eval, ev)
            alpha = max(alpha, ev)
            if beta <= alpha:
                break
        return max_eval
    else:
        min_eval = 100000
        for move in moves:
            board.push(move)
            ev = minimax(board, depth - 1, alpha, beta, True)
            board.pop()
            min_eval = min(min_eval, ev)
            beta = min(beta, ev)
            if beta <= alpha:
                break
        return min_eval


def get_bot_move(board: chess.Board, level: int):
    legal_moves = list(board.legal_moves)
    if not legal_moves:
        return None
    if level == 1:
        return random.choice(legal_moves)
    depth_map = {2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4}
    depth = depth_map.get(level, 2)
    maximizing = board.turn == chess.WHITE
    scored_moves = []
    for move in legal_moves:
        board.push(move)
        score = minimax(board, depth - 1, -100000, 100000, not maximizing)
        board.pop()
        scored_moves.append((score, move))
    scored_moves.sort(key=lambda x: x[0], reverse=maximizing)
    if level == 2 and len(scored_moves) > 3:
        return random.choice(scored_moves[:4])[1]
    if level == 3 and len(scored_moves) > 2:
        return random.choice(scored_moves[:3])[1]
    if level == 4 and len(scored_moves) > 1 and random.random() < 0.25:
        return scored_moves[1][1]
    return scored_moves[0][1]


def classify_move(diff: int) -> dict:
    if diff >= 180:
        return {"tag": "!!", "label": "Brilliant!", "color": "#1baca6"}
    elif diff >= 60:
        return {"tag": "!", "label": "Ajoyib yurish", "color": "#5c8bb0"}
    elif diff >= -45:
        return {"tag": "✓", "label": "Yaxshi yurish", "color": "#96bc4b"}
    elif diff >= -120:
        return {"tag": "?!", "label": "Noaniqlik", "color": "#f7c631"}
    elif diff >= -250:
        return {"tag": "?", "label": "Xato", "color": "#e58f2a"}
    else:
        return {"tag": "??", "label": "Qo'pol xato!", "color": "#ca3431"}


# --- API MODELLAR VA ENDPOINTLAR ---

class UserAuth(BaseModel):
    telegram_id: int
    nickname: str


class GameResultUpdate(BaseModel):
    telegram_id: int
    opponent_elo: int
    result: float


class MoveRequest(BaseModel):
    fen: str
    move_uci: str
    bot_level: int = 3


class ChatPost(BaseModel):
    nickname: str
    elo: int
    message: str


@app.get("/")
def serve_home():
    return FileResponse("frontend/index.html")


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/api/user")
def get_or_create_user(data: UserAuth):
    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    cur.execute("SELECT * FROM users WHERE telegram_id = %s;", (data.telegram_id,))
    user = cur.fetchone()
    if not user:
        cur.execute(
            "INSERT INTO users (telegram_id, nickname, elo, max_elo) VALUES (%s, %s, 1000, 1000) RETURNING *;",
            (data.telegram_id, data.nickname[:32])
        )
        user = cur.fetchone()
        conn.commit()
    cur.close()
    conn.close()
    return user


@app.post("/api/result")
def update_user_result(data: GameResultUpdate):
    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    cur.execute("SELECT * FROM users WHERE telegram_id = %s;", (data.telegram_id,))
    user = cur.fetchone()
    if not user:
        cur.close()
        conn.close()
        return {"error": "Foydalanuvchi topilmadi"}

    old_elo = user["elo"]
    new_elo = calculate_elo(old_elo, data.opponent_elo, data.result)
    max_elo = max(user["max_elo"], new_elo)
    wins = user["wins"] + (1 if data.result == 1.0 else 0)
    losses = user["losses"] + (1 if data.result == 0.0 else 0)
    draws = user["draws"] + (1 if data.result == 0.5 else 0)

    cur.execute("""
        UPDATE users SET elo = %s, max_elo = %s, wins = %s, losses = %s, draws = %s
        WHERE telegram_id = %s RETURNING *;
    """, (new_elo, max_elo, wins, losses, draws, data.telegram_id))
    updated = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    return {"user": updated, "elo_diff": new_elo - old_elo}


@app.get("/api/leaderboard")
def get_leaderboard():
    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    cur.execute("SELECT nickname, elo, wins, losses FROM users ORDER BY elo DESC LIMIT 15;")
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return rows


@app.get("/api/chat")
def get_chat():
    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    cur.execute("SELECT nickname, elo, message FROM chat_messages ORDER BY id DESC LIMIT 30;")
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return list(reversed(rows))


@app.post("/api/chat")
def post_chat(data: ChatPost):
    if not data.message.strip():
        return {"ok": False}
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO chat_messages (nickname, elo, message) VALUES (%s, %s, %s);",
        (data.nickname[:32], data.elo, data.message.strip()[:250])
    )
    conn.commit()
    cur.close()
    conn.close()
    return {"ok": True}


@app.post("/api/move")
def make_move(req: MoveRequest):
    board = chess.Board(req.fen)
    eval_before = evaluate_board(board)
    try:
        user_move = chess.Move.from_uci(req.move_uci)
    except ValueError:
        return {"error": "Noto'g'ri yurish"}
    if user_move not in board.legal_moves:
        return {"error": "Qoidaga zid yurish!"}

    san_user = board.san(user_move)
    board.push(user_move)
    eval_after = evaluate_board(board)
    analysis = classify_move(eval_after - eval_before)

    if board.is_game_over():
        return {
            "fen": board.fen(), "user_san": san_user, "analysis": analysis,
            "bot_move": None, "game_over": True, "result": board.result(),
            "reason": "Mot!" if board.is_checkmate() else "Durang",
        }

    bot_move = get_bot_move(board, req.bot_level)
    san_bot = board.san(bot_move)
    bot_uci = bot_move.uci()
    board.push(bot_move)

    return {
        "fen": board.fen(), "user_san": san_user, "analysis": analysis,
        "bot_move": bot_uci, "bot_san": san_bot, "game_over": board.is_game_over(),
        "result": board.result() if board.is_game_over() else None,
        "reason": "Mot!" if board.is_checkmate() else ("Durang" if board.is_game_over() else None),
    }


# --- JONLI MULTIPLAYER MATCHMAKING (WEBSOCKET) ---

waiting_players: List[dict] = []
active_rooms: Dict[str, dict] = {}


@app.websocket("/ws/{telegram_id}/{nickname}/{elo}/{time_sec}")
async def websocket_endpoint(websocket: WebSocket, telegram_id: int, nickname: str, elo: int, time_sec: int):
    await websocket.accept()
    player = {"ws": websocket, "id": telegram_id, "name": nickname, "elo": elo, "time": time_sec}
    room_id = None

    opponent = None
    for idx, p in enumerate(waiting_players):
        if p["time"] == time_sec and p["id"] != telegram_id:
            opponent = waiting_players.pop(idx)
            break

    if opponent:
        room_id = f"room_{opponent['id']}_{telegram_id}"
        active_rooms[room_id] = {"w": opponent, "b": player}
        await opponent["ws"].send_text(json.dumps({
            "type": "match_found", "color": "w", "room_id": room_id,
            "opponent_name": player["name"], "opponent_elo": player["elo"], "time": time_sec
        }))
        await player["ws"].send_text(json.dumps({
            "type": "match_found", "color": "b", "room_id": room_id,
            "opponent_name": opponent["name"], "opponent_elo": opponent["elo"], "time": time_sec
        }))
    else:
        waiting_players.append(player)
        await websocket.send_text(json.dumps({"type": "waiting"}))

    try:
        while True:
            raw = await websocket.receive_text()
            msg = json.loads(raw)
            r_id = msg.get("room_id")
            if r_id and r_id in active_rooms:
                room = active_rooms[r_id]
                target = room["b"] if room["w"]["id"] == telegram_id else room["w"]
                await target["ws"].send_text(json.dumps(msg))
    except WebSocketDisconnect:
        if player in waiting_players:
            waiting_players.remove(player)
        for r_id, room in list(active_rooms.items()):
            if room["w"]["id"] == telegram_id or room["b"]["id"] == telegram_id:
                other = room["b"] if room["w"]["id"] == telegram_id else room["w"]
                try:
                    await other["ws"].send_text(json.dumps({"type": "opponent_left"}))
                except Exception:
                    pass
                del active_rooms[r_id]