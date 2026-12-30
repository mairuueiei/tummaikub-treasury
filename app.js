import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ใส่ Firebase Config ของโปรเจกต์ TUMMAIKUB
const firebaseConfig = {
  apiKey: "AIzaSyDvdbJpwjlkRh9TbhkeWH4JZtNtRY4ia-k",
  authDomain: "tummaikub.firebaseapp.com",
  projectId: "tummaikub",
  storageBucket: "tummaikub.firebasestorage.app",
  messagingSenderId: "805481557647",
  appId: "1:805481557647:web:642266eda314d9b0568afa",
  measurementId: "G-S8MDDJ3D3K"
};

const hasConfig = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
let auth = null;
let db = null;

if (hasConfig) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
} else {
  document.getElementById("configAlert")?.classList.remove("hidden");
}

function escapeHtml(s = "") {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// ===== Clock (Asia/Bangkok) =====
function startClock() {
  const clockEl = document.getElementById("liveClock");
  const dateEl = document.getElementById("liveDate");
  const tick = () => {
    const now = new Date();
    if (clockEl) {
      clockEl.textContent = now.toLocaleTimeString("th-TH", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    }
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString("th-TH", {
        timeZone: "Asia/Bangkok",
        day: "numeric",
        month: "short"
      });
    }
  };
  tick();
  setInterval(tick, 1000);
}

// ===== YouTube Hub & History =====
function extractYouTubeId(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : "";
}

function setupMusicPlayer() {
  const drawer = document.getElementById("musicDrawer");
  const toggleBtn = document.getElementById("toggleMusicBtn");
  const closeBtn = document.getElementById("musicCloseBtn");
  const playToggle = document.getElementById("musicPlayToggle");
  const muteToggle = document.getElementById("musicMuteToggle");
  const searchForm = document.getElementById("musicSearchForm");
  const searchInput = document.getElementById("musicSearchInput");
  const openYtSearchBtn = document.getElementById("openYtSearchBtn");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");
  const resultsWrap = document.getElementById("musicSearchResults");
  const resultsLabel = document.getElementById("musicResultsLabel");
  const iframe = document.getElementById("ytMusicFrame");
  const emptyEl = document.getElementById("musicEmptyState");
  const titleEl = document.getElementById("musicCurrentTitle");
  const linkEl = document.getElementById("musicExternalLink");

  const HISTORY_KEY = "tummaikub_yt_history_v1";
  let currentVideoId = "";
  let isPlaying = false;
  let isMuted = false;

  const loadHistory = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  let history = loadHistory();

  const saveHistory = () => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 15)));
    } catch {
      // ignore storage errors
    }
  };

  const postYT = (func, args = []) => {
    iframe?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*"
    );
  };

  const updatePlayBtn = () => {
    if (!playToggle) return;
    playToggle.innerHTML = isPlaying
      ? '<i class="fa-solid fa-pause"></i><span>หยุด</span>'
      : '<i class="fa-solid fa-play"></i><span>เล่น</span>';
  };

  const setDrawerOpen = (open) => {
    drawer?.classList.toggle("hidden", !open);
    toggleBtn?.classList.toggle("active", open);
    toggleBtn?.setAttribute("aria-expanded", String(open));
  };

  const renderHistory = () => {
    if (!resultsWrap) return;
    if (resultsLabel) {
      resultsLabel.textContent = history.length
        ? `คลิปที่เปิดล่าสุด (${history.length})`
        : "ยังไม่มีประวัติคลิป";
    }
    if (!history.length) {
      resultsWrap.innerHTML = '<div class="hint" style="padding:12px;text-align:center;">วางลิงก์ YouTube เพื่อเก็บไว้กดดูซ้ำได้ง่ายๆ</div>';
      return;
    }

    resultsWrap.innerHTML = history.map((item) => {
      const safeId = /^[a-zA-Z0-9_-]{11}$/.test(item.videoId) ? item.videoId : "";
      if (!safeId) return "";
      return `
        <button type="button" class="music-result-item ${currentVideoId === safeId ? "active" : ""}" data-vid="${escapeHtml(safeId)}">
          <img class="music-thumb" src="https://i.ytimg.com/vi/${escapeHtml(safeId)}/mqdefault.jpg" alt="" loading="lazy" />
          <div class="music-result-meta">
            <div class="music-result-title">${escapeHtml(item.title || `YouTube: ${safeId}`)}</div>
            <div class="music-result-artist">youtu.be/${escapeHtml(safeId)}</div>
          </div>
          <i class="fa-solid ${currentVideoId === safeId && isPlaying ? "fa-volume-high" : "fa-play"}" style="color:var(--accent);"></i>
        </button>
      `;
    }).join("");

    resultsWrap.querySelectorAll(".music-result-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const vid = btn.dataset.vid;
        const found = history.find((x) => x.videoId === vid);
        if (vid) openYouTubeVideo(vid, found?.title || `YouTube: ${vid}`, false);
      });
    });
  };

  const openYouTubeVideo = (videoId, labelText = "", pushHistory = true) => {
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return;
    currentVideoId = videoId;
    const title = labelText || `YouTube: ${videoId}`;
    const params = new URLSearchParams({
      enablejsapi: "1",
      autoplay: "1",
      rel: "0"
    });
    if (iframe) {
      iframe.src = `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
      iframe.classList.remove("hidden");
    }
    emptyEl?.classList.add("hidden");
    if (titleEl) titleEl.textContent = title;
    if (linkEl) linkEl.href = `https://www.youtube.com/watch?v=${videoId}`;
    isPlaying = true;
    updatePlayBtn();

    if (pushHistory) {
      history = [
        { videoId, title, updatedAt: Date.now() },
        ...history.filter((x) => x.videoId !== videoId)
      ].slice(0, 15);
      saveHistory();
    }
    renderHistory();
  };

  const openYouTubeSearch = (queryText) => {
    const q = (queryText || "").trim();
    const url = q
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`
      : "https://www.youtube.com/";
    window.open(url, "_blank", "noopener,noreferrer");
  };

  toggleBtn?.addEventListener("click", () => {
    const isHidden = drawer?.classList.contains("hidden");
    setDrawerOpen(Boolean(isHidden));
  });

  closeBtn?.addEventListener("click", () => {
    postYT("pauseVideo");
    isPlaying = false;
    updatePlayBtn();
    setDrawerOpen(false);
  });

  playToggle?.addEventListener("click", () => {
    if (!currentVideoId) {
      if (history[0]) openYouTubeVideo(history[0].videoId, history[0].title, false);
      else openYouTubeSearch(searchInput?.value || "");
      return;
    }
    if (isPlaying) { postYT("pauseVideo"); isPlaying = false; }
    else { postYT("playVideo"); isPlaying = true; }
    updatePlayBtn();
  });

  muteToggle?.addEventListener("click", () => {
    isMuted = !isMuted;
    postYT(isMuted ? "mute" : "unMute");
    muteToggle.innerHTML = isMuted
      ? '<i class="fa-solid fa-volume-xmark"></i>'
      : '<i class="fa-solid fa-volume-high"></i>';
  });

  searchForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = searchInput?.value.trim() || "";
    const ytId = extractYouTubeId(raw);
    if (ytId) {
      openYouTubeVideo(ytId, `YouTube: ${ytId}`, true);
      return;
    }
    openYouTubeSearch(raw);
  });

  openYtSearchBtn?.addEventListener("click", () => {
    openYouTubeSearch(searchInput?.value || "");
  });

  clearHistoryBtn?.addEventListener("click", () => {
    history = [];
    saveHistory();
    renderHistory();
  });

  renderHistory();
}

// ===== Glowing Sparkle, Neon Rings & Click Burst Particles =====
function startParticles() {
  const canvas = document.getElementById("particleCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let w = (canvas.width = window.innerWidth);
  let h = (canvas.height = window.innerHeight);

  const palette = [
    "rgba(244, 114, 182, 0.96)",
    "rgba(192, 132, 252, 0.95)",
    "rgba(232, 121, 249, 0.92)",
    "rgba(168, 85, 247, 0.90)",
    "rgba(253, 244, 255, 0.98)"
  ];

  const count = Math.min(150, Math.max(72, Math.floor((w * h) / 10500)));
  const particles = Array.from({ length: count }, (_, i) => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: Math.random() * 2.8 + 0.9,
    vx: (Math.random() - 0.5) * 0.46,
    vy: -(Math.random() * 0.78 + 0.22),
    sway: Math.random() * Math.PI * 2,
    twinkle: Math.random() * Math.PI * 2,
    twinkleSpeed: Math.random() * 0.065 + 0.03,
    kind: i % 3 === 0 ? "star" : i % 7 === 0 ? "ring" : i % 11 === 0 ? "spark" : "dot",
    color: palette[Math.floor(Math.random() * palette.length)]
  }));

  const bursts = [];

  window.addEventListener("resize", () => {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  });

  window.addEventListener("pointerdown", (e) => {
    const originX = e.clientX;
    const originY = e.clientY;
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.25;
      const speed = Math.random() * 2.8 + 1.2;
      bursts.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: Math.random() * 0.03 + 0.025,
        r: Math.random() * 2.4 + 1.2,
        color: palette[Math.floor(Math.random() * palette.length)]
      });
    }
  });

  const drawFourPointStar = (x, y, r) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r * 2.6);
    ctx.quadraticCurveTo(x, y, x + r * 2.6, y);
    ctx.quadraticCurveTo(x, y, x, y + r * 2.6);
    ctx.quadraticCurveTo(x, y, x - r * 2.6, y);
    ctx.quadraticCurveTo(x, y, x, y - r * 2.6);
    ctx.fill();
  };

  const draw = () => {
    ctx.clearRect(0, 0, w, h);

    for (const p of particles) {
      p.sway += 0.022;
      p.twinkle += p.twinkleSpeed;
      p.x += p.vx + Math.sin(p.sway) * 0.34;
      p.y += p.vy;

      if (p.y < -24) { p.y = h + 24; p.x = Math.random() * w; }
      if (p.x < -24) p.x = w + 24;
      if (p.x > w + 24) p.x = -24;

      const wave = Math.sin(p.twinkle);
      const alpha = 0.22 + 0.78 * Math.pow(Math.abs(wave), 0.7);
      const flash = wave > 0.88 ? 1.5 : 1;

      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.shadowColor = "rgba(232, 121, 249, 0.95)";
      ctx.shadowBlur = p.kind === "star" ? 18 * flash : 10;

      if (p.kind === "star") {
        ctx.fillStyle = p.color;
        drawFourPointStar(p.x, p.y, p.r * 0.95 * flash);
      } else if (p.kind === "ring") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 2.1, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "spark") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.r * 2.2);
        ctx.lineTo(p.x, p.y + p.r * 2.2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (wave > 0.85 ? 1.25 : 1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.x += b.vx;
      b.y += b.vy;
      b.vx *= 0.95;
      b.vy *= 0.95;
      b.life -= b.decay;
      if (b.life <= 0) {
        bursts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = b.life;
      ctx.fillStyle = b.color;
      ctx.shadowColor = "rgba(236, 72, 153, 0.95)";
      ctx.shadowBlur = 12;
      drawFourPointStar(b.x, b.y, b.r * b.life);
      ctx.restore();
    }

    requestAnimationFrame(draw);
  };
  draw();
}

// ===== App State =====
const state = {
  isAuthenticated: false,
  viewMode: "viewer",
  isAdmin: false,
  weeks: [],
  currentWeekId: "",
  members: [],
  roster: [],
  filter: "all",
  search: "",
  unsubWeeks: null,
  unsubMembers: null,
  unsubRoster: null,
  confirmCallback: null
};

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n || 0).toLocaleString("th-TH");

let toastTimer = null;
function showToast(msg, isError = false) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
}

function openModal(id) { $(id)?.classList.remove("hidden"); }
function closeModal(id) { $(id)?.classList.add("hidden"); }

function getTodayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function formatThaiDateShort(isoDate) {
  if (!isoDate) return "- / - / -";
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) return isoDate;
  const months = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
  ];
  const monthLabel = months[Number(m) - 1] || m;
  return `${Number(d)} ${monthLabel} ${Number(y) + 543}`;
}

function buildWeekLabel() {
  const weekNum = Math.max(1, Number($("weekNumberInput")?.value || 1));
  const dateISO = $("weekDateInput")?.value || getTodayISO();
  return `สัปดาห์ที่ ${weekNum} (${formatThaiDateShort(dateISO)})`;
}

function updateWeekPreview() {
  const el = $("weekLabelPreview");
  if (el) el.textContent = buildWeekLabel();
}

function prepareAddWeekModal() {
  const nextWeekNum = state.weeks.length + 1;
  $("weekNumberInput").value = String(nextWeekNum);
  $("weekDateInput").value = getTodayISO();
  $("weekTargetInput").value = "300000";
  $("copyRosterCheck").checked = true;
  updateWeekPreview();
  openModal("weekModal");
}

function askConfirm(title, desc, cb) {
  $("confirmTitle").textContent = title;
  $("confirmDesc").textContent = desc;
  state.confirmCallback = cb;
  openModal("confirmModal");
}

function buildUnpaidPresetText() {
  const week = state.weeks.find((w) => w.id === state.currentWeekId);
  const weekTarget = Number(week?.target || 300000);
  const includeNote = Boolean($("presetIncludeNote")?.checked);
  const includeProgress = Boolean($("presetIncludeProgress")?.checked);

  const unpaidItems = state.members
    .map((m) => {
      const target = Number(m.target ?? weekTarget);
      const paid = Number(m.paid || 0);
      const remaining = Math.max(0, target - paid);
      return { ...m, target, paid, remaining, isDone: paid >= target && target > 0 };
    })
    .filter((m) => !m.isDone);

  if (!unpaidItems.length) {
    return `✅ ${week?.label || "สัปดาห์นี้"} ส่งครบทุกคนแล้วครับ!`;
  }

  const totalRemaining = unpaidItems.reduce((sum, m) => sum + m.remaining, 0);
  const lines = [
    `📢 รายชื่อคนที่ยังไม่ส่ง / ค้างยอด Fam TUMMAIKUB`,
    `🗓️ ${week?.label || "ไม่ระบุสัปดาห์"}`,
    `💰 ยอดค้างรวม: ${fmt(totalRemaining)} (${unpaidItems.length} คน)`,
    ""
  ];

  unpaidItems.forEach((m, idx) => {
    const phone = String(m.phone || "").trim() || "-";
    const parts = [
      `${idx + 1}. ${m.name}`,
      `เบอร์: ${phone}`,
      `ค้าง: ${fmt(m.remaining)}`
    ];
    if (includeProgress) parts.push(`(ส่งแล้ว ${fmt(m.paid)}/${fmt(m.target)})`);
    if (includeNote && String(m.note || "").trim()) parts.push(`[${String(m.note).trim()}]`);
    lines.push(parts.join(" | "));
  });

  return lines.join("\n");
}

function openUnpaidPresetModal() {
  $("unpaidPresetText").value = buildUnpaidPresetText();
  openModal("unpaidPresetModal");
}

async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = $("unpaidPresetText");
    if (!ta) return false;
    ta.focus();
    ta.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}

function syncAdminUI() {
  const show = state.isAdmin;
  $("viewModeBtn").classList.toggle("active", !show);
  $("adminModeBtn").classList.toggle("active", show);
  $("rosterBtn").classList.toggle("hidden", !show);
  $("logoutBtn").classList.toggle("hidden", !state.isAuthenticated);
  $("addWeekBtn").classList.toggle("hidden", !show);
  $("deleteWeekBtn").classList.toggle("hidden", !show);
  $("adminQuickPanel").classList.toggle("hidden", !show);
  $("actionTh").classList.toggle("hidden", !show);
  renderMembers();
}

function renderSummary() {
  const week = state.weeks.find((w) => w.id === state.currentWeekId);
  const totalMembers = state.members.length;
  const collected = state.members.reduce((s, m) => s + Number(m.paid || 0), 0);
  const target = state.members.reduce((s, m) => s + Number(m.target ?? week?.target ?? 300000), 0);
  const paidCount = state.members.filter((m) => Number(m.paid || 0) >= Number(m.target ?? week?.target ?? 300000) && target > 0).length;
  const unpaidCount = Math.max(0, totalMembers - paidCount);
  const remaining = Math.max(0, target - collected);
  const pct = target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0;

  $("weekChip").textContent = week ? week.label : "ยังไม่มีสัปดาห์";
  $("goalChip").textContent = pct >= 100 && totalMembers > 0 ? "ครบเป้าแล้ว!" : `เป้าต่อคน ${fmt(week?.target || 300000)}`;
  $("goalChip").classList.toggle("done", pct >= 100 && totalMembers > 0);

  $("totalCollected").textContent = fmt(collected);
  $("totalTarget").textContent = fmt(target);
  $("progressPercent").textContent = `${pct}%`;
  $("progressFill").style.width = `${pct}%`;

  $("memberCount").textContent = fmt(totalMembers);
  $("paidCount").textContent = fmt(paidCount);
  $("unpaidCount").textContent = fmt(unpaidCount);
  $("remainingAmount").textContent = fmt(remaining);
}

function renderQuickSelect() {
  const sel = $("quickMemberSelect");
  const cur = sel.value;
  sel.innerHTML = '<option value="">-- เลือกสมาชิก --</option>' + state.members
    .map((m) => `<option value="${m.id}">${escapeHtml(m.name)} (${fmt(m.paid)}/${fmt(m.target || 300000)})</option>`)
    .join("");
  if (state.members.some((m) => m.id === cur)) sel.value = cur;
}

function renderMembers() {
  const tbody = $("memberTableBody");
  const countEl = $("tableResultCount");
  const q = state.search.trim().toLowerCase();
  const weekTarget = state.weeks.find((w) => w.id === state.currentWeekId)?.target || 300000;

  const list = state.members.filter((m) => {
    const target = Number(m.target ?? weekTarget);
    const paid = Number(m.paid || 0);
    const isPaid = paid >= target && target > 0;
    if (state.filter === "paid" && !isPaid) return false;
    if (state.filter === "unpaid" && isPaid) return false;
    if (!q) return true;
    return [m.name, m.phone, m.note].some((v) => String(v || "").toLowerCase().includes(q));
  });

  if (countEl) {
    countEl.textContent = `แสดง ${fmt(list.length)} / ${fmt(state.members.length)} รายการ`;
  }

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="${state.isAdmin ? 6 : 5}" class="empty-state">ไม่พบข้อมูลสมาชิก</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map((m) => {
    const target = Number(m.target ?? weekTarget);
    const paid = Number(m.paid || 0);
    const pct = target > 0 ? Math.min(100, Math.round((paid / target) * 100)) : 0;
    const isDone = paid >= target && target > 0;
    const statusClass = isDone ? "paid" : paid > 0 ? "partial" : "unpaid";
    const statusIcon = isDone ? "fa-check" : paid > 0 ? "fa-clock" : "fa-xmark";
    const statusLabel = isDone ? "ครบแล้ว" : paid > 0 ? "ค้างอยู่" : "ยังไม่ส่ง";
    const phone = String(m.phone || "").trim();

    return `
      <tr class="${state.isAdmin ? "is-admin-row" : ""}" data-row-id="${escapeHtml(m.id)}">
        <td>
          <span class="status-pill ${statusClass}">
            <i class="fa-solid ${statusIcon}"></i>
            <span>${statusLabel}</span>
          </span>
        </td>
        <td><div class="member-name">${escapeHtml(m.name)}</div></td>
        <td class="hide-xs">
          ${phone
            ? `<button type="button" class="phone-copy-btn" data-copy="${escapeHtml(phone)}" title="คลิกเพื่อคัดลอกเบอร์"><i class="fa-regular fa-copy"></i><span>${escapeHtml(phone)}</span></button>`
            : `<span class="phone-copy-btn muted">-</span>`}
        </td>
        <td>
          <div class="amount-cell">
            <div class="amount-text">
              <strong>${fmt(paid)} / ${fmt(target)}</strong>
              <span class="amount-pct">${pct}%</span>
            </div>
            <div class="mini-progress ${isDone ? "done" : ""}">
              <span style="width: ${pct}%;"></span>
            </div>
          </div>
        </td>
        <td class="hide-xs"><div class="note-text" title="${escapeHtml(m.note || "")}">${escapeHtml(m.note || "-")}</div></td>
        ${state.isAdmin ? `
          <td>
            <div class="action-group">
              <button class="btn btn-secondary btn-sm" data-edit="${m.id}" title="แก้ไข"><i class="fa-solid fa-pen"></i><span>แก้</span></button>
              <button class="btn btn-green-soft btn-sm" data-full="${m.id}" title="เติมเต็มเป้า"><i class="fa-solid fa-check"></i><span>ครบ</span></button>
              ${paid > 0 ? `<button class="btn btn-red-soft btn-sm" data-zero="${m.id}" title="รีเซ็ตเป็น 0"><i class="fa-solid fa-rotate-left"></i></button>` : ""}
            </div>
          </td>
        ` : ""}
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const text = btn.dataset.copy || "";
      const ok = await copyTextToClipboard(text);
      showToast(ok ? `คัดลอกเบอร์ ${text} แล้ว` : "ไม่สามารถคัดลอกได้", !ok);
    });
  });

  tbody.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openEditMember(btn.dataset.edit);
    });
  });
  tbody.querySelectorAll("[data-full]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      fillMemberFull(btn.dataset.full);
    });
  });
  tbody.querySelectorAll("[data-zero]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.dataset.zero;
      const m = state.members.find((x) => x.id === id);
      if (!m || !state.currentWeekId) return;
      await updateDoc(doc(db, "weeks", state.currentWeekId, "members", id), { paid: 0 });
      showToast(`รีเซ็ตยอด ${m.name} เป็น 0 แล้ว`);
    });
  });

  if (state.isAdmin) {
    tbody.querySelectorAll("tr[data-row-id]").forEach((row) => {
      row.addEventListener("click", () => openEditMember(row.dataset.rowId));
    });
  }
}

