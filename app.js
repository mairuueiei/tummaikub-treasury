import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDocs, getDoc, setDoc, deleteDoc, onSnapshot, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ======================================================
// ใส่ค่า firebaseConfig ของคุณตรงนี้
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

// ฟอร์แมตตัวเลข: < 1,000,000 ใช้ลูกน้ำ, >= 1,000,000 แปลงเป็น m (เช่น 1m, 1.5m, 1,000m)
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
// Particle Background Animation
// ======================================================
(function initParticles() {
  const canvas = el("particleCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) return;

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

      const alpha = 0.45 + 0.55 * Math.sin(d.phase);
      ctx.globalAlpha = alpha;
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
// Modal Helpers
// ======================================================
const openModal = (id) => el(id).classList.remove("hidden");
const closeModal = (id) => el(id).classList.add("hidden");

el("loginBtn").addEventListener("click", () => openModal("loginModal"));
document.querySelectorAll("[data-close-modal]").forEach((node) => {
  node.addEventListener("click", () => closeModal(node.dataset.closeModal));
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    ["loginModal", "editMemberModal", "goalModal", "newWeekModal"].forEach(closeModal);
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
let unsubMembers = null;
let unsubWeekMeta = null;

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
    return `${i + 1}. ${m.name} (ค้าง ${fmtMoney(remain)})`;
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

    loadWeeks();
  } catch (err) {
    el("configAlert").classList.remove("hidden");
    el("configAlertText").textContent = "เชื่อมต่อ Firebase ไม่สำเร็จ: " + err.message;
  }
}

// ======================================================
// Firestore Data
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
    const okName = (m.name || "").toLowerCase().includes(q);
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
    td.colSpan = 7;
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

    const tdSt = document.createElement("td");
    tdSt.style.textAlign = "center";
    tdSt.innerHTML = `<span class="status-badge ${st.cls}"><i class="fa-solid ${st.icon}"></i></span>`;

    const tdName = document.createElement("td");
    tdName.style.fontWeight = "600";
    tdName.textContent = m.name || "-";

    const tdT = document.createElement("td");
    tdT.textContent = fmtMoney(target);
    tdT.title = fullMoneyTitle(target);

    const tdP = document.createElement("td");
    tdP.textContent = fmtMoney(paidAmt);
    tdP.title = fullMoneyTitle(paidAmt);

    const tdR = document.createElement("td");
    tdR.textContent = fmtMoney(remain);
    tdR.title = fullMoneyTitle(remain);
    tdR.className = remain > 0 ? "text-red" : "text-green";
    tdR.style.fontWeight = "600";

    const tdN = document.createElement("td");
    tdN.textContent = m.note || "-";
    tdN.style.color = m.note ? "var(--text)" : "var(--muted)";

    tr.append(tdSt, tdName, tdT, tdP, tdR, tdN);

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
      editBtn.title = "แก้ไขยอด/หมายเหตุ";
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
    const nameEl = document.createElement("div");
    nameEl.className = "m-name";
    nameEl.textContent = m.name || "-";
    const badge = document.createElement("span");
    badge.className = `status-badge ${st.cls}`;
    badge.innerHTML = `<i class="fa-solid ${st.icon}"></i>`;
    top.append(nameEl, badge);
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
  const targetAmount = Math.max(0, Number(el("editMemberTarget").value || 0));
  const paidAmount = Math.max(0, Number(el("editMemberPaid").value || 0));
  const note = el("editMemberNote").value.trim();
  const paid = paidAmount >= targetAmount && targetAmount > 0;

  const btn = el("saveEditMemberBtn");
  btn.disabled = true;
  try {
    await setDoc(doc(db, "weeks", currentWeekId, "members", id), {
      name, targetAmount, paidAmount, note, paid
    }, { merge: true });
    closeModal("editMemberModal");
    showToast(`บันทึก ${name} เรียบร้อย`);
  } catch (err) {
    showToast("บันทึกไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

el("deleteFromModalBtn").addEventListener("click", async () => {
  const id = el("editMemberId").value;
  const name = el("editMemberName").value;
  if (!confirm(`ลบรายชื่อ "${name}" ออกจากสัปดาห์นี้ใช่ไหม?`)) return;
  try {
    await deleteDoc(doc(db, "weeks", currentWeekId, "members", id));
    closeModal("editMemberModal");
    showToast(`ลบ ${name} แล้ว`);
  } catch (err) {
    showToast("ลบไม่สำเร็จ: " + err.message, true);
  }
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

// Pop-up สร้างสัปดาห์ใหม่
el("newWeekBtn").addEventListener("click", () => {
  if (!db) return showToast("ยังไม่ได้เชื่อมต่อ Firebase", true);
  const today = new Date().toISOString().slice(0, 10);
  el("newWeekName").value = `สัปดาห์-${today}`;
  el("newWeekGoalPeople").value = currentWeekMeta.goalPeople || 0;
  el("copyPrevMembers").checked = members.length > 0;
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

    if (shouldCopy && currentWeekId && currentWeekId !== cleanId) {
      const prevSnap = await getDocs(collection(db, "weeks", currentWeekId, "members"));
      if (!prevSnap.empty) {
        const batch = writeBatch(db);
        prevSnap.docs.forEach((d, idx) => {
          const prev = d.data();
          const newDocRef = doc(db, "weeks", cleanId, "members", `${d.id}_${idx}`);
          batch.set(newDocRef, {
            name: prev.name || "",
            targetAmount: Number(prev.targetAmount ?? DEFAULT_TARGET),
            paidAmount: 0,
            paid: false,
            note: ""
          });
        });
        await batch.commit();
      }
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

// เพิ่มสมาชิก
el("addMemberForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentWeekId) return showToast("กรุณาสร้างสัปดาห์ใหม่ก่อน", true);
  const btn = el("addMemberBtn");
  btn.disabled = true;
  try {
    const name = el("newName").value.trim();
    const targetAmount = Math.max(0, Number(el("newTarget").value || DEFAULT_TARGET));
    const note = el("newNote").value.trim();
    await setDoc(doc(db, "weeks", currentWeekId, "members", "m_" + Date.now()), {
      name, targetAmount, paidAmount: 0, paid: false, note
    });
    el("addMemberForm").reset();
    el("newTarget").value = DEFAULT_TARGET;
    showToast(`เพิ่ม ${name} เรียบร้อย`);
  } catch (err) {
    showToast("เพิ่มไม่สำเร็จ: " + err.message, true);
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
