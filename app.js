import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDocs, getDoc, setDoc, deleteDoc, onSnapshot, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ======================================================
// Firebase Config (TUMMAIKUB)
// ======================================================
const firebaseConfig = {
  apiKey: "AIzaSyDvdbJpwjlkRh9TbhkeWH4JZtNtRY4ia-k",
  authDomain: "tummaikub.firebaseapp.com",
  projectId: "tummaikub",
  storageBucket: "tummaikub.firebasestorage.app",
  messagingSenderId: "805481557647",
  appId: "1:805481557647:web:642266eda314d9b0568afa",
  measurementId: "G-S8MDDJ3D3K"
};

const DEFAULT_TARGET = 300000;

const el = (id) => document.getElementById(id);

function fmtMoney(n) {
  const num = Number(n || 0);
  if (Math.abs(num) >= 1_000_000) {
    const mVal = num / 1_000_000;
    const rounded = Math.round(mVal * 10) / 10;
    const str = Number.isInteger(rounded)
      ? rounded.toLocaleString("en-US")
      : rounded.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return `${str}m`;
  }
  return num.toLocaleString("en-US");
}

function fullMoneyTitle(n) {
  return Number(n || 0).toLocaleString("en-US");
}

let toastTimer;
function showToast(msg, isError = false) {
  const toast = el("toast");
  toast.textContent = msg;
  toast.className = isError ? "toast error" : "toast";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3000);
}

// ======================================================
// Particle Background
// ======================================================
(function initParticles() {
  const canvas = el("particleCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  let w = (canvas.width = window.innerWidth);
  let h = (canvas.height = window.innerHeight);

  const colors = [
    "rgba(56, 189, 248, 0.55)",
    "rgba(96, 165, 250, 0.5)",
    "rgba(34, 197, 94, 0.42)",
    "rgba(255, 255, 255, 0.35)"
  ];

  const count = Math.min(55, Math.max(20, Math.floor((w * h) / 28000)));
  const dots = Array.from({ length: count }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1 + Math.random() * 2.2,
    vx: (Math.random() - 0.5) * 0.35,
    vy: -0.18 - Math.random() * 0.45,
    phase: Math.random() * Math.PI * 2,
    color: colors[Math.floor(Math.random() * colors.length)]
  }));

  window.addEventListener("resize", () => {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  });

  function tick() {
    ctx.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.x += d.vx;
      d.y += d.vy;
      d.phase += 0.03;
      if (d.y < -10) { d.y = h + 10; d.x = Math.random() * w; }
      if (d.x < -10) d.x = w + 10;
      if (d.x > w + 10) d.x = -10;

      ctx.globalAlpha = 0.45 + 0.55 * Math.sin(d.phase);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

// ======================================================
// Modal & Confirm Pop-up Helpers
// ======================================================
const openModal = (id) => el(id).classList.remove("hidden");
const closeModal = (id) => el(id).classList.add("hidden");

let pendingConfirmAction = null;

function openConfirmPopup({ title, message, onConfirm }) {
  el("confirmTitle").textContent = title || "ยืนยันการลบ";
  el("confirmMessage").textContent = message || "ต้องการดำเนินการต่อใช่ไหม?";
  pendingConfirmAction = onConfirm;
  openModal("confirmModal");
}

function closeConfirmPopup() {
  pendingConfirmAction = null;
  closeModal("confirmModal");
}

el("cancelConfirmBtn").addEventListener("click", closeConfirmPopup);
el("acceptConfirmBtn").addEventListener("click", async () => {
  const fn = pendingConfirmAction;
  closeConfirmPopup();
  if (typeof fn === "function") await fn();
});

el("loginBtn").addEventListener("click", () => openModal("loginModal"));
document.querySelectorAll("[data-close-modal]").forEach((node) => {
  node.addEventListener("click", () => {
    const id = node.dataset.closeModal;
    if (id === "confirmModal") closeConfirmPopup();
    else closeModal(id);
  });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!el("confirmModal").classList.contains("hidden")) {
      closeConfirmPopup();
      return;
    }
    ["loginModal", "editMemberModal", "goalModal", "newWeekModal", "rosterModal"].forEach(closeModal);
  }
});

