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

// DOM Helper
const el = (id) => document.getElementById(id);
const fmtMoney = (n) => Number(n || 0).toLocaleString("en-US");

let toastTimer;
function showToast(msg, isError = false) {
  const toast = el("toast");
  toast.textContent = msg;
  toast.className = isError ? "toast error" : "toast";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3200);
}

// ======================================================
// ผูก UI Events ก่อนเสมอ (กันปุ่มค้างแม้ Config พัง)
// ======================================================
const loginModal = el("loginModal");
const openModal = () => loginModal.classList.remove("hidden");
const closeModal = () => loginModal.classList.add("hidden");

el("loginBtn").addEventListener("click", openModal);
el("closeModalBtn").addEventListener("click", closeModal);
loginModal.addEventListener("click", (e) => {
  if (e.target.dataset.closeModal) closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});

el("togglePassBtn").addEventListener("click", () => {
  const input = el("adminPassword");
  const isPass = input.type === "password";
  input.type = isPass ? "text" : "password";
  el("togglePassBtn").innerHTML = isPass
    ? '<i class="fa-regular fa-eye-slash"></i>'
    : '<i class="fa-regular fa-eye"></i>';
});

// State
let auth = null;
let db = null;
let currentUser = null;
let currentWeekId = "";
let currentFilter = "all";
let members = [];
let unsubMembers = null;

// Segment Filter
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
// เชื่อมต่อ Firebase แบบปลอดภัย
// ======================================================
const hasConfig = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("วาง_");
if (!hasConfig) {
  el("configAlert").classList.remove("hidden");
  el("configAlertText").textContent = "ยังไม่ได้ใส่ firebaseConfig ในไฟล์ app.js — ปุ่มบันทึกและล็อกอินจะยังใช้งานไม่ได้";
} else {
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);

    onAuthStateChanged(auth, (user) => {
      currentUser = user;
      const isAdmin = !!user;
      el("loginBtn").classList.toggle("hidden", isAdmin);
      el("logoutBtn").classList.toggle("hidden", !isAdmin);
      el("adminBadge").classList.toggle("hidden", !isAdmin);
      el("adminAddPanel").classList.toggle("hidden", !isAdmin);
      el("newWeekBtn").classList.toggle("hidden", !isAdmin);
      el("actionColHead").classList.toggle("hidden", !isAdmin);
      renderAll();
    });

    loadWeeks();
  } catch (err) {
    el("configAlert").classList.remove("hidden");
    el("configAlertText").textContent = "เชื่อมต่อ Firebase ไม่สำเร็จ: " + err.message;
  }
}

// ======================================================
// ฟังก์ชันจัดการข้อมูล Firestore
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
    subscribeMembers(currentWeekId);
  } catch (err) {
    showToast("โหลดสัปดาห์ไม่สำเร็จ: " + err.message, true);
  }
}

function subscribeMembers(weekId) {
  if (unsubMembers) unsubMembers();
  if (!db || !weekId) return;

  const colRef = collection(db, "weeks", weekId, "members");
  unsubMembers = onSnapshot(colRef, (snap) => {
    members = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    members.sort((a, b) => (a.name || "").localeCompare(b.name || "", "th"));
    renderAll();
  }, (err) => {
    showToast("อ่านข้อมูลไม่สำเร็จ: " + err.message, true);
  });
}

el("weekSelect").addEventListener("change", (e) => {
  currentWeekId = e.target.value;
  subscribeMembers(currentWeekId);
});

// ======================================================
// Render: สรุปยอด + Table (คอม/ไอแพด) + Card (มือถือ)
// ======================================================
function renderAll() {
  const total = members.length;
  const paidCount = members.filter((m) => m.paid).length;
  const unpaidCount = total - paidCount;
  const collected = members.reduce((s, m) => s + Number(m.paidAmount || 0), 0);
  const target = members.reduce((s, m) => s + Number(m.targetAmount ?? DEFAULT_TARGET), 0);
  const remain = Math.max(0, target - collected);
  const pct = target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0;

  el("statTotal").textContent = total;
  el("statPaid").textContent = paidCount;
  el("statUnpaid").textContent = unpaidCount;
  el("statCollected").textContent = fmtMoney(collected);
  el("statTarget").textContent = fmtMoney(target);
  el("statRemain").textContent = fmtMoney(remain);
  el("statPercent").textContent = `${pct}%`;
  el("progressBar").style.width = `${pct}%`;

  const q = el("searchInput").value.trim().toLowerCase();
  const filtered = members.filter((m) => {
    const okName = (m.name || "").toLowerCase().includes(q);
    const okStatus = currentFilter === "all" || (currentFilter === "paid" ? m.paid : !m.paid);
    return okName && okStatus;
  });

  renderTable(filtered);
  renderMobileCards(filtered);
}