function renderRoster() {
  $("rosterCountText").textContent = `สมาชิกในทะเบียน: ${state.roster.length} คน`;
  const list = $("rosterList");
  if (!state.roster.length) {
    list.innerHTML = '<div class="empty-state">ยังไม่มีรายชื่อในทะเบียน Fam</div>';
    return;
  }
  list.innerHTML = state.roster.map((r) => `
    <div class="roster-row">
      <div class="roster-info">
        <span class="roster-name">${escapeHtml(r.name)}</span>
        <span class="roster-phone">เบอร์ในเกม: ${escapeHtml(r.phone || "-")}</span>
      </div>
      <button class="btn btn-danger btn-sm" data-del-roster="${r.id}">
        <i class="fa-solid fa-trash"></i> ลบ
      </button>
    </div>
  `).join("");

  list.querySelectorAll("[data-del-roster]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.roster.find((x) => x.id === btn.dataset.delRoster);
      askConfirm("ลบออกจากทะเบียน Fam", `ต้องการลบ ${item?.name || ""} ออกจากทะเบียนหรือไม่?`, async () => {
        await deleteDoc(doc(db, "roster", btn.dataset.delRoster));
        showToast("ลบออกจากทะเบียนแล้ว");
      });
    });
  });
}

function subscribeMembers(weekId) {
  state.unsubMembers?.();
  state.members = [];
  if (!db || !weekId) { renderSummary(); renderMembers(); renderQuickSelect(); return; }

  const q = query(collection(db, "weeks", weekId, "members"), orderBy("name"));
  state.unsubMembers = onSnapshot(q, (snap) => {
    state.members = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderSummary();
    renderMembers();
    renderQuickSelect();
  });
}