el("togglePassBtn").addEventListener("click", () => {
  const input = el("adminPassword");
  const isPass = input.type === "password";
  input.type = isPass ? "text" : "password";
  el("togglePassBtn").innerHTML = isPass
    ? '<i class="fa-regular fa-eye-slash"></i>'
    : '<i class="fa-regular fa-eye"></i>';
});

// ======================================================
// State
// ======================================================
let auth = null;
let db = null;
let currentUser = null;
let adminMode = "view";
let weekIds = [];
let currentWeekId = "";
let currentWeekMeta = { goalPeople: 0, goalNote: "" };
let currentFilter = "all";
let members = [];
let roster = [];
let unsubMembers = null;
let unsubWeekMeta = null;
let unsubRoster = null;

const isEditMode = () => !!currentUser && adminMode === "edit";

function applyAdminUI() {
  const loggedIn = !!currentUser;
  const editing = isEditMode();

  el("loginBtn").classList.toggle("hidden", loggedIn);
  el("logoutBtn").classList.toggle("hidden", !loggedIn);
  el("modeSwitchWrap").classList.toggle("hidden", !loggedIn);

  el("modeViewBtn").classList.toggle("active", adminMode === "view");
  el("modeEditBtn").classList.toggle("active", adminMode === "edit");

  document.querySelectorAll(".edit-only").forEach((node) => {
    node.classList.toggle("hidden", !editing);
  });

  renderAll();
}

el("modeViewBtn").addEventListener("click", () => { adminMode = "view"; applyAdminUI(); });
el("modeEditBtn").addEventListener("click", () => { adminMode = "edit"; applyAdminUI(); });

document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderAll();
  });
});
el("searchInput").addEventListener("input", renderAll);

el("copyUnpaidBtn").addEventListener("click", async () => {
  const unpaid = members.filter((m) => !m.paid);
  if (unpaid.length === 0) return showToast("ส่งครบทุกคนแล้ว ไม่มีรายการค้าง");
  const lines = unpaid.map((m, i) => {
    const remain = Math.max(0, Number(m.targetAmount ?? DEFAULT_TARGET) - Number(m.paidAmount || 0));
    const phoneTxt = m.phone ? ` | โทร ${m.phone}` : "";
    return `${i + 1}. ${m.name}${phoneTxt} (ค้าง ${fmtMoney(remain)})`;
  });
  const text = `📋 รายชื่อยังไม่ส่งเงิน Family TUMMAIKUB (${currentWeekId})\n` + lines.join("\n");
  try {
    await navigator.clipboard.writeText(text);
    showToast(`คัดลอกรายชื่อ ${unpaid.length} คนแล้ว`);
  } catch {
    showToast("เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ", true);
  }
});

// ======================================================
// Firebase Init
// ======================================================
const hasConfig = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("วาง_");
if (!hasConfig) {
  el("configAlert").classList.remove("hidden");
  el("configAlertText").textContent = "ยังไม่ได้ใส่ firebaseConfig ในไฟล์ app.js";
} else {
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);

    onAuthStateChanged(auth, (user) => {
      currentUser = user;
      if (!user) adminMode = "view";
      applyAdminUI();
    });

    subscribeRoster();
    loadWeeks();
  } catch (err) {
    el("configAlert").classList.remove("hidden");
    el("configAlertText").textContent = "เชื่อมต่อ Firebase ไม่สำเร็จ: " + err.message;
  }
}

// ======================================================
// Firestore: ทะเบียน Fam (Roster — ชื่อ + เบอร์โทรในเกม)
// ======================================================
function subscribeRoster() {
  if (unsubRoster) unsubRoster();
  if (!db) return;

  unsubRoster = onSnapshot(collection(db, "roster"), (snap) => {
    roster = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    roster.sort((a, b) => (a.name || "").localeCompare(b.name || "", "th"));
    renderRosterModal();
    renderQuickPayDropdown();
  });
}

