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
    let saved = localStorage.getItem("sa_local_uid");
    if (!saved) {
      saved = String(Math.floor(100000 + Math.random() * 899999));
      localStorage.setItem("sa_local_uid", saved);
    }
    return Number(saved);
  }

  const myUserId = Number(getOrCreateUserId());
  const defaultDisplayName = tgUser
    ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ")
    : `O‘yinchi #${myUserId}`;
  const myUsername = tgUser && tgUser.username ? tgUser.username : "";

  const BOT_LEVELS = [
    { id: 1, tier: "Boshlang‘ich pog‘ona", name: "Qunduz amaki", emoji: "🦫", elo: 850, depth: 1, blunder: 0.35, quote: "Men o‘rganishga qulay qilib sekin o‘ynayman!" },
    { id: 2, tier: "Boshlang‘ich pog‘ona", name: "Shum bola", emoji: "👦", elo: 980, depth: 1, blunder: 0.25, quote: "Qani ko‘ramiz, yurishlarimni payqaysizmi?" },
    { id: 3, tier: "Boshlang‘ich pog‘ona", name: "Anzirat xola", emoji: "👵", elo: 1120, depth: 2, blunder: 0.16, quote: "Ehtiyot bo‘ling, donalaringizga ko‘z-quloq bo‘ling!" },
    { id: 4, tier: "Havaskor pog‘ona", name: "Klub Ustasi", emoji: "🎓", elo: 1320, depth: 2, blunder: 0.08, quote: "Markazni olgan va donani tekin bermagan yutadi." },
    { id: 5, tier: "Havaskor pog‘ona", name: "Toshkent Blitseri", emoji: "⚡", elo: 1520, depth: 2, blunder: 0.04, quote: "Aniq zarbalar va tezkor qarorlarga tayyormisiz?" },
    { id: 6, tier: "Havaskor pog‘ona", name: "Taktik Strateg", emoji: "🧠", elo: 1720, depth: 3, blunder: 0.02, quote: "Har bir yurishni hisoblab, xatoni kamaytiraman." },
    { id: 7, tier: "Grossmeyster va Jahon darajasi", name: "Nodirbek Yakubboev", emoji: "🇺🇿", elo: 1980, depth: 3, blunder: 0.01, quote: "Yuqori aniqlik va keskin taktik hisob bilan o‘ynaymiz!" },
    { id: 8, tier: "Grossmeyster va Jahon darajasi", name: "Javohir Sindarov", emoji: "♟️", elo: 2180, depth: 3, blunder: 0.005, quote: "Donalar xavfsizligi va aniq hisob ustuvor." },
    { id: 9, tier: "Grossmeyster va Jahon darajasi", name: "Nodirbek Abdusattorov", emoji: "👑", elo: 2380, depth: 3, blunder: 0.0, quote: "Oxirigacha aniq va kurashchan o‘ynayman!" },
    { id: 10, tier: "Grossmeyster va Jahon darajasi", name: "Jahon Chempioni AI", emoji: "🏆", elo: 2550, depth: 4, blunder: 0.0, quote: "Eng yuqori aniqlik! Donani bekor bermayman." }
  ];

  function getTitleByElo(elo) {
    if (elo >= 2500) return "GM";
    if (elo >= 2300) return "IM";
    if (elo >= 2100) return "FM";
    if (elo >= 1900) return "CM";
    if (elo >= 1750) return "I razryad";
    if (elo >= 1600) return "II razryad";
    if (elo >= 1450) return "III razryad";
    return "Yangi";
  }

  function calcEloChange(myElo, oppElo, outcome) {
    const score = outcome === "win" ? 1 : outcome === "draw" ? 0.5 : 0;
    const expected = 1 / (1 + Math.pow(10, (oppElo - myElo) / 400));
    const k = myElo >= 2400 ? 16 : 24;
    const delta = Math.round(k * (score - expected));
    return Math.max(800, myElo + delta);
  }

  const params = new URLSearchParams(window.location.search);
  const bodyDefaultMode = document.body.getAttribute("data-default-mode");
  const initialMode =
    params.get("mode") === "checkers" || bodyDefaultMode === "checkers" ? "checkers" : "chess";

  let mode = initialMode;
  let activeScreen = "screenProfile";
  let playAgainstBot = false;
  let selectedSec = 300;
  let backendOnline = false;
  let livePlayers = [];
  let incomingChallenges = [];
  let sentChallengeTo = new Set();
  let currentMatchId = null;
  let myLiveColor = "w";
  let lastSyncedMoveCount = 0;

  let customName = localStorage.getItem("sa_custom_name") || defaultDisplayName;
  let chessElo = Number(localStorage.getItem("sa_chess_elo") || "1500");
  let checkersElo = Number(localStorage.getItem("sa_checkers_elo") || "1500");
  let liveHumanWins = Number(localStorage.getItem("sa_live_human_wins") || "0");
  let unlockedLevel = Number(localStorage.getItem("sa_unlocked_level") || "1");
  let selectedBotId = Number(localStorage.getItem("sa_selected_bot") || "1");

  function saveLocalStats() {
    localStorage.setItem("sa_custom_name", customName);
    localStorage.setItem("sa_chess_elo", String(chessElo));
    localStorage.setItem("sa_checkers_elo", String(checkersElo));
    localStorage.setItem("sa_live_human_wins", String(liveHumanWins));
    localStorage.setItem("sa_unlocked_level", String(unlockedLevel));
    localStorage.setItem("sa_selected_bot", String(selectedBotId));
  }

  function currentElo() {
    return mode === "chess" ? chessElo : checkersElo;
  }

  function currentRankTitle() {
    return getTitleByElo(currentElo());
  }

  function getSelectedBot() {
    return BOT_LEVELS.find(b => b.id === selectedBotId) || BOT_LEVELS[0];
  }

  const root = document.getElementById("appRoot");
  root.innerHTML = `
    <section class="screen active" id="screenProfile">
      <div class="profile-hero">
        <div class="hero-top-actions">
          <button class="icon-circle-btn" id="heroShareBtn" title="Ulashish">↗</button>
          <button class="icon-circle-btn" id="heroInviteMsgBtn" title="Taklif">✉</button>
          <button class="icon-circle-btn" id="heroEditNameBtn" title="Ismni o‘zgartirish">⚙</button>
        </div>
        <div class="hero-center">
          <div class="hero-avatar" id="heroAvatar">S</div>
          <div class="crown-pill" id="heroCrownPill">👑 0 · 0/30</div>
          <div class="hero-name-line">
            <span class="rank-prefix" id="heroRankBadge">[Yangi]</span>
            <span id="heroDisplayName">${customName}</span>
            <span id="heroPencil" style="cursor:pointer;font-size:14px;">✏️</span>
          </div>
          <div class="online-badge">● Onlayn · <span id="heroEloText">1500 ELO</span></div>
        </div>
      </div>

      <div class="game-switch-row">
        <button class="game-mode-btn checkers ${mode === "checkers" ? "active" : ""}" id="btnSwitchCheckers">
          <span>⚫</span><span>Shashka</span>
        </button>
        <button class="game-mode-btn chess ${mode === "chess" ? "active" : ""}" id="btnSwitchChess">
          <span>♟</span><span>Shaxmat</span>
        </button>
      </div>

      <div class="card">
        <div class="section-header">
          <div class="card-title" id="crownCardTitle">👑 Toj darajasi: 0 — Keyingi tojgacha 30 ta jonli g‘alaba</div>
          <span class="badge-pill" id="crownCounterBadge">0 / 30</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" id="crownProgressBar" style="width:0%"></div>
        </div>
        <div class="card-sub">Jonli o‘yinchilar ustidan har 30 g‘alaba Toj darajasini +1 ko‘taradi.</div>
      </div>

      <button class="action-card" id="shareTelegramCard">
        <div class="action-left">
          <div class="action-icon" style="background:#e0f2fe;color:#0284c7;">✈️</div>
          <div>
            <div class="card-title">Telegram’da ulashish</div>
            <div class="card-sub">Do‘stlaringizga taklif havolasini yuboring va birga o‘ynang</div>
          </div>
        </div>
        <span>›</span>
      </button>

      <button class="action-card" id="shareInstagramCard">
        <div class="action-left">
          <div class="action-icon" style="background:#fce7f3;color:#db2777;">📸</div>
          <div>
            <div class="card-title">Instagram’da ulashish</div>
            <div class="card-sub">Natija va havolani Instagram story yoki sahifada ulashing</div>
          </div>
        </div>
        <span>›</span>
      </button>

      <button class="action-card" id="groupTourneyCard">
        <div class="action-left">
          <div class="action-icon" style="background:#fef3c7;color:#d97706;">🏆</div>
          <div>
            <div class="card-title">Guruhingizda turnir o‘tkazing</div>
            <div class="card-sub">Telegram guruhingiz uchun tezkor Shaxmat / Shashka bellashuvi</div>
          </div>
        </div>
        <span>›</span>
      </button>
    </section>

    <section class="screen" id="screenGameLobby">
      <div class="card">
        <div class="section-header">
          <div>
            <div class="section-title" id="lobbyModeHeading">Shaxmat Arenasi</div>
            <div class="card-sub" id="lobbyLiveSummary">Jonli ulanmoqda...</div>
          </div>
          <span class="badge-pill" id="lobbyRankElo">Yangi · 1500</span>
        </div>
      </div>

      <div class="duo-grid">
        <button class="duo-btn duo-friend" id="lobbyInviteFriendBtn">
          <div>
            <div style="font-size:14px;font-weight:800;">Do‘st bilan o‘ynash</div>
            <div style="font-size:11px;opacity:0.92;margin-top:3px;">Havola yuboring — do‘stingiz kirsa, o‘yin boshlanadi</div>
          </div>
          <div style="font-size:11px;font-weight:800;margin-top:8px;">Ulashish →</div>
        </button>

        <button class="duo-btn duo-bot" id="lobbyOpenBotsBtn">
          <div>
            <div style="font-size:14px;font-weight:800;">Bot bilan o‘ynash</div>
            <div style="font-size:11px;opacity:0.92;margin-top:3px;" id="lobbyBotPreview">1-daraja · Qunduz amaki (850 ELO)</div>
          </div>
          <div style="font-size:11px;font-weight:800;margin-top:8px;" id="lobbyBotOpenText">Ochiq: 1 / 10 →</div>
        </button>
      </div>

      <div class="online-play-box">
        <div style="font-size:15px;font-weight:800;">Tasodifiy jonli o‘yin</div>
        <div class="time-pills">
          <button class="time-pill" data-sec="60">1m</button>
          <button class="time-pill" data-sec="180">3m</button>
          <button class="time-pill active" data-sec="300">5m</button>
          <button class="time-pill" data-sec="600">10m</button>
        </div>
        <button class="online-play-btn" id="startRandomOnlineBtn">Jonli raqib bilan o‘ynash</button>
      </div>

      <div class="card" id="incomingChallengesCard" style="display:none;">
        <div class="card-title" style="margin-bottom:6px;">⚡ Kelgan o‘yin takliflari</div>
        <div id="incomingChallengesBody"></div>
      </div>

      <div class="card">
        <div class="section-header" style="margin-bottom:6px;">
          <div class="card-title">Jonli o‘yinchilar</div>
          <span class="badge-pill" id="onlineCountBadge">0 online</span>
        </div>
        <div id="onlinePlayersBody">
          <div class="card-sub">Jonli foydalanuvchilar tekshirilmoqda...</div>
        </div>
      </div>

      <div class="player-bar">
        <div>
          <div class="card-title" id="topOpponentName">Raqib (Qora)</div>
          <div class="card-sub" id="topOpponentMeta">ELO 1500</div>
        </div>
        <div class="timer" id="blackClock">05:00</div>
      </div>

      <div class="board-wrap">
        <div class="board" id="boardGrid"></div>
      </div>

      <div class="player-bar">
        <div>
          <div class="card-title" id="bottomSelfName">[Yangi] ${customName}</div>
          <div class="card-sub" id="bottomSelfMeta">ELO 1500 · Toj 👑 0</div>
        </div>
        <div class="timer active" id="whiteClock">05:00</div>
      </div>

      <div class="card" style="text-align:center;font-weight:800;" id="gameStatusText">Oqlar yurishi</div>

      <div class="actions-4">
        <button class="btn" id="prevMoveBtn">← Oldingi</button>
        <button class="btn" id="nextMoveBtn">Keyingi →</button>
        <button class="btn danger" id="resignBtn">Taslim</button>
        <button class="btn primary" id="newGameBtn">Yangi</button>
      </div>

      <div class="card card-sub" id="moveHistoryText">Yurishlar tarixi bo‘sh</div>
    </section>

    <section class="screen" id="screenTournament">
      <div class="card">
        <div class="section-title">🤖 10 bosqichli Botlar & Turnir</div>
        <div class="card-sub" id="botQuoteBox">Darajani tanlang va o‘yinni boshlang.</div>
        <button class="btn primary" style="width:100%;margin-top:8px;padding:10px;" id="startBotMatchBtn">Tanlangan bot bilan o‘ynash</button>
      </div>
      <div id="botsListWrap"></div>
    </section>

    <section class="screen" id="screenRating">
      <div class="card">
        <div class="section-title">📊 Reyting va Toj jadvali</div>
        <div class="card-sub">Boshlang‘ich reyting: 1500 ELO · Har 30 jonli g‘alaba = +1 Toj (👑)</div>
      </div>
      <div class="card" id="leaderboardWrap">Yuklanmoqda...</div>
    </section>

    <section class="screen" id="screenMenu">
      <div class="card">
        <div class="section-title">☰ Tezkor bo‘limlar</div>
        <div class="card-sub">Shaxmat va Shashkani alohida havola orqali ochish</div>
      </div>
      <a class="action-card" href="./chess.html" style="text-decoration:none;">
        <div class="action-left">
          <div class="action-icon" style="background:#dbeafe;color:#1d4ed8;">♟</div>
          <div>
            <div class="card-title">Alohida Shaxmat sahifasi</div>
            <div class="card-sub">chess.html · Shaxmat reytingi va 10 bot</div>
          </div>
        </div>
        <span>›</span>
      </a>
      <a class="action-card" href="./checkers.html" style="text-decoration:none;">
        <div class="action-left">
          <div class="action-icon" style="background:#f3e8ff;color:#7e22ce;">⚫</div>
          <div>
            <div class="card-title">Alohida Shashka sahifasi</div>
            <div class="card-sub">checkers.html · Shashka reytingi va botlar</div>
          </div>
        </div>
        <span>›</span>
      </a>
    </section>
  `;

  const navHtml = `
    <nav class="bottom-nav">
      <button class="nav-btn active" data-screen="screenProfile"><span>👤</span><span>Profil</span></button>
      <button class="nav-btn" data-screen="screenGameLobby">
        <span class="nav-dot" id="challengeDot">0</span>
        <span>♟</span><span>O‘yin</span>
      </button>
      <button class="nav-btn" data-screen="screenTournament"><span>🏆</span><span>Turnir</span></button>
      <button class="nav-btn" data-screen="screenRating"><span>📊</span><span>Reyting</span></button>
      <button class="nav-btn" data-screen="screenMenu"><span>☰</span><span>Menyu</span></button>
    </nav>
  `;
  document.body.insertAdjacentHTML("beforeend", navHtml);

  function switchScreen(screenId) {
    activeScreen = screenId;
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    const target = document.getElementById(screenId);
    if (target) target.classList.add("active");
    document.querySelectorAll(".nav-btn").forEach(b => {
      b.classList.toggle("active", b.getAttribute("data-screen") === screenId);
    });
    if (screenId === "screenRating") loadLeaderboard();
  }

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => switchScreen(btn.getAttribute("data-screen")));
  });

  function refreshProfileAndHeader() {
    const rank = currentRankTitle();
    const elo = currentElo();
    const cLevel = Math.floor(liveHumanWins / 30);
    const cProg = liveHumanWins % 30;
    const pct = Math.min(100, Math.round((cProg / 30) * 100));

    document.getElementById("heroAvatar").textContent = (customName || "O")[0].toUpperCase();
    document.getElementById("heroCrownPill").textContent = `👑 ${cLevel} · ${cProg}/30`;
    document.getElementById("heroRankBadge").textContent = `[${rank}]`;
    document.getElementById("heroDisplayName").textContent = customName;
    document.getElementById("heroEloText").textContent = `${elo} ELO`;

    document.getElementById("crownCardTitle").textContent =
      `👑 Toj darajasi: ${cLevel} — Keyingi tojgacha ${30 - cProg} ta jonli g‘alaba`;
    document.getElementById("crownCounterBadge").textContent = `${cProg} / 30`;
    document.getElementById("crownProgressBar").style.width = `${pct}%`;

    document.getElementById("btnSwitchCheckers").classList.toggle("active", mode === "checkers");
    document.getElementById("btnSwitchChess").classList.toggle("active", mode === "chess");

    document.getElementById("lobbyModeHeading").textContent =
      mode === "chess" ? "♟ Shaxmat Arenasi" : "⚫ Shashka Arenasi";
    document.getElementById("lobbyRankElo").textContent = `${rank} · ${elo}`;

    const bot = getSelectedBot();
    document.getElementById("lobbyBotPreview").textContent =
      `${bot.id}-daraja · ${bot.name} (${bot.elo} ELO)`;
    document.getElementById("lobbyBotOpenText").textContent =
      `Ochiq: ${unlockedLevel} / ${BOT_LEVELS.length} →`;

    document.getElementById("bottomSelfName").textContent = `[${rank}] ${customName}`;
    document.getElementById("bottomSelfMeta").textContent = `ELO ${elo} · Toj 👑 ${cLevel}`;

    const dot = document.getElementById("challengeDot");
    dot.textContent = String(incomingChallenges.length);
    dot.classList.toggle("show", incomingChallenges.length > 0);
  }

  function editNamePrompt() {
    const nextName = prompt("Yangi ismingizni kiriting:", customName);
    if (nextName && nextName.trim()) {
      customName = nextName.trim().slice(0, 32);
      saveLocalStats();
      refreshProfileAndHeader();
      syncPresence();
    }
  }

  document.getElementById("heroEditNameBtn").addEventListener("click", editNamePrompt);
  document.getElementById("heroPencil").addEventListener("click", editNamePrompt);

  function getInviteLink() {
    return `https://t.me/shaxmatarena_bot?startapp=inv_${myUserId}_${mode}`;
  }

  function shareOnTelegram() {
    const link = getInviteLink();
    const gameLabel = mode === "chess" ? "Shaxmat" : "Shashka";
    const text = `Shaxmat Arena'da ${gameLabel} o‘ynaymiz! [${currentRankTitle()}] ${customName} (${currentElo()} ELO)`;
    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink(
        `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`
      );
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(`${text}\n${link}`).catch(() => {});
      alert("Telegram ulashish matni va havolasi nusxalandi!");
    }
  }

  function shareOnInstagram() {
    const gameLabel = mode === "chess" ? "Shaxmat" : "Shashka";
    const msg = `${gameLabel} Arenada [${currentRankTitle()}] ${customName} · ${currentElo()} ELO · 👑 ${Math.floor(liveHumanWins / 30)} — ${getInviteLink()}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(msg).catch(() => {});
    }
    alert("Instagram uchun matn va havola nusxalandi!");
  }

  document.getElementById("shareTelegramCard").addEventListener("click", shareOnTelegram);
  document.getElementById("heroShareBtn").addEventListener("click", shareOnTelegram);
  document.getElementById("heroInviteMsgBtn").addEventListener("click", shareOnTelegram);
  document.getElementById("lobbyInviteFriendBtn").addEventListener("click", shareOnTelegram);
  document.getElementById("shareInstagramCard").addEventListener("click", shareOnInstagram);
  document.getElementById("groupTourneyCard").addEventListener("click", shareOnTelegram);

  function selectGameMode(newMode) {
    mode = newMode === "checkers" ? "checkers" : "chess";
    currentMatchId = null;
    playAgainstBot = false;
    refreshProfileAndHeader();
    renderBotsScreen();
    resetBoardGame();
    syncPresence();
  }

  document.getElementById("btnSwitchChess").addEventListener("click", () => selectGameMode("chess"));
  document.getElementById("btnSwitchCheckers").addEventListener("click", () => selectGameMode("checkers"));
  document.getElementById("lobbyOpenBotsBtn").addEventListener("click", startBotGameNow);

  document.querySelectorAll(".time-pill").forEach(pill => {
    pill.addEventListener("click", () => {
      selectedSec = Number(pill.getAttribute("data-sec") || "300");
      document.querySelectorAll(".time-pill").forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
    });
  });

  function renderBotsScreen() {
    const bot = getSelectedBot();
    document.getElementById("botQuoteBox").textContent =
      `${bot.name} (${bot.elo} ELO): "${bot.quote}"`;
    const wrap = document.getElementById("botsListWrap");
    wrap.innerHTML = "";
    const grid = document.createElement("div");
    grid.className = "bot-grid";

    BOT_LEVELS.forEach(b => {
      const unlocked = b.id <= unlockedLevel;
      const tile = document.createElement("button");
      tile.className = `bot-tile ${b.id === selectedBotId ? "selected" : ""} ${!unlocked ? "locked" : ""}`;
      tile.innerHTML = `
        <div style="font-size:10px;font-weight:800;color:#6d28d9;">${unlocked ? `${b.id}-bosqich` : "🔒 Yopiq"}</div>
        <div style="font-size:22px;">${b.emoji}</div>
        <div style="font-size:12px;font-weight:800;">${b.name}</div>
        <div style="font-size:11px;color:#64748b;font-weight:700;">${b.elo} ELO</div>
      `;
      tile.addEventListener("click", () => {
        if (!unlocked) {
          alert(`${b.id}-darajani ochish uchun avval ${b.id - 1}-darajadagi botni yuting!`);
          return;
        }
        selectedBotId = b.id;
        saveLocalStats();
        refreshProfileAndHeader();
        renderBotsScreen();
      });
      grid.appendChild(tile);
    });
    wrap.appendChild(grid);
  }

  function startBotGameNow() {
    const bot = getSelectedBot();
    playAgainstBot = true;
    currentMatchId = null;
    myLiveColor = "w";
    document.getElementById("topOpponentName").textContent = `${bot.name} (Qora Bot)`;
    document.getElementById("topOpponentMeta").textContent = `${bot.id}-daraja · ${bot.elo} ELO`;
    resetBoardGame();
    switchScreen("screenGameLobby");
  }

  document.getElementById("startBotMatchBtn").addEventListener("click", startBotGameNow);

  async function syncPresence() {
    try {
      const res = await fetch(`${API_BASE}/api/presence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: myUserId,
          name: customName,
          username: myUsername,
          mode,
        }),
      });
      if (!res.ok) throw new Error("presence failed");
      const data = await res.json();
      backendOnline = true;
      livePlayers = data.online_players || [];
      incomingChallenges = data.incoming_challenges || [];
      if (data.me) {
        if (typeof data.me.chess_elo === "number") chessElo = data.me.chess_elo;
        if (typeof data.me.checkers_elo === "number") checkersElo = data.me.checkers_elo;
        if (typeof data.me.live_human_wins === "number") liveHumanWins = data.me.live_human_wins;
        saveLocalStats();
      }
      document.getElementById("lobbyLiveSummary").textContent =
        `Jonli: ${livePlayers.length + 1} ta o‘yinchi · Siz: Online`;
      document.getElementById("onlineCountBadge").textContent = `${livePlayers.length} online`;
      renderOnlinePlayers();
      renderChallenges();
      refreshProfileAndHeader();
      if (data.active_match && data.active_match.id !== currentMatchId) {
        startLiveMatch(data.active_match);
      }
    } catch (_) {
      backendOnline = false;
      document.getElementById("lobbyLiveSummary").textContent =
        "Server kutilmoqda · Bot o‘yini tayyor";
      document.getElementById("onlineCountBadge").textContent = "0 online";
      renderOnlinePlayers();
      refreshProfileAndHeader();
    }
  }

  function renderOnlinePlayers() {
    const body = document.getElementById("onlinePlayersBody");
    if (!livePlayers.length) {
      body.innerHTML = `<div class="card-sub">Hozircha boshqa jonli o‘yinchi yo‘q. Do‘stingizga havola yuboring yoki Bot bilan o‘ynang.</div>`;
      return;
    }
    body.innerHTML = "";
    livePlayers.forEach(p => {
      const pRank = getTitleByElo(p.elo || 1500);
      const sent = sentChallengeTo.has(p.user_id);
      const row = document.createElement("div");
      row.className = "player-row-item";
      row.innerHTML = `
        <div>
          <div class="card-title">[${pRank}] ${p.name}</div>
          <div class="card-sub">${p.elo || 1500} ELO · ${p.status === "in_game" ? "O‘yinda" : "Online"}</div>
        </div>
        <button class="btn primary" ${sent ? "disabled" : ""}>${sent ? "Taklif ketdi ✓" : "Taklif"}</button>
      `;
      row.querySelector("button").addEventListener("click", async () => {
        if (!backendOnline) return;
        const r = await fetch(`${API_BASE}/api/challenge/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from_id: myUserId,
            to_id: p.user_id,
            mode,
            minutes: Math.max(1, Math.round(selectedSec / 60)),
          }),
        });
        if (r.ok) {
          sentChallengeTo.add(p.user_id);
          renderOnlinePlayers();
        }
      });
      body.appendChild(row);
    });
  }

  function renderChallenges() {
    const card = document.getElementById("incomingChallengesCard");
    const body = document.getElementById("incomingChallengesBody");
    if (!incomingChallenges.length) {
      card.style.display = "none";
      return;
    }
    card.style.display = "block";
    body.innerHTML = "";
    incomingChallenges.forEach(c => {
      const row = document.createElement("div");
      row.className = "player-row-item";
      row.innerHTML = `
        <div>
          <div class="card-title">[${getTitleByElo(c.from_elo || 1500)}] ${c.from_name}</div>
          <div class="card-sub">${c.mode === "chess" ? "Shaxmat" : "Shashka"} · ${c.minutes}m</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn primary" data-act="accept">Qabul</button>
          <button class="btn danger" data-act="decline">Rad</button>
        </div>
      `;
      row.querySelector('[data-act="accept"]').addEventListener("click", () => respondChallenge(c.id, "accept"));
      row.querySelector('[data-act="decline"]').addEventListener("click", () => respondChallenge(c.id, "decline"));
      body.appendChild(row);
    });
  }

  async function respondChallenge(challengeId, action) {
    const res = await fetch(`${API_BASE}/api/challenge/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challenge_id: challengeId, user_id: myUserId, action }),
    });
    const data = await res.json();
    if (res.ok && action === "accept" && data.match) {
      startLiveMatch(data.match);
    }
    syncPresence();
  }

  document.getElementById("startRandomOnlineBtn").addEventListener("click", async () => {
    if (!backendOnline) {
      alert("Jonli server bilan aloqa kutilmoqda. Hozircha Bot bilan o‘ynab ko‘ring.");
      return;
    }
    const res = await fetch(`${API_BASE}/api/quick-match`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: myUserId,
        mode,
        minutes: Math.max(1, Math.round(selectedSec / 60)),
      }),
    });
    const data = await res.json();
    if (data.matched && data.match) startLiveMatch(data.match);
    else alert("Jonli raqib navbatiga qo‘shildingiz!");
  });

  function startLiveMatch(match) {
    playAgainstBot = false;
    currentMatchId = match.id;
    lastSyncedMoveCount = 0;
    const isWhite = Number(match.white_id) === Number(myUserId);
    myLiveColor = isWhite ? "w" : "b";
    const oppName = isWhite ? match.black_name : match.white_name;
    const oppElo = isWhite ? match.black_elo : match.white_elo;
    document.getElementById("topOpponentName").textContent = `[${getTitleByElo(oppElo)}] ${oppName}`;
    document.getElementById("topOpponentMeta").textContent =
      `${oppElo} ELO · Jonli (${myLiveColor === "w" ? "Siz: Oqlar" : "Siz: Qoralar"})`;
    resetBoardGame();
    document.getElementById("gameStatusText").textContent =
      turn === myLiveColor ? "Sizning yurishingiz!" : "Raqib yurishini kuting...";
    switchScreen("screenGameLobby");
  }

  async function pollLiveMatch() {
    if (!currentMatchId || playAgainstBot) return;
    try {
      const res = await fetch(`${API_BASE}/api/match/${currentMatchId}`);
      if (!res.ok) return;
      const data = await res.json();
      const match = data.match || data;
      const serverMoves = match.moves || [];
      if (serverMoves.length > lastSyncedMoveCount) {
        const newMoves = serverMoves.slice(lastSyncedMoveCount);
        lastSyncedMoveCount = serverMoves.length;
        for (const mv of newMoves) {
          if (Number(mv.user_id) !== Number(myUserId)) {
            executeMove(Number(mv.fromR), Number(mv.fromC), Number(mv.toR), Number(mv.toC), true);
          }
        }
      }
    } catch (_) {}
  }

  async function loadLeaderboard() {
    const wrap = document.getElementById("leaderboardWrap");
    if (!backendOnline) {
      wrap.innerHTML = `<div class="card-sub">[${currentRankTitle()}] ${customName} — ${currentElo()} ELO · Toj 👑 ${Math.floor(liveHumanWins / 30)}</div>`;
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/leaderboard`);
      const data = await res.json();
      const users = data.users || data.leaderboard || [];
      if (!users.length) {
        wrap.innerHTML = `<div class="card-sub">Hozircha reyting yozuvlari yo‘q.</div>`;
        return;
      }
      wrap.innerHTML = users
        .map((u, idx) => {
          const eloVal = Number(u.elo || 1500);
          const winsVal = Number(u.live_human_wins || u.live_wins || u.wins || 0);
          const crowns = Math.floor(winsVal / 30);
          return `<div class="player-row-item">
            <div>
              <div class="card-title">#${idx + 1} [${getTitleByElo(eloVal)}] ${u.full_name || "O‘yinchi"}</div>
              <div class="card-sub">Jonli g‘alabalar: ${winsVal} · Toj: 👑 ${crowns}</div>
            </div>
            <span class="badge-pill">${eloVal} ELO</span>
          </div>`;
        })
        .join("");
    } catch (_) {
      wrap.innerHTML = `<div class="card-sub">Reytingni yuklab bo‘lmadi.</div>`;
    }
  }

  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const PIECE_VALUES = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };

  function getChessPieceSVG(code) {
    const color = code[0], type = code[1];
    const mainCls = color === "w" ? "piece-white" : "piece-black";
    const detCls = color === "w" ? "piece-white-detail" : "piece-black-detail";
    if (type === "P") return `<svg viewBox="0 0 45 45"><path class="${mainCls}" d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/></svg>`;
    if (type === "R") return `<svg viewBox="0 0 45 45"><g class="${mainCls}"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/></g><path class="${detCls}" d="M12 35.5h21M13 31.5h19M14 29.5h17M14 16.5h17M11 14h23"/></svg>`;
    if (type === "N") return `<svg viewBox="0 0 45 45"><path class="${mainCls}" d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path class="${mainCls}" d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3z"/></svg>`;
    if (type === "B") return `<svg viewBox="0 0 45 45"><g class="${mainCls}"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><circle cx="22.5" cy="8" r="2.5"/></g><path class="${detCls}" d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5"/></svg>`;
    if (type === "Q") return `<svg viewBox="0 0 45 45"><g class="${mainCls}"><circle cx="6" cy="12" r="2"/><circle cx="14" cy="9" r="2"/><circle cx="22.5" cy="8" r="2"/><circle cx="31" cy="9" r="2"/><circle cx="39" cy="12" r="2"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/></g><path class="${detCls}" d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c4-1.5 17-1.5 21 0"/></svg>`;
    return `<svg viewBox="0 0 45 45"><g class="${mainCls}"><path d="M22.5 11.63V6M20 8h5"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/></g><path class="${detCls}" d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"/></svg>`;
  }

  let turn = "w", selected = null, gameOver = false, board = [], moves = [], lastMove = null;
  let whiteTime = 300, blackTime = 300, timerInterval = null;
  let castling = { wK: true, wR0: true, wR7: true, bK: true, bR0: true, bR7: true };
  let enPassant = null, forcedPiece = null;
  let snapshots = [], viewIndex = 0;

  const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const toCoord = (r, c) => `${FILES[c]}${8 - r}`;

  function canUserControlTurn() {
    if (gameOver || viewIndex < snapshots.length - 1) return false;
    if (playAgainstBot) return turn === "w";
    if (currentMatchId) return turn === myLiveColor;
    return true;
  }

  function cloneBoard(b, m) {
    if (m === "chess") return b.map(row => [...row]);
    return b.map(row => row.map(cell => (cell ? { color: cell.color, king: cell.king } : null)));
  }

  function createInitialBoard(m) {
    const b = Array.from({ length: 8 }, () => Array(8).fill(null));
    if (m === "chess") {
      const back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
      for (let c = 0; c < 8; c++) {
        b[0][c] = "b" + back[c]; b[1][c] = "bP"; b[6][c] = "wP"; b[7][c] = "w" + back[c];
      }
    } else {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) b[r][c] = { color: "b", king: false };
      for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) b[r][c] = { color: "w", king: false };
    }
    return b;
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

  function getPseudoChessMoves(b, r, c, epState, castState) {
    const piece = b[r][c];
    if (!piece) return [];
    const color = piece[0], type = piece[1], enemy = color === "w" ? "b" : "w", list = [];
    const addSlide = dirs => {
      for (const [dr, dc] of dirs) {
        let nr = r + dr, nc = c + dc;
        while (inside(nr, nc)) {
          if (!b[nr][nc]) list.push({ r: nr, c: nc });
          else { if (b[nr][nc][0] === enemy) list.push({ r: nr, c: nc, capture: true }); break; }
          nr += dr; nc += dc;
        }
      }
    };
    if (type === "P") {
      const dir = color === "w" ? -1 : 1, startRow = color === "w" ? 6 : 1;
      if (inside(r + dir, c) && !b[r + dir][c]) {
        list.push({ r: r + dir, c, doubleStep: false });
        if (r === startRow && !b[r + 2 * dir][c]) list.push({ r: r + 2 * dir, c, doubleStep: true });
      }
      for (const dc of [-1, 1]) {
        const nr = r + dir, nc = c + dc;
        if (inside(nr, nc) && b[nr][nc] && b[nr][nc][0] === enemy) list.push({ r: nr, c: nc, capture: true });
      }
      if (epState && epState.r === r + dir && Math.abs(epState.c - c) === 1 && epState.capR === r) {
        list.push({ r: epState.r, c: epState.c, enPassant: true, capR: epState.capR, capC: epState.capC, capture: true });
      }
    } else if (type === "N") {
      for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr = r + dr, nc = c + dc;
        if (inside(nr, nc)) {
          if (!b[nr][nc]) list.push({ r: nr, c: nc });
          else if (b[nr][nc][0] === enemy) list.push({ r: nr, c: nc, capture: true });
        }
      }
    } else if (type === "B") addSlide([[-1,-1],[-1,1],[1,-1],[1,1]]);
    else if (type === "R") addSlide([[-1,0],[1,0],[0,-1],[0,1]]);
    else if (type === "Q") addSlide([[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]);
    else if (type === "K") {
      for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]) {
        const nr = r + dr, nc = c + dc;
        if (inside(nr, nc)) {
          if (!b[nr][nc]) list.push({ r: nr, c: nc });
          else if (b[nr][nc][0] === enemy) list.push({ r: nr, c: nc, capture: true });
        }
      }
      if (!isSquareAttacked(b, r, c, enemy)) {
        if (color === "w" && r === 7 && c === 4 && castState.wK) {
          if (castState.wR7 && !b[7][5] && !b[7][6] && b[7][7] === "wR" && !isSquareAttacked(b, 7, 5, enemy) && !isSquareAttacked(b, 7, 6, enemy)) list.push({ r: 7, c: 6, castle: "K" });
          if (castState.wR0 && !b[7][3] && !b[7][2] && !b[7][1] && b[7][0] === "wR" && !isSquareAttacked(b, 7, 3, enemy) && !isSquareAttacked(b, 7, 2, enemy)) list.push({ r: 7, c: 2, castle: "Q" });
        }
        if (color === "b" && r === 0 && c === 4 && castState.bK) {
          if (castState.bR7 && !b[0][5] && !b[0][6] && b[0][7] === "bR" && !isSquareAttacked(b, 0, 5, enemy) && !isSquareAttacked(b, 0, 6, enemy)) list.push({ r: 0, c: 6, castle: "K" });
          if (castState.bR0 && !b[0][3] && !b[0][2] && !b[0][1] && b[0][0] === "bR" && !isSquareAttacked(b, 0, 3, enemy) && !isSquareAttacked(b, 0, 2, enemy)) list.push({ r: 0, c: 2, castle: "Q" });
        }
      }
    }
    return list;
  }

  function simulateChessMove(b, fromR, fromC, moveObj) {
    const nb = b.map(row => [...row]);
    const piece = nb[fromR][fromC];
    nb[moveObj.r][moveObj.c] = piece;
    nb[fromR][fromC] = null;
    if (moveObj.enPassant) nb[moveObj.capR][moveObj.capC] = null;
    if (moveObj.castle === "K") { nb[fromR][5] = nb[fromR][7]; nb[fromR][7] = null; }
    else if (moveObj.castle === "Q") { nb[fromR][3] = nb[fromR][0]; nb[fromR][0] = null; }
    if (piece === "wP" && moveObj.r === 0) nb[moveObj.r][moveObj.c] = "wQ";
    if (piece === "bP" && moveObj.r === 7) nb[moveObj.r][moveObj.c] = "bQ";
    return nb;
  }

  function getLegalChessMovesForBoard(b, color, r, c, epState, castState) {
    const piece = b[r][c];
    if (!piece || piece[0] !== color) return [];
    const enemy = color === "w" ? "b" : "w";
    return getPseudoChessMoves(b, r, c, epState, castState).filter(m => {
      const sim = simulateChessMove(b, r, c, m);
      const kp = findKing(sim, color);
      return kp && !isSquareAttacked(sim, kp.r, kp.c, enemy);
    });
  }

  function getLegalChessMoves(r, c) {
    const p = board[r][c];
    if (!p || p[0] !== turn) return [];
    return getLegalChessMovesForBoard(board, turn, r, c, enPassant, castling);
  }

  function hasAnyLegalChessMove(color) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (board[r][c] && board[r][c][0] === color && getLegalChessMovesForBoard(board, color, r, c, enPassant, castling).length > 0) return true;
    }
    return false;
  }

  function getCheckersCaptures(b, r, c) {
    const piece = b[r][c];
    if (!piece) return [];
    const enemy = piece.color === "w" ? "b" : "w", caps = [];
    if (!piece.king) {
      for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        const mr = r + dr, mc = c + dc, jr = r + 2 * dr, jc = c + 2 * dc;
        if (inside(jr, jc) && b[mr][mc] && b[mr][mc].color === enemy && !b[jr][jc]) {
          caps.push({ r: jr, c: jc, capR: mr, capC: mc, capture: true });
        }
      }
    } else {
      for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        let nr = r + dr, nc = c + dc, foundEnemy = null;
        while (inside(nr, nc)) {
          if (!b[nr][nc]) {
            if (foundEnemy) caps.push({ r: nr, c: nc, capR: foundEnemy.r, capC: foundEnemy.c, capture: true });
          } else {
            if (b[nr][nc].color === piece.color || foundEnemy) break;
            foundEnemy = { r: nr, c: nc };
          }
          nr += dr; nc += dc;
        }
      }
    }
    return caps;
  }

  function getCheckersSteps(b, r, c) {
    const piece = b[r][c];
    if (!piece) return [];
    const steps = [];
    if (!piece.king) {
      const dirs = piece.color === "w" ? [[-1,-1],[-1,1]] : [[1,-1],[1,1]];
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (inside(nr, nc) && !b[nr][nc]) steps.push({ r: nr, c: nc, capture: false });
      }
    } else {
      for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        let nr = r + dr, nc = c + dc;
        while (inside(nr, nc) && !b[nr][nc]) { steps.push({ r: nr, c: nc, capture: false }); nr += dr; nc += dc; }
      }
    }
    return steps;
  }

  function anyColorHasCapture(color) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (board[r][c] && board[r][c].color === color && getCheckersCaptures(board, r, c).length > 0) return true;
    }
    return false;
  }

  function getLegalCheckersMoves(r, c) {
    const piece = board[r][c];
    if (!piece || piece.color !== turn) return [];
    if (forcedPiece && (forcedPiece.r !== r || forcedPiece.c !== c)) return [];
    const caps = getCheckersCaptures(board, r, c);
    if (forcedPiece || anyColorHasCapture(turn)) return caps;
    return getCheckersSteps(board, r, c);
  }

  function hasAnyCheckersMove(color) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (board[r][c] && board[r][c].color === color) {
        if (getCheckersCaptures(board, r, c).length > 0 || getCheckersSteps(board, r, c).length > 0) return true;
      }
    }
    return false;
  }

  function validMovesFor(r, c) {
    if (gameOver || viewIndex < snapshots.length - 1) return [];
    return mode === "chess" ? getLegalChessMoves(r, c) : getLegalCheckersMoves(r, c);
  }

  function evaluateChessPosition(b, bot) {
    let score = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (!p) continue;
      const color = p[0], type = p[1];
      let val = PIECE_VALUES[type] || 0;
      if (type === "P") val += color === "b" ? r * 14 : (7 - r) * 14;
      if (r >= 2 && r <= 5 && c >= 2 && c <= 5) val += 18;
      if (bot.id >= 4 && type !== "K") {
        const enemy = color === "w" ? "b" : "w";
        if (isSquareAttacked(b, r, c, enemy)) {
          val -= (PIECE_VALUES[type] || 100) * (bot.id >= 7 ? 0.95 : 0.7);
        }
      }
      score += color === "b" ? val : -val;
    }
    return score;
  }

  function chooseBotMove() {
    const bot = getSelectedBot();
    const all = [];
    if (mode === "chess") {
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        if (board[r][c] && board[r][c][0] === "b") {
          getLegalChessMoves(r, c).forEach(m => all.push({ fromR: r, fromC: c, move: m }));
        }
      }
      if (!all.length) return null;
      if (Math.random() < bot.blunder) return all[Math.floor(Math.random() * all.length)];
      const scored = all.map(item => {
        const afterBot = simulateChessMove(board, item.fromR, item.fromC, item.move);
        let minReply = evaluateChessPosition(afterBot, bot);
        if (bot.depth >= 2) {
          for (let wr = 0; wr < 8; wr++) for (let wc = 0; wc < 8; wc++) {
            if (afterBot[wr][wc] && afterBot[wr][wc][0] === "w") {
              for (const wm of getLegalChessMovesForBoard(afterBot, "w", wr, wc, null, castling)) {
                const s = evaluateChessPosition(simulateChessMove(afterBot, wr, wc, wm), bot);
                if (s < minReply) minReply = s;
              }
            }
          }
        }
        return { item, score: minReply };
      });
      scored.sort((a, b) => b.score - a.score);
      const pool = scored.slice(0, Math.min(bot.id >= 7 ? 1 : bot.id >= 4 ? 2 : 4, scored.length));
      return pool[Math.floor(Math.random() * pool.length)].item;
    } else {
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        if (board[r][c] && board[r][c].color === "b") {
          getLegalCheckersMoves(r, c).forEach(m => all.push({ fromR: r, fromC: c, move: m }));
        }
      }
      if (!all.length) return null;
      if (Math.random() < bot.blunder) return all[Math.floor(Math.random() * all.length)];
      const caps = all.filter(x => x.move.capture);
      return (caps.length ? caps : all)[Math.floor(Math.random() * (caps.length ? caps.length : all.length))];
    }
  }

  function applyOutcome(outcome, oppElo) {
    const oldElo = currentElo();
    const newElo = calcEloChange(oldElo, oppElo, outcome);
    const diff = newElo - oldElo;
    if (mode === "chess") chessElo = newElo;
    else checkersElo = newElo;

    const isLiveHuman = !playAgainstBot && Boolean(currentMatchId);
    if (outcome === "win" && isLiveHuman) {
      liveHumanWins += 1;
    }
    if (outcome === "win" && playAgainstBot) {
      const bot = getSelectedBot();
      if (bot.id === unlockedLevel && unlockedLevel < BOT_LEVELS.length) {
        unlockedLevel += 1;
      }
    }

    saveLocalStats();
    refreshProfileAndHeader();
    renderBotsScreen();

    const sign = diff >= 0 ? `+${diff}` : `${diff}`;
    const statusEl = document.getElementById("gameStatusText");
    statusEl.textContent += ` (${sign} ELO · ${oldElo} → ${newElo})`;

    if (backendOnline) {
      fetch(`${API_BASE}/api/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: myUserId,
          mode,
          outcome,
          opp_elo: oppElo,
          is_live_human: isLiveHuman,
        }),
      }).then(() => syncPresence()).catch(() => {});
    }
  }

  function finishMatch(msg, outcome) {
    gameOver = true;
    clearInterval(timerInterval);
    document.getElementById("gameStatusText").textContent = msg;
    const oppElo = playAgainstBot ? getSelectedBot().elo : 1500;
    applyOutcome(outcome, oppElo);
  }

  function recordSnapshot() {
    snapshots.push({
      board: cloneBoard(board, mode),
      turn,
      lastMove: lastMove ? { ...lastMove } : null,
    });
    viewIndex = snapshots.length - 1;
    updateHistBtns();
  }

  function updateHistBtns() {
    document.getElementById("prevMoveBtn").disabled = viewIndex <= 0;
    const nextBtn = document.getElementById("nextMoveBtn");
    nextBtn.textContent = viewIndex < snapshots.length - 1 ? "Hozirgi →" : "Keyingi →";
    nextBtn.disabled = viewIndex >= snapshots.length - 1;
  }

  function executeMove(fromR, fromC, toR, toC, fromServer = false) {
    if (viewIndex < snapshots.length - 1) return false;
    const chosen = validMovesFor(fromR, fromC).find(m => m.r === toR && m.c === toC);
    if (!chosen) return false;

    let label = `${toCoord(fromR, fromC)}${chosen.capture ? "x" : "-"}${toCoord(toR, toC)}`;

    if (mode === "chess") {
      const moving = board[fromR][fromC];
      if (chosen.castle === "K") label = "O-O";
      if (chosen.castle === "Q") label = "O-O-O";
      board = simulateChessMove(board, fromR, fromC, chosen);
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

      const kp = findKing(board, turn);
      const enemy = turn === "w" ? "b" : "w";
      const inCheck = kp ? isSquareAttacked(board, kp.r, kp.c, enemy) : false;
      const canMove = hasAnyLegalChessMove(turn);

      if (!canMove && inCheck) {
        finishMatch(
          turn === "b" ? "Mot! Siz (Oqlar) yutdingiz!" : "Mot! Qoralar yutdi",
          turn === "b" ? "win" : "loss"
        );
      } else if (!canMove && !inCheck) {
        finishMatch("Pat! Durang", "draw");
      } else {
        document.getElementById("gameStatusText").textContent =
          (inCheck ? "Shox! " : "") + (turn === "w" ? "Oqlar yurishi" : "Qoralar yurishi");
      }
    } else {
      const moving = board[fromR][fromC];
      board[toR][toC] = moving;
      board[fromR][fromC] = null;
      lastMove = { fromR, fromC, toR, toC };
      if (chosen.capture) board[chosen.capR][chosen.capC] = null;
      const promoted = (moving.color === "w" && toR === 0) || (moving.color === "b" && toR === 7);
      if (promoted) moving.king = true;
      moves.push(label);

      if (chosen.capture && !promoted && getCheckersCaptures(board, toR, toC).length > 0) {
        forcedPiece = { r: toR, c: toC };
        selected = { r: toR, c: toC };
        recordSnapshot();
        document.getElementById("gameStatusText").textContent = "Zanjirli urishni davom ettiring";
      } else {
        forcedPiece = null;
        selected = null;
        turn = turn === "w" ? "b" : "w";
        recordSnapshot();
        let cnt = 0;
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (board[r][c] && board[r][c].color === turn) cnt++;
        if (cnt === 0 || !hasAnyCheckersMove(turn)) {
          finishMatch(
            turn === "b" ? "Siz (Oqlar) yutdingiz!" : "Qoralar yutdi!",
            turn === "b" ? "win" : "loss"
          );
        } else {
          document.getElementById("gameStatusText").textContent =
            turn === "w" ? "Oqlar yurishi" : "Qoralar yurishi";
        }
      }
    }

    if (!fromServer && !playAgainstBot && currentMatchId) {
      lastSyncedMoveCount += 1;
      fetch(`${API_BASE}/api/match/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          match_id: currentMatchId,
          user_id: myUserId,
          fromR,
          fromC,
          toR,
          toC,
          label,
        }),
      }).catch(() => {});
    }

    renderBoard();
    renderHistory();
    updateClocksUI();

    if (!gameOver && turn === "b" && playAgainstBot) {
      setTimeout(() => {
        const pick = chooseBotMove();
        if (pick) executeMove(pick.fromR, pick.fromC, pick.move.r, pick.move.c);
      }, 260);
    }
    return true;
  }

  function renderBoard() {
    const grid = document.getElementById("boardGrid");
    grid.innerHTML = "";
    const snap = snapshots[viewIndex] || { board, turn, lastMove };
    const isLive = viewIndex === snapshots.length - 1;
    const targets = isLive && selected ? validMovesFor(selected.r, selected.c) : [];

    let checkedKing = null;
    if (mode === "chess" && isLive && !gameOver) {
      const kp = findKing(snap.board, snap.turn);
      const enemy = snap.turn === "w" ? "b" : "w";
      if (kp && isSquareAttacked(snap.board, kp.r, kp.c, enemy)) checkedKing = kp;
    }

    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const sq = document.createElement("div");
      sq.className = `sq ${(r + c) % 2 === 0 ? "light" : "dark"}`;
      if (snap.lastMove && ((snap.lastMove.fromR === r && snap.lastMove.fromC === c) || (snap.lastMove.toR === r && snap.lastMove.toC === c))) sq.classList.add("last-move");
      if (checkedKing && checkedKing.r === r && checkedKing.c === c) sq.classList.add("check");
      if (isLive && selected && selected.r === r && selected.c === c) sq.classList.add("selected");
      const t = targets.find(x => x.r === r && x.c === c);
      if (t) sq.classList.add(t.capture ? "capture-hint" : "hint");

      const p = snap.board[r][c];
      if (p) {
        if (mode === "chess") {
          const wrap = document.createElement("div");
          wrap.className = "chess-piece";
          wrap.innerHTML = getChessPieceSVG(p);
          sq.appendChild(wrap);
        } else {
          const disc = document.createElement("div");
          disc.className = `checker ${p.color}`;
          disc.textContent = p.king ? "★" : "";
          sq.appendChild(disc);
        }
      }

      sq.addEventListener("click", () => {
        if (!canUserControlTurn()) return;
        if (selected) {
          if (selected.r === r && selected.c === c && !forcedPiece) { selected = null; renderBoard(); return; }
          if (executeMove(selected.r, selected.c, r, c)) return;
        }
        if (forcedPiece && (forcedPiece.r !== r || forcedPiece.c !== c)) return;
        selected = validMovesFor(r, c).length > 0 ? { r, c } : null;
        renderBoard();
      });
      grid.appendChild(sq);
    }
  }

  function fmtSec(sec) {
    return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  }

  function updateClocksUI() {
    document.getElementById("whiteClock").textContent = fmtSec(whiteTime);
    document.getElementById("blackClock").textContent = fmtSec(blackTime);
    document.getElementById("whiteClock").classList.toggle("active", !gameOver && turn === "w");
    document.getElementById("blackClock").classList.toggle("active", !gameOver && turn === "b");
  }

  function startClocks() {
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (gameOver) return;
      if (turn === "w") {
        whiteTime = Math.max(0, whiteTime - 1);
        if (whiteTime === 0) finishMatch("Vaqt tugadi — Qora yutdi", "loss");
      } else {
        blackTime = Math.max(0, blackTime - 1);
        if (blackTime === 0) finishMatch("Vaqt tugadi — Oq yutdi", "win");
      }
      updateClocksUI();
    }, 1000);
  }

  function renderHistory() {
    const prefix = viewIndex < snapshots.length - 1 ? `[Tarix ${viewIndex}/${snapshots.length - 1}] ` : "";
    document.getElementById("moveHistoryText").textContent =
      moves.length ? `${prefix}${moves.join(" · ")}` : "Yurishlar tarixi bo‘sh";
  }

  function resetBoardGame() {
    turn = "w"; selected = null; forcedPiece = null; lastMove = null; enPassant = null;
    castling = { wK: true, wR0: true, wR7: true, bK: true, bR0: true, bR7: true };
    moves = []; snapshots = []; viewIndex = 0; gameOver = false;
    whiteTime = selectedSec; blackTime = selectedSec;
    board = createInitialBoard(mode);
    recordSnapshot();
    document.getElementById("gameStatusText").textContent = "Oqlar yurishi";
    updateClocksUI();
    renderBoard();
    renderHistory();
    startClocks();
  }

  document.getElementById("prevMoveBtn").addEventListener("click", () => {
    if (viewIndex > 0) { viewIndex -= 1; selected = null; renderBoard(); renderHistory(); updateHistBtns(); }
  });
  document.getElementById("nextMoveBtn").addEventListener("click", () => {
    if (viewIndex < snapshots.length - 1) { viewIndex += 1; selected = null; renderBoard(); renderHistory(); updateHistBtns(); }
  });
  document.getElementById("resignBtn").addEventListener("click", () => {
    if (!gameOver) finishMatch("Siz taslim bo‘ldingiz", "loss");
  });
  document.getElementById("newGameBtn").addEventListener("click", resetBoardGame);

  refreshProfileAndHeader();
  renderBotsScreen();
  resetBoardGame();
  syncPresence();
  setInterval(syncPresence, 5000);
  setInterval(pollLiveMatch, 1500);
})();