function subscribeRoster() {
  if (!db || state.unsubRoster) return;
  const q = query(collection(db, "roster"), orderBy("name"));
  state.unsubRoster = onSnapshot(q, (snap) => {
    state.roster = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderRoster();
  });
}

function subscribeWeeks() {
  if (!db) return;
  const q = query(collection(db, "weeks"), orderBy("createdAt", "desc"));
  state.unsubWeeks = onSnapshot(q, (snap) => {
    state.weeks = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const sel = $("weekSelect");
    sel.innerHTML = state.weeks.map((w) => `<option value="${w.id}">${escapeHtml(w.label)}</option>`).join("");

    if (!state.weeks.length) {
      state.currentWeekId = "";
      subscribeMembers("");
      return;
    }
    if (!state.weeks.some((w) => w.id === state.currentWeekId)) {
      state.currentWeekId = state.weeks[0].id;
    }
    sel.value = state.currentWeekId;
    subscribeMembers(state.currentWeekId);
  });
}

function openEditMember(id) {
  const m = state.members.find((x) => x.id === id);
  const weekTarget = state.weeks.find((w) => w.id === state.currentWeekId)?.target || 300000;
  $("memberModalTitle").textContent = m ? "แก้ไขข้อมูลสมาชิก" : "เพิ่มสมาชิกในสัปดาห์";
  $("memberIdInput").value = m?.id || "";
  $("memberNameInput").value = m?.name || "";
  $("memberPhoneInput").value = m?.phone || "";
  $("memberTargetInput").value = m?.target ?? weekTarget;
  $("memberPaidInput").value = m?.paid ?? 0;
  $("memberNoteInput").value = m?.note || "";
  $("deleteMemberBtn").classList.toggle("hidden", !m);
  openModal("memberModal");
}