function renderTable(list) {
  const body = el("tableBody");
  const isAdmin = !!currentUser;
  body.innerHTML = "";

  if (list.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 7;
    td.className = "empty-state";
    td.textContent = currentWeekId ? "ไม่พบรายชื่อที่ตรงเงื่อนไข" : "ยังไม่มีข้อมูล กรุณาให้ Admin สร้างสัปดาห์ใหม่";
    tr.appendChild(td);
    body.appendChild(tr);
    return;
  }

  list.forEach((m) => {
    const target = Number(m.targetAmount ?? DEFAULT_TARGET);
    const paidAmt = Number(m.paidAmount || 0);
    const remain = Math.max(0, target - paidAmt);

    const tr = document.createElement("tr");

    // สถานะ
    const tdSt = document.createElement("td");
    tdSt.style.textAlign = "center";
    const badge = document.createElement("span");
    badge.className = m.paid ? "status-badge paid" : "status-badge unpaid";
    badge.innerHTML = m.paid ? '<i class="fa-solid fa-check"></i>' : '<i class="fa-solid fa-xmark"></i>';
    tdSt.appendChild(badge);
    tr.appendChild(tdSt);

    // ชื่อ
    const tdName = document.createElement("td");
    tdName.style.fontWeight = "600";
    tdName.textContent = m.name || "-";
    tr.appendChild(tdName);

    // ยอดเป้า
    const tdT = document.createElement("td");
    if (isAdmin) {
      const inp = document.createElement("input");
      inp.type = "number"; inp.className = "inline-input"; inp.value = target; inp.id = `t-target-${m.id}`;
      tdT.appendChild(inp);
    } else tdT.textContent = fmtMoney(target);
    tr.appendChild(tdT);

    // ส่งแล้ว
    const tdP = document.createElement("td");
    if (isAdmin) {
      const inp = document.createElement("input");
      inp.type = "number"; inp.className = "inline-input"; inp.value = paidAmt; inp.id = `t-paid-${m.id}`;
      tdP.appendChild(inp);
    } else tdP.textContent = fmtMoney(paidAmt);
    tr.appendChild(tdP);

    // ค้างจ่าย
    const tdR = document.createElement("td");
    tdR.textContent = fmtMoney(remain);
    tdR.className = remain > 0 ? "text-red" : "text-green";
    tdR.style.fontWeight = "600";
    tr.appendChild(tdR);

    // หมายเหตุ
    const tdN = document.createElement("td");
    if (isAdmin) {
      const inp = document.createElement("input");
      inp.type = "text"; inp.className = "inline-note"; inp.value = m.note || ""; inp.id = `t-note-${m.id}`;
      tdN.appendChild(inp);
    } else tdN.textContent = m.note || "-";
    tr.appendChild(tdN);

    // ปุ่ม Admin
    if (isAdmin) {
      const tdA = document.createElement("td");
      const wrap = document.createElement("div");
      wrap.className = "action-group";

      const tog = document.createElement("button");
      tog.type = "button";
      tog.className = m.paid ? "btn btn-sm btn-red-soft" : "btn btn-sm btn-green-soft";
      tog.textContent = m.paid ? "✕ ยังไม่ส่ง" : "✓ ส่งแล้ว";
      tog.onclick = () => toggleStatus(m, tog);

      const sav = document.createElement("button");
      sav.type = "button";
      sav.className = "btn btn-sm btn-primary";
      sav.textContent = "บันทึก";
      sav.onclick = () => saveMember(m, `t-target-${m.id}`, `t-paid-${m.id}`, `t-note-${m.id}`, sav);

      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn btn-sm btn-secondary";
      del.innerHTML = '<i class="fa-solid fa-trash"></i>';
      del.onclick = () => deleteMember(m);

      wrap.append(tog, sav, del);
      tdA.appendChild(wrap);
      tr.appendChild(tdA);
    }

    body.appendChild(tr);
  });
}

