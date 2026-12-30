import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDocs, getDoc, setDoc, deleteDoc, onSnapshot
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
const fmtMoney = (n) => Number(n || 0).toLocaleString("en-US");

let toastTimer;
function showToast(msg, isError = false) {
  const toast = el("toast");
  toast.textContent = msg;
  toast.className = isError ? "toast error" : "toast";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3000);
}

// ======================================================
// Modal Helper (เปิด/ปิด ได้ทุก Modal)
// ======================================================
const openModal = (id) => el(id).classList.remove("hidden");
const closeModal = (id) => el(id).classList.add("hidden");

el("loginBtn").addEventListener("click", () => openModal("loginModal"));
document.querySelectorAll("[data-close-modal]").forEach((node) => {
  node.addEventListener("click", () => closeModal(node.dataset.closeModal));
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    ["loginModal", "editMemberModal", "goalModal"].forEach(closeModal);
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
let adminMode = "view"; // 'view' = ดู Dashboard สวยๆ, 'edit' = แก้ไขข้อมูล
let currentWeekId = "";
let currentWeekMeta = { goalPeople: 0, goalNote: "" };
let currentFilter = "all";
let members = [];
let unsubMembers = null;
let unsubWeekMeta = null;

// เช็กว่ากำลังอยู่ในโหมดแก้ไขหรือไม่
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

el("modeViewBtn").addEventListener("click", () => {
  adminMode = "view";
  applyAdminUI();
});
el("modeEditBtn").addEventListener("click", () => {
  adminMode = "edit";
  applyAdminUI();
});

// Filter & Search
document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderAll();
  });
});
el("searchInput").addEventListener("input", renderAll);

// คัดลอกรายชื่อคนยังไม่ส่ง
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
    const weekIds = snap.docs.map((d) => d.id).sort().reverse();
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

  // ฟังค่าเป้าหมายประจำสัปดาห์
  unsubWeekMeta = onSnapshot(doc(db, "weeks", weekId), (snap) => {
    const data = snap.exists() ? snap.data() : {};
    currentWeekMeta = {
      goalPeople: Number(data.goalPeople || 0),
      goalNote: data.goalNote || ""
    };
    renderAll();
  });

  // ฟังรายชื่อสมาชิก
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

  // เป้าจำนวนคน: ถ้า Admin ตั้งไว้ > 0 ใช้ค่านั้น, ถ้าไม่ตั้งใช้จำนวนสมาชิกทั้งหมด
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

    const tdP = document.createElement("td");
    tdP.textContent = fmtMoney(paidAmt);

    const tdR = document.createElement("td");
    tdR.textContent = fmtMoney(remain);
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
      <div><div class="m-label">ยอดเป้า</div><div class="m-val">${fmtMoney(target)}</div></div>
      <div><div class="m-label">ส่งแล้ว</div><div class="m-val">${fmtMoney(paidAmt)}</div></div>
      <div><div class="m-label">ค้างจ่าย</div><div class="m-val ${remain > 0 ? "text-red" : "text-green"}">${fmtMoney(remain)}</div></div>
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

// เปิด Modal แก้ไขรายบุคคล
function openEditMember(m) {
  el("editMemberId").value = m.id;
  el("editMemberName").value = m.name || "";
  el("editMemberTarget").value = Number(m.targetAmount ?? DEFAULT_TARGET);
  el("editMemberPaid").value = Number(m.paidAmount || 0);
  el("editMemberNote").value = m.note || "";
  openModal("editMemberModal");
}

el("fillFullBtn").addEventListener("click", () => {
  el("editMemberPaid").value = el("editMemberTarget").value;
});
el("fillZeroBtn").addEventListener("click", () => {
  el("editMemberPaid").value = 0;
});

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

// ตั้งเป้าหมายประจำสัปดาห์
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

// สร้างสัปดาห์ใหม่
el("newWeekBtn").addEventListener("click", async () => {
  if (!db) return showToast("ยังไม่ได้เชื่อมต่อ Firebase", true);
  const name = prompt("ตั้งชื่อรอบสัปดาห์ (เช่น สัปดาห์-1 หรือ 2026-W53):", `สัปดาห์-${new Date().toISOString().slice(0, 10)}`);
  if (!name) return;
  const cleanId = name.trim().replace(/[\/\\]/g, "-");
  try {
    const ref = doc(db, "weeks", cleanId);
    const snap = await getDoc(ref);
    if (!snap.exists()) await setDoc(ref, { createdAt: Date.now(), goalPeople: 0, goalNote: "" });
    await loadWeeks(cleanId);
    showToast(`เปิดรอบสัปดาห์ ${cleanId} แล้ว`);
  } catch (err) {
    showToast("สร้างสัปดาห์ไม่สำเร็จ: " + err.message, true);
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
    adminMode = "edit"; // Login ปุ๊บเข้าโหมดแก้ไขให้เลย กดสลับไปดู Dashboard ได้ทันที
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