async function fillMemberFull(id) {
  const m = state.members.find((x) => x.id === id);
  const weekTarget = state.weeks.find((w) => w.id === state.currentWeekId)?.target || 300000;
  if (!m || !state.currentWeekId) return;
  await updateDoc(doc(db, "weeks", state.currentWeekId, "members", id), {
    paid: Number(m.target ?? weekTarget)
  });
  showToast(`เติมเต็มยอดให้ ${m.name} แล้ว`);
}

function bindEvents() {
  document.querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.close));
  });

  $("copyUnpaidBtn")?.addEventListener("click", openUnpaidPresetModal);
  $("presetIncludeNote")?.addEventListener("change", () => {
    $("unpaidPresetText").value = buildUnpaidPresetText();
  });
  $("presetIncludeProgress")?.addEventListener("change", () => {
    $("unpaidPresetText").value = buildUnpaidPresetText();
  });
  $("confirmCopyPresetBtn")?.addEventListener("click", async () => {
    const ok = await copyTextToClipboard($("unpaidPresetText").value || "");
    if (ok) {
      closeModal("unpaidPresetModal");
      showToast("คัดลอกพรีเซ็ตคนยังไม่ส่งแล้ว");
    } else {
      showToast("คัดลอกไม่สำเร็จ ลองกด Ctrl+C เอง", true);
    }
  });

  $("adminModeBtn").addEventListener("click", () => {
    if (!hasConfig) return showToast("ยังไม่ได้ตั้งค่า Firebase Config", true);
    if (state.isAuthenticated) {
      state.viewMode = "admin";
      state.isAdmin = true;
      subscribeRoster();
      syncAdminUI();
      showToast("สลับเป็นโหมดแอดมินแล้ว");
      return;
    }
    openModal("loginModal");
  });

  $("viewModeBtn").addEventListener("click", () => {
    state.viewMode = "viewer";
    state.isAdmin = false;
    syncAdminUI();
    if (state.isAuthenticated) {
      showToast("สลับเป็นมุมมองผู้ชมแล้ว (ยังล็อกอินแอดมินอยู่)");
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    await signOut(auth);
    showToast("ออกจากระบบแล้ว");
  });

  $("togglePassBtn").addEventListener("click", () => {
    const inp = $("loginPassword");
    const isPass = inp.type === "password";
    inp.type = isPass ? "text" : "password";
    $("togglePassBtn").innerHTML = `<i class="fa-regular ${isPass ? "fa-eye-slash" : "fa-eye"}"></i>`;
  });

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await signInWithEmailAndPassword(auth, $("loginEmail").value.trim(), $("loginPassword").value);
      closeModal("loginModal");
      $("loginForm").reset();
      showToast("เข้าสู่ระบบแอดมินสำเร็จ");
    } catch {
      showToast("อีเมลหรือรหัสผ่านไม่ถูกต้อง", true);
    }
  });

  $("weekSelect").addEventListener("change", (e) => {
    state.currentWeekId = e.target.value;
    subscribeMembers(state.currentWeekId);
  });

  $("searchInput").addEventListener("input", (e) => {
    state.search = e.target.value;
    renderMembers();
  });

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.filter = btn.dataset.filter;
      renderMembers();
    });
  });

  $("quickPayForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("quickMemberSelect").value;
    const addAmt = Number($("quickAmountInput").value || 0);
    const note = $("quickNoteInput").value.trim();
    const m = state.members.find((x) => x.id === id);
    if (!m || !state.currentWeekId) return;

    const payload = { paid: Number(m.paid || 0) + addAmt };
    if (note) payload.note = note;
    await updateDoc(doc(db, "weeks", state.currentWeekId, "members", id), payload);
    $("quickAmountInput").value = "";
    $("quickNoteInput").value = "";
    showToast(`บันทึกยอดให้ ${m.name} แล้ว`);
  });

  $("fillTargetBtn").addEventListener("click", () => {
    $("memberPaidInput").value = $("memberTargetInput").value || 0;
  });
  $("resetZeroBtn").addEventListener("click", () => {
    $("memberPaidInput").value = 0;
  });

  $("memberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.currentWeekId) return;
    const id = $("memberIdInput").value;
    const data = {
      name: $("memberNameInput").value.trim(),
      phone: $("memberPhoneInput").value.trim(),
      target: Number($("memberTargetInput").value || 0),
      paid: Number($("memberPaidInput").value || 0),
      note: $("memberNoteInput").value.trim()
    };
    if (id) {
      await updateDoc(doc(db, "weeks", state.currentWeekId, "members", id), data);
    } else {
      await setDoc(doc(collection(db, "weeks", state.currentWeekId, "members")), data);
    }
    closeModal("memberModal");
    showToast("บันทึกข้อมูลสมาชิกแล้ว");
  });

  $("deleteMemberBtn").addEventListener("click", () => {
    const id = $("memberIdInput").value;
    const name = $("memberNameInput").value;
    if (!id || !state.currentWeekId) return;
    askConfirm("ลบสมาชิก", `ต้องการลบ ${name} ออกจากสัปดาห์นี้หรือไม่?`, async () => {
      await deleteDoc(doc(db, "weeks", state.currentWeekId, "members", id));
      closeModal("memberModal");
      showToast("ลบสมาชิกแล้ว");
    });
  });

  $("rosterBtn").addEventListener("click", () => {
    subscribeRoster();
    openModal("rosterModal");
  });

  $("rosterAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("rosterNameInput").value.trim();
    const phone = $("rosterPhoneInput").value.trim();
    if (!name) return;
    await setDoc(doc(collection(db, "roster")), { name, phone });
    $("rosterNameInput").value = "";
    $("rosterPhoneInput").value = "";
    showToast("เพิ่มเข้าทะเบียน Fam แล้ว");
  });

  $("syncRosterBtn").addEventListener("click", async () => {
    if (!state.currentWeekId || !state.roster.length) return;
    const weekTarget = state.weeks.find((w) => w.id === state.currentWeekId)?.target || 300000;
    const existing = new Set(state.members.map((m) => m.name.trim().toLowerCase()));
    const batch = writeBatch(db);
    let added = 0;

    for (const r of state.roster) {
      if (existing.has(r.name.trim().toLowerCase())) continue;
      const ref = doc(collection(db, "weeks", state.currentWeekId, "members"));
      batch.set(ref, { name: r.name, phone: r.phone || "", target: weekTarget, paid: 0, note: "" });
      added++;
    }
    if (added) {
      await batch.commit();
      showToast(`ดึงรายชื่อเพิ่ม ${added} คน`);
    } else {
      showToast("รายชื่อครบในสัปดาห์นี้แล้ว");
    }
  });

  $("addWeekBtn").addEventListener("click", prepareAddWeekModal);
  $("weekNumberInput").addEventListener("input", updateWeekPreview);
  $("weekDateInput").addEventListener("change", updateWeekPreview);

  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => { $("weekTargetInput").value = chip.dataset.target; });
  });

  $("weekForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const weekNumber = Math.max(1, Number($("weekNumberInput").value || 1));
    const weekDate = $("weekDateInput").value || getTodayISO();
    const label = buildWeekLabel();
    const target = Number($("weekTargetInput").value || 300000);
    const copyRoster = $("copyRosterCheck").checked;
    const weekRef = doc(collection(db, "weeks"));
    await setDoc(weekRef, {
      label,
      weekNumber,
      weekDate,
      target,
      createdAt: serverTimestamp()
    });

    if (copyRoster && state.roster.length) {
      const batch = writeBatch(db);
      for (const r of state.roster) {
        const mRef = doc(collection(db, "weeks", weekRef.id, "members"));
        batch.set(mRef, { name: r.name, phone: r.phone || "", target, paid: 0, note: "" });
      }
      await batch.commit();
    }
    state.currentWeekId = weekRef.id;
    closeModal("weekModal");
    showToast(`สร้าง ${label} แล้ว`);
  });

  $("deleteWeekBtn").addEventListener("click", () => {
    const week = state.weeks.find((w) => w.id === state.currentWeekId);
    if (!week) return;
    askConfirm("ลบสัปดาห์", `ต้องการลบ "${week.label}" หรือไม่?`, async () => {
      await deleteDoc(doc(db, "weeks", week.id));
      showToast("ลบสัปดาห์แล้ว");
    });
  });

  $("confirmCancelBtn").addEventListener("click", () => closeModal("confirmModal"));
  $("confirmOkBtn").addEventListener("click", async () => {
    const cb = state.confirmCallback;
    state.confirmCallback = null;
    closeModal("confirmModal");
    if (cb) await cb();
  });
}

startClock();
setupMusicPlayer();
startParticles();
bindEvents();
syncAdminUI();

if (hasConfig) {
  subscribeWeeks();
  onAuthStateChanged(auth, (user) => {
    state.isAuthenticated = Boolean(user);
    if (state.isAuthenticated) {
      state.viewMode = "admin";
      state.isAdmin = true;
      subscribeRoster();
    } else {
      state.viewMode = "viewer";
      state.isAdmin = false;
    }
    syncAdminUI();
  });
}
