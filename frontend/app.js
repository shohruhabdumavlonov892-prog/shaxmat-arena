(() => {
  const API_BASE =
    window.location.origin.startsWith("http") && !window.location.origin.includes("github.io")
      ? window.location.origin
      : "https://shaxmat-arena.onrender.com";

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

  const BOT_LEVELS = [
    { level: 1, name: "1-Bosqich · Qunduz", elo: 850, depth: 1, blunder: 0.35 },
    { level: 2, name: "2-Bosqich · Shum bola", elo: 980, depth: 1, blunder: 0.25 },
    { level: 3, name: "3-Bosqich · Anzirat xola", elo: 1120, depth: 2, blunder: 0.16 },
    { level: 4, name: "4-Bosqich · Klub Ustasi", elo: 1320, depth: 2, blunder: 0.08 },
    { level: 5, name: "5-Bosqich · Toshkent Blitseri", elo: 1520, depth: 2, blunder: 0.04 },
    { level: 6, name: "6-Bosqich · Taktik Strateg", elo: 1720, depth: 3, blunder: 0.02 },
    { level: 7, name: "7-Bosqich · Nodirbek Yakubboev", elo: 1980, depth: 3, blunder: 0.01 },
    { level: 8, name: "8-Bosqich · Javohir Sindarov", elo: 2180, depth: 3, blunder: 0.005 },
    { level: 9, name: "9-Bosqich · Nodirbek Abdusattorov", elo: 2380, depth: 3, blunder: 0.0 },
    { level: 10, name: "10-Bosqich · Jahon Chempioni AI", elo: 2550, depth: 4, blunder: 0.0 }
  ];

  const SHOP_CATALOG = [
    { key: "board_wood", title: "3-Rasm Ko‘k-Bej Doska", kind: "board", price: 100, desc: "Klassik ko‘k-bej shaxmat doskasi" },
    { key: "board_emerald", title: "Zumrad Doska", kind: "board", price: 100, desc: "Yashil turnir doskasi" },
    { key: "board_royal", title: "Qirollik Tungi Doska", kind: "board", price: 100, desc: "Qorong‘i VIP doska" },
    { key: "pieces_gold", title: "Oltin Dona Uslubi", kind: "pieces", price: 100, desc: "Oltin-jigarrang donalar" },
    { key: "pieces_neon", title: "Neon Dona Uslubi", kind: "pieces", price: 100, desc: "Moviy-binafsha donalar" },
    { key: "effect_trail", title: "Yorqin Yurish Izi", kind: "effect", price: 100, desc: "Yurilgan kataklarda maxsus iz" },
    { key: "stickers_pack", title: "VIP Stikerlar To‘plami", kind: "stickers", price: 100, desc: "Partiya chatida stikerlar" },
    { key: "tourney_pass", title: "Haftalik Jang Chiptasi", kind: "pass", price: 100, desc: "Turnirga tezkor kirish chiptasi" }
  ];

  const COIN_PACKS = [
    { code: "coins_100", label: "100 🪙", sub: "5 000 so‘m · 25 ⭐" },
    { code: "coins_300", label: "300 🪙", sub: "12 000 so‘m · 60 ⭐" },
    { code: "coins_700", label: "700 🪙", sub: "25 000 so‘m · 125 ⭐" }
  ];

  const PREMIUM_PACKS = [
    { code: "prem_30", label: "VIP 30 kun", sub: "+500 🪙 bonus · 19 000 so‘m / 95 ⭐" },
    { code: "prem_90", label: "VIP 90 kun", sub: "+1500 🪙 bonus · 49 000 so‘m / 240 ⭐" }
  ];

  const STICKERS = ["♟️🔥", "👑👏", "⚡😎", "🤝GG", "🧠💡"];
  const PIECE_VALUES = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

  let me = {
    user_id: myUserId,
    name: defaultName,
    full_name: defaultName,
    custom_name: "",
    avatar_url: "",
    region: "",
    elo: 1500,
    rank_title: "Yangi",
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
    is_admin: false
  };

  let onlinePlayers = [];
  let incomingChallenges = [];
  let sentChallengeIds = new Set();
  let top30Users = [];
  let activeMatch = null;
  let activeBot = null;
  let myColor = "w";
  let selectedBotLevel = 1;
  let lastSyncedMoveCount = 0;
  let lastSyncedChatCount = 0;

  let board = [];
  let turn = "w";
  let selected = null;
  let gameOver = false;
  let lastMove = null;
  let moves = [];
  let snapshots = [];
  let viewIndex = 0;
  let chatMessages = [];
  let castling = { wK: true, wR0: true, wR7: true, bK: true, bR0: true, bR7: true };
  let enPassant = null;

  const root = document.getElementById("appRoot");
  root.innerHTML = `
    <section class="screen active" id="tabProfile">
      <div class="profile-banner">
        <div class="avatar-circle" id="profAvatarBox"></div>
        <div style="font-size:20px;font-weight:900;" id="profNameLine"></div>
        <div id="profVipTagWrap"></div>
        <div style="font-size:13px;opacity:0.92;margin-top:6px;" id="profCrownLine"></div>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="card-title">📍 Viloyat</div>
          <span class="badge-pill" id="profEloPill">1500 ELO</span>
        </div>
        <select class="field-input" id="profRegionSelect">
          <option value="">Viloyatni tanlang</option>
          <option value="Toshkent shahri">Toshkent shahri</option>
          <option value="Toshkent viloyati">Toshkent viloyati</option>
          <option value="Samarqand">Samarqand</option>
          <option value="Buxoro">Buxoro</option>
          <option value="Farg‘ona">Farg‘ona</option>
          <option value="Andijon">Andijon</option>
          <option value="Namangan">Namangan</option>
          <option value="Xorazm">Xorazm</option>
          <option value="Qashqadaryo">Qashqadaryo</option>
          <option value="Surxondaryo">Surxondaryo</option>
          <option value="Navoiy">Navoiy</option>
          <option value="Jizzax">Jizzax</option>
          <option value="Sirdaryo">Sirdaryo</option>
          <option value="Qoraqalpog‘iston">Qoraqalpog‘iston</option>
        </select>

        <div class="mini-stats-4">
          <div class="mini-stat-box">
            <div class="mini-stat-val" id="statEloVal">1500</div>
            <div class="mini-stat-lbl">REY-TING</div>
          </div>
          <div class="mini-stat-box">
            <div class="mini-stat-val" id="statWinsVal">0</div>
            <div class="mini-stat-lbl">ONLAYN G‘ALABA</div>
          </div>
          <div class="mini-stat-box">
            <div class="mini-stat-val" id="statCrownVal">0</div>
            <div class="mini-stat-lbl">TOJ (30+)</div>
          </div>
          <div class="mini-stat-box">
            <div class="mini-stat-val" id="statCoinsVal">0 🪙</div>
            <div class="mini-stat-lbl">TANGA</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="card-title">💎 VIP Profil sozlamalari</div>
          <span class="badge-pill" id="vipLockBadge">Faqat VIP</span>
        </div>
        <div class="card-sub">
          VIP obunachilar ismini erkin o‘zgartiradi, ostida <b>PREMIUM</b> yorlig‘i chiqadi, profil rasmi qo‘yadi va mag‘lubiyatlarni yashiradi.
        </div>
        <input class="field-input" id="vipCustomNameInput" placeholder="VIP ism (faqat VIP uchun)" />
        <input class="field-input" id="vipAvatarUrlInput" placeholder="Profil rasmi URL manzili (faqat VIP uchun)" />
        <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;font-weight:700;">
          <input type="checkbox" id="vipHideLossesCheck" />
          <span>Mag‘lubiyatlar sonini yashirish (VIP)</span>
        </label>
        <button class="btn primary" style="width:100%;margin-top:10px;" id="saveVipProfileBtn">Saqlash</button>
      </div>
    </section>

    <section class="screen" id="tabGame">
      <div class="random-game-card">
        <div style="font-size:17px;font-weight:900;">🎲 Tasodifiy o‘yin</div>
        <div style="font-size:12px;opacity:0.92;margin-top:4px;">
          Bosib onlayn shaxmat o‘yiniga kiring — raqib topilsa doska darhol ochiladi!
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;">
          <button class="btn gold" style="flex:1;padding:10px;" id="randomOnlineBtn">⚡ Tasodifiy o‘yin</button>
          <button class="btn" style="padding:10px;" id="inviteFriendBtn">Do‘stni chaqirish</button>
        </div>
        <div style="font-size:12px;margin-top:8px;font-weight:700;" id="queueStatusText"></div>
      </div>

      <div class="card" id="incomingBox" style="display:none;">
        <div class="card-title" style="margin-bottom:6px;">📩 Kelgan o‘yin takliflari</div>
        <div id="incomingList"></div>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="card-title">🟢 Onlayn o‘yinchilar</div>
          <span class="badge-pill" id="onlineCountPill">0</span>
        </div>
        <div id="onlinePlayersList"></div>
      </div>

      <div class="card">
        <div class="section-header">
          <div>
            <div class="card-title" id="oppTitleLine">Raqib (Qora)</div>
            <div class="card-sub" id="oppMetaLine">Onlayn yoki mashq doskasi</div>
          </div>
          <span class="badge-pill" id="matchModeBadge">Shaxmat</span>
        </div>
      </div>

      <div class="board-wrap">
        <div class="board" id="chessBoard"></div>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="card-title" id="selfTitleLine">Siz (Oq)</div>
          <span class="badge-pill" id="turnStatusBadge">Oqlar yurishi</span>
        </div>
        <div class="card-sub" id="moveListText">Yurishlar tarixi bo‘sh</div>
      </div>

      <div class="actions-4">
        <button class="btn" id="prevMoveBtn">← Oldingi</button>
        <button class="btn" id="nextMoveBtn">Keyingi →</button>
        <button class="btn danger" id="resignMatchBtn">Taslim</button>
        <button class="btn primary" id="resetLocalBoardBtn">Yangi</button>
      </div>

      <div class="card" id="matchChatCard">
        <div class="card-title" style="margin-bottom:6px;">💬 Partiya chati & Stikerlar</div>
        <div id="chatMessagesBox" style="max-height:110px;overflow-y:auto;font-size:12px;margin-bottom:8px;">
          <div class="card-sub">Oddiy o‘yinchi partiyada 2 ta xabar yozadi (3-sidan VIP so‘raydi). Stikerlar faqat VIP uchun.</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;" id="stickerButtonsRow"></div>
        <div style="display:flex;gap:6px;">
          <input class="field-input" style="margin-top:0;flex:1;" id="chatInput" placeholder="Xabar yozing..." />
          <button class="btn primary" id="sendChatBtn">Yuborish</button>
        </div>
        <div class="card-sub" id="chatLimitHint"></div>
      </div>
    </section>

    <section class="screen" id="tabTournament">
      <div class="tourney-hero">
        <div style="font-size:12px;opacity:0.9;">🏆 SHAXMAT ARENA TURNIRI</div>
        <div style="font-size:19px;font-weight:900;margin-top:4px;">Haftalik Shaxmat Jangi</div>
        <div style="font-size:12px;opacity:0.92;margin-top:4px;">
          Faqat Shaxmat · Yagona ELO · 30 onlayn g‘alabada 👑 Toj beriladi
        </div>
        <button class="btn gold" style="width:100%;margin-top:12px;padding:10px;" id="joinTournamentBtn">
          ⚔️ Jangga kirish
        </button>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="card-title">🤖 VIP Ketma-ket Bot Bosqichlari (1–10)</div>
          <span class="badge-pill" id="botVipPill">Faqat VIP</span>
        </div>
        <div class="card-sub" id="botRuleDesc">
          Botlar faqat VIP obunachilarga ochiq. Bosqichlar ketma-ket (1 → 2 → ... → 10) yutib o‘tiladi, sakrab o‘tib bo‘lmaydi.
        </div>
        <div class="bot-grid" id="botLevelsGrid"></div>
        <button class="btn primary" style="width:100%;margin-top:10px;padding:10px;" id="startBotBtn">
          Tanlangan bot bilan o‘ynash
        </button>
      </div>
    </section>

    <section class="screen" id="tabRating">
      <div class="top30-banner">
        <div style="font-size:17px;font-weight:900;">👑 TOP-30 Shaxmat Reytingi</div>
        <div style="font-size:12px;opacity:0.95;margin-top:3px;">
          Eng yuqori reytingli 30 o‘yinchi · 30+ onlayn g‘alabada avtomatik 👑 Toj
        </div>
      </div>
      <div class="card" id="top30ListWrap">Yuklanmoqda...</div>
    </section>

    <section class="screen" id="tabMenu">
      <div class="card">
        <div class="section-header">
          <div>
            <div class="section-title">👑 VIP Premium & 🪙 Tanga Markazi</div>
            <div class="card-sub" id="menuBalanceSub"></div>
          </div>
          <span class="badge-pill" id="menuCoinsPill">0 🪙</span>
        </div>
      </div>

      <div class="card">
        <div class="card-title">💎 VIP Premium olish (Hamma narsa VIP)</div>
        <div class="card-sub">
          • Erkin ism + ostida <b>PREMIUM</b> yorlig‘i<br/>
          • Profil rasmi + mag‘lubiyatlarni yashirish<br/>
          • Chatda cheksiz xabar va stikerlar + <b>ketma-ket 10 ta VIP bot</b>
        </div>
        <div id="premiumPacksWrap" style="margin-top:10px;"></div>
      </div>

      <div class="card">
        <div class="card-title">🪙 Tanga sotib olish (VIP olmasdan ham)</div>
        <div class="card-sub">VIP olmasdan ham tanga sotib olib, shaxsiy ehtiyoj va bezaklarga ishlating.</div>
        <div id="coinPacksWrap" style="margin-top:10px;"></div>
      </div>

      <div class="card">
        <div class="card-title">🛍 Tanga Do‘koni (Har biri 100 🪙)</div>
        <div class="card-sub">Doska, donalar uslubi, yurish effekti, stiker va turnir chiptasi.</div>
        <div id="shopItemsWrap" style="margin-top:10px;"></div>
      </div>

      <div class="card" id="secretAdminCard" style="display:none;border:2px solid #f59e0b;">
        <div class="card-title">🛠 Faqat Admin (9270821723) — Tanga / VIP berish</div>
        <input class="field-input" id="admTargetUidInput" placeholder="Foydalanuvchi Telegram ID" />
        <input class="field-input" id="admCoinsInput" type="number" placeholder="Beriladigan tanga (masalan: 300)" />
        <select class="field-input" id="admPremSelect">
          <option value="keep">VIP holatini o‘zgartirmaslik</option>
          <option value="true">VIP yoqish</option>
          <option value="false">VIP o‘chirish</option>
        </select>
        <button class="btn gold" style="width:100%;margin-top:10px;" id="admApplyGrantBtn">Berish / Yangilash</button>
        <div class="card-sub" id="admGrantResultText"></div>
      </div>
    </section>
  `;

  document.body.insertAdjacentHTML(
    "beforeend",
    `
    <nav class="bottom-nav">
      <button class="nav-btn active" data-tab="tabProfile"><span>👤</span><span>Profil</span></button>
      <button class="nav-btn" data-tab="tabGame"><span>♟</span><span>O‘yin</span></button>
      <button class="nav-btn" data-tab="tabTournament"><span>🏆</span><span>Turnir</span></button>
      <button class="nav-btn" data-tab="tabRating"><span>📊</span><span>Reyting</span></button>
      <button class="nav-btn" data-tab="tabMenu"><span>☰</span><span>Menyu</span></button>
    </nav>
    `
  );

  function switchTab(tabId) {
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    const el = document.getElementById(tabId);
    if (el) el.classList.add("active");
    document.querySelectorAll(".nav-btn").forEach(b => {
      b.classList.toggle("active", b.getAttribute("data-tab") === tabId);
    });
    if (tabId === "tabRating") loadTop30();
  }

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
  });

  function promptGetPremium(reasonText) {
    alert(`${reasonText}\n\n«Menyu» bo‘limidagi VIP Premium orqali barcha imkoniyatlarni oching.`);
    switchTab("tabMenu");
  }

  const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const toCoord = (r, c) => `${FILES[c]}${8 - r}`;

  function createStartChessBoard() {
    const b = Array.from({ length: 8 }, () => Array(8).fill(null));
    const back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
    for (let c = 0; c < 8; c++) {
      b[0][c] = "b" + back[c];
      b[1][c] = "bP";
      b[6][c] = "wP";
      b[7][c] = "w" + back[c];
    }
    return b;
  }

  function cloneBoard(b) {
    return b.map(row => [...row]);
  }

  function findKing(b, color) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b[r][c] === color + "K") return { r, c };
    return null;
  }

  function isSquareAttacked(b, tr, tc, byColor) {
    const pDir = byColor === "w" ? -1 : 1;
    for (const dc of [-1, 1]) {
      const pr = tr - pDir, pc = tc - dc;
      if (inside(pr, pc) && b[pr][pc] === byColor + "P") return true;
    }
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
      const nr = tr + dr, nc = tc + dc;
      if (inside(nr, nc) && b[nr][nc] === byColor + "N") return true;
    }
    for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]) {
      const nr = tr + dr, nc = tc + dc;
      if (inside(nr, nc) && b[nr][nc] === byColor + "K") return true;
    }
    for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
      let nr = tr + dr, nc = tc + dc;
      while (inside(nr, nc)) {
        const p = b[nr][nc];
        if (p) { if (p[0] === byColor && (p[1] === "B" || p[1] === "Q")) return true; break; }
        nr += dr; nc += dc;
      }
    }
    for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      let nr = tr + dr, nc = tc + dc;
      while (inside(nr, nc)) {
        const p = b[nr][nc];
        if (p) { if (p[0] === byColor && (p[1] === "R" || p[1] === "Q")) return true; break; }
        nr += dr; nc += dc;
      }
    }
    return false;
  }

  function simulateMove(b, fromR, fromC, m) {
    const nb = b.map(row => [...row]);
    const piece = nb[fromR][fromC];
    nb[m.r][m.c] = piece;
    nb[fromR][fromC] = null;
    if (m.enPassant) nb[m.capR][m.capC] = null;
    if (m.castle === "K") { nb[fromR][5] = nb[fromR][7]; nb[fromR][7] = null; }
    else if (m.castle === "Q") { nb[fromR][3] = nb[fromR][0]; nb[fromR][0] = null; }
    if (piece === "wP" && m.r === 0) nb[m.r][m.c] = "wQ";
    if (piece === "bP" && m.r === 7) nb[m.r][m.c] = "bQ";
    return nb;
  }

  function getLegalMovesForBoard(b, color, r, c, epState, castState) {
    const piece = b[r][c];
    if (!piece || piece[0] !== color) return [];
    const type = piece[1], enemy = color === "w" ? "b" : "w";
    const pseudo = [];
    const slide = dirs => {
      for (const [dr, dc] of dirs) {
        let nr = r + dr, nc = c + dc;
        while (inside(nr, nc)) {
          if (!b[nr][nc]) pseudo.push({ r: nr, c: nc });
          else { if (b[nr][nc][0] === enemy) pseudo.push({ r: nr, c: nc, capture: true }); break; }
          nr += dr; nc += dc;
        }
      }
    };
    if (type === "P") {
      const dir = color === "w" ? -1 : 1, startR = color === "w" ? 6 : 1;
      if (inside(r + dir, c) && !b[r + dir][c]) {
        pseudo.push({ r: r + dir, c, doubleStep: false });
        if (r === startR && !b[r + 2 * dir][c]) pseudo.push({ r: r + 2 * dir, c, doubleStep: true });
      }
      for (const dc of [-1, 1]) {
        const nr = r + dir, nc = c + dc;
        if (inside(nr, nc) && b[nr][nc] && b[nr][nc][0] === enemy) pseudo.push({ r: nr, c: nc, capture: true });
      }
      if (epState && epState.r === r + dir && Math.abs(epState.c - c) === 1 && epState.capR === r) {
        pseudo.push({ r: epState.r, c: epState.c, enPassant: true, capR: epState.capR, capC: epState.capC, capture: true });
      }
    } else if (type === "N") {
      for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr = r + dr, nc = c + dc;
        if (inside(nr, nc)) {
          if (!b[nr][nc]) pseudo.push({ r: nr, c: nc });
          else if (b[nr][nc][0] === enemy) pseudo.push({ r: nr, c: nc, capture: true });
        }
      }
    } else if (type === "B") slide([[-1,-1],[-1,1],[1,-1],[1,1]]);
    else if (type === "R") slide([[-1,0],[1,0],[0,-1],[0,1]]);
    else if (type === "Q") slide([[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]);
    else if (type === "K") {
      for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]) {
        const nr = r + dr, nc = c + dc;
        if (inside(nr, nc)) {
          if (!b[nr][nc]) pseudo.push({ r: nr, c: nc });
          else if (b[nr][nc][0] === enemy) pseudo.push({ r: nr, c: nc, capture: true });
        }
      }
      if (!isSquareAttacked(b, r, c, enemy)) {
        if (color === "w" && r === 7 && c === 4 && castState.wK) {
          if (castState.wR7 && !b[7][5] && !b[7][6] && b[7][7] === "wR" && !isSquareAttacked(b, 7, 5, enemy) && !isSquareAttacked(b, 7, 6, enemy)) pseudo.push({ r: 7, c: 6, castle: "K" });
          if (castState.wR0 && !b[7][3] && !b[7][2] && !b[7][1] && b[7][0] === "wR" && !isSquareAttacked(b, 7, 3, enemy) && !isSquareAttacked(b, 7, 2, enemy)) pseudo.push({ r: 7, c: 2, castle: "Q" });
        }
        if (color === "b" && r === 0 && c === 4 && castState.bK) {
          if (castState.bR7 && !b[0][5] && !b[0][6] && b[0][7] === "bR" && !isSquareAttacked(b, 0, 5, enemy) && !isSquareAttacked(b, 0, 6, enemy)) pseudo.push({ r: 0, c: 6, castle: "K" });
          if (castState.bR0 && !b[0][3] && !b[0][2] && !b[0][1] && b[0][0] === "bR" && !isSquareAttacked(b, 0, 3, enemy) && !isSquareAttacked(b, 0, 2, enemy)) pseudo.push({ r: 0, c: 2, castle: "Q" });
        }
      }
    }

    return pseudo.filter(m => {
      const sim = simulateMove(b, r, c, m);
      const kp = findKing(sim, color);
      return kp && !isSquareAttacked(sim, kp.r, kp.c, enemy);
    });
  }

  function getLegalMoves(r, c) {
    return getLegalMovesForBoard(board, turn, r, c, enPassant, castling);
  }

  function hasAnyMove(color) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (board[r][c] && board[r][c][0] === color && getLegalMovesForBoard(board, color, r, c, enPassant, castling).length > 0) return true;
    }
    return false;
  }

  function evalBoardForBot(b, botObj) {
    let score = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (!p) continue;
      const col = p[0], tp = p[1];
      let val = PIECE_VALUES[tp] || 0;
      if (tp === "P") val += col === "b" ? r * 14 : (7 - r) * 14;
      if (r >= 2 && r <= 5 && c >= 2 && c <= 5) val += 18;
      if (botObj.level >= 4 && tp !== "K") {
        const enemy = col === "w" ? "b" : "w";
        if (isSquareAttacked(b, r, c, enemy)) {
          val -= (PIECE_VALUES[tp] || 100) * (botObj.level >= 7 ? 0.95 : 0.7);
        }
      }
      score += col === "b" ? val : -val;
    }
    return score;
  }

  function pickSmartBotMove() {
    if (!activeBot) return null;
    const candidates = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (board[r][c] && board[r][c][0] === "b") {
        getLegalMoves(r, c).forEach(m => candidates.push({ fromR: r, fromC: c, move: m }));
      }
    }
    if (!candidates.length) return null;
    if (Math.random() < activeBot.blunder) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    const scored = candidates.map(item => {
      const afterBot = simulateMove(board, item.fromR, item.fromC, item.move);
      let best = evalBoardForBot(afterBot, activeBot);
      if (activeBot.depth >= 2) {
        let worstHumanReply = best;
        for (let wr = 0; wr < 8; wr++) for (let wc = 0; wc < 8; wc++) {
          if (afterBot[wr][wc] && afterBot[wr][wc][0] === "w") {
            for (const wm of getLegalMovesForBoard(afterBot, "w", wr, wc, null, castling)) {
              const s = evalBoardForBot(simulateMove(afterBot, wr, wc, wm), activeBot);
              if (s < worstHumanReply) worstHumanReply = s;
            }
          }
        }
        best = worstHumanReply;
      }
      return { item, score: best };
    });

    scored.sort((a, b) => b.score - a.score);
    const topK = activeBot.level >= 7 ? 1 : activeBot.level >= 4 ? 2 : 3;
    const pool = scored.slice(0, Math.min(topK, scored.length));
    return pool[Math.floor(Math.random() * pool.length)].item;
  }

  function pieceSvg(code) {
    const type = code[1];
    const isWhite = code[0] === "w";
    const cls = isWhite ? "piece-white" : "piece-black";
    const lineCls = isWhite ? "piece-white-line" : "piece-black-line";

    if (type === "P") {
      return `<svg viewBox="0 0 45 45">
        <path class="${cls}" d="M22.5 9c-2.2 0-4 1.8-4 4 0 .9.3 1.7.8 2.4C17.3 16.5 16 18.6 16 21c0 2 .9 3.8 2.4 5-3 1.1-7.4 5.6-7.4 13.5h23c0-7.9-4.4-12.4-7.4-13.5 1.5-1.2 2.4-3 2.4-5 0-2.4-1.3-4.5-3.3-5.6.5-.7.8-1.5.8-2.4 0-2.2-1.8-4-4-4z"/>
      </svg>`;
    }
    if (type === "R") {
      return `<svg viewBox="0 0 45 45">
        <path class="${cls}" d="M9 39h27v-3H9v3zm3.5-7l1.5-2.5h17l1.5 2.5h-20zm-.5 4v-4h21v4H12zm1-14V9h3v2h5V9h5v2h5V9h3v5l-3 3H16l-3-3zm3 3h13v11.5H16V17z"/>
        <line class="${lineCls}" x1="14" y1="14" x2="31" y2="14"/>
      </svg>`;
    }
    if (type === "N") {
      return `<svg viewBox="0 0 45 45">
        <path class="${cls}" d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21-3.5 2.5-7 6-9 9-2.5 2-2.8 4.3-5 4-1-.9 1.4-3 0-3-1 0 .2 1.2-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.9-1.9 2-3.5c-.7-1-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.8-2 2.5-3c1 0 1 3 1 3z"/>
        <circle class="${lineCls}" cx="15" cy="15.5" r="1.1"/>
      </svg>`;
    }
    if (type === "B") {
      return `<svg viewBox="0 0 45 45">
        <path class="${cls}" d="M9 36c3.4-1 10.1.4 13.5-2 3.4 2.4 10.1 1 13.5 2 1.7.5 3 .5 3-.5-1.3-1.4-3-2-3-2-2.5-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
        <circle class="${cls}" cx="22.5" cy="8" r="2.5"/>
        <path class="${lineCls}" d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5"/>
      </svg>`;
    }
    if (type === "Q") {
      return `<svg viewBox="0 0 45 45">
        <circle class="${cls}" cx="6" cy="12" r="2"/>
        <circle class="${cls}" cx="14" cy="9" r="2"/>
        <circle class="${cls}" cx="22.5" cy="8" r="2"/>
        <circle class="${cls}" cx="31" cy="9" r="2"/>
        <circle class="${cls}" cx="39" cy="12" r="2"/>
        <path class="${cls}" d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26zm0 0c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5h24s0-1.5-1.5-2.5c-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
        <path class="${lineCls}" d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c4-1 17-1 21 0"/>
      </svg>`;
    }
    return `<svg viewBox="0 0 45 45">
      <line class="${cls}" x1="22.5" y1="6" x2="22.5" y2="11.5" stroke-width="2.2"/>
      <line class="${cls}" x1="19.8" y1="8.3" x2="25.2" y2="8.3" stroke-width="2.2"/>
      <path class="${cls}" d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5zm-11 12c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10v7z"/>
      <path class="${lineCls}" d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"/>
    </svg>`;
  }

  function canMoveNow() {
    if (gameOver || viewIndex < snapshots.length - 1) return false;
    if (activeBot) return turn === "w";
    if (activeMatch) return turn === myColor;
    return true;
  }

  function recordSnapshot() {
    snapshots.push({
      board: cloneBoard(board),
      turn,
      lastMove: lastMove ? { ...lastMove } : null
    });
    viewIndex = snapshots.length - 1;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    document.getElementById("prevMoveBtn").disabled = viewIndex <= 0;
    const nextBtn = document.getElementById("nextMoveBtn");
    nextBtn.textContent = viewIndex < snapshots.length - 1 ? "Hozirgi →" : "Keyingi →";
    nextBtn.disabled = viewIndex >= snapshots.length - 1;
  }

  function endMatch(msg, outcome) {
    gameOver = true;
    document.getElementById("turnStatusBadge").textContent = msg;
    const isOnline = Boolean(activeMatch);
    const botLevelNum = activeBot ? activeBot.level : null;
    const oppElo = activeBot
      ? activeBot.elo
      : activeMatch
      ? (Number(activeMatch.white_id) === myUserId ? activeMatch.black_elo : activeMatch.white_elo)
      : 1500;
    activeMatch = null;
    activeBot = null;

    fetch(`${API_BASE}/api/result`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: myUserId,
        outcome,
        opp_elo: oppElo,
        is_online_match: isOnline,
        bot_level_played: botLevelNum
      })
    })
      .then(r => r.json())
      .then(d => {
        if (d.me) {
          me = d.me;
          renderAllUI();
        }
      })
      .catch(() => {});
  }

  function makeChessMove(fromR, fromC, toR, toC, fromServer = false) {
    if (viewIndex < snapshots.length - 1) return false;
    const chosen = getLegalMoves(fromR, fromC).find(m => m.r === toR && m.c === toC);
    if (!chosen) return false;

    const moving = board[fromR][fromC];
    let label = `${toCoord(fromR, fromC)}${chosen.capture ? "x" : "-"}${toCoord(toR, toC)}`;
    if (chosen.castle === "K") label = "O-O";
    if (chosen.castle === "Q") label = "O-O-O";

    board = simulateMove(board, fromR, fromC, chosen);
    lastMove = { fromR, fromC, toR, toC };

    if (moving === "wK") { castling.wK = false; castling.wR0 = false; castling.wR7 = false; }
    if (moving === "bK") { castling.bK = false; castling.bR0 = false; castling.bR7 = false; }
    if (fromR === 7 && fromC === 0) castling.wR0 = false;
    if (fromR === 7 && fromC === 7) castling.wR7 = false;
    if (fromR === 0 && fromC === 0) castling.bR0 = false;
    if (fromR === 0 && fromC === 7) castling.bR7 = false;

    enPassant =
      moving === "wP" && chosen.doubleStep
        ? { r: fromR - 1, c: fromC, capR: toR, capC: toC }
        : moving === "bP" && chosen.doubleStep
        ? { r: fromR + 1, c: fromC, capR: toR, capC: toC }
        : null;

    moves.push(label);
    turn = turn === "w" ? "b" : "w";
    selected = null;
    recordSnapshot();

    if (!fromServer && activeMatch) {
      lastSyncedMoveCount += 1;
      fetch(`${API_BASE}/api/match/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          match_id: activeMatch.id,
          user_id: myUserId,
          fromR,
          fromC,
          toR,
          toC,
          label
        })
      }).catch(() => {});
    }

    const kp = findKing(board, turn);
    const enemy = turn === "w" ? "b" : "w";
    const inCheck = kp ? isSquareAttacked(board, kp.r, kp.c, enemy) : false;
    const anyMov = hasAnyMove(turn);

    if (!anyMov && inCheck) {
      const wonByMe = activeBot
        ? turn === "b"
        : activeMatch
        ? (turn === "b" && myColor === "w") || (turn === "w" && myColor === "b")
        : true;
      endMatch(wonByMe ? "Mot! Siz yutdingiz!" : "Mot! Raqib yutdi", wonByMe ? "win" : "loss");
    } else if (!anyMov && !inCheck) {
      endMatch("Pat! Durang", "draw");
    } else {
      document.getElementById("turnStatusBadge").textContent =
        (inCheck ? "Shox! " : "") + (turn === "w" ? "Oqlar yurishi" : "Qoralar yurishi");
    }

    document.getElementById("moveListText").textContent =
      moves.length ? moves.join(" · ") : "Yurishlar tarixi bo‘sh";
    renderBoard();

    if (!gameOver && activeBot && turn === "b") {
      setTimeout(() => {
        const pick = pickSmartBotMove();
        if (pick) makeChessMove(pick.fromR, pick.fromC, pick.move.r, pick.move.c);
      }, 260);
    }
    return true;
  }

  function renderBoard() {
    const grid = document.getElementById("chessBoard");
    const boardTheme = me.active_board || "board_wood";
    grid.className = `board theme-${boardTheme} pieces-${me.active_pieces} effect-${me.active_effect}`;
    grid.innerHTML = "";

    const snap = snapshots[viewIndex] || { board, turn, lastMove };
    const isLiveView = viewIndex === snapshots.length - 1;
    const targets = isLiveView && selected ? getLegalMoves(selected.r, selected.c) : [];

    const checkedKing = !gameOver ? findKing(snap.board, snap.turn) : null;
    const kingInDanger = checkedKing
      ? isSquareAttacked(snap.board, checkedKing.r, checkedKing.c, snap.turn === "w" ? "b" : "w")
      : false;

    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const sq = document.createElement("div");
      sq.className = `sq ${(r + c) % 2 === 0 ? "light" : "dark"}`;

      if (snap.lastMove && ((snap.lastMove.fromR === r && snap.lastMove.fromC === c) || (snap.lastMove.toR === r && snap.lastMove.toC === c))) {
        sq.classList.add("last-move");
      }
      if (kingInDanger && checkedKing && checkedKing.r === r && checkedKing.c === c) {
        sq.classList.add("in-check-king");
      }
      if (isLiveView && selected && selected.r === r && selected.c === c) {
        sq.classList.add("selected");
      }
      const t = targets.find(x => x.r === r && x.c === c);
      if (t) sq.classList.add(t.capture ? "capture-hint" : "hint");

      if (c === 7) {
        const rk = document.createElement("span");
        rk.className = "sq-coord-rank";
        rk.textContent = String(8 - r);
        sq.appendChild(rk);
      }
      if (r === 7) {
        const fl = document.createElement("span");
        fl.className = "sq-coord-file";
        fl.textContent = FILES[c];
        sq.appendChild(fl);
      }

      const p = snap.board[r][c];
      if (p) {
        const w = document.createElement("div");
        w.className = "chess-piece";
        w.innerHTML = pieceSvg(p);
        sq.appendChild(w);
      }

      sq.addEventListener("click", () => {
        if (!canMoveNow()) return;
        if (selected) {
          if (selected.r === r && selected.c === c) { selected = null; renderBoard(); return; }
          if (makeChessMove(selected.r, selected.c, r, c)) return;
        }
        selected = getLegalMoves(r, c).length > 0 ? { r, c } : null;
        renderBoard();
      });
      grid.appendChild(sq);
    }
  }

  function resetBoard() {
    board = createStartChessBoard();
    turn = "w";
    selected = null;
    lastMove = null;
    moves = [];
    snapshots = [];
    viewIndex = 0;
    gameOver = false;
    castling = { wK: true, wR0: true, wR7: true, bK: true, bR0: true, bR7: true };
    enPassant = null;
    recordSnapshot();
    document.getElementById("moveListText").textContent = "Yurishlar tarixi bo‘sh";
    document.getElementById("turnStatusBadge").textContent = "Oqlar yurishi";
    renderBoard();
  }

  function formatPlayerDisplay(name, isPrem, hasCrown) {
    const crownHtml = hasCrown ? `<span class="crown-badge" title="30+ onlayn g‘alaba">👑</span>` : "";
    const vipHtml = isPrem ? ` <span class="vip-pill">PREMIUM</span>` : "";
    return `${name}${crownHtml}${vipHtml}`;
  }

  function renderBotsSection() {
    document.getElementById("botVipPill").textContent = me.is_premium
      ? `VIP · Ochiq: ${me.unlocked_bot_level}/10`
      : "Faqat VIP";

    const grid = document.getElementById("botLevelsGrid");
    grid.innerHTML = "";
    BOT_LEVELS.forEach(b => {
      const unlockedBySequence = me.is_premium && b.level <= me.unlocked_bot_level;
      const btn = document.createElement("button");
      btn.className = `bot-card-btn ${selectedBotLevel === b.level ? "selected" : ""} ${!unlockedBySequence ? "locked" : ""}`;
      btn.innerHTML = `
        <div style="font-size:11px;font-weight:800;color:#6d28d9;">
          ${!me.is_premium ? "🔒 VIP" : unlockedBySequence ? "Ochiq ✓" : "🔒 Ketma-ket"}
        </div>
        <div style="font-size:12px;font-weight:800;margin-top:2px;">${b.name}</div>
        <div style="font-size:11px;color:#64748b;">${b.elo} ELO</div>
      `;
      btn.addEventListener("click", () => {
        if (!me.is_premium) {
          promptGetPremium("Botlar faqat VIP obunachilarga ochiq!");
          return;
        }
        if (b.level > me.unlocked_bot_level) {
          alert(`Sakrab o‘tib bo‘lmaydi! Avval ${me.unlocked_bot_level}-bosqich botini yuting.`);
          return;
        }
        selectedBotLevel = b.level;
        renderBotsSection();
      });
      grid.appendChild(btn);
    });
  }

  function renderAllUI() {
    const avBox = document.getElementById("profAvatarBox");
    avBox.className = `avatar-circle ${me.is_premium ? "vip-ring" : ""}`;
    if (me.is_premium && me.avatar_url) {
      avBox.innerHTML = `<img src="${me.avatar_url}" alt="avatar" />`;
    } else {
      avBox.textContent = (me.name || "O")[0].toUpperCase();
    }

    document.getElementById("profNameLine").innerHTML =
      `[${me.rank_title}] ${me.name} ${me.has_crown ? "👑" : ""}`;
    document.getElementById("profVipTagWrap").innerHTML = me.is_premium
      ? `<span class="vip-pill">PREMIUM</span>`
      : `<div style="font-size:11px;opacity:0.85;margin-top:4px;">Oddiy o‘yinchi</div>`;
    document.getElementById("profCrownLine").textContent = me.has_crown
      ? `👑 Toj faol (${me.online_wins} ta onlayn g‘alaba)`
      : `Tojgacha yana ${me.wins_to_crown} ta onlayn g‘alaba (${me.online_wins}/30)`;

    document.getElementById("profEloPill").textContent = `${me.elo} ELO`;
    document.getElementById("profRegionSelect").value = me.region || "";
    document.getElementById("statEloVal").textContent = String(me.elo);
    document.getElementById("statWinsVal").textContent = String(me.online_wins);
    document.getElementById("statCrownVal").textContent = me.has_crown ? `👑 ${me.crown_count}` : "0";
    document.getElementById("statCoinsVal").textContent = `${me.coins} 🪙`;

    document.getElementById("vipLockBadge").textContent = me.is_premium ? "VIP Faol" : "Faqat VIP";
    document.getElementById("vipCustomNameInput").disabled = !me.is_premium;
    document.getElementById("vipAvatarUrlInput").disabled = !me.is_premium;
    document.getElementById("vipHideLossesCheck").disabled = !me.is_premium;
    document.getElementById("vipCustomNameInput").value = me.custom_name || "";
    document.getElementById("vipAvatarUrlInput").value = me.avatar_url || "";
    document.getElementById("vipHideLossesCheck").checked = Boolean(me.hide_losses);

    document.getElementById("selfTitleLine").innerHTML =
      `Siz (${myColor === "w" ? "Oq" : "Qora"}) · ` + formatPlayerDisplay(me.name, me.is_premium, me.has_crown);

    document.getElementById("menuBalanceSub").textContent =
      `Holat: ${me.is_premium ? "VIP PREMIUM" : "Oddiy"} · Reyting: ${me.elo} ELO`;
    document.getElementById("menuCoinsPill").textContent = `${me.coins} 🪙`;
    document.getElementById("secretAdminCard").style.display = me.is_admin ? "block" : "none";

    const stRow = document.getElementById("stickerButtonsRow");
    stRow.innerHTML = "";
    STICKERS.forEach(st => {
      const b = document.createElement("button");
      b.className = "btn";
      b.textContent = me.is_premium ? st : `${st} 🔒`;
      b.addEventListener("click", () => {
        if (!me.is_premium) {
          promptGetPremium("Stiker yuborish faqat VIP obunachilar uchun!");
          return;
        }
        sendMatchChat(st, "sticker");
      });
      stRow.appendChild(b);
    });

    const mySentTextCount = chatMessages.filter(c => Number(c.user_id) === myUserId && c.kind === "text").length;
    document.getElementById("chatLimitHint").textContent = me.is_premium
      ? "VIP: Xabar va stikerlar cheksiz."
      : `Oddiy rejim: ${mySentTextCount}/2 matnli xabar ishlatildi (3-xabarda VIP so‘raydi).`;

    renderOnlineAndChallenges();
    renderBotsSection();
    renderMenuStore();
    renderBoard();
  }

  function renderOnlineAndChallenges() {
    document.getElementById("onlineCountPill").textContent = `${onlinePlayers.length} online`;
    const listEl = document.getElementById("onlinePlayersList");
    if (!onlinePlayers.length) {
      listEl.innerHTML = `<div class="card-sub">Hozircha boshqa onlayn o‘yinchi yo‘q.</div>`;
    } else {
      listEl.innerHTML = "";
      onlinePlayers.forEach(p => {
        const sent = sentChallengeIds.has(p.user_id);
        const row = document.createElement("div");
        row.className = "player-row";
        row.innerHTML = `
          <div>
            <div class="card-title">${formatPlayerDisplay(p.name, p.is_premium, p.has_crown)}</div>
            <div class="card-sub">${p.elo} ELO ${p.region ? "· " + p.region : ""}</div>
          </div>
          <button class="btn primary" ${sent ? "disabled" : ""}>${sent ? "Yuborildi ✓" : "Taklif"}</button>
        `;
        row.querySelector("button").addEventListener("click", async () => {
          const r = await fetch(`${API_BASE}/api/challenge/send`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ from_id: myUserId, to_id: p.user_id, minutes: 5 })
          });
          if (r.ok) {
            sentChallengeIds.add(p.user_id);
            renderOnlineAndChallenges();
          }
        });
        listEl.appendChild(row);
      });
    }

    const incBox = document.getElementById("incomingBox");
    const incList = document.getElementById("incomingList");
    if (!incomingChallenges.length) {
      incBox.style.display = "none";
      return;
    }
    incBox.style.display = "block";
    incList.innerHTML = "";
    incomingChallenges.forEach(c => {
      const row = document.createElement("div");
      row.className = "player-row";
      row.innerHTML = `
        <div>
          <div class="card-title">${formatPlayerDisplay(c.from_name, c.from_is_premium, c.from_has_crown)}</div>
          <div class="card-sub">${c.from_elo} ELO · ${c.minutes}m</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn primary" data-a="accept">Qabul</button>
          <button class="btn danger" data-a="decline">Rad</button>
        </div>
      `;
      row.querySelector('[data-a="accept"]').addEventListener("click", () => respondChallenge(c.id, "accept"));
      row.querySelector('[data-a="decline"]').addEventListener("click", () => respondChallenge(c.id, "decline"));
      incList.appendChild(row);
    });
  }

  async function respondChallenge(challengeId, action) {
    const r = await fetch(`${API_BASE}/api/challenge/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challenge_id: challengeId, user_id: myUserId, action })
    });
    const d = await r.json();
    if (r.ok && action === "accept" && d.match) {
      attachMatch(d.match);
    }
    syncAll();
  }

  function attachMatch(match) {
    activeMatch = match;
    activeBot = null;
    lastSyncedMoveCount = 0;
    lastSyncedChatCount = 0;
    const amWhite = Number(match.white_id) === myUserId;
    myColor = amWhite ? "w" : "b";
    const oppName = amWhite ? match.black_name : match.white_name;
    const oppElo = amWhite ? match.black_elo : match.white_elo;
    const oppPrem = amWhite ? match.black_is_premium : match.white_is_premium;
    const oppCrown = amWhite ? match.black_has_crown : match.white_has_crown;

    document.getElementById("oppTitleLine").innerHTML = formatPlayerDisplay(oppName, oppPrem, oppCrown);
    document.getElementById("oppMetaLine").textContent = `${oppElo} ELO · Onlayn partiya`;
    resetBoard();
    renderAllUI();
    switchTab("tabGame");
  }

  async function sendMatchChat(text, kind = "text") {
    const clean = (text || "").trim();
    if (!clean) return;

    if (!me.is_premium && kind === "text") {
      const sentTexts = chatMessages.filter(c => Number(c.user_id) === myUserId && c.kind === "text").length;
      if (sentTexts >= 2) {
        promptGetPremium("Oddiy o‘yinchiga 2 ta xabar yozish mumkin. 3-xabardan boshlab VIP oling!");
        return;
      }
    }

    if (!activeMatch) {
      chatMessages.push({
        user_id: myUserId,
        sender_name: me.name,
        has_crown: me.has_crown,
        kind,
        text: clean
      });
      document.getElementById("chatInput").value = "";
      renderChatList();
      renderAllUI();
      return;
    }

    const r = await fetch(`${API_BASE}/api/match/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ match_id: activeMatch.id, user_id: myUserId, text: clean, kind })
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      if (r.status === 403) {
        promptGetPremium(err.detail || "VIP talab qilinadi");
      } else {
        alert(err.detail || "Xabar yuborilmadi");
      }
      return;
    }
    document.getElementById("chatInput").value = "";
    pollMatchUpdates();
  }

  function renderChatList() {
    const box = document.getElementById("chatMessagesBox");
    if (!chatMessages.length) return;
    box.innerHTML = chatMessages
      .map(c => `<div style="margin-bottom:4px;"><b>${c.sender_name}${c.has_crown ? " 👑" : ""}:</b> ${c.text}</div>`)
      .join("");
    box.scrollTop = box.scrollHeight;
  }

  function renderMenuStore() {
    const premWrap = document.getElementById("premiumPacksWrap");
    premWrap.innerHTML = "";
    PREMIUM_PACKS.forEach(pk => {
      const div = document.createElement("div");
      div.className = "player-row";
      div.innerHTML = `
        <div><div class="card-title">${pk.label}</div><div class="card-sub">${pk.sub}</div></div>
        <button class="btn gold">Olish</button>
      `;
      div.querySelector("button").addEventListener("click", () => requestPayment("prem", pk.code));
      premWrap.appendChild(div);
    });

    const coinWrap = document.getElementById("coinPacksWrap");
    coinWrap.innerHTML = "";
    COIN_PACKS.forEach(pk => {
      const div = document.createElement("div");
      div.className = "player-row";
      div.innerHTML = `
        <div><div class="card-title">${pk.label}</div><div class="card-sub">${pk.sub}</div></div>
        <button class="btn primary">Sotib olish</button>
      `;
      div.querySelector("button").addEventListener("click", () => requestPayment("coins", pk.code));
      coinWrap.appendChild(div);
    });

    const shopWrap = document.getElementById("shopItemsWrap");
    shopWrap.innerHTML = "";
    SHOP_CATALOG.forEach(item => {
      const owned = (me.owned_items || []).includes(item.key);
      const isEquipped =
        me.active_board === item.key ||
        me.active_pieces === item.key ||
        me.active_effect === item.key;
      const div = document.createElement("div");
      div.className = "player-row";
      div.innerHTML = `
        <div>
          <div class="card-title">${item.title} (${item.price} 🪙)</div>
          <div class="card-sub">${item.desc}</div>
        </div>
        <button class="btn ${owned ? "" : "primary"}"></button>
      `;
      const btn = div.querySelector("button");
      if (isEquipped) {
        btn.textContent = "Faol ✓";
        btn.disabled = true;
      } else if (owned) {
        btn.textContent = "Tanlash";
        btn.addEventListener("click", async () => {
          const r = await fetch(`${API_BASE}/api/shop/equip`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user_id: myUserId, kind: item.kind, item_key: item.key })
          });
          const d = await r.json();
          if (r.ok && d.me) { me = d.me; renderAllUI(); }
        });
      } else {
        btn.textContent = `${item.price} 🪙`;
        btn.addEventListener("click", async () => {
          const r = await fetch(`${API_BASE}/api/shop/buy`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user_id: myUserId, item_key: item.key })
          });
          const d = await r.json();
          if (!r.ok) { alert(d.detail || "Xatolik"); return; }
          if (d.me) { me = d.me; renderAllUI(); }
        });
      }
      shopWrap.appendChild(div);
    });
  }

  async function requestPayment(kind, code) {
    const r = await fetch(`${API_BASE}/api/payment/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: myUserId, user_name: me.name, kind, code })
    });
    const d = await r.json();
    alert(d.message || "So‘rov yuborildi");
  }

  async function loadTop30() {
    const wrap = document.getElementById("top30ListWrap");
    try {
      const r = await fetch(`${API_BASE}/api/leaderboard`);
      const d = await r.json();
      top30Users = d.top30 || [];
      if (!top30Users.length) {
        wrap.innerHTML = `<div class="card-sub">Hozircha o‘yinchilar ro‘yxati bo‘sh.</div>`;
        return;
      }
      wrap.innerHTML = top30Users
        .map((u, i) => `
          <div class="player-row">
            <div style="display:flex;align-items:center;">
              <span class="rank-num">${i + 1}</span>
              <div>
                <div class="card-title">${formatPlayerDisplay(u.name, u.is_premium, u.has_crown)}</div>
                <div class="card-sub">Onlayn g‘alaba: ${u.online_wins} ${u.region ? "· " + u.region : ""}</div>
              </div>
            </div>
            <span class="badge-pill">${u.elo} ELO</span>
          </div>
        `)
        .join("");
    } catch (_) {
      wrap.innerHTML = `<div class="card-sub">TOP-30 yuklanmadi.</div>`;
    }
  }

  async function syncAll() {
    try {
      const r = await fetch(`${API_BASE}/api/presence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: myUserId, name: me.full_name, region: me.region })
      });
      if (!r.ok) return;
      const d = await r.json();
      if (d.me) {
        me = {
          ...d.me,
          active_board:
            d.me.active_board === "board_emerald" && !d.me.owned_items.includes("board_emerald")
              ? "board_wood"
              : d.me.active_board
        };
      }
      onlinePlayers = d.online_players || [];
      incomingChallenges = d.incoming_challenges || [];
      if (d.active_match && (!activeMatch || activeMatch.id !== d.active_match.id)) {
        attachMatch(d.active_match);
      } else {
        renderAllUI();
      }
    } catch (_) {}
  }

  async function pollMatchUpdates() {
    if (!activeMatch) return;
    try {
      const r = await fetch(`${API_BASE}/api/match/${activeMatch.id}`);
      if (!r.ok) return;
      const d = await r.json();
      const m = d.match;
      if (!m) return;

      const srvMoves = m.moves || [];
      if (srvMoves.length > lastSyncedMoveCount) {
        const fresh = srvMoves.slice(lastSyncedMoveCount);
        lastSyncedMoveCount = srvMoves.length;
        for (const mv of fresh) {
          if (Number(mv.user_id) !== myUserId) {
            makeChessMove(Number(mv.fromR), Number(mv.fromC), Number(mv.toR), Number(mv.toC), true);
          }
        }
      }

      const srvChat = m.chat || [];
      if (srvChat.length !== lastSyncedChatCount) {
        lastSyncedChatCount = srvChat.length;
        chatMessages = srvChat;
        renderChatList();
        renderAllUI();
      }
    } catch (_) {}
  }

  document.getElementById("profRegionSelect").addEventListener("change", async e => {
    const r = await fetch(`${API_BASE}/api/profile/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: myUserId, region: e.target.value })
    });
    const d = await r.json();
    if (r.ok && d.me) { me = d.me; renderAllUI(); }
  });

  document.getElementById("saveVipProfileBtn").addEventListener("click", async () => {
    if (!me.is_premium) {
      promptGetPremium("VIP profil sozlamalari faqat VIP obunachilar uchun!");
      return;
    }
    const r = await fetch(`${API_BASE}/api/profile/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: myUserId,
        custom_name: document.getElementById("vipCustomNameInput").value,
        avatar_url: document.getElementById("vipAvatarUrlInput").value,
        hide_losses: document.getElementById("vipHideLossesCheck").checked
      })
    });
    const d = await r.json();
    if (!r.ok) { alert(d.detail || "Xatolik"); return; }
    if (d.me) { me = d.me; renderAllUI(); alert("VIP profil saqlandi!"); }
  });

  async function startQuickQueue() {
    document.getElementById("queueStatusText").textContent = "Onlayn raqib qidirilmoqda...";
    const r = await fetch(`${API_BASE}/api/quick-match`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: myUserId, minutes: 5 })
    });
    const d = await r.json();
    if (d.matched && d.match) {
      document.getElementById("queueStatusText").textContent = "Raqib topildi! O‘yin boshlandi.";
      attachMatch(d.match);
    } else {
      document.getElementById("queueStatusText").textContent = "Navbatdasiz — onlayn raqib kutilmoqda...";
    }
  }

  document.getElementById("randomOnlineBtn").addEventListener("click", startQuickQueue);
  document.getElementById("joinTournamentBtn").addEventListener("click", () => {
    switchTab("tabGame");
    startQuickQueue();
  });

  document.getElementById("startBotBtn").addEventListener("click", () => {
    if (!me.is_premium) {
      promptGetPremium("Botlar faqat VIP obunachilarga ochiq!");
      return;
    }
    if (selectedBotLevel > me.unlocked_bot_level) {
      alert(`Avval ${me.unlocked_bot_level}-bosqich botini yuting.`);
      return;
    }
    activeBot = BOT_LEVELS.find(b => b.level === selectedBotLevel) || BOT_LEVELS[0];
    activeMatch = null;
    myColor = "w";
    document.getElementById("oppTitleLine").textContent = `${activeBot.name} (Qora Bot)`;
    document.getElementById("oppMetaLine").textContent = `${activeBot.elo} ELO · VIP Bot`;
    resetBoard();
    renderAllUI();
    switchTab("tabGame");
  });

  document.getElementById("inviteFriendBtn").addEventListener("click", () => {
    const link = `https://t.me/shaxmatarena_bot?startapp=chess_${myUserId}`;
    const txt = `Shaxmat Arena'da onlayn shaxmat o‘ynaymiz! ${link}`;
    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(txt)}`);
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(txt).catch(() => {});
      alert("Taklif havolasi nusxalandi!");
    }
  });

  document.getElementById("prevMoveBtn").addEventListener("click", () => {
    if (viewIndex > 0) { viewIndex -= 1; selected = null; renderBoard(); updateHistoryButtons(); }
  });
  document.getElementById("nextMoveBtn").addEventListener("click", () => {
    if (viewIndex < snapshots.length - 1) { viewIndex += 1; selected = null; renderBoard(); updateHistoryButtons(); }
  });
  document.getElementById("resignMatchBtn").addEventListener("click", () => {
    if (!gameOver) endMatch("Siz taslim bo‘ldingiz", "loss");
  });
  document.getElementById("resetLocalBoardBtn").addEventListener("click", () => {
    activeMatch = null;
    activeBot = null;
    myColor = "w";
    document.getElementById("oppTitleLine").textContent = "Raqib (Qora)";
    document.getElementById("oppMetaLine").textContent = "Onlayn yoki mashq doskasi";
    resetBoard();
    renderAllUI();
  });

  document.getElementById("sendChatBtn").addEventListener("click", () => {
    sendMatchChat(document.getElementById("chatInput").value, "text");
  });

  document.getElementById("admApplyGrantBtn").addEventListener("click", async () => {
    const targetId = Number(document.getElementById("admTargetUidInput").value);
    const coinsVal = Number(document.getElementById("admCoinsInput").value || "0");
    const premSel = document.getElementById("admPremSelect").value;
    const premBool = premSel === "true" ? true : premSel === "false" ? false : null;
    if (!targetId) return;

    const r = await fetch(`${API_BASE}/api/admin/grant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        admin_id: myUserId,
        target_user_id: targetId,
        add_coins: coinsVal,
        set_premium: premBool
      })
    });
    const d = await r.json();
    if (r.ok && d.target) {
      document.getElementById("admGrantResultText").textContent =
        `Saqlandi: ${d.target.name} · ${d.target.coins} 🪙 · VIP: ${d.target.is_premium ? "HA" : "YO‘Q"}`;
      if (d.target.user_id === myUserId) {
        me = d.target;
        renderAllUI();
      }
    }
  });

  const urlTab = new URLSearchParams(window.location.search).get("tab");
  if (urlTab === "game") switchTab("tabGame");
  else if (urlTab === "rating") switchTab("tabRating");
  else if (urlTab === "menu") switchTab("tabMenu");

  resetBoard();
  renderAllUI();
  syncAll();
  setInterval(syncAll, 4000);
  setInterval(pollMatchUpdates, 1500);
})();
