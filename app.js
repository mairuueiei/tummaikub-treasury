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

// ===== YouTube Music Toggle & Controls =====
function setupMusicPlayer() {
  const drawer = document.getElementById("musicDrawer");
  const toggleBtn = document.getElementById("toggleMusicBtn");
  const closeBtn = document.getElementById("musicCloseBtn");
  const playToggle = document.getElementById("musicPlayToggle");
  const muteToggle = document.getElementById("musicMuteToggle");
  const iframe = document.getElementById("ytMusicFrame");

  let isPlaying = false;
  let isMuted = false;

  const postYT = (func, args = []) => {
    iframe?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*"
    );
  };

  const setDrawerOpen = (open) => {
    drawer?.classList.toggle("hidden", !open);
    toggleBtn?.classList.toggle("active", open);
    toggleBtn?.setAttribute("aria-expanded", String(open));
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

  const updatePlayBtn = () => {
    if (!playToggle) return;
    playToggle.innerHTML = isPlaying
      ? '<i class="fa-solid fa-pause"></i><span>หยุด</span>'
      : '<i class="fa-solid fa-play"></i><span>เล่น</span>';
  };

  playToggle?.addEventListener("click", () => {
    if (isPlaying) {
      postYT("pauseVideo");
      isPlaying = false;
    } else {
      postYT("playVideo");
      isPlaying = true;
    }
    updatePlayBtn();
  });

  muteToggle?.addEventListener("click", () => {
    isMuted = !isMuted;
    postYT(isMuted ? "mute" : "unMute");
    muteToggle.innerHTML = isMuted
      ? '<i class="fa-solid fa-volume-xmark"></i>'
      : '<i class="fa-solid fa-volume-high"></i>';
  });
}

// ===== Subtle Background Particles =====
function startParticles() {
  const canvas = document.getElementById("particleCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let w = (canvas.width = window.innerWidth);
  let h = (canvas.height = window.innerHeight);

  const dots = Array.from({ length: 28 }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: Math.random() * 2 + 0.6,
    vy: Math.random() * 0.35 + 0.12,
    a: Math.random() * 0.45 + 0.15
  }));

  window.addEventListener("resize", () => {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  });

  const draw = () => {
    ctx.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.y -= d.vy;
      if (d.y < -10) { d.y = h + 10; d.x = Math.random() * w; }
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(249, 168, 212, ${d.a})`;
      ctx.fill();
    }
    requestAnimationFrame(draw);
  };
  draw();
}

// ===== App State =====
const state = {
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

function askConfirm(title, desc, cb) {
  $("confirmTitle").textContent = title;
  $("confirmDesc").textContent = desc;
  state.confirmCallback = cb;
  openModal("confirmModal");
}

function syncAdminUI() {
  const show = state.isAdmin;
  $("viewModeBtn").classList.toggle("active", !show);
  $("adminModeBtn").classList.toggle("active", show);
  $("rosterBtn").classList.toggle("hidden", !show);
  $("logoutBtn").classList.toggle("hidden", !show);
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

function escapeHtml(s = "") {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderMembers() {
  const tbody = $("memberTableBody");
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

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="${state.isAdmin ? 6 : 5}" class="empty-state">ไม่พบข้อมูลสมาชิก</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map((m) => {
    const target = Number(m.target ?? weekTarget);
    const paid = Number(m.paid || 0);
    const statusClass = paid >= target && target > 0 ? "paid" : paid > 0 ? "partial" : "unpaid";
    const statusIcon = statusClass === "paid" ? "fa-check" : statusClass === "partial" ? "fa-clock" : "fa-xmark";

    return `
      <tr>
        <td><span class="status-badge ${statusClass}"><i class="fa-solid ${statusIcon}"></i></span></td>
        <td><strong>${escapeHtml(m.name)}</strong></td>
        <td class="hide-xs">${escapeHtml(m.phone || "-")}</td>
        <td>${fmt(paid)} / ${fmt(target)}</td>
        <td class="hide-xs">${escapeHtml(m.note || "-")}</td>
        ${state.isAdmin ? `
          <td>
            <div class="action-group">
              <button class="btn btn-secondary btn-sm" data-edit="${m.id}" title="แก้ไข"><i class="fa-solid fa-pen"></i></button>
              <button class="btn btn-green-soft btn-sm" data-full="${m.id}" title="เติมเต็มเป้า"><i class="fa-solid fa-check"></i></button>
            </div>
          </td>
        ` : ""}
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => openEditMember(btn.dataset.edit));
  });
  tbody.querySelectorAll("[data-full]").forEach((btn) => {
    btn.addEventListener("click", () => fillMemberFull(btn.dataset.full));
  });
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

  $("adminModeBtn").addEventListener("click", () => {
    if (state.isAdmin) return;
    if (!hasConfig) return showToast("ยังไม่ได้ตั้งค่า Firebase Config", true);
    openModal("loginModal");
  });
  $("viewModeBtn").addEventListener("click", () => {
    if (!state.isAdmin) return;
    askConfirm("ออกจากโหมดแอดมิน", "กลับสู่โหมดผู้ชมหรือไม่?", async () => {
      await signOut(auth);
    });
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

  $("openAddMemberBtn").addEventListener("click", () => openEditMember(""));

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

  $("addWeekBtn").addEventListener("click", () => openModal("weekModal"));
  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => { $("weekTargetInput").value = chip.dataset.target; });
  });

  $("weekForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const label = $("weekLabelInput").value.trim();
    const target = Number($("weekTargetInput").value || 300000);
    const copyRoster = $("copyRosterCheck").checked;
    const weekRef = doc(collection(db, "weeks"));
    await setDoc(weekRef, { label, target, createdAt: serverTimestamp() });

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
    $("weekForm").reset();
    showToast("สร้างสัปดาห์ใหม่แล้ว");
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
    state.isAdmin = Boolean(user);
    if (state.isAdmin) subscribeRoster();
    syncAdminUI();
  });
}
