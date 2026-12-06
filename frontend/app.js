(() => {
  const API_BASE =
    window.location.origin.startsWith("http") && !window.location.origin.includes("github.io")
      ? window.location.origin
      : "https://shaxmat-arena.onrender.com";

  const PAY_CARD = "4916990317052899";

  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user : null;

  function getOrCreateUserId() {
    if (tgUser && tgUser.id) return Number(tgUser.id);
    let saved = localStorage.getItem("sa_chess_only_uid");
    if (!saved) {
      saved = String(Math.floor(100000 + Math.random() * 899999));
      localStorage.setItem("sa_chess_only_uid", saved);
    }
    return Number(saved);
  }

  const myUserId = Number(getOrCreateUserId());
  const defaultName = tgUser
    ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ")
    : `O‘yinchi #${myUserId}`;

  const REGIONS = [
    "Toshkent sh.",
    "Toshkent vil.",
    "Samarqand",
    "Buxoro",
    "Andijon",
    "Farg‘ona",
    "Namangan",
    "Xorazm",
    "Qashqadaryo",
    "Surxondaryo",
    "Navoiy",
    "Jizzax",
    "Sirdaryo",
    "Qoraqalpog‘iston",
  ];

  const SHOP_ITEMS = [
    { key: "board_wood", title: "Oddiy Doska", price: 100, kind: "board" },
    { key: "board_emerald", title: "Zumrad Doska", price: 100, kind: "board" },
    { key: "board_royal", title: "Qirollik Tungi Doska", price: 100, kind: "board" },
    { key: "pieces_gold", title: "Oltin Hoshiyali Donolar", price: 100, kind: "pieces" },
    { key: "pieces_neon", title: "Turnir Hoshiyali Donolar", price: 100, kind: "pieces" },
    { key: "effect_trail", title: "Yorqin Yurish Izi", price: 100, kind: "effect" },
    { key: "stickers_pack", title: "VIP Shaxmat Stikerlari", price: 100, kind: "stickers" },
    { key: "tourney_pass", title: "Haftalik Jang Chiptasi", price: 100, kind: "pass" },
  ];

  const COIN_PACKAGES = [
    { code: "coins_100", coins: 100, uzs: "999 so‘m" },
    { code: "coins_200", coins: 200, uzs: "1 500 so‘m" },
    { code: "coins_300", coins: 300, uzs: "3 000 so‘m" },
    { code: "coins_700", coins: 700, uzs: "4 000 so‘m" },
    { code: "coins_500", coins: 500, uzs: "5 000 so‘m" },
  ];

  const PREMIUM_PLANS = [
    { code: "prem_30", title: "30 kunlik VIP", days: 30, bonusCoins: 500, uzs: "9 900 so‘m" },
  ];

  const PAYMENT_METHODS = [
    { id: "Uzum Visa", label: "Uzum Visa", url: "https://uzum.uz" },
    { id: "Payme", label: "Payme", url: "https://payme.uz" },
    { id: "Paynet", label: "Paynet", url: "https://paynet.uz" },
  ];

  const TIME_OPTIONS = [1, 3, 5, 10];

  const BOT_LEVELS = [
    { level: 1, title: "1-Bot: boshlang‘ich", elo: 1200 },
    { level: 2, title: "2-Bot: hujumchi", elo: 1350 },
    { level: 3, title: "3-Bot: himoyachi", elo: 1500 },
    { level: 4, title: "4-Bot: taktik", elo: 1650 },
    { level: 5, title: "5-Bot: pozitsion", elo: 1800 },
    { level: 6, title: "6-Bot: gambit ustasi", elo: 1950 },
    { level: 7, title: "7-Bot: endshpilchi", elo: 2100 },
    { level: 8, title: "8-Bot: xalqaro", elo: 2250 },
    { level: 9, title: "9-Bot: grossmeyster", elo: 2400 },
    { level: 10, title: "10-Bot: Arena Chempioni", elo: 2600 },
  ];

  const STICKERS = ["👑", "♟", "🔥", "⚡", "🤝", "😎"];

  const DEFAULT_BOARD_THEME = { light: "#f3ead8", dark: "#b58863" };
  const CUSTOM_BOARD_THEMES = {
    board_wood: { light: "#f3ead8", dark: "#b58863" },
    board_emerald: { light: "#f0f7f2", dark: "#0d9466" },
    board_royal: { light: "#e2e8f0", dark: "#334155" },
  };

  function isWhitePiece(p) {
    return Boolean(p) && p === p.toUpperCase();
  }

  function pieceSvg(code, customPieceStyle, allowCustomStyle) {
    const isWhite = isWhitePiece(code);
    const t = code.toLowerCase();
    let fill = isWhite ? "#ffffff" : "#111827";
    let stroke = "#111827";

    if (allowCustomStyle) {
      if (customPieceStyle === "pieces_gold") {
        fill = isWhite ? "#fffbeb" : "#1e293b";
        stroke = isWhite ? "#b45309" : "#f59e0b";
      } else if (customPieceStyle === "pieces_neon") {
        fill = isWhite ? "#ecfeff" : "#0f172a";
        stroke = isWhite ? "#0284c7" : "#38bdf8";
      }
    }

    const shapes = {
      p: `<circle cx="32" cy="21" r="8"/><path d="M22 49c2-8 6-13 10-13s8 5 10 13z"/><rect x="17" y="49" width="30" height="5" rx="2"/>`,
      r: `<path d="M19 16h6v5h5v-5h4v5h5v-5h6v9l-4 4v18H23V29l-4-4z"/><rect x="17" y="49" width="30" height="5" rx="2"/>`,
      n: `<path d="M22 49c1-11 5-17 12-22l-5-3 7-8c8 2 14 9 14 19 0 5-2 9-4 14H22z"/><circle cx="37" cy="21" r="2" fill="${stroke}"/><rect x="17" y="49" width="30" height="5" rx="2"/>`,
      b: `<path d="M32 12c5 5 9 11 9 18 0 6-3 11-7 15h-4c-4-4-7-9-7-15 0-7 4-13 9-18z"/><circle cx="32" cy="11" r="2.5"/><rect x="17" y="49" width="30" height="5" rx="2"/>`,
      q: `<path d="M16 20l8 11 8-15 8 15 8-11-4 27H20l-4-27z"/><circle cx="16" cy="18" r="2.5"/><circle cx="32" cy="14" r="2.5"/><circle cx="48" cy="18" r="2.5"/><rect x="17" y="49" width="30" height="5" rx="2"/>`,
      k: `<path d="M32 11v8M28 15h8M22 47l-3-16c0-5 5-9 13-9s13 4 13 9l-3 16H22z"/><rect x="17" y="49" width="30" height="5" rx="2"/>`,
    };

    return `<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${shapes[t] || ""}</g></svg>`;
  }

  function initialBoard() {
    return [
      ["r", "n", "b", "q", "k", "b", "n", "r"],
      ["p", "p", "p", "p", "p", "p", "p", "p"],
      ["", "", "", "", "", "", "", ""],
      ["", "", "", "", "", "", "", ""],
      ["", "", "", "", "", "", "", ""],
      ["", "", "", "", "", "", "", ""],
      ["P", "P", "P", "P", "P", "P", "P", "P"],
      ["R", "N", "B", "Q", "K", "B", "N", "R"],
    ];
  }

  function cloneBoard(b) {
    return b.map((row) => row.slice());
  }

  function isPathClear(board, r1, c1, r2, c2) {
    const dr = Math.sign(r2 - r1);
    const dc = Math.sign(c2 - c1);
    let r = r1 + dr;
    let c = c1 + dc;
    while (r !== r2 || c !== c2) {
      if (board[r][c]) return false;
      r += dr;
      c += dc;
    }
    return true;
  }

  function isPseudoLegalMove(board, r1, c1, r2, c2) {
    if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7 || r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) return false;
    if (r1 === r2 && c1 === c2) return false;
    const piece = board[r1][c1];
    if (!piece) return false;
    const target = board[r2][c2];
    const wMove = isWhitePiece(piece);
    if (target && isWhitePiece(target) === wMove) return false;

    const dr = r2 - r1;
    const dc = c2 - c1;
    const adr = Math.abs(dr);
    const adc = Math.abs(dc);
    const t = piece.toLowerCase();

    if (t === "p") {
      const dir = wMove ? -1 : 1;
      const startRow = wMove ? 6 : 1;
      if (dc === 0 && !target) {
        if (dr === dir) return true;
        if (r1 === startRow && dr === 2 * dir && !board[r1 + dir][c1]) return true;
      }
      if (adc === 1 && dr === dir && target && isWhitePiece(target) !== wMove) {
        return true;
      }
      return false;
    }

    if (t === "n") {
      return (adr === 2 && adc === 1) || (adr === 1 && adc === 2);
    }

    if (t === "b") {
      return adr === adc && adr > 0 && isPathClear(board, r1, c1, r2, c2);
    }

    if (t === "r") {
      return (dr === 0 || dc === 0) && adr + adc > 0 && isPathClear(board, r1, c1, r2, c2);
    }

    if (t === "q") {
      return (adr === adc || dr === 0 || dc === 0) && adr + adc > 0 && isPathClear(board, r1, c1, r2, c2);
    }

    if (t === "k") {
      return adr <= 1 && adc <= 1 && adr + adc > 0;
    }

    return false;
  }

  function findKingPos(board, colorSide) {
    const targetKing = colorSide === "w" ? "K" : "k";
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c] === targetKing) return { r, c };
      }
    }
    return null;
  }

  function isSquareAttacked(board, tr, tc, byColorSide) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const pSide = isWhitePiece(p) ? "w" : "b";
        if (pSide !== byColorSide) continue;
        if (isPseudoLegalMove(board, r, c, tr, tc)) return true;
      }
    }
    return false;
  }

  function isKingInCheck(board, colorSide) {
    const kPos = findKingPos(board, colorSide);
    if (!kPos) return false;
    const oppSide = colorSide === "w" ? "b" : "w";
    return isSquareAttacked(board, kPos.r, kPos.c, oppSide);
  }

  function isLegalMove(board, r1, c1, r2, c2, colorSide) {
    const piece = board[r1][c1];
    if (!piece) return false;
    const pSide = isWhitePiece(piece) ? "w" : "b";
    if (pSide !== colorSide) return false;
    if (!isPseudoLegalMove(board, r1, c1, r2, c2)) return false;

    const nextBoard = cloneBoard(board);
    const moved = nextBoard[r1][c1];
    nextBoard[r2][c2] = moved;
    nextBoard[r1][c1] = "";
    if (moved === "P" && r2 === 0) nextBoard[r2][c2] = "Q";
    if (moved === "p" && r2 === 7) nextBoard[r2][c2] = "q";

    return !isKingInCheck(nextBoard, colorSide);
  }

  function getAllLegalMoves(board, colorSide) {
    const list = [];
    for (let r1 = 0; r1 < 8; r1++) {
      for (let c1 = 0; c1 < 8; c1++) {
        const p = board[r1][c1];
        if (!p) continue;
        const pSide = isWhitePiece(p) ? "w" : "b";
        if (pSide !== colorSide) continue;
        for (let r2 = 0; r2 < 8; r2++) {
          for (let c2 = 0; c2 < 8; c2++) {
            if (isLegalMove(board, r1, c1, r2, c2, colorSide)) {
              list.push({ fromR: r1, fromC: c1, toR: r2, toC: c2, capture: Boolean(board[r2][c2]) });
            }
          }
        }
      }
    }
    return list;
  }

  function formatClock(sec) {
    const s = Math.max(0, Number(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  const state = {
    tab: "game",
    me: {
      user_id: myUserId,
      name: defaultName,
      full_name: defaultName,
      custom_name: "",
      avatar_url: "",
      region: "",
      elo: 1500,
      rank_title: "III razryad",
      online_wins: 0,
      online_losses: 0,
      online_draws: 0,
      coins: 0,
      is_premium: false,
      hide_losses: false,
      unlocked_bot_level: 1,
      has_crown: false,
      crown_count: 0,
      wins_to_crown: 30,
      owned_items: ["board_wood"],
      active_board: "board_wood",
      active_pieces: "pieces_classic",
      active_effect: "none",
      status: "online",
      is_admin: myUserId === 9270821723,
    },
    payCard: PAY_CARD,
    paymentModal: null,
    onlinePlayers: [],
    incomingChallenges: [],
    handledChallengeIds: new Set(),
    dismissedMatchIds: new Set(),
    top30: [],
    quickMatchSearching: false,
    botLevel: 1,
    minutes: 5,
    whiteTimeSec: 300,
    blackTimeSec: 300,
    board: initialBoard(),
    turn: "w",
    selected: null,
    lastMove: null,
    mode: "bot",
    onlineMatch: null,
    myOnlineColor: "w",
    statusText: "Yurish uchun oq donani tanlang",
    gameFinished: false,
    chatMessages: [],
  };

  let matchPollTimer = null;
  let presenceTimer = null;
  let clockTimer = null;

  function canUseCustomVisuals() {
    const me = state.me;
    return (
      Boolean(me.is_premium) &&
      (me.active_board !== "board_wood" || me.active_pieces !== "pieces_classic")
    );
  }

  function getActiveBoardColors() {
    if (!state.me.is_premium || !state.me.active_board || state.me.active_board === "board_wood") {
      return DEFAULT_BOARD_THEME;
    }
    return CUSTOM_BOARD_THEMES[state.me.active_board] || DEFAULT_BOARD_THEME;
  }

  function setTimeControl(mins) {
    const m = TIME_OPTIONS.includes(Number(mins)) ? Number(mins) : 5;
    state.minutes = m;
    state.whiteTimeSec = m * 60;
    state.blackTimeSec = m * 60;
  }

  function startClockTicker() {
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = setInterval(() => {
      if (state.gameFinished) return;
      if (state.turn === "w") {
        state.whiteTimeSec = Math.max(0, state.whiteTimeSec - 1);
        if (state.whiteTimeSec === 0) {
          const isOn = state.mode === "online" && Boolean(state.onlineMatch);
          if (!isOn) {
            finishCurrentGame("loss", 1500, false, null);
          } else if (state.myOnlineColor === "w") {
            finishCurrentGame("loss", state.onlineMatch.black_elo || 1500, true, null);
          } else {
            finishCurrentGame("win", state.onlineMatch.white_elo || 1500, true, null);
          }
          return;
        }
      } else {
        state.blackTimeSec = Math.max(0, state.blackTimeSec - 1);
        if (state.blackTimeSec === 0) {
          const isOn = state.mode === "online" && Boolean(state.onlineMatch);
          if (!isOn) {
            finishCurrentGame("win", 1500, false, state.botLevel);
          } else if (state.myOnlineColor === "b") {
            finishCurrentGame("loss", state.onlineMatch.white_elo || 1500, true, null);
          } else {
            finishCurrentGame("win", state.onlineMatch.black_elo || 1500, true, null);
          }
          return;
        }
      }
      if (state.tab === "game") {
        const wEl = document.getElementById("clockWhiteVal");
        const bEl = document.getElementById("clockBlackVal");
        if (wEl) wEl.textContent = formatClock(state.whiteTimeSec);
        if (bEl) bEl.textContent = formatClock(state.blackTimeSec);
      }
    }, 1000);
  }

  function renderAppShell() {
    const root = document.getElementById("appRoot");
    if (!root) return;
    root.innerHTML = `
      <section class="screen active" id="screen-game"></section>
      <section class="screen" id="screen-menu"></section>
      <section class="screen" id="screen-bot"></section>
      <section class="screen" id="screen-rating"></section>
      <section class="screen" id="screen-profile"></section>
      <div id="paymentModalRoot"></div>

      <nav class="bottom-nav">
        <button class="nav-btn active" data-nav="game"><span>♟</span><span>O‘yin</span></button>
        <button class="nav-btn" data-nav="menu"><span>☰</span><span>Menyu</span></button>
        <button class="nav-btn" data-nav="bot"><span>🤖</span><span>Botlar</span></button>
        <button class="nav-btn" data-nav="rating"><span>🏆</span><span>Reyting</span></button>
        <button class="nav-btn" data-nav="profile"><span>👤</span><span>Profil</span></button>
      </nav>
    `;

    root.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchTab(btn.dataset.nav || "game");
      });
    });
  }

  function switchTab(tabName) {
    state.tab = tabName;
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.nav === tabName);
    });
    const activeSec = document.getElementById(`screen-${tabName}`);
    if (activeSec) activeSec.classList.add("active");

    if (tabName === "rating") loadLeaderboard();
    renderAll();
  }

  async function apiPost(path, body) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || "Server xatosi");
    }
    return data;
  }

  function resetLocalBoardForNewGame(statusMsg) {
    state.board = initialBoard();
    state.turn = "w";
    state.selected = null;
    state.lastMove = null;
    state.gameFinished = false;
    state.chatMessages = [];
    state.whiteTimeSec = state.minutes * 60;
    state.blackTimeSec = state.minutes * 60;
    if (statusMsg) state.statusText = statusMsg;
  }

  function startBotGame(level) {
    if (state.onlineMatch && state.onlineMatch.id) {
      state.dismissedMatchIds.add(String(state.onlineMatch.id));
    }
    stopMatchPolling();
    state.mode = "bot";
    state.onlineMatch = null;
    state.myOnlineColor = "w";
    state.botLevel = Number(level || state.botLevel || 1);
    resetLocalBoardForNewGame(`Bot #${state.botLevel} bilan o‘yin (${state.minutes} min) — Oqlar yuradi`);
    switchTab("game");
    renderAll();
  }

  function applyMoveOnBoard(r1, c1, r2, c2) {
    const piece = state.board[r1][c1];
    if (!piece) return false;
    state.board[r2][c2] = piece;
    state.board[r1][c1] = "";
    if (state.board[r2][c2] === "P" && r2 === 0) state.board[r2][c2] = "Q";
    if (state.board[r2][c2] === "p" && r2 === 7) state.board[r2][c2] = "q";
    state.lastMove = { fromR: r1, fromC: c1, toR: r2, toC: c2 };
    state.selected = null;
    state.turn = state.turn === "w" ? "b" : "w";
    return true;
  }

  function findBotMove() {
    const legalMoves = getAllLegalMoves(state.board, "b");
    if (!legalMoves.length) return null;

    const pieceVals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
    const captures = legalMoves.filter((m) => m.capture);

    if (state.botLevel === 1) {
      return legalMoves[Math.floor(Math.random() * legalMoves.length)];
    }

    if (captures.length) {
      captures.sort((a, b) => {
        const va = pieceVals[(state.board[a.toR][a.toC] || "p").toLowerCase()] || 1;
        const vb = pieceVals[(state.board[b.toR][b.toC] || "p").toLowerCase()] || 1;
        return vb - va;
      });
      if (state.botLevel >= 4 || Math.random() < 0.75) {
        return captures[0];
      }
    }

    return legalMoves[Math.floor(Math.random() * legalMoves.length)];
  }

  async function finishCurrentGame(outcome, oppElo, isOnlineMatch, botLevelPlayed) {
    if (state.gameFinished) return;
    state.gameFinished = true;
    const finishedMatchId = state.onlineMatch && state.onlineMatch.id ? String(state.onlineMatch.id) : null;
    if (finishedMatchId) {
      state.dismissedMatchIds.add(finishedMatchId);
    }
    stopMatchPolling();

    const labels = {
      win: "G‘alaba! Natija saqlandi",
      loss: "Mag‘lubiyat! Natija saqlandi",
      draw: "Durang! Natija saqlandi",
    };
    state.statusText = labels[outcome] || "Partiya yakunlandi";
    state.mode = "bot";
    state.onlineMatch = null;
    state.chatMessages = [];

    try {
      const data = await apiPost("/api/result", {
        user_id: myUserId,
        match_id: finishedMatchId,
        outcome,
        opp_elo: oppElo || 1500,
        is_online_match: Boolean(isOnlineMatch),
        bot_level_played: botLevelPlayed || null,
      });
      if (data.me) {
        state.me = { ...state.me, ...data.me };
      }
    } catch (err) {
      console.error(err);
    }
    renderAll();
  }

  async function handleSquareClick(r, c) {
    if (state.gameFinished) return;

    const activeSide = state.mode === "online" ? state.myOnlineColor : "w";
    if (state.mode === "online") {
      if (!state.onlineMatch || state.onlineMatch.status !== "active") return;
      if (state.turn !== activeSide) {
        state.statusText = "Raqibning yurishini kuting...";
        renderGameScreen();
        return;
      }
    } else if (state.turn !== "w") {
      return;
    }

    const clickedPiece = state.board[r][c];
    const isOwnPiece =
      clickedPiece &&
      (activeSide === "w" ? isWhitePiece(clickedPiece) : !isWhitePiece(clickedPiece));

    if (state.selected) {
      const { r: r1, c: c1 } = state.selected;
      if (r1 === r && c1 === c) {
        state.selected = null;
        renderGameScreen();
        return;
      }
      if (isOwnPiece) {
        state.selected = { r, c };
        renderGameScreen();
        return;
      }

      if (!isLegalMove(state.board, r1, c1, r, c, activeSide)) {
        state.statusText = "Qoidaga mos yurish emas! Boshqa katakni tanlang.";
        renderGameScreen();
        return;
      }

      const moved = applyMoveOnBoard(r1, c1, r, c);
      if (!moved) return;

      if (state.mode === "online" && state.onlineMatch) {
        state.statusText = "Yurish yuborildi — raqib kutilmoqda";
        renderGameScreen();
        try {
          await apiPost("/api/match/move", {
            match_id: state.onlineMatch.id,
            user_id: myUserId,
            fromR: r1,
            fromC: c1,
            toR: r,
            toC: c,
            label: `${r1},${c1}->${r},${c}`,
          });
        } catch (err) {
          console.error(err);
        }
      } else {
        const oppLegal = getAllLegalMoves(state.board, "b");
        if (!oppLegal.length) {
          const botElo = (BOT_LEVELS.find((b) => b.level === state.botLevel) || { elo: 1500 }).elo;
          finishCurrentGame(isKingInCheck(state.board, "b") ? "win" : "draw", botElo, false, state.botLevel);
          return;
        }
        state.statusText = `Bot #${state.botLevel} o‘ylamoqda...`;
        renderGameScreen();
        setTimeout(() => {
          if (state.gameFinished || state.mode !== "bot") return;
          const bm = findBotMove();
          if (bm) {
            applyMoveOnBoard(bm.fromR, bm.fromC, bm.toR, bm.toC);
            const myLegal = getAllLegalMoves(state.board, "w");
            if (!myLegal.length) {
              const botElo = (BOT_LEVELS.find((b) => b.level === state.botLevel) || { elo: 1500 }).elo;
              finishCurrentGame(isKingInCheck(state.board, "w") ? "loss" : "draw", botElo, false, null);
              return;
            }
            state.statusText = isKingInCheck(state.board, "w")
              ? "Shoh! Shohni himoya qiling"
              : "Sizning navbatingiz (Oqlar)";
          } else {
            const botElo = (BOT_LEVELS.find((b) => b.level === state.botLevel) || { elo: 1500 }).elo;
            finishCurrentGame("win", botElo, false, state.botLevel);
          }
          renderGameScreen();
        }, 320);
      }
      return;
    }

    if (isOwnPiece) {
      state.selected = { r, c };
      renderGameScreen();
    }
  }

  function stopMatchPolling() {
    if (matchPollTimer) {
      clearInterval(matchPollTimer);
      matchPollTimer = null;
    }
  }

  function attachMatch(match) {
    if (!match || !match.id) return;
    if (state.dismissedMatchIds.has(String(match.id))) return;
    if (match.status && match.status !== "active") return;

    const isNewMatch = !state.onlineMatch || String(state.onlineMatch.id) !== String(match.id);
    state.mode = "online";
    state.onlineMatch = match;
    state.myOnlineColor = Number(match.white_id) === Number(myUserId) ? "w" : "b";
    if (match.minutes && TIME_OPTIONS.includes(Number(match.minutes))) {
      setTimeControl(Number(match.minutes));
    }

    if (isNewMatch) {
      resetLocalBoardForNewGame(
        state.myOnlineColor === "w"
          ? `Onlayn partiya (${state.minutes} min) — Siz Oqlarsiz`
          : `Onlayn partiya (${state.minutes} min) — Siz Qoralarsiz`
      );
      state.chatMessages = [];
    }

    const moves = Array.isArray(match.moves) ? match.moves : [];
    state.board = initialBoard();
    state.turn = "w";
    state.lastMove = null;
    for (const mv of moves) {
      applyMoveOnBoard(Number(mv.fromR), Number(mv.fromC), Number(mv.toR), Number(mv.toC));
    }

    state.chatMessages = Array.isArray(match.chat) ? match.chat : [];
    startMatchPolling(match.id);
    switchTab("game");
    renderAll();
  }

  function startMatchPolling(matchId) {
    stopMatchPolling();
    matchPollTimer = setInterval(async () => {
      if (state.dismissedMatchIds.has(String(matchId))) {
        stopMatchPolling();
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/api/match/${encodeURIComponent(matchId)}`);
        if (!res.ok) return;
        const data = await res.json();
        const m = data.match;
        if (!m || m.status !== "active") {
          state.dismissedMatchIds.add(String(matchId));
          stopMatchPolling();
          state.onlineMatch = null;
          state.mode = "bot";
          state.chatMessages = [];
          renderAll();
          return;
        }
        state.onlineMatch = m;
        const moves = Array.isArray(m.moves) ? m.moves : [];
        state.board = initialBoard();
        state.turn = "w";
        state.lastMove = null;
        for (const mv of moves) {
          applyMoveOnBoard(Number(mv.fromR), Number(mv.fromC), Number(mv.toR), Number(mv.toC));
        }
        state.chatMessages = Array.isArray(m.chat) ? m.chat : [];
        if (state.tab === "game") {
          renderGameScreen();
        }
      } catch (err) {
        console.error(err);
      }
    }, 1800);
  }

  async function syncPresence() {
    try {
      const data = await apiPost("/api/presence", {
        user_id: myUserId,
        name: defaultName,
        region: state.me.region || "",
      });
      if (data.me) {
        state.me = { ...state.me, ...data.me };
      }
      if (data.pay_card) {
        state.payCard = data.pay_card;
      }
      state.onlinePlayers = Array.isArray(data.online_players) ? data.online_players : [];
      const incoming = Array.isArray(data.incoming_challenges) ? data.incoming_challenges : [];
      state.incomingChallenges = incoming.filter((c) => !state.handledChallengeIds.has(String(c.id)));

      if (data.active_match && data.active_match.status === "active") {
        const mid = String(data.active_match.id);
        if (!state.dismissedMatchIds.has(mid) && (!state.onlineMatch || String(state.onlineMatch.id) !== mid)) {
          attachMatch(data.active_match);
          return;
        }
      }
      renderAll();
    } catch (err) {
      console.error(err);
    }
  }

  async function loadLeaderboard() {
    try {
      const res = await fetch(`${API_BASE}/api/leaderboard`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.top30)) {
        state.top30 = data.top30;
        if (state.tab === "rating") renderRatingScreen();
      }
    } catch (err) {
      console.error(err);
    }
  }

  function openPaymentModal(kind, code, title, uzsPrice, bonusText) {
    state.paymentModal = {
      kind,
      code,
      title,
      uzsPrice,
      bonusText,
      method: "Uzum Visa",
      card: state.payCard || PAY_CARD,
      receiptFile: null,
      submitting: false,
      statusMessage: "",
      isError: false,
    };
    renderPaymentModal();
  }

  function closePaymentModal() {
    state.paymentModal = null;
    renderPaymentModal();
  }

  function renderPaymentModal() {
    const container = document.getElementById("paymentModalRoot");
    if (!container) return;
    const pm = state.paymentModal;
    if (!pm) {
      container.innerHTML = "";
      return;
    }

    const activeMethodObj = PAYMENT_METHODS.find((m) => m.id === pm.method) || PAYMENT_METHODS[0];

    container.innerHTML = `
      <div style="position:fixed;inset:0;background:rgba(15,23,42,0.6);display:flex;align-items:center;justify-content:center;padding:12px;z-index:120;overflow-y:auto;">
        <div class="card" style="width:100%;max-width:430px;margin:auto;">
          <div class="section-header">
            <div class="section-title">💳 To‘lov va Chek yuklash</div>
            <button class="btn" id="pmCloseBtn">✕</button>
          </div>

          <div class="card-sub" style="margin-top:8px;">
            Paket: <b>${pm.title}</b> (${pm.bonusText})<br/>
            To‘lov summasi: <b style="color:#0f172a;font-size:14px;">${pm.uzsPrice}</b>
          </div>

          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
            ${PAYMENT_METHODS.map(
              (m) => `
                <button class="btn ${pm.method === m.id ? "primary" : ""}" data-pay-method="${m.id}">${m.label}</button>
              `
            ).join("")}
            <a class="btn" href="${activeMethodObj.url}" target="_blank" rel="noopener noreferrer">↗ ${activeMethodObj.label} ochish</a>
          </div>

          <div style="margin-top:10px;padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;">
            <div style="font-size:11px;color:#64748b;font-weight:700;">UZUM VISA KARTA RAQAMI</div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;">
              <code style="font-size:15px;font-weight:900;color:#0f172a;">${pm.card}</code>
              <button class="btn" id="pmCopyCardBtn">Nusxalash</button>
            </div>
          </div>

          <div style="margin-top:10px;">
            <label class="card-title" style="display:block;">To‘lov cheki rasmini yuklang *</label>
            <input type="file" accept="image/*" class="field-input" id="pmReceiptFile" />
            <div class="card-sub">${pm.receiptFile ? `Tanlangan rasm: <b>${pm.receiptFile.name}</b>` : "Chek rasmi tanlanishi shart (admin rasmini ko‘rib tasdiqlaydi)."}</div>
          </div>

          ${
            pm.statusMessage
              ? `<div class="card-sub" style="color:${pm.isError ? "#dc2626" : "#059669"};font-weight:700;margin-top:8px;">${pm.statusMessage}</div>`
              : ""
          }

          <div style="display:flex;gap:8px;margin-top:12px;">
            <button class="btn primary" style="flex:1;" id="pmSubmitBtn" ${pm.submitting ? "disabled" : ""}>
              ${pm.submitting ? "Yuborilmoqda..." : "Chek bilan so‘rov yuborish"}
            </button>
            <button class="btn" id="pmCancelBtn">Yopish</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById("pmCloseBtn")?.addEventListener("click", closePaymentModal);
    document.getElementById("pmCancelBtn")?.addEventListener("click", closePaymentModal);

    container.querySelectorAll("[data-pay-method]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pm.method = btn.dataset.payMethod;
        renderPaymentModal();
      });
    });

    document.getElementById("pmCopyCardBtn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(pm.card);
        pm.isError = false;
        pm.statusMessage = "Karta raqami nusxalandi!";
        renderPaymentModal();
      } catch (_) {}
    });

    document.getElementById("pmReceiptFile")?.addEventListener("change", (ev) => {
      const f = ev.target && ev.target.files && ev.target.files[0] ? ev.target.files[0] : null;
      pm.receiptFile = f;
      pm.statusMessage = "";
      renderPaymentModal();
    });

    document.getElementById("pmSubmitBtn")?.addEventListener("click", async () => {
      if (pm.submitting) return;
      if (!pm.receiptFile) {
        pm.isError = true;
        pm.statusMessage = "Avval to‘lov cheki rasmini tanlang!";
        renderPaymentModal();
        return;
      }

      pm.submitting = true;
      pm.isError = false;
      pm.statusMessage = "";
      renderPaymentModal();

      try {
        const fd = new FormData();
        fd.append("user_id", String(myUserId));
        fd.append("user_name", String(state.me.name || defaultName));
        fd.append("kind", pm.kind);
        fd.append("code", pm.code);
        fd.append("method", pm.method);
        fd.append("receipt", pm.receiptFile, pm.receiptFile.name || "receipt.jpg");

        const res = await fetch(`${API_BASE}/api/payment/upload-receipt`, {
          method: "POST",
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "Chek yuborishda xatolik");
        }
        pm.submitting = false;
        pm.isError = false;
        pm.statusMessage = data.message || "Chek rasmi yuborildi! Admin tasdiqlagach balans yangilanadi.";
        renderPaymentModal();
      } catch (err) {
        pm.submitting = false;
        pm.isError = true;
        pm.statusMessage = err.message || "Xatolik yuz berdi";
        renderPaymentModal();
      }
    });
  }

  function renderGameScreen() {
    const sec = document.getElementById("screen-game");
    if (!sec) return;
    const me = state.me;
    const theme = getActiveBoardColors();
    const allowCustom = canUseCustomVisuals();
    const pieceStyle = me.active_pieces || "pieces_classic";

    let boardSquaresHtml = "";
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        const sqBg = isLight ? theme.light : theme.dark;
        const isSel = state.selected && state.selected.r === r && state.selected.c === c;
        const isLast =
          state.lastMove &&
          ((state.lastMove.fromR === r && state.lastMove.fromC === c) ||
            (state.lastMove.toR === r && state.lastMove.toC === c));
        const piece = state.board[r][c];
        const classes = ["sq", isLight ? "light" : "dark"];
        if (isSel) classes.push("selected");
        if (isLast) classes.push("last-move");

        boardSquaresHtml += `
          <div class="${classes.join(" ")}" style="background:${sqBg};" data-r="${r}" data-c="${c}">
            ${piece ? `<div class="chess-piece">${pieceSvg(piece, pieceStyle, allowCustom)}</div>` : ""}
          </div>
        `;
      }
    }

    const oppLabel =
      state.mode === "online" && state.onlineMatch
        ? `${state.myOnlineColor === "w" ? state.onlineMatch.black_name : state.onlineMatch.white_name} • Onlayn partiya`
        : `Bot #${state.botLevel} • Haqiqiy shaxmat`;

    const challengesHtml = state.incomingChallenges.length
      ? `
        <div class="card">
          <div class="section-title">📩 Kiruvchi takliflar (bir martalik)</div>
          ${state.incomingChallenges
            .map(
              (ch) => `
              <div class="player-row">
                <div>
                  <div class="card-title">${ch.from_name}${ch.from_has_crown ? '<span class="crown-badge">👑</span>' : ""}</div>
                  <div class="card-sub">${ch.from_elo} ELO • ${ch.minutes} daqiqa</div>
                </div>
                <div style="display:flex;gap:6px;">
                  <button class="btn primary" data-ch-accept="${ch.id}">Qabul</button>
                  <button class="btn danger" data-ch-decline="${ch.id}">Rad</button>
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `
      : "";

    const onlineListHtml = state.onlinePlayers.length
      ? state.onlinePlayers
          .map(
            (p) => `
            <div class="player-row">
              <div>
                <div class="card-title">${p.name}${p.has_crown ? '<span class="crown-badge">👑</span>' : ""} ${p.is_premium ? '<span class="vip-pill">PREMIUM</span>' : ""}</div>
                <div class="card-sub">${p.elo} ELO • ${p.rank_title || "Yangi"}</div>
              </div>
              <button class="btn primary" data-challenge-user="${p.user_id}">Taklif</button>
            </div>
          `
          )
          .join("")
      : `<div class="card-sub">Hozircha boshqa onlayn o‘yinchilar ko‘rinmadi.</div>`;

    const chatListHtml = state.chatMessages.length
      ? state.chatMessages
          .map(
            (m) => `
            <div class="player-row" style="padding:6px 0;">
              <div>
                <span class="card-title">${m.sender_name}${m.has_crown ? '<span class="crown-badge">👑</span>' : ""}:</span>
                <span class="card-sub" style="margin-left:4px;font-size:${m.kind === "sticker" ? "18px" : "12px"};">${m.text}</span>
              </div>
            </div>
          `
          )
          .join("")
      : `<div class="card-sub">Yangi partiya chati bo‘sh.</div>`;

    sec.innerHTML = `
      <div class="random-game-card">
        <div class="section-header">
          <div>
            <div style="font-size:15px;font-weight:800;">⚡ Tasodifiy o‘yin</div>
            <div style="font-size:12px;opacity:0.92;margin-top:3px;">Vaqt: <b>${state.minutes} daqiqa</b> • Raqib topilsa doska darhol ochiladi!</div>
          </div>
          <span class="badge-pill">${me.elo} ELO</span>
        </div>
        <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
          ${TIME_OPTIONS.map(
            (tMin) => `
              <button class="btn ${state.minutes === tMin ? "primary" : ""}" data-time-min="${tMin}">${tMin} min</button>
            `
          ).join("")}
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;">
          <button class="btn" style="flex:1;" id="quickMatchBtn">${state.quickMatchSearching ? "Raqib qidirilmoqda..." : "⚡ Tasodifiy o‘yin"}</button>
          <button class="btn" id="shareInviteBtn">Do‘stni chaqirish</button>
        </div>
      </div>

      ${challengesHtml}

      <div class="card">
        <div class="section-header">
          <div class="section-title">🟢 Onlayn o‘yinchilar</div>
          <span class="badge-pill">${state.onlinePlayers.length} online</span>
        </div>
        <div style="margin-top:6px;">${onlineListHtml}</div>
      </div>

      <div class="card" style="padding:8px 12px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div class="card-title">⏱ Qora: <code id="clockBlackVal">${formatClock(state.blackTimeSec)}</code></div>
          <div class="card-title">⏱ Oq: <code id="clockWhiteVal">${formatClock(state.whiteTimeSec)}</code></div>
        </div>
      </div>

      <div class="board-wrap">
        <div class="board" id="chessBoard">${boardSquaresHtml}</div>
      </div>

      <div class="card" style="padding:10px 12px;">
        <div class="section-header">
          <div>
            <div class="card-title">${oppLabel}</div>
            <div class="card-sub">${state.statusText}</div>
          </div>
          <button class="btn" id="flipOrResetBtn">Yangi partiya</button>
        </div>
      </div>

      <div class="actions-4">
        <button class="btn primary" id="resWinBtn">Yutdim</button>
        <button class="btn" id="resDrawBtn">Durang</button>
        <button class="btn danger" id="resSurrenderBtn">Taslim</button>
        <button class="btn" id="resNewBotBtn">Yangi</button>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="card-title">💬 Partiya chati & Stikerlar</div>
          <span class="badge-pill">${me.is_premium ? "VIP cheksiz" : "Oddiy: 2 matn"}</span>
        </div>
        <div style="margin-top:8px;">${chatListHtml}</div>
        <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
          ${STICKERS.map((st) => `<button class="btn" data-sticker="${st}">${st}</button>`).join("")}
        </div>
        <div style="display:flex;gap:6px;margin-top:8px;">
          <input class="field-input" style="margin-top:0;flex:1;" id="chatInput" placeholder="Xabar yozing..." />
          <button class="btn primary" id="chatSendBtn">Yuborish</button>
        </div>
      </div>
    `;

    sec.querySelectorAll("[data-time-min]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setTimeControl(Number(btn.dataset.timeMin));
        if (!state.gameFinished && state.mode === "bot") {
          state.statusText = `Vaqt ${state.minutes} daqiqaga o‘rnatildi — Oqlar yuradi`;
        }
        renderGameScreen();
      });
    });

    sec.querySelectorAll(".sq").forEach((sq) => {
      sq.addEventListener("click", () => {
        handleSquareClick(Number(sq.dataset.r), Number(sq.dataset.c));
      });
    });

    document.getElementById("quickMatchBtn")?.addEventListener("click", async () => {
      state.quickMatchSearching = true;
      renderGameScreen();
      try {
        const res = await apiPost("/api/quick-match", { user_id: myUserId, minutes: state.minutes });
        state.quickMatchSearching = false;
        if (res.matched && res.match) {
          attachMatch(res.match);
        } else {
          state.statusText = `Navbatga (${state.minutes} min) qo‘shildingiz — raqib kutilmoqda`;
          renderGameScreen();
        }
      } catch (err) {
        state.quickMatchSearching = false;
        state.statusText = err.message;
        renderGameScreen();
      }
    });

    document.getElementById("shareInviteBtn")?.addEventListener("click", () => {
      const shareUrl = `${API_BASE}/chess.html?invite_from=${myUserId}`;
      if (tg && typeof tg.openTelegramLink === "function") {
        tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent("Shaxmat Arenada o‘ynaymizmi?")}`);
      } else {
        navigator.clipboard?.writeText(shareUrl).catch(() => {});
        state.statusText = "Taklif havolasi nusxalandi!";
        renderGameScreen();
      }
    });

    sec.querySelectorAll("[data-challenge-user]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const toId = Number(btn.dataset.challengeUser);
        try {
          await apiPost("/api/challenge/send", { from_id: myUserId, to_id: toId, minutes: state.minutes });
          state.statusText = `O‘yinchi #${toId} ga (${state.minutes} min) taklif yuborildi!`;
          renderGameScreen();
        } catch (err) {
          state.statusText = err.message;
          renderGameScreen();
        }
      });
    });

    sec.querySelectorAll("[data-ch-accept]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const chId = String(btn.dataset.chAccept);
        state.handledChallengeIds.add(chId);
        state.incomingChallenges = state.incomingChallenges.filter((c) => String(c.id) !== chId);
        try {
          const res = await apiPost("/api/challenge/respond", {
            challenge_id: chId,
            user_id: myUserId,
            action: "accept",
          });
          if (res.match) {
            attachMatch(res.match);
          } else {
            renderGameScreen();
          }
        } catch (err) {
          state.statusText = err.message;
          renderGameScreen();
        }
      });
    });

    sec.querySelectorAll("[data-ch-decline]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const chId = String(btn.dataset.chDecline);
        state.handledChallengeIds.add(chId);
        state.incomingChallenges = state.incomingChallenges.filter((c) => String(c.id) !== chId);
        renderGameScreen();
        try {
          await apiPost("/api/challenge/respond", {
            challenge_id: chId,
            user_id: myUserId,
            action: "decline",
          });
        } catch (err) {
          console.error(err);
        }
      });
    });

    document.getElementById("flipOrResetBtn")?.addEventListener("click", () => startBotGame(state.botLevel));
    document.getElementById("resNewBotBtn")?.addEventListener("click", () => startBotGame(state.botLevel));
    document.getElementById("resWinBtn")?.addEventListener("click", () => {
      const isOn = state.mode === "online" && Boolean(state.onlineMatch);
      const oppElo = isOn
        ? state.myOnlineColor === "w"
          ? state.onlineMatch.black_elo
          : state.onlineMatch.white_elo
        : (BOT_LEVELS.find((b) => b.level === state.botLevel) || { elo: 1500 }).elo;
      finishCurrentGame("win", oppElo, isOn, isOn ? null : state.botLevel);
    });
    document.getElementById("resDrawBtn")?.addEventListener("click", () => {
      const isOn = state.mode === "online" && Boolean(state.onlineMatch);
      finishCurrentGame("draw", 1500, isOn, null);
    });
    document.getElementById("resSurrenderBtn")?.addEventListener("click", () => {
      const isOn = state.mode === "online" && Boolean(state.onlineMatch);
      finishCurrentGame("loss", 1500, isOn, null);
    });

    sec.querySelectorAll("[data-sticker]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sticker = btn.dataset.sticker;
        if (!state.mode || state.mode !== "online" || !state.onlineMatch) {
          state.chatMessages.push({
            user_id: myUserId,
            sender_name: state.me.name,
            has_crown: state.me.has_crown,
            kind: "sticker",
            text: sticker,
          });
          renderGameScreen();
          return;
        }
        try {
          const res = await apiPost("/api/match/chat", {
            match_id: state.onlineMatch.id,
            user_id: myUserId,
            text: sticker,
            kind: "sticker",
          });
          if (Array.isArray(res.chat)) state.chatMessages = res.chat;
          renderGameScreen();
        } catch (err) {
          state.statusText = err.message;
          renderGameScreen();
        }
      });
    });

    document.getElementById("chatSendBtn")?.addEventListener("click", async () => {
      const inp = document.getElementById("chatInput");
      const txt = (inp && inp.value ? inp.value : "").trim();
      if (!txt) return;
      if (inp) inp.value = "";

      if (state.mode !== "online" || !state.onlineMatch) {
        state.chatMessages.push({
          user_id: myUserId,
          sender_name: state.me.name,
          has_crown: state.me.has_crown,
          kind: "text",
          text: txt,
        });
        renderGameScreen();
        return;
      }

      try {
        const res = await apiPost("/api/match/chat", {
          match_id: state.onlineMatch.id,
          user_id: myUserId,
          text: txt,
          kind: "text",
        });
        if (Array.isArray(res.chat)) state.chatMessages = res.chat;
        renderGameScreen();
      } catch (err) {
        state.statusText = err.message;
        renderGameScreen();
      }
    });
  }

  function renderPreviewBoardHtml(lightHex, darkHex, pieceStyle, allowCustom, boardTitle) {
    const sampleRowTop = ["r", "n", "b", "q", "k", "b", "n", "r"];
    const sampleRowBot = ["P", "P", "P", "P", "P", "P", "P", "P"];
    const rows = [
      sampleRowTop,
      ["", "", "", "", "", "", "", ""],
      ["", "", "", "", "", "", "", ""],
      sampleRowBot,
    ];
    let cells = "";
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        const p = rows[r][c];
        cells += `
          <div style="aspect-ratio:1/1;background:${isLight ? lightHex : darkHex};display:flex;align-items:center;justify-content:center;overflow:hidden;">
            ${p ? `<div style="width:86%;height:86%;">${pieceSvg(p, pieceStyle, allowCustom)}</div>` : ""}
          </div>
        `;
      }
    }
    return `
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:8px;background:#f8fafc;">
        <div style="font-size:11px;font-weight:800;margin-bottom:6px;color:#0f172a;">${boardTitle}</div>
        <div style="display:grid;grid-template-columns:repeat(8,minmax(0,1fr));border-radius:6px;overflow:hidden;">
          ${cells}
        </div>
      </div>
    `;
  }

  function renderMenuScreen() {
    const sec = document.getElementById("screen-menu");
    if (!sec) return;
    const me = state.me;
    const owned = new Set(me.owned_items || ["board_wood"]);

    sec.innerHTML = `
      <div class="tourney-hero">
        <div style="font-size:16px;font-weight:900;">👑 VIP PREMIUM NIMA BERADI?</div>
        <div style="font-size:12px;opacity:0.94;margin-top:6px;line-height:1.45;">
          • <b>Erkin ism</b> va profil ostida <b>PREMIUM</b> yorlig‘i<br/>
          • <b>Shaxsiy profil rasmi</b> (oltin ramka bilan)<br/>
          • <b>Mag‘lubiyat sonini yashirish</b> imkoniyati<br/>
          • <b>+500 🪙 bonus tanga</b> va <b>10 bosqichli VIP botlar</b><br/>
          • Chatda <b>cheksiz xabar</b> va <b>VIP stikerlar</b>
        </div>
        <div style="display:grid;grid-template-columns:1fr;gap:8px;margin-top:12px;">
          ${PREMIUM_PLANS.map(
            (pl) => `
              <div style="background:rgba(255,255,255,0.16);border-radius:14px;padding:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div>
                  <div style="font-size:14px;font-weight:800;">${pl.title} (+${pl.bonusCoins} 🪙)</div>
                  <div style="font-size:13px;font-weight:900;margin-top:2px;">Narxi: ${pl.uzs}</div>
                </div>
                <button class="btn gold" data-buy-prem="${pl.code}">Olish</button>
              </div>
            `
          ).join("")}
        </div>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="section-title">♟ Doska va Shaxmat donalari qanday o‘zgaradi?</div>
          <span class="badge-pill">VIP / Do‘kon</span>
        </div>
        <div class="card-sub">
          Oddiy holatda stol va donalar klassik ko‘rinishda bo‘ladi; VIP yoki uslub tanlanganda ko‘rinish shunday o‘zgaradi:
        </div>
        <div style="display:grid;grid-template-columns:1fr;gap:10px;margin-top:10px;">
          ${renderPreviewBoardHtml("#f3ead8", "#b58863", "pieces_classic", false, "Oddiy Stol va Klassik Donolar")}
          ${renderPreviewBoardHtml("#f0f7f2", "#0d9466", "pieces_gold", true, "Zumrad Stol + Oltin Hoshiyali Donolar (VIP)")}
          ${renderPreviewBoardHtml("#e2e8f0", "#334155", "pieces_neon", true, "Tungi Stol + Turnir Hoshiyali Donolar (VIP)")}
        </div>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="section-title">🪙 Tanga paketlari</div>
          <span class="badge-pill">Balans: ${me.coins} 🪙</span>
        </div>
        ${COIN_PACKAGES.map(
          (pkg) => `
            <div class="player-row">
              <div>
                <div class="card-title">${pkg.coins} tanga</div>
                <div class="card-sub">Narxi: ${pkg.uzs}</div>
              </div>
              <button class="btn primary" data-buy-coins="${pkg.code}">Sotib olish</button>
            </div>
          `
        ).join("")}
      </div>

      <div class="card">
        <div class="section-header">
          <div class="section-title">🛍 100 🪙 Uslublar Do‘koni</div>
          <span class="badge-pill">${me.coins} 🪙</span>
        </div>
        ${SHOP_ITEMS.map((it) => {
          const isOwned = owned.has(it.key);
          const isEquipped =
            (it.kind === "board" && me.active_board === it.key) ||
            (it.kind === "pieces" && me.active_pieces === it.key) ||
            (it.kind === "effect" && me.active_effect === it.key);
          return `
            <div class="player-row">
              <div>
                <div class="card-title">${it.title}</div>
                <div class="card-sub">${it.price} 🪙 • ${it.kind}</div>
              </div>
              ${
                isEquipped
                  ? `<span class="badge-pill">Faol</span>`
                  : isOwned
                  ? `<button class="btn" data-equip-kind="${it.kind}" data-equip-key="${it.key}">Tanlash</button>`
                  : `<button class="btn primary" data-shop-buy="${it.key}">100 🪙</button>`
              }
            </div>
          `;
        }).join("")}
      </div>
    `;

    sec.querySelectorAll("[data-buy-prem]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pl = PREMIUM_PLANS.find((x) => x.code === btn.dataset.buyPrem);
        if (pl) openPaymentModal("prem", pl.code, pl.title, pl.uzs, `+${pl.bonusCoins} 🪙 bonus`);
      });
    });

    sec.querySelectorAll("[data-buy-coins]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pkg = COIN_PACKAGES.find((x) => x.code === btn.dataset.buyCoins);
        if (pkg) openPaymentModal("coins", pkg.code, `${pkg.coins} tanga`, pkg.uzs, `${pkg.coins} 🪙`);
      });
    });

    sec.querySelectorAll("[data-shop-buy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/shop/buy", { user_id: myUserId, item_key: btn.dataset.shopBuy });
          if (res.me) state.me = { ...state.me, ...res.me };
          renderAll();
        } catch (err) {
          alert(err.message);
        }
      });
    });

    sec.querySelectorAll("[data-equip-key]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/shop/equip", {
            user_id: myUserId,
            kind: btn.dataset.equipKind,
            item_key: btn.dataset.equipKey,
          });
          if (res.me) state.me = { ...state.me, ...res.me };
          renderAll();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  function renderBotScreen() {
    const sec = document.getElementById("screen-bot");
    if (!sec) return;
    const me = state.me;
    const unlocked = me.is_premium ? 10 : Math.max(1, Number(me.unlocked_bot_level || 1));

    sec.innerHTML = `
      <div class="card">
        <div class="section-header">
          <div class="section-title">🤖 10 Bosqichli Shaxmat Botlar</div>
          <span class="badge-pill">${me.is_premium ? "VIP: 1–10 ochiq" : `Ochiq: ${unlocked}-bot`}</span>
        </div>
        <div class="card-sub">Botni tanlang va darhol o‘ynashni boshlang:</div>
        <div class="bot-grid">
          ${BOT_LEVELS.map((b) => {
            const isLocked = !me.is_premium && b.level > unlocked;
            const isSel = state.botLevel === b.level;
            return `
              <button class="bot-card-btn ${isSel ? "selected" : ""} ${isLocked ? "locked" : ""}" data-bot-lvl="${b.level}">
                <div class="card-title">${b.title} ${isLocked ? "🔒" : ""}</div>
                <div class="card-sub">${b.elo} ELO</div>
              </button>
            `;
          }).join("")}
        </div>
        <button class="btn primary" style="width:100%;margin-top:12px;" id="startSelectedBotBtn">
          Bot #${state.botLevel} bilan o‘yinni boshlash
        </button>
      </div>
    `;

    sec.querySelectorAll("[data-bot-lvl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lvl = Number(btn.dataset.botLvl);
        if (!state.me.is_premium && lvl > unlocked) {
          alert("Ushbu bot VIP obuna yoki oldingi botni yutish orqali ochiladi.");
          return;
        }
        state.botLevel = lvl;
        renderBotScreen();
      });
    });

    document.getElementById("startSelectedBotBtn")?.addEventListener("click", () => {
      startBotGame(state.botLevel);
    });
  }

  function renderRatingScreen() {
    const sec = document.getElementById("screen-rating");
    if (!sec) return;
    const list = state.top30.length ? state.top30 : [state.me];

    sec.innerHTML = `
      <div class="top30-banner">
        <div style="font-size:16px;font-weight:900;">🏆 Yagona Reyting TOP-30</div>
        <div style="font-size:12px;opacity:0.95;margin-top:4px;">Boshlang‘ich reyting: 1500 ELO • 30 onlayn g‘alaba = 👑 Toj</div>
      </div>
      <div class="card">
        ${list
          .map(
            (u, idx) => `
            <div class="player-row">
              <div style="display:flex;align-items:center;">
                <span class="rank-num">${idx + 1}</span>
                <div>
                  <div class="card-title">${u.name}${u.has_crown ? '<span class="crown-badge">👑</span>' : ""} ${u.is_premium ? '<span class="vip-pill">PREMIUM</span>' : ""}</div>
                  <div class="card-sub">${u.rank_title || "Yangi"} • ${u.online_wins || 0} g‘alaba</div>
                </div>
              </div>
              <span class="badge-pill">${u.elo} ELO</span>
            </div>
          `
          )
          .join("")}
      </div>
    `;
  }

  function renderProfileScreen() {
    const sec = document.getElementById("screen-profile");
    if (!sec) return;
    const me = state.me;
    const initialLetter = (me.name || "S").trim().charAt(0).toUpperCase() || "S";
    const lossesText = me.hide_losses === null || me.online_losses === null ? "Yashirin" : String(me.online_losses);

    sec.innerHTML = `
      <div class="profile-banner">
        <div class="avatar-circle ${me.is_premium ? "vip-ring" : ""}">
          ${me.avatar_url ? `<img src="${me.avatar_url}" alt="avatar" />` : initialLetter}
        </div>
        <div style="font-size:17px;font-weight:900;">
          [${me.rank_title || "Yangi"}] ${me.name}${me.has_crown ? '<span class="crown-badge">👑</span>' : ""}
        </div>
        ${me.is_premium ? `<div class="vip-pill">PREMIUM</div>` : `<div style="font-size:12px;opacity:0.9;margin-top:4px;">Oddiy o‘yinchi</div>`}
        <div style="font-size:12px;opacity:0.92;margin-top:6px;">
          Tojgacha yana ${me.wins_to_crown} ta onlayn g‘alaba (${me.online_wins}/30)
        </div>
        <div style="font-size:12px;opacity:0.9;margin-top:3px;">📍 ${me.region || "Viloyat tanlanmagan"} • ${me.elo} ELO</div>
      </div>

      <div class="card">
        <div class="mini-stats-4">
          <div class="mini-stat-box"><div class="mini-stat-val">${me.elo}</div><div class="mini-stat-lbl">REY-TING</div></div>
          <div class="mini-stat-box"><div class="mini-stat-val">${me.online_wins}</div><div class="mini-stat-lbl">G‘ALABA</div></div>
          <div class="mini-stat-box"><div class="mini-stat-val">${lossesText}</div><div class="mini-stat-lbl">MAG‘LUBIYAT</div></div>
          <div class="mini-stat-box"><div class="mini-stat-val">${me.coins} 🪙</div><div class="mini-stat-lbl">TANGA</div></div>
        </div>

        <div style="margin-top:14px;">
          <label class="card-title">Viloyat</label>
          <select class="field-input" id="profRegionSelect">
            <option value="">Viloyatni tanlang</option>
            ${REGIONS.map((rg) => `<option value="${rg}" ${me.region === rg ? "selected" : ""}>${rg}</option>`).join("")}
          </select>
        </div>

        <div style="margin-top:12px;padding-top:12px;border-top:1px solid #f1f5f9;">
          <div class="card-title">💎 VIP Profil sozlamalari</div>
          <div class="card-sub">${me.is_premium ? "VIP faol — ism, rasm va mag‘lubiyatni boshqarishingiz mumkin." : "Faqat VIP obunachilar uchun faol."}</div>
          <input class="field-input" id="profCustomName" placeholder="VIP ism (faqat VIP uchun)" value="${me.custom_name || ""}" ${me.is_premium ? "" : "disabled"} />
          <input class="field-input" id="profAvatarUrl" placeholder="Profil rasmi URL manzili (faqat VIP uchun)" value="${me.avatar_url || ""}" ${me.is_premium ? "" : "disabled"} />
          <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;font-weight:700;">
            <input type="checkbox" id="profHideLosses" ${me.hide_losses ? "checked" : ""} ${me.is_premium ? "" : "disabled"} />
            <span>Mag‘lubiyatlar sonini yashirish (VIP)</span>
          </label>
        </div>

        <button class="btn primary" style="width:100%;margin-top:12px;" id="saveProfileBtn">Saqlash</button>
      </div>
    `;

    document.getElementById("saveProfileBtn")?.addEventListener("click", async () => {
      const regionVal = document.getElementById("profRegionSelect")?.value || "";
      const customVal = document.getElementById("profCustomName")?.value || "";
      const avatarVal = document.getElementById("profAvatarUrl")?.value || "";
      const hideVal = Boolean(document.getElementById("profHideLosses")?.checked);

      try {
        const payload = { user_id: myUserId, region: regionVal };
        if (state.me.is_premium) {
          payload.custom_name = customVal;
          payload.avatar_url = avatarVal;
          payload.hide_losses = hideVal;
        }
        const res = await apiPost("/api/profile/update", payload);
        if (res.me) state.me = { ...state.me, ...res.me };
        alert("Profil saqlandi!");
        renderAll();
      } catch (err) {
        alert(err.message);
      }
    });
  }

  function renderAll() {
    renderGameScreen();
    renderMenuScreen();
    renderBotScreen();
    renderRatingScreen();
    renderProfileScreen();
    renderPaymentModal();
  }

  renderAppShell();
  renderAll();
  startClockTicker();
  syncPresence();
  loadLeaderboard();

  presenceTimer = setInterval(syncPresence, 4000);
})();
