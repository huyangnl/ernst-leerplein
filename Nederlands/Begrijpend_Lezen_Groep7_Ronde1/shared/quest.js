// 共享多邻国式阅读理解闯关引擎 (Tekst 1 t/m 6 独立课程共用)
const SUPABASE_URL = "https://ejemztgsopsrzyhvrppo.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVqZW16dGdzb3Bzcnp5aHZycHBvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2MTcxODcsImV4cCI6MjExMTE5MzE4N30.8JA6psNYdWTi3td3xizOsEchFg7vZEKRHeXqFDcqTKQ";

function initQuestApp(CFG) {
  const LEVELS = CFG.levels;
  const QUESTIONS = CFG.questions || [];
  const SENTENCE_BUILDS = CFG.builds || [];
  const MATCH_PAIRS = CFG.matches || [];
  const TEACH_CARDS = CFG.teachCards || {};
  const TEKST = CFG.tekst;

  let state = {
    lang: "nl", xp: 0, streak: 0, unlockedLevel: 1, completedLevels: {},
    mistakes: {}, parentMode: false, speechOn: true, sfxOn: true, bestCijfer: null, updatedAt: 0
  };
  let cloudStatus = "syncing", pushTimer = null, lesson = null;

  function getProfileId() { try { return localStorage.getItem(CFG.profileKey) || CFG.defaultProfileId; } catch (e) { return CFG.defaultProfileId; } }
  function healUnlockedLevel() {
    let u = 1;
    while (state.completedLevels[u] && u < LEVELS.length) u++;
    if (u > (state.unlockedLevel || 1)) state.unlockedLevel = u;
    if (state.unlockedLevel > LEVELS.length) state.unlockedLevel = LEVELS.length;
  }
  function updateCloudBadge() {
    const btn = document.getElementById("btn-cloud");
    if (!btn) return;
    if (cloudStatus === "synced") { btn.textContent = t("☁️ Opgeslagen", "☁️ 已云端同步"); btn.classList.add("on"); }
    else if (cloudStatus === "syncing") { btn.textContent = t("☁️ Bezig...", "☁️ 同步中..."); btn.classList.remove("on"); }
    else { btn.textContent = t("☁️ Lokaal", "☁️ 仅本机"); btn.classList.remove("on"); }
  }
  async function syncCloudPull() {
    if (typeof fetch !== "function") return;
    cloudStatus = "syncing"; updateCloudBadge();
    const pid = encodeURIComponent(getProfileId());
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/ernst_progress?profile_id=eq.${pid}&select=data,updated_at`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const rows = await res.json();
      if (rows && rows.length && rows[0].data) {
        const cd = rows[0].data, cts = cd.updatedAt || Date.parse(rows[0].updated_at) || 0;
        if (cts > (state.updatedAt || 0) || (state.xp === 0 && (cd.xp || 0) > 0)) {
          state = { ...state, ...cd, updatedAt: cts }; healUnlockedLevel();
          try { localStorage.setItem(CFG.storageKey, JSON.stringify(state)); } catch (e) {}
          cloudStatus = "synced"; renderMap(); return;
        }
      }
      if (state.xp > 0 || Object.keys(state.completedLevels).length > 0) await syncCloudPush(true);
      else { cloudStatus = "synced"; updateCloudBadge(); }
    } catch (e) { cloudStatus = "offline"; updateCloudBadge(); }
  }
  async function syncCloudPush(immediate) {
    if (typeof fetch !== "function") return;
    if (!immediate) { clearTimeout(pushTimer); pushTimer = setTimeout(() => syncCloudPush(true), 600); return; }
    cloudStatus = "syncing"; updateCloudBadge();
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/ernst_progress?on_conflict=profile_id`, {
        method: "POST",
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({ profile_id: getProfileId(), data: state, updated_at: new Date().toISOString() })
      });
      cloudStatus = res.ok ? "synced" : "offline";
    } catch (e) { cloudStatus = "offline"; }
    updateCloudBadge();
  }

  function loadState() {
    try { const raw = localStorage.getItem(CFG.storageKey); if (raw) { state = { ...state, ...JSON.parse(raw) }; healUnlockedLevel(); } } catch (e) {}
  }
  function saveState(imm) { state.updatedAt = Date.now(); try { localStorage.setItem(CFG.storageKey, JSON.stringify(state)); } catch (e) {} syncCloudPush(!!imm); }
  function t(nl, zh) { return state.lang === "nl" ? nl : (state.lang === "zh" ? zh : `${nl} / ${zh}`); }
  function tBlock(nl, zh) { return state.lang === "nl" ? escapeHtml(nl) : (state.lang === "zh" ? escapeHtml(zh) : `${escapeHtml(nl)}<span class="bilingual-zh">${escapeHtml(zh)}</span>`); }
  function escapeHtml(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  let audioCtx = null;
  function playTone(type) {
    if (!state.sfxOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      const freqs = type === "ok" ? [523.25, 659.25, 783.99] : (type === "win" ? [523.25, 659.25, 783.99, 1046.5] : [220, 185]);
      freqs.forEach((f, idx) => {
        const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
        osc.type = type === "err" ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(f, now + idx * 0.08);
        gain.gain.setValueAtTime(0.11, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.16);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.08); osc.stop(now + idx * 0.08 + 0.18);
      });
    } catch (e) {}
  }
  function speakNl(text) {
    if (!state.speechOn || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = "nl-NL"; u.rate = 0.95; window.speechSynthesis.speak(u);
  }

  function renderMap() {
    document.getElementById("brand-txt").textContent = t(CFG.brandNl, CFG.brandZh);
    document.getElementById("stat-xp").textContent = state.xp;
    document.getElementById("stat-streak").textContent = state.streak;
    document.getElementById("lang-nl").classList.toggle("active", state.lang === "nl");
    document.getElementById("lang-both").classList.toggle("active", state.lang === "both");
    document.getElementById("lang-zh").classList.toggle("active", state.lang === "zh");
    document.getElementById("btn-speech").classList.toggle("on", state.speechOn);
    document.getElementById("btn-sfx").classList.toggle("on", state.sfxOn);
    document.getElementById("btn-library-map").textContent = t("📖 Tekst", "📖 原文配图");
    document.getElementById("btn-library-lesson").textContent = t("📖 Tekst", "📖 看原文");
    document.getElementById("parent-hint").textContent = t("Best Cijfer: " + (state.bestCijfer || "—"), "历史最高分：" + (state.bestCijfer || "—"));
    document.getElementById("btn-parent-mode").textContent = state.parentMode ? t("🔓 Ouder: Alles open", "🔓 家长模式：全解锁") : t("🔒 Ouder-modus", "🔒 家长模式");
    document.getElementById("btn-reset").textContent = t("🗑️ Opnieuw", "🗑️ 重置");
    updateCloudBadge();

    const offsets = [0, 42, -32, 34, 0];
    const container = document.getElementById("map-sections");
    container.innerHTML = "";
    const doneCount = LEVELS.filter(l => state.completedLevels[l.id]).length;
    const banner = document.createElement("div");
    banner.className = "unit-banner";
    banner.innerHTML = `<div><h2>${escapeHtml(t(CFG.bannerTitleNl, CFG.bannerTitleZh))}</h2><p>${escapeHtml(t(CFG.bannerDescNl, CFG.bannerDescZh))}</p></div><div class="unit-progress-pill">${doneCount} / ${LEVELS.length}</div>`;
    container.appendChild(banner);

    const pathWrap = document.createElement("div");
    pathWrap.className = "path-wrap";
    LEVELS.forEach((lvl, idx) => {
      const isDone = !!state.completedLevels[lvl.id];
      const isUnlocked = state.parentMode || lvl.id <= state.unlockedLevel;
      const isCurrent = !isDone && isUnlocked && lvl.id === state.unlockedLevel;
      const stepDiv = document.createElement("div");
      stepDiv.className = "path-step";
      stepDiv.style.transform = `translateX(${offsets[idx % offsets.length]}px)`;
      if (idx > 0) {
        const conn = document.createElement("div");
        conn.className = "path-connector" + (state.completedLevels[LEVELS[idx - 1].id] ? " done" : "");
        stepDiv.appendChild(conn);
      }
      const row = document.createElement("div");
      row.className = "node-row";
      const btn = document.createElement("button");
      btn.className = "node-btn " + (isDone ? "done" : (isCurrent ? "current" : (isUnlocked ? "current" : "locked")));
      if (lvl.type === "exam" && !isDone && isUnlocked) btn.classList.add("exam");
      btn.disabled = !isUnlocked;
      btn.innerHTML = isUnlocked ? lvl.icon : "🔒";
      if (isDone) btn.innerHTML += `<span class="node-check">✓</span>`;
      if (isCurrent) btn.innerHTML += `<span class="start-bubble">${escapeHtml(t("START!", "开始!"))}</span>`;
      btn.onclick = () => startLevel(lvl.id);
      row.appendChild(btn);
      if (isCurrent) {
        const buddy = document.createElement("div");
        buddy.className = "robot-buddy"; buddy.textContent = "🤖";
        row.appendChild(buddy);
      }
      stepDiv.appendChild(row);
      const lbl = document.createElement("div");
      lbl.className = "node-label";
      lbl.innerHTML = `<div class="node-title">${escapeHtml(t(lvl.titleNl, lvl.titleZh))}</div><div class="node-sub">${escapeHtml(t(lvl.subNl, lvl.subZh))}</div>`;
      stepDiv.appendChild(lbl);
      pathWrap.appendChild(stepDiv);
    });
    container.appendChild(pathWrap);
  }

  function buildLevelSteps(lvl) {
    const steps = [];
    if (lvl.showRead && TEKST) steps.push({ kind: "read", tekst: TEKST });
    (lvl.teach || []).forEach(tid => { if (TEACH_CARDS[tid]) steps.push({ kind: "teach", card: TEACH_CARDS[tid] }); });
    if (lvl.hasMatch && MATCH_PAIRS.length) {
      steps.push({ kind: "match", pairs: shuffle(MATCH_PAIRS).slice(0, Math.min(8, MATCH_PAIRS.length)) });
    }
    if (lvl.type === "exam") {
      shuffle(QUESTIONS).slice(0, 12).forEach(q => steps.push({ kind: "question", q, choicesShuffled: shuffle(q.choices) }));
      shuffle(SENTENCE_BUILDS).slice(0, 3).forEach(sb => steps.push({ kind: "build", sb, bank: shuffle(sb.tokens) }));
      return steps;
    }
    QUESTIONS.filter(q => (lvl.groups || []).includes(q.group)).forEach(q => steps.push({ kind: "question", q, choicesShuffled: shuffle(q.choices) }));
    SENTENCE_BUILDS.filter(sb => (lvl.groups || []).includes(sb.group)).forEach(sb => steps.push({ kind: "build", sb, bank: shuffle(sb.tokens) }));
    return steps;
  }

  function startLevel(lvlId) {
    const lvl = LEVELS.find(l => l.id === lvlId);
    if (!lvl) return;
    const steps = buildLevelSteps(lvl);
    lesson = {
      lvl, steps, idx: 0,
      totalInitial: steps.filter(s => s.kind === "question" || s.kind === "build" || s.kind === "match").length,
      wrongFirstTry: 0, missedLog: [], status: "idle", selected: null, builtIndices: [],
      matchLeft: null, matchRight: null, matchSolved: 0, matchOrderL: [], matchOrderR: [], lastFeedback: null
    };
    document.getElementById("map-shell").classList.add("hidden");
    document.getElementById("lesson-shell").classList.add("active");
    renderCurrentStep();
  }
  function exitLesson() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    lesson = null;
    document.getElementById("lesson-shell").classList.remove("active");
    document.getElementById("map-shell").classList.remove("hidden");
    renderMap();
  }

  function renderCurrentStep() {
    if (!lesson) return;
    if (lesson.idx >= lesson.steps.length) { renderVictoryScreen(); return; }
    const step = lesson.steps[lesson.idx];
    const pct = Math.round((lesson.idx / Math.max(1, lesson.steps.length)) * 100);
    document.getElementById("duo-bar-fill").style.width = pct + "%";
    document.getElementById("lesson-counter").textContent = `${lesson.idx + 1} / ${lesson.steps.length}`;
    const body = document.getElementById("lesson-body");
    lesson.status = "idle"; lesson.selected = null; lesson.builtIndices = []; lesson.lastFeedback = null;

    if (step.kind === "read") {
      const tk = step.tekst;
      body.innerHTML = `<div class="step-badge">📖 ${escapeHtml(t("Lees eerst de tekst!", "先读原文和配图！"))}</div>
        <h1 class="q-title">${escapeHtml(tk.title)}</h1>
        <p class="q-sub">${escapeHtml(t("Tekstsoort: " + tk.typeNl, "文体：" + tk.typeZh))}</p>
        <div class="article-card">${tk.html}</div>`;
    } else if (step.kind === "teach") {
      const c = step.card;
      body.innerHTML = `<div class="step-badge">${escapeHtml(t(c.badgeNl, c.badgeZh))}</div>
        <h1 class="q-title">${tBlock(c.titleNl, c.titleZh)}</h1>
        <div class="teach-card">${state.lang === "zh" ? c.htmlZh : (state.lang === "nl" ? c.htmlNl : c.htmlNl + "<hr style='border:none;border-top:1px dashed #cbd5e1;margin:10px 0'>" + c.htmlZh)}</div>`;
    } else if (step.kind === "match") {
      lesson.matchLeft = null; lesson.matchRight = null; lesson.matchSolved = 0;
      lesson.matchOrderL = shuffle(step.pairs.map((p, i) => ({ i, text: p.nl })));
      lesson.matchOrderR = shuffle(step.pairs.map((p, i) => ({ i, text: p.zh })));
      let h = `<div class="step-badge">🧩 ${escapeHtml(t("Woorden koppelen", "核心词汇连连看"))}</div>
        <h1 class="q-title">${escapeHtml(t("Koppel het Nederlandse woord aan de juiste betekenis", "把荷兰语词汇与中文释义配对"))}</h1>
        <div class="match-cols"><div class="match-col">`;
      lesson.matchOrderL.forEach((item, pos) => { h += `<button class="match-tile" id="ml-${pos}" onclick="window._questPickMatch('L',${pos})">${escapeHtml(item.text)}</button>`; });
      h += `</div><div class="match-col">`;
      lesson.matchOrderR.forEach((item, pos) => { h += `<button class="match-tile" id="mr-${pos}" onclick="window._questPickMatch('R',${pos})">${escapeHtml(item.text)}</button>`; });
      h += `</div></div>`;
      body.innerHTML = h;
    } else if (step.kind === "question") {
      const q = step.q;
      let h = `${step.isRetry ? `<div class="step-badge retry">🔁 ${escapeHtml(t("Nog een keer!", "错题重练"))}</div>` : `<div class="step-badge">✍️ ${escapeHtml(t("Vraag", "阅读与知识题"))}</div>`}`;
      if (TEKST) {
        h += `<details class="text-drawer"><summary>📖 ${escapeHtml(t("Bekijk tekst: " + TEKST.title, "展开原文与配图：" + TEKST.title))}</summary><div class="text-drawer-body"><div class="article-card" style="border:none;padding:10px 0 0;background:transparent;">${TEKST.html}</div></div></details>`;
      }
      h += `<h1 class="q-title">${tBlock(q.promptNl, q.promptZh)}</h1><div class="choice-grid">`;
      step.choicesShuffled.forEach((ch, idx) => {
        h += `<button class="choice-tile" data-idx="${idx}" onclick="window._questSelect(${idx})"><span class="tile-num">${idx + 1}</span><span>${escapeHtml(ch.label)}</span></button>`;
      });
      h += `</div>`;
      body.innerHTML = h;
    } else if (step.kind === "build") {
      const sb = step.sb;
      let h = `${step.isRetry ? `<div class="step-badge retry">🔁 ${escapeHtml(t("Nog een keer!", "错题重练"))}</div>` : `<div class="step-badge">🧱 ${escapeHtml(t("Bouw de zin", "拼出完整句子"))}</div>`}`;
      h += `<h1 class="q-title">${tBlock(sb.promptNl, sb.promptZh)}</h1>`;
      h += `<div class="sentence-slot" id="sentence-slot"><span style="color:#94a3b8; font-size:0.9rem;">${escapeHtml(t("Tik op de woorden hieronder...", "点击下方词卡按顺序拼句..."))}</span></div>`;
      h += `<div class="word-bank" id="word-bank">`;
      step.bank.forEach((tok, i) => { h += `<button class="wb-chip" id="wb-${i}" onclick="window._questPickWord(${i})">${escapeHtml(tok)}</button>`; });
      h += `</div>`;
      body.innerHTML = h;
    }
    renderFooter();
  }

  function renderBuildSlot() {
    const step = lesson.steps[lesson.idx], slot = document.getElementById("sentence-slot");
    if (!slot) return;
    if (lesson.builtIndices.length === 0) {
      slot.classList.remove("has-words");
      slot.innerHTML = `<span style="color:#94a3b8; font-size:0.9rem;">${escapeHtml(t("Tik op de woorden hieronder...", "点击下方词卡按顺序拼句..."))}</span>`;
    } else {
      slot.classList.add("has-words");
      slot.innerHTML = lesson.builtIndices.map((bIdx, pos) => `<button class="wb-chip placed" onclick="window._questUnpickWord(${pos})">${escapeHtml(step.bank[bIdx])}</button>`).join("");
    }
    step.bank.forEach((_, i) => { const btn = document.getElementById(`wb-${i}`); if (btn) btn.classList.toggle("used", lesson.builtIndices.includes(i)); });
  }

  function renderFooter() {
    const footer = document.getElementById("lesson-footer"), inner = document.getElementById("footer-inner");
    if (!lesson || lesson.idx >= lesson.steps.length) { footer.style.display = "none"; return; }
    footer.style.display = "block";
    const step = lesson.steps[lesson.idx];
    footer.className = "lesson-footer";
    if (step.kind === "read" || step.kind === "teach") {
      inner.innerHTML = `<div class="fb-text"><div class="fb-title">💡 ${escapeHtml(t(step.kind === "read" ? "Tekst gelezen?" : "Uitleg begrepen?", step.kind === "read" ? "读完文章了吗？" : "看懂要点了吗？"))}</div></div>
        <button class="duo-btn" onclick="window._questNext()">${escapeHtml(t("VERDER", "继续"))}</button>`;
      return;
    }
    if (step.kind === "match" && lesson.status === "idle") {
      inner.innerHTML = `<div class="fb-text"><div class="fb-title">${escapeHtml(t("Koppel alle paren!", "配对所有词卡即可过关！"))}</div></div>`;
      return;
    }
    if (lesson.status === "idle") {
      const ready = (step.kind === "question" && lesson.selected !== null) || (step.kind === "build" && lesson.builtIndices.length > 0);
      inner.innerHTML = `<div class="fb-text"></div><button class="duo-btn" ${ready ? "" : "disabled"} onclick="window._questCheck()">${escapeHtml(t("CONTROLEER", "检查答案"))}</button>`;
    } else {
      const ok = lesson.status === "ok";
      footer.classList.add(ok ? "ok" : "err");
      const fb = lesson.lastFeedback || { title: "", detail: "", why: "" };
      inner.innerHTML = `<div class="fb-text"><div class="fb-title">${escapeHtml(fb.title)}</div><div class="fb-detail">${escapeHtml(fb.detail)}</div>${fb.why ? `<div class="fb-why">${escapeHtml(fb.why)}</div>` : ""}</div>
        <button class="duo-btn ${ok ? "" : "red"}" onclick="window._questNext()">${escapeHtml(t("DOORGAAN", "继续"))}</button>`;
    }
  }

  function handleRecord(step, ok, label, answer, why) {
    lesson.status = ok ? "ok" : "err";
    if (!ok && !step.isRetry) {
      lesson.wrongFirstTry++;
      lesson.missedLog.push({ label, answer, why });
      lesson.steps.push({ ...step, isRetry: true });
    }
    playTone(ok ? "ok" : "err");
    lesson.lastFeedback = {
      title: ok ? t("Helemaal goed! ✨", "完全正确！✨") : t("Bijna! Let op de uitleg:", "差一点！看解析："),
      detail: ok ? `${t("Antwoord:", "答案：")} ${answer}` : `${t("Juiste antwoord:", "正确答案：")} ${answer}`,
      why
    };
    renderFooter();
  }

  function renderVictoryScreen() {
    document.getElementById("duo-bar-fill").style.width = "100%";
    document.getElementById("lesson-counter").textContent = "✓";
    document.getElementById("lesson-footer").style.display = "none";
    playTone("win");
    const lvl = lesson.lvl, earnedXp = lvl.type === "exam" ? 50 : 25;
    state.xp += earnedXp; state.streak++; state.completedLevels[lvl.id] = true;
    if (state.unlockedLevel <= lvl.id && lvl.id < LEVELS.length) state.unlockedLevel = lvl.id + 1;
    healUnlockedLevel();
    const total = Math.max(1, lesson.totalInitial);
    const cijfer = Math.max(1, Math.min(10, 1 + ((total - lesson.wrongFirstTry) / total) * 9)).toFixed(1);
    if (lvl.type === "exam" && (!state.bestCijfer || parseFloat(cijfer) > parseFloat(state.bestCijfer))) state.bestCijfer = cijfer;
    saveState(true);

    let html = `<div class="victory-box"><div style="font-size:3.5rem;">🎉</div>
      <h1 class="q-title">${escapeHtml(t("Level gehaald!", "闯关成功！"))}</h1>
      <p class="q-sub">${escapeHtml(t(lvl.titleNl, lvl.titleZh))} · +${earnedXp} XP</p>
      ${lvl.type === "exam" ? `<div class="cijfer-circle">${cijfer}<span>CIJFER</span></div>` : ""}
      <div style="margin:18px 0;"><button class="duo-btn" onclick="window._questExit()">${escapeHtml(t("TERUG NAAR KAART", "返回地图"))}</button></div>`;
    if (lesson.missedLog.length > 0) {
      html += `<div class="review-list"><strong>📌 ${escapeHtml(t("Even herhalen:", "错题回顾："))}</strong>`;
      lesson.missedLog.forEach(m => { html += `<div class="review-item"><b>${escapeHtml(m.label)}</b><br/>✅ ${escapeHtml(m.answer)}<br/><span style="color:#64748b">${escapeHtml(m.why)}</span></div>`; });
      html += `</div>`;
    }
    html += `</div>`;
    document.getElementById("lesson-body").innerHTML = html;
  }

  window._questSelect = (idx) => {
    if (!lesson || lesson.status !== "idle") return;
    lesson.selected = idx;
    document.querySelectorAll(".choice-tile").forEach((el, i) => el.classList.toggle("selected", i === idx));
    renderFooter();
  };
  window._questPickWord = (i) => {
    if (!lesson || lesson.status !== "idle" || lesson.builtIndices.includes(i)) return;
    lesson.builtIndices.push(i); renderBuildSlot(); renderFooter();
  };
  window._questUnpickWord = (pos) => {
    if (!lesson || lesson.status !== "idle") return;
    lesson.builtIndices.splice(pos, 1); renderBuildSlot(); renderFooter();
  };
  window._questPickMatch = (side, pos) => {
    if (!lesson || lesson.status !== "idle") return;
    if (side === "L") { lesson.matchLeft = pos; document.querySelectorAll("[id^='ml-']").forEach((el, i) => el.classList.toggle("selected", i === pos)); }
    else { lesson.matchRight = pos; document.querySelectorAll("[id^='mr-']").forEach((el, i) => el.classList.toggle("selected", i === pos)); }
    if (lesson.matchLeft !== null && lesson.matchRight !== null) {
      const lObj = lesson.matchOrderL[lesson.matchLeft], rObj = lesson.matchOrderR[lesson.matchRight];
      if (lObj.i === rObj.i) {
        document.getElementById(`ml-${lesson.matchLeft}`).classList.add("matched");
        document.getElementById(`mr-${lesson.matchRight}`).classList.add("matched");
        playTone("ok"); speakNl(lObj.text);
        lesson.matchLeft = null; lesson.matchRight = null; lesson.matchSolved++;
        if (lesson.matchSolved >= lesson.steps[lesson.idx].pairs.length) {
          lesson.status = "ok";
          lesson.lastFeedback = { title: t("Alle woorden gekoppeld! ✨", "全部词汇配对成功！✨"), detail: "", why: "" };
          renderFooter();
        }
      } else {
        playTone("err"); lesson.wrongFirstTry++;
        lesson.matchLeft = null; lesson.matchRight = null;
        document.querySelectorAll(".match-tile").forEach(el => el.classList.remove("selected"));
      }
    }
  };
  window._questCheck = () => {
    const step = lesson.steps[lesson.idx];
    if (lesson.status !== "idle") return;
    if (step.kind === "question") {
      const q = step.q, chosen = step.choicesShuffled[lesson.selected], ok = chosen.label === q.answer;
      document.querySelectorAll(".choice-tile").forEach((el, i) => {
        el.disabled = true;
        if (step.choicesShuffled[i].label === q.answer) el.classList.add("correct");
        else if (i === lesson.selected && !ok) el.classList.add("wrong");
      });
      const why = ok ? t(q.ruleNl, q.ruleZh) : `${t(chosen.wrongNl || "", chosen.wrongZh || "")} 💡 ${t(q.ruleNl, q.ruleZh)}`;
      handleRecord(step, ok, q.promptNl, q.answer, why);
    } else if (step.kind === "build") {
      const sb = step.sb, userAns = lesson.builtIndices.map(i => sb.tokens[i]).join(" "), ok = userAns === sb.answer;
      if (ok) speakNl(sb.answer);
      handleRecord(step, ok, sb.promptNl, sb.answer, t(sb.ruleNl, sb.ruleZh));
    }
  };
  window._questNext = () => { if (!lesson) return; lesson.idx++; renderCurrentStep(); };
  window._questExit = exitLesson;

  window.setLang = (l) => { state.lang = l; saveState(); renderMap(); };
  window.toggleSpeech = () => { state.speechOn = !state.speechOn; saveState(); renderMap(); };
  window.toggleSfx = () => { state.sfxOn = !state.sfxOn; saveState(); renderMap(); };
  window.toggleParentMode = () => { state.parentMode = !state.parentMode; saveState(); renderMap(); };
  window.resetProgress = () => {
    if (!confirm(t("Alle voortgang wissen?", "确定要重置本课所有进度吗？"))) return;
    state.xp = 0; state.streak = 0; state.unlockedLevel = 1; state.completedLevels = {}; state.mistakes = {}; state.bestCijfer = null;
    saveState(true); renderMap();
  };
  window.openCloudSettings = () => {
    const cur = getProfileId();
    const next = prompt(t(`Huidige Cloud-code: ${cur}\nTyp een nieuwe code of klik OK:`, `当前同步码：${cur}\n输入新同步码或点确定同步：`), cur);
    if (next === null) return;
    const clean = next.trim();
    if (clean && clean !== cur) {
      try { localStorage.setItem(CFG.profileKey, clean); } catch (e) {}
      state.xp = 0; state.streak = 0; state.unlockedLevel = 1; state.completedLevels = {}; state.mistakes = {}; state.bestCijfer = null; state.updatedAt = 0;
    }
    syncCloudPull();
  };
  window.openLibrary = () => {
    document.getElementById("library-title").textContent = TEKST.title;
    document.getElementById("btn-library-close").textContent = t("Sluiten", "关闭");
    document.getElementById("library-body").innerHTML = `<div class="article-card"><p style="color:#64748b;font-weight:800;margin-top:0">${escapeHtml(t(TEKST.typeNl, TEKST.typeZh))}</p>${TEKST.html}</div>`;
    document.getElementById("library-modal").classList.add("open");
  };
  window.closeLibrary = () => document.getElementById("library-modal").classList.remove("open");
  window.exitLesson = exitLesson;
  window.__testHelpers = { LEVELS, QUESTIONS, SENTENCE_BUILDS, MATCH_PAIRS, TEKST, buildLevelSteps };

  loadState(); renderMap(); syncCloudPull();
}