function renderMobileCards(list) {
  const wrap = el("mobileList");
  const isAdmin = !!currentUser;
  wrap.innerHTML = "";

  if (list.length === 0) {
    const div = document.createElement("div");
    div.className = "card empty-state";
    div.textContent = currentWeekId ? "ไม่พบรายชื่อที่ตรงเงื่อนไข" : "ยังไม่มีข้อมูล กรุณาให้ Admin สร้างสัปดาห์ใหม่";
    wrap.appendChild(div);
    return;
  }

  list.forEach((m) => {
    const target = Number(m.targetAmount ?? DEFAULT_TARGET);
    const paidAmt = Number(m.paidAmount || 0);
    const remain = Math.max(0, target - paidAmt);

    const card = document.createElement("div");
    card.className = `m-card ${m.paid ? "paid" : "unpaid"}`;

    const top = document.createElement("div");
    top.className = "m-top";
    const nameEl = document.createElement("div");
    nameEl.className = "m-name";
    nameEl.textContent = m.name || "-";
    const badge = document.createElement("span");
    badge.className = m.paid ? "status-badge paid" : "status-badge unpaid";
    badge.innerHTML = m.paid ? '<i class="fa-solid fa-check"></i>' : '<i class="fa-solid fa-xmark"></i>';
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

    if (m.note && !isAdmin) {
      const note = document.createElement("div");
      note.className = "m-note";
      note.textContent = "หมายเหตุ: " + m.note;
      card.appendChild(note);
    }

    if (isAdmin) {
      const fields = document.createElement("div");
      fields.className = "m-admin-fields";
      const iT = document.createElement("input");
      iT.type = "number"; iT.value = target; iT.id = `m-target-${m.id}`; iT.placeholder = "ยอดเป้า";
      const iP = document.createElement("input");
      iP.type = "number"; iP.value = paidAmt; iP.id = `m-paid-${m.id}`; iP.placeholder = "ยอดส่งแล้ว";
      fields.append(iT, iP);

      const iN = document.createElement("input");
      iN.type = "text"; iN.value = m.note || ""; iN.id = `m-note-${m.id}`; iN.placeholder = "หมายเหตุ...";

      const acts = document.createElement("div");
      acts.className = "m-admin-actions";

      const tog = document.createElement("button");
      tog.type = "button";
      tog.className = m.paid ? "btn btn-sm btn-red-soft" : "btn btn-sm btn-green-soft";
      tog.textContent = m.paid ? "✕ ยังไม่ส่ง" : "✓ ส่งแล้ว";
      tog.onclick = () => toggleStatus(m, tog);

      const sav = document.createElement("button");
      sav.type = "button";
      sav.className = "btn btn-sm btn-primary";
      sav.textContent = "บันทึก";
      sav.onclick = () => saveMember(m, `m-target-${m.id}`, `m-paid-${m.id}`, `m-note-${m.id}`, sav);

      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn btn-sm btn-secondary";
      del.innerHTML = '<i class="fa-solid fa-trash"></i>';
      del.onclick = () => deleteMember(m);

      acts.append(tog, sav, del);
      card.append(fields, iN, acts);
    }

    wrap.appendChild(card);
  });
}

// ======================================================
// Actions (Admin)
// ======================================================
async function toggleStatus(member, btn) {
  btn.disabled = true;
  try {
    const newPaid = !member.paid;
    const target = Number(member.targetAmount ?? DEFAULT_TARGET);
    await setDoc(doc(db, "weeks", currentWeekId, "members", member.id), {
      paid: newPaid,
      paidAmount: newPaid ? target : 0
    }, { merge: true });
    showToast(`อัปเดต ${member.name} เรียบร้อย`);
  } catch (err) {
    showToast("อัปเดตไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
}

async function saveMember(member, targetId, paidId, noteId, btn) {
  btn.disabled = true;
  try {
    const targetAmount = Math.max(0, Number(el(targetId).value || 0));
    const paidAmount = Math.max(0, Number(el(paidId).value || 0));
    const note = el(noteId).value.trim();
    const paid = paidAmount >= targetAmount && targetAmount > 0;
    await setDoc(doc(db, "weeks", currentWeekId, "members", member.id), {
      targetAmount, paidAmount, note, paid
    }, { merge: true });
    showToast(`บันทึกข้อมูล ${member.name} แล้ว`);
  } catch (err) {
    showToast("บันทึกไม่สำเร็จ: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
}

async function deleteMember(member) {
  if (!confirm(`ลบรายชื่อ "${member.name}" ออกจากสัปดาห์นี้ใช่ไหม?`)) return;
  try {
    await deleteDoc(doc(db, "weeks", currentWeekId, "members", member.id));
    showToast(`ลบ ${member.name} แล้ว`);
  } catch (err) {
    showToast("ลบไม่สำเร็จ: " + err.message, true);
  }
}

el("newWeekBtn").addEventListener("click", async () => {
  if (!db) return showToast("ยังไม่ได้เชื่อมต่อ Firebase", true);
  const name = prompt("ตั้งชื่อรอบสัปดาห์ (เช่น สัปดาห์-1 หรือ 2026-W53):", `สัปดาห์-${new Date().toISOString().slice(0, 10)}`);
  if (!name) return;
  const cleanId = name.trim().replace(/[\/\\]/g, "-");
  try {
    const ref = doc(db, "weeks", cleanId);
    const snap = await getDoc(ref);
    if (!snap.exists()) await setDoc(ref, { createdAt: Date.now() });
    await loadWeeks(cleanId);
    showToast(`เปิดรอบสัปดาห์ ${cleanId} แล้ว`);
  } catch (err) {
    showToast("สร้างสัปดาห์ไม่สำเร็จ: " + err.message, true);
  }
});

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
    closeModal();
    el("loginForm").reset();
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
  showToast("ออกจากระบบแล้ว");
});