function renderRosterModal() {
  const list = el("rosterList");
  el("rosterCountText").textContent = `สมาชิกในทะเบียน: ${roster.length} คน`;
  list.innerHTML = "";

  if (roster.length === 0) {
    list.innerHTML = '<div class="empty-state">ยังไม่มีรายชื่อในทะเบียน Fam</div>';
    return;
  }

  roster.forEach((r) => {
    const row = document.createElement("div");
    row.className = "roster-row";

    const info = document.createElement("div");
    info.className = "roster-info";
    info.innerHTML = `
      <span class="roster-name"></span>
      <span class="roster-phone"></span>
    `;
    info.querySelector(".roster-name").textContent = r.name || "-";
    info.querySelector(".roster-phone").textContent = `เบอร์ในเกม: ${r.phone || "-"}`;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-sm btn-danger";
    delBtn.innerHTML = '<i class="fa-solid fa-trash"></i> ลบ';
    delBtn.onclick = () => deleteRosterMember(r);

    row.append(info, delBtn);
    list.appendChild(row);
  });
}

el("openRosterBtn").addEventListener("click", () => {
  renderRosterModal();
  openModal("rosterModal");
});

el("rosterAddForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = el("rosterAddBtn");
  btn.disabled = true;
  try {
    const name = el("rosterName").value.trim();
    const phone = el("rosterPhone").value.trim();
    const id = "r_" + Date.now();
    await setDoc(doc(db, "roster", id), { name, phone, targetAmount: DEFAULT_TARGET });
    el("rosterName").value = "";
    el("rosterPhone").value = "";
    showToast(`เพิ่ม ${name} เข้าทะเบียน Fam แล้ว`);
  } catch (err) {
    showToast("เพิ่มไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

function deleteRosterMember(r) {
  openConfirmPopup({
    title: "ลบออกจากทะเบียน Fam",
    message: `ต้องการลบ "${r.name}" ออกจากทะเบียน Fam ใช่ไหม?`,
    onConfirm: async () => {
      try {
        await deleteDoc(doc(db, "roster", r.id));
        showToast(`ลบ ${r.name} ออกจากทะเบียนแล้ว`);
      } catch (err) {
        showToast("ลบไม่สำเร็จ: " + err.message, true);
      }
    }
  });
}

el("syncRosterBtn").addEventListener("click", async () => {
  if (!currentWeekId) return showToast("กรุณาสร้างสัปดาห์ก่อน", true);
  if (roster.length === 0) return showToast("ยังไม่มีรายชื่อในทะเบียน Fam", true);

  const btn = el("syncRosterBtn");
  btn.disabled = true;
  try {
    const existingNames = new Set(members.map((m) => (m.name || "").trim().toLowerCase()));
    const batch = writeBatch(db);
    let added = 0;

    roster.forEach((r, idx) => {
      const key = (r.name || "").trim().toLowerCase();
      if (!key || existingNames.has(key)) return;
      const ref = doc(db, "weeks", currentWeekId, "members", `${r.id}_${idx}`);
      batch.set(ref, {
        name: r.name,
        phone: r.phone || "",
        targetAmount: Number(r.targetAmount ?? DEFAULT_TARGET),
        paidAmount: 0,
        paid: false,
        note: ""
      });
      added++;
    });

    if (added === 0) {
      showToast("รายชื่อในสัปดาห์นี้ครบตามทะเบียน Fam อยู่แล้ว");
    } else {
      await batch.commit();
      showToast(`ดึงรายชื่อเพิ่ม ${added} คนเข้าสัปดาห์ ${currentWeekId}`);
    }
  } catch (err) {
    showToast("ดึงรายชื่อไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

// ======================================================
// Dropdown บันทึกส่งเงินด่วน (รวมทะเบียน Fam + ข้อมูลสัปดาห์)
// ======================================================
function renderQuickPayDropdown() {
  const sel = el("quickMemberSelect");
  const prevVal = sel.value;
  sel.innerHTML = '<option value="">-- เลือกชื่อคนใน Fam --</option>';

  const mergedMap = new Map();

  roster.forEach((r) => {
    const key = (r.name || "").trim().toLowerCase();
    if (!key) return;
    mergedMap.set(key, {
      name: r.name,
      phone: r.phone || "",
      targetAmount: Number(r.targetAmount ?? DEFAULT_TARGET),
      paidAmount: 0,
      paid: false,
      note: ""
    });
  });

  members.forEach((m) => {
    const key = (m.name || "").trim().toLowerCase();
    if (!key) return;
    const base = mergedMap.get(key) || {};
    mergedMap.set(key, {
      ...base,
      name: m.name,
      phone: m.phone || base.phone || "",
      targetAmount: Number(m.targetAmount ?? base.targetAmount ?? DEFAULT_TARGET),
      paidAmount: Number(m.paidAmount || 0),
      paid: !!m.paid,
      note: m.note || ""
    });
  });

  const mergedList = [...mergedMap.values()].sort((a, b) =>
    (a.name || "").localeCompare(b.name || "", "th")
  );

  mergedList.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = m.name;
    opt.dataset.target = Number(m.targetAmount ?? DEFAULT_TARGET);
    opt.dataset.paidAmount = Number(m.paidAmount || 0);
    opt.dataset.note = m.note || "";
    opt.textContent = `${m.paid ? "✓" : "✕"} ${m.name}`;
    sel.appendChild(opt);
  });

  if (prevVal && [...sel.options].some((o) => o.value === prevVal)) {
    sel.value = prevVal;
  }
}

el("quickMemberSelect").addEventListener("change", (e) => {
  const opt = e.target.selectedOptions[0];
  if (!opt || !opt.value) {
    el("quickTargetHint").textContent = "เลือกชื่อจาก Fam แล้วกรอกยอดเงินที่ส่ง";
    return;
  }
  const target = Number(opt.dataset.target || DEFAULT_TARGET);
  const paidAmt = Number(opt.dataset.paidAmount || 0);
  el("quickTargetHint").textContent = `เป้าของ ${opt.value}: ${fmtMoney(target)}`;
  el("quickPaidAmount").value = paidAmt > 0 ? paidAmt : "";
  el("quickNote").value = opt.dataset.note || "";
});

el("quickFullBtn").addEventListener("click", () => {
  const opt = el("quickMemberSelect").selectedOptions[0];
  if (!opt || !opt.value) return showToast("เลือกชื่อคนใน Fam ก่อนครับ", true);
  el("quickPaidAmount").value = Number(opt.dataset.target || DEFAULT_TARGET);
});

el("quickPayForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentWeekId) return showToast("กรุณาสร้างสัปดาห์ก่อน", true);

  const name = el("quickMemberSelect").value.trim();
  if (!name) return showToast("กรุณาเลือกชื่อสมาชิก", true);

  const paidAmount = Math.max(0, Number(el("quickPaidAmount").value || 0));
  const note = el("quickNote").value.trim();
  const existing = members.find((m) => (m.name || "").toLowerCase() === name.toLowerCase());
  const rosterMatch = roster.find((r) => (r.name || "").toLowerCase() === name.toLowerCase());
  const phone = existing?.phone ?? rosterMatch?.phone ?? "";
  const targetAmount = Number(existing?.targetAmount ?? rosterMatch?.targetAmount ?? DEFAULT_TARGET);
  const paid = paidAmount >= targetAmount && targetAmount > 0;

  const btn = el("quickSaveBtn");
  btn.disabled = true;
  try {
    const docId = existing ? existing.id : "m_" + Date.now();
    await setDoc(doc(db, "weeks", currentWeekId, "members", docId), {
      name, phone, targetAmount, paidAmount, note, paid
    }, { merge: true });
    el("quickPaidAmount").value = "";
    el("quickNote").value = "";
    showToast(`บันทึกยอด ${name} (${fmtMoney(paidAmount)}) แล้ว`);
  } catch (err) {
    showToast("บันทึกไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

// ======================================================
// Firestore: สัปดาห์ & สมาชิก
// ======================================================
async function loadWeeks(selectId = null) {
  if (!db) return;
  try {
    const snap = await getDocs(collection(db, "weeks"));
    weekIds = snap.docs.map((d) => d.id).sort().reverse();
    const sel = el("weekSelect");
    sel.innerHTML = "";

    if (weekIds.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "ยังไม่มีรอบสัปดาห์";
      sel.appendChild(opt);
      currentWeekId = "";
      members = [];
      renderQuickPayDropdown();
      renderAll();
      return;
    }

    weekIds.forEach((id) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id;
      sel.appendChild(opt);
    });

    currentWeekId = selectId && weekIds.includes(selectId) ? selectId : weekIds[0];
    sel.value = currentWeekId;
    subscribeWeek(currentWeekId);
  } catch (err) {
    showToast("โหลดสัปดาห์ไม่สำเร็จ: " + err.message, true);
  }
}

function subscribeWeek(weekId) {
  if (unsubMembers) unsubMembers();
  if (unsubWeekMeta) unsubWeekMeta();
  if (!db || !weekId) return;

  unsubWeekMeta = onSnapshot(doc(db, "weeks", weekId), (snap) => {
    const data = snap.exists() ? snap.data() : {};
    currentWeekMeta = {
      goalPeople: Number(data.goalPeople || 0),
      goalNote: data.goalNote || ""
    };
    renderAll();
  });

  unsubMembers = onSnapshot(collection(db, "weeks", weekId, "members"), (snap) => {
    members = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    members.sort((a, b) => (a.name || "").localeCompare(b.name || "", "th"));
    renderQuickPayDropdown();
    renderAll();
  }, (err) => {
    showToast("อ่านข้อมูลไม่สำเร็จ: " + err.message, true);
  });
}

el("weekSelect").addEventListener("change", (e) => {
  currentWeekId = e.target.value;
  subscribeWeek(currentWeekId);
});

// ======================================================
// Render
// ======================================================
function renderAll() {
  const total = members.length;
  const paidCount = members.filter((m) => m.paid).length;
  const unpaidCount = total - paidCount;
  const collected = members.reduce((s, m) => s + Number(m.paidAmount || 0), 0);

  const goalPeople = currentWeekMeta.goalPeople > 0 ? currentWeekMeta.goalPeople : total;
  const pct = goalPeople > 0 ? Math.min(100, Math.round((paidCount / goalPeople) * 100)) : 0;

  el("heroWeekLabel").textContent = currentWeekId || "ยังไม่ได้เลือกสัปดาห์";
  el("statPaidHero").textContent = paidCount;
  el("statGoalPeople").textContent = goalPeople;
  el("statPercent").textContent = `${pct}%`;
  el("progressBar").style.width = `${pct}%`;
  el("statGoalMoneySub").textContent = currentWeekMeta.goalNote
    ? currentWeekMeta.goalNote
    : `ยอดเก็บได้ ${fmtMoney(collected)}`;

  const goalChip = el("goalStatusChip");
  if (goalPeople > 0 && paidCount >= goalPeople) {
    goalChip.textContent = "🎉 ครบเป้าแล้ว!";
    goalChip.className = "goal-chip done";
  } else {
    goalChip.textContent = `เหลืออีก ${Math.max(0, goalPeople - paidCount)} คน`;
    goalChip.className = "goal-chip";
  }

  el("statTotal").textContent = total;
  el("statPaid").textContent = paidCount;
  el("statUnpaid").textContent = unpaidCount;
  el("statCollected").textContent = fmtMoney(collected);
  el("statCollected").title = fullMoneyTitle(collected);

  const q = el("searchInput").value.trim().toLowerCase();
  const filtered = members.filter((m) => {
    const okName = (m.name || "").toLowerCase().includes(q) || (m.phone || "").toLowerCase().includes(q);
    const okStatus = currentFilter === "all" || (currentFilter === "paid" ? m.paid : !m.paid);
    return okName && okStatus;
  });

  renderTable(filtered);
  renderMobileCards(filtered);
}

function getStatusInfo(m) {
  const target = Number(m.targetAmount ?? DEFAULT_TARGET);
  const paidAmt = Number(m.paidAmount || 0);
  if (m.paid) return { cls: "paid", icon: "fa-check" };
  if (paidAmt > 0 && paidAmt < target) return { cls: "partial", icon: "fa-hourglass-half" };
  return { cls: "unpaid", icon: "fa-xmark" };
}

function renderTable(list) {
  const body = el("tableBody");
  const editing = isEditMode();
  body.innerHTML = "";

  if (list.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.className = "empty-state";
    td.textContent = currentWeekId ? "ไม่พบรายชื่อที่ตรงเงื่อนไข" : "ยังไม่มีข้อมูล กรุณาเข้าโหมดแก้ไขเพื่อสร้างสัปดาห์ใหม่";
    tr.appendChild(td);
    body.appendChild(tr);
    return;
  }

  list.forEach((m) => {
    const target = Number(m.targetAmount ?? DEFAULT_TARGET);
    const paidAmt = Number(m.paidAmount || 0);
    const remain = Math.max(0, target - paidAmt);
    const st = getStatusInfo(m);

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="text-align:center;"><span class="status-badge ${st.cls}"><i class="fa-solid ${st.icon}"></i></span></td>
      <td style="font-weight:600;"></td>
      <td style="color:var(--accent);"></td>
      <td title="${fullMoneyTitle(target)}">${fmtMoney(target)}</td>
      <td title="${fullMoneyTitle(paidAmt)}">${fmtMoney(paidAmt)}</td>
      <td class="${remain > 0 ? "text-red" : "text-green"}" style="font-weight:600;" title="${fullMoneyTitle(remain)}">${fmtMoney(remain)}</td>
      <td style="color:${m.note ? "var(--text)" : "var(--muted)"}"></td>
    `;
    tr.children[1].textContent = m.name || "-";
    tr.children[2].textContent = m.phone || "-";
    tr.children[6].textContent = m.note || "-";

    if (editing) {
      const tdA = document.createElement("td");
      const wrap = document.createElement("div");
      wrap.className = "action-group";

      const tog = document.createElement("button");
      tog.type = "button";
      tog.className = m.paid ? "btn btn-sm btn-red-soft" : "btn btn-sm btn-green-soft";
      tog.innerHTML = m.paid ? '<i class="fa-solid fa-xmark"></i> ยังไม่ส่ง' : '<i class="fa-solid fa-check"></i> ส่งแล้ว';
      tog.onclick = () => quickToggle(m, tog);

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-sm btn-secondary";
      editBtn.innerHTML = '<i class="fa-solid fa-pen"></i>';
      editBtn.onclick = () => openEditMember(m);

      wrap.append(tog, editBtn);
      tdA.appendChild(wrap);
      tr.appendChild(tdA);
    }

    body.appendChild(tr);
  });
}

function renderMobileCards(list) {
  const wrap = el("mobileList");
  const editing = isEditMode();
  wrap.innerHTML = "";

  if (list.length === 0) {
    const div = document.createElement("div");
    div.className = "card empty-state";
    div.textContent = currentWeekId ? "ไม่พบรายชื่อที่ตรงเงื่อนไข" : "ยังไม่มีข้อมูล กรุณาเข้าโหมดแก้ไขเพื่อสร้างสัปดาห์ใหม่";
    wrap.appendChild(div);
    return;
  }

  list.forEach((m) => {
    const target = Number(m.targetAmount ?? DEFAULT_TARGET);
    const paidAmt = Number(m.paidAmount || 0);
    const remain = Math.max(0, target - paidAmt);
    const st = getStatusInfo(m);

    const card = document.createElement("div");
    card.className = `m-card ${st.cls}`;

    const top = document.createElement("div");
    top.className = "m-top";
    const infoBox = document.createElement("div");
    const nameEl = document.createElement("div");
    nameEl.className = "m-name";
    nameEl.textContent = m.name || "-";
    const phoneEl = document.createElement("div");
    phoneEl.className = "m-phone";
    phoneEl.textContent = m.phone ? `โทร: ${m.phone}` : "";
    infoBox.append(nameEl, phoneEl);

    const badge = document.createElement("span");
    badge.className = `status-badge ${st.cls}`;
    badge.innerHTML = `<i class="fa-solid ${st.icon}"></i>`;
    top.append(infoBox, badge);
    card.appendChild(top);

    const grid = document.createElement("div");
    grid.className = "m-money-grid";
    grid.innerHTML = `
      <div><div class="m-label">ยอดเป้า</div><div class="m-val" title="${fullMoneyTitle(target)}">${fmtMoney(target)}</div></div>
      <div><div class="m-label">ส่งแล้ว</div><div class="m-val" title="${fullMoneyTitle(paidAmt)}">${fmtMoney(paidAmt)}</div></div>
      <div><div class="m-label">ค้างจ่าย</div><div class="m-val ${remain > 0 ? "text-red" : "text-green"}" title="${fullMoneyTitle(remain)}">${fmtMoney(remain)}</div></div>
    `;
    card.appendChild(grid);

    if (m.note) {
      const note = document.createElement("div");
      note.className = "m-note";
      note.textContent = "หมายเหตุ: " + m.note;
      card.appendChild(note);
    }

    if (editing) {
      const acts = document.createElement("div");
      acts.className = "m-admin-actions";

      const tog = document.createElement("button");
      tog.type = "button";
      tog.className = m.paid ? "btn btn-sm btn-red-soft" : "btn btn-sm btn-green-soft";
      tog.innerHTML = m.paid ? '<i class="fa-solid fa-xmark"></i> เปลี่ยนเป็นยังไม่ส่ง' : '<i class="fa-solid fa-check"></i> ติ๊กว่าส่งครบแล้ว';
      tog.onclick = () => quickToggle(m, tog);

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-sm btn-secondary";
      editBtn.innerHTML = '<i class="fa-solid fa-pen"></i> แก้ไข';
      editBtn.onclick = () => openEditMember(m);

      acts.append(tog, editBtn);
      card.appendChild(acts);
    }

    wrap.appendChild(card);
  });
}

// ======================================================
// Admin Actions
// ======================================================
async function quickToggle(member, btn) {
  btn.disabled = true;
  try {
    const newPaid = !member.paid;
    const target = Number(member.targetAmount ?? DEFAULT_TARGET);
    await setDoc(doc(db, "weeks", currentWeekId, "members", member.id), {
      paid: newPaid,
      paidAmount: newPaid ? target : 0
    }, { merge: true });
    showToast(`${member.name}: ${newPaid ? "ส่งครบแล้ว ✓" : "ยังไม่ส่ง ✕"}`);
  } catch (err) {
    showToast("อัปเดตไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
}

function openEditMember(m) {
  el("editMemberId").value = m.id;
  el("editMemberName").value = m.name || "";
  el("editMemberPhone").value = m.phone || "";
  el("editMemberTarget").value = Number(m.targetAmount ?? DEFAULT_TARGET);
  el("editMemberPaid").value = Number(m.paidAmount || 0);
  el("editMemberNote").value = m.note || "";
  openModal("editMemberModal");
}

el("fillFullBtn").addEventListener("click", () => { el("editMemberPaid").value = el("editMemberTarget").value; });
el("fillZeroBtn").addEventListener("click", () => { el("editMemberPaid").value = 0; });

el("editMemberForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = el("editMemberId").value;
  const name = el("editMemberName").value.trim();
  const phone = el("editMemberPhone").value.trim();
  const targetAmount = Math.max(0, Number(el("editMemberTarget").value || 0));
  const paidAmount = Math.max(0, Number(el("editMemberPaid").value || 0));
  const note = el("editMemberNote").value.trim();
  const paid = paidAmount >= targetAmount && targetAmount > 0;

  const btn = el("saveEditMemberBtn");
  btn.disabled = true;
  try {
    await setDoc(doc(db, "weeks", currentWeekId, "members", id), {
      name, phone, targetAmount, paidAmount, note, paid
    }, { merge: true });
    closeModal("editMemberModal");
    showToast(`บันทึก ${name} เรียบร้อย`);
  } catch (err) {
    showToast("บันทึกไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

el("deleteFromModalBtn").addEventListener("click", () => {
  const id = el("editMemberId").value;
  const name = el("editMemberName").value;
  openConfirmPopup({
    title: "ลบรายชื่อในสัปดาห์นี้",
    message: `ต้องการลบ "${name}" ออกจากสัปดาห์นี้ใช่ไหม?`,
    onConfirm: async () => {
      try {
        await deleteDoc(doc(db, "weeks", currentWeekId, "members", id));
        closeModal("editMemberModal");
        showToast(`ลบ ${name} แล้ว`);
      } catch (err) {
        showToast("ลบไม่สำเร็จ: " + err.message, true);
      }
    }
  });
});

el("editGoalBtn").addEventListener("click", () => {
  if (!currentWeekId) return showToast("กรุณาสร้างสัปดาห์ก่อน", true);
  el("goalPeopleInput").value = currentWeekMeta.goalPeople || 0;
  el("goalNoteInput").value = currentWeekMeta.goalNote || "";
  openModal("goalModal");
});

el("goalForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = el("saveGoalBtn");
  btn.disabled = true;
  try {
    await setDoc(doc(db, "weeks", currentWeekId), {
      goalPeople: Math.max(0, Number(el("goalPeopleInput").value || 0)),
      goalNote: el("goalNoteInput").value.trim()
    }, { merge: true });
    closeModal("goalModal");
    showToast("บันทึกเป้าหมายสัปดาห์นี้แล้ว");
  } catch (err) {
    showToast("บันทึกเป้าหมายไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

el("newWeekBtn").addEventListener("click", () => {
  if (!db) return showToast("ยังไม่ได้เชื่อมต่อ Firebase", true);
  const today = new Date().toISOString().slice(0, 10);
  el("newWeekName").value = `สัปดาห์-${today}`;
  el("newWeekGoalPeople").value = currentWeekMeta.goalPeople || 0;
  el("copyPrevMembers").checked = roster.length > 0 || members.length > 0;
  openModal("newWeekModal");
});

document.querySelectorAll(".preset-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    const base = new Date();
    if (chip.dataset.preset === "next") base.setDate(base.getDate() + 7);
    el("newWeekName").value = `สัปดาห์-${base.toISOString().slice(0, 10)}`;
  });
});

el("newWeekForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = el("newWeekName").value.trim();
  if (!raw) return;
  const cleanId = raw.replace(/[\/\\]/g, "-");
  const goalPeople = Math.max(0, Number(el("newWeekGoalPeople").value || 0));
  const shouldCopy = el("copyPrevMembers").checked;

  const btn = el("submitNewWeekBtn");
  btn.disabled = true;
  try {
    const ref = doc(db, "weeks", cleanId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { createdAt: Date.now(), goalPeople, goalNote: "" });
    }

    if (shouldCopy) {
      const batch = writeBatch(db);
      let count = 0;
      if (roster.length > 0) {
        roster.forEach((r, idx) => {
          const newRef = doc(db, "weeks", cleanId, "members", `${r.id}_${idx}`);
          batch.set(newRef, {
            name: r.name,
            phone: r.phone || "",
            targetAmount: Number(r.targetAmount ?? DEFAULT_TARGET),
            paidAmount: 0,
            paid: false,
            note: ""
          });
          count++;
        });
      } else if (currentWeekId && currentWeekId !== cleanId) {
        const prevSnap = await getDocs(collection(db, "weeks", currentWeekId, "members"));
        prevSnap.docs.forEach((d, idx) => {
          const prev = d.data();
          const newRef = doc(db, "weeks", cleanId, "members", `${d.id}_${idx}`);
          batch.set(newRef, {
            name: prev.name || "",
            phone: prev.phone || "",
            targetAmount: Number(prev.targetAmount ?? DEFAULT_TARGET),
            paidAmount: 0,
            paid: false,
            note: ""
          });
          count++;
        });
      }
      if (count > 0) await batch.commit();
    }

    closeModal("newWeekModal");
    await loadWeeks(cleanId);
    showToast(`เปิดรอบสัปดาห์ ${cleanId} แล้ว`);
  } catch (err) {
    showToast("สร้างสัปดาห์ไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

// Login / Logout
el("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!auth) return showToast("ยังไม่ได้ใส่ firebaseConfig ใน app.js", true);
  const btn = el("submitLoginBtn");
  btn.disabled = true;
  try {
    await signInWithEmailAndPassword(auth, el("adminEmail").value.trim(), el("adminPassword").value);
    adminMode = "edit";
    closeModal("loginModal");
    el("loginForm").reset();
    applyAdminUI();
    showToast("เข้าสู่ระบบ Admin สำเร็จ");
  } catch (err) {
    showToast("อีเมลหรือรหัสผ่านไม่ถูกต้อง", true);
  } finally {
    btn.disabled = false;
  }
});

el("logoutBtn").addEventListener("click", async () => {
  if (!auth) return;
  await signOut(auth);
  adminMode = "view";
  applyAdminUI();
  showToast("ออกจากระบบแล้ว");
});
