const STORAGE_KEYS = {
  cfg: "ukdl_cfg_v1",
  parts: "ukdl_parts_v1",
  history: "ukdl_history_v1",
  reqs: "ukdl_reqs_v1",
  queue: "ukdl_queue_v1",
  ver: "ukdl_ver_v1"
};

const SEED_PARTS = [
  { id: "UKDL-01", dept: "MNT", machine: "DOUBLE NEEDLE LOCK STITCH", brand: "JUKI", model: "LH-3528", name: "ASSY RATCH HOOK", partNo: "400-36682", size: "", uom: "PCS", mainStock: 3, subStock: 0, minStock: 5, remarks: "" },
  { id: "UKDL-02", dept: "MNT", machine: "BUTTON HOLE MACHINE", brand: "JUKI", model: "LBH 1790", name: "ASSY UTT THREAD PULLING ARY", partNo: "400-04240", size: "", uom: "PCS", mainStock: 0, subStock: 0, minStock: 5, remarks: "" },
  { id: "UKDL-04", dept: "MNT", machine: "BARTACK", brand: "JUKI", model: "LK 1900", name: "BAR TACK FIXED KNIFE", partNo: "B2424-280", size: "", uom: "PCS", mainStock: 10, subStock: 0, minStock: 5, remarks: "" },
  { id: "UKDL-97", dept: "MNT", machine: "OVERLOCK", brand: "PEGASUS", model: "M-700", name: "LOWER LOOPER", partNo: "P#204072", size: "", uom: "PCS", mainStock: 19, subStock: 2, minStock: 5, remarks: "" }
];

const SEED_REQS = [
  { date: "2026-12-08", reqNo: "UKG-1900", partId: "UKDL-02", partName: "ASSY UTT THREAD PULLING ARY", reqQty: 4, recQty: 0, pending: 4, status: "ACTIVE REQUISITION" }
];

const SEED_HISTORY = [
  { date: "2026-12-22", txId: "TRF-000031", type: "TRANSFER", partId: "UKDL-97", partName: "LOWER LOOPER", machine: "OVERLOCK", qty: 2, fromLoc: "Main Store", toLoc: "Substore", ref: "2017", status: "POSTED" }
];

let cfg = loadJson(STORAGE_KEYS.cfg, { apiUrl: "", user: "STORE_USER", pollSec: 30 });
let parts = loadJson(STORAGE_KEYS.parts, SEED_PARTS);
let reqs = loadJson(STORAGE_KEYS.reqs, SEED_REQS);
let history = loadJson(STORAGE_KEYS.history, SEED_HISTORY);
let queue = loadJson(STORAGE_KEYS.queue, []);
let serverVer = Number(localStorage.getItem(STORAGE_KEYS.ver) || "0");
let slipItems = [];
let pollTimer = null;

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function saveAll() {
  localStorage.setItem(STORAGE_KEYS.cfg, JSON.stringify(cfg));
  localStorage.setItem(STORAGE_KEYS.parts, JSON.stringify(parts));
  localStorage.setItem(STORAGE_KEYS.reqs, JSON.stringify(reqs));
  localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
  localStorage.setItem(STORAGE_KEYS.queue, JSON.stringify(queue));
  localStorage.setItem(STORAGE_KEYS.ver, String(serverVer));
  updateQueueLabel();
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (el.style.display = "none"), 2800);
}

function setSyncBadge(state) {
  const el = document.getElementById("syncBadge");
  el.textContent = state;
  el.className = "badge " + (state === "SYNCED" ? "badge-ok" : state === "OFFLINE" || state === "SYNC FAILED" ? "badge-out" : "badge-info");
}

function updateQueueLabel() {
  document.getElementById("queueInfo").textContent = `Pending Queue: ${queue.length}`;
}

function normKey(s) {
  return String(s || "").toUpperCase().replace(/^P#/, "").replace(/[^A-Z0-9]/g, "");
}

function badgeForStock(qty) {
  if (qty <= 0) return '<span class="badge badge-out">OUT OF STOCK</span>';
  if (qty <= 5) return '<span class="badge badge-low">LOW STOCK</span>';
  return '<span class="badge badge-ok">IN STOCK</span>';
}

function switchPage(pageId) {
  document.querySelectorAll(".nav li").forEach(li => li.classList.toggle("active", li.dataset.page === pageId));
  document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === pageId));
  const activeLi = document.querySelector(`.nav li[data-page="${pageId}"]`);
  document.getElementById("pageTitle").textContent = activeLi ? activeLi.textContent.replace(/^[^\s]+\s/, "") : pageId;
  renderAll();
}

function populateSelects() {
  const machines = [...new Set(parts.map(p => p.machine).filter(Boolean))].sort();
  const fMachine = document.getElementById("fMachine");
  const curM = fMachine.value;
  fMachine.innerHTML = '<option value="">All Machines</option>' + machines.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join("");
  fMachine.value = curM;

  const opts = parts.map(p => `<option value="${esc(p.id)}">${esc(p.id)} — ${esc(p.name)} (M:${p.mainStock} | S:${p.subStock})</option>`).join("");
  document.getElementById("txPart").innerHTML = opts;
  document.getElementById("reqPart").innerHTML = opts;
}

function renderDashboard() {
  const totalMain = parts.reduce((s, p) => s + Number(p.mainStock || 0), 0);
  const totalSub = parts.reduce((s, p) => s + Number(p.subStock || 0), 0);
  document.getElementById("kpiParts").textContent = parts.length;
  document.getElementById("kpiMain").textContent = totalMain.toLocaleString();
  document.getElementById("kpiSub").textContent = totalSub.toLocaleString();
  document.getElementById("kpiLow").textContent = parts.filter(p => p.mainStock > 0 && p.mainStock <= (p.minStock || 5)).length;
  document.getElementById("kpiOut").textContent = parts.filter(p => Number(p.mainStock || 0) <= 0).length;
  document.getElementById("kpiReq").textContent = reqs.filter(r => String(r.status || "").includes("ACTIVE")).length;

  const tbody = document.querySelector("#alertTable tbody");
  const alerts = parts.filter(p => Number(p.mainStock || 0) <= (p.minStock || 5));
  tbody.innerHTML = alerts.length ? alerts.map(p => `
    <tr>
      <td><b>${esc(p.id)}</b></td><td>${esc(p.machine)}</td><td>${esc(p.name)}</td><td>${esc(p.partNo)}</td>
      <td><b>${p.mainStock}</b></td><td>${p.subStock}</td><td>${badgeForStock(p.mainStock)}</td>
    </tr>
  `).join("") : '<tr><td colspan="7">No low/out of stock items.</td></tr>';
}

function renderMaster() {
  const q = document.getElementById("qMaster").value.trim().toLowerCase();
  const qNorm = normKey(q);
  const m = document.getElementById("fMachine").value;
  const st = document.getElementById("fStatus").value;

  const rows = parts.filter(p => {
    const hay = `${p.id} ${p.name} ${p.partNo} ${p.machine} ${p.brand} ${p.model}`.toLowerCase();
    const okQ = !q || hay.includes(q) || (qNorm && normKey(p.partNo).includes(qNorm));
    const okM = !m || p.machine === m;
    const qty = Number(p.mainStock || 0);
    const okS = !st || (st === "OUT" && qty <= 0) || (st === "LOW" && qty > 0 && qty <= 5) || (st === "OK" && qty > 5);
    return okQ && okM && okS;
  });

  document.querySelector("#masterTable tbody").innerHTML = rows.map(p => `
    <tr>
      <td><b>${esc(p.id)}</b></td><td>${esc(p.dept)}</td><td>${esc(p.machine)}</td><td>${esc(p.brand)}</td><td>${esc(p.model)}</td>
      <td>${esc(p.name)}</td><td>${esc(p.partNo)}</td><td>${esc(p.size)}</td><td>${esc(p.uom || "PCS")}</td>
      <td><b>${p.mainStock}</b></td><td>${p.subStock}</td><td>${badgeForStock(p.mainStock)}</td>
      <td><button class="btn btn-outline btn-sm" onclick="editPart('${esc(p.id)}')">Edit</button></td>
    </tr>
  `).join("");
}

function editPart(id) {
  const p = parts.find(x => x.id === id);
  if (!p) return;
  document.getElementById("entryTitle").textContent = `Edit Part — ${p.id}`;
  document.getElementById("pId").value = p.id;
  document.getElementById("pDept").value = p.dept || "MNT";
  document.getElementById("pMachine").value = p.machine || "";
  document.getElementById("pBrand").value = p.brand || "";
  document.getElementById("pModel").value = p.model || "";
  document.getElementById("pName").value = p.name || "";
  document.getElementById("pPartNo").value = p.partNo || "";
  document.getElementById("pSize").value = p.size || "";
  document.getElementById("pUom").value = p.uom || "PCS";
  document.getElementById("pOpening").value = p.mainStock || 0;
  document.getElementById("pMin").value = p.minStock || 5;
  document.getElementById("pRemarks").value = p.remarks || "";
  switchPage("entry");
}

function renderSlip() {
  const reqNo = document.getElementById("reqNo").value.trim() || "DRAFT";
  document.getElementById("slipMeta").textContent = `Ref: ${reqNo} | Date: ${todayStr()}`;
  document.querySelector("#slipTable tbody").innerHTML = slipItems.map((it, i) => `
    <tr>
      <td>${i + 1}</td><td>${esc(it.partId)}</td><td>${esc(it.name)}</td><td>${esc(it.partNo)}</td>
      <td>${esc(it.size)}</td><td>${esc(it.uom)}</td><td><b>${it.qty}</b></td>
      <td class="no-print"><button class="btn btn-danger btn-sm" onclick="removeSlip(${i})">✕</button></td>
    </tr>
  `).join("") || '<tr><td colspan="8">No items added to slip yet.</td></tr>';
}

function removeSlip(i) {
  slipItems.splice(i, 1);
  renderSlip();
}

function renderReqs() {
  document.querySelector("#reqRegisterTable tbody").innerHTML = reqs.map(r => `
    <tr>
      <td>${esc(r.date)}</td><td><b>${esc(r.reqNo)}</b></td><td>${esc(r.partId)}</td><td>${esc(r.partName)}</td>
      <td>${r.reqQty}</td><td>${r.recQty}</td><td><b>${r.pending}</b></td>
      <td><span class="badge ${String(r.status).includes("ACTIVE") ? "badge-low" : "badge-ok"}">${esc(r.status)}</span></td>
    </tr>
  `).join("");
}

function renderHistory() {
  const q = document.getElementById("qHist").value.trim().toLowerCase();
  const t = document.getElementById("fTxType").value;
  const rows = history.filter(h => {
    const okT = !t || h.type === t;
    const okQ = !q || `${h.txId} ${h.partId} ${h.partName} ${h.type} ${h.ref}`.toLowerCase().includes(q);
    return okT && okQ;
  });
  document.querySelector("#histTable tbody").innerHTML = rows.map(h => `
    <tr>
      <td>${esc(h.date)}</td><td><b>${esc(h.txId)}</b></td><td><span class="badge badge-info">${esc(h.type)}</span></td>
      <td>${esc(h.partId)}</td><td>${esc(h.partName)}</td><td>${esc(h.machine)}</td>
      <td><b>${h.qty}</b></td><td>${esc(h.fromLoc)}</td><td>${esc(h.toLoc)}</td><td>${esc(h.ref)}</td><td>${esc(h.status)}</td>
    </tr>
  `).join("");
}

function renderAll() {
  populateSelects();
  renderDashboard();
  renderMaster();
  renderSlip();
  renderReqs();
  renderHistory();
  updateQueueLabel();
}

async function sendToSheet(payload) {
  const item = { ...payload, idempotencyKey: payload.idempotencyKey || `IDEMP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, user: cfg.user };
  if (!cfg.apiUrl || !navigator.onLine) {
    queue.push(item);
    saveAll();
    setSyncBadge(navigator.onLine ? "LOCAL DRAFT" : "OFFLINE");
    toast("Saved to offline queue.");
    return;
  }
  setSyncBadge("SAVING");
  try {
    const res = await fetch(cfg.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(item)
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Sync failed");
    serverVer = Number(out.version || serverVer);
    saveAll();
    setSyncBadge("SYNCED");
    document.getElementById("lastSyncText").textContent = `Last synced: ${new Date().toLocaleTimeString()}`;
  } catch {
    queue.push(item);
    saveAll();
    setSyncBadge("SYNC FAILED");
    toast("Server unreachable; queued for retry.");
  }
}

async function flushQueue() {
  if (!cfg.apiUrl || !navigator.onLine || !queue.length) return;
  const keep = [];
  for (const item of queue) {
    try {
      const res = await fetch(cfg.apiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(item)
      });
      const out = await res.json();
      if (!out.ok) keep.push(item);
    } catch {
      keep.push(item);
    }
  }
  queue = keep;
  saveAll();
}

async function pullFromSheet() {
  if (!cfg.apiUrl) { setSyncBadge("LOCAL DRAFT"); return; }
  if (!navigator.onLine) { setSyncBadge("OFFLINE"); return; }
  setSyncBadge("SYNCING");
  try {
    const res = await fetch(`${cfg.apiUrl}?action=poll&since=${serverVer}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Poll error");
    if (!data.unchanged) {
      serverVer = Number(data.version || serverVer);
      if (Array.isArray(data.requisitions) && data.requisitions.length) {
        reqs = data.requisitions.map(r => ({
          date: String(r["Date in  Req "] || r.date || "").slice(0, 10),
          reqNo: r["Requisition No"] || r.reqNo || "PENDING",
          partId: r["Unique Part ID"] || r.partId || "",
          partName: r["Parts Name (lookup)"] || r.partName || "",
          reqQty: Number(r["Requisition Qty"] || r.reqQty || 0),
          recQty: Number(r["Received to Store Qty (automatic)"] || r.recQty || 0),
          pending: Number(r["Pending Req Qty (automatic)"] || r.pending || 0),
          status: r["Status"] || r.status || "ACTIVE REQUISITION"
        }));
      }
      if (Array.isArray(data.history) && data.history.length) {
        history = data.history.map(h => ({
          date: String(h["Date"] || h.date || "").slice(0, 10),
          txId: h["Transaction ID / Req No"] || h.txId || "",
          type: h["Transaction Type"] || h.type || "",
          partId: h["Unique Part ID"] || h.partId || "",
          partName: h["Parts Name"] || h.partName || "",
          machine: h["Machine Name"] || h.machine || "",
          qty: Number(h["Qty"] || h.qty || 0),
          fromLoc: h["From Location"] || h.fromLoc || "",
          toLoc: h["To Location / Issued To"] || h.toLoc || "",
          ref: h["Status"] || h.ref || "",
          status: h["Receiving Status"] || h.status || "POSTED"
        }));
      }
      saveAll();
      renderAll();
    }
    await flushQueue();
    setSyncBadge("SYNCED");
    document.getElementById("lastSyncText").textContent = `Last synced: ${new Date().toLocaleTimeString()}`;
  } catch {
    setSyncBadge("SYNC FAILED");
  }
}

function setupPolling() {
  clearInterval(pollTimer);
  const ms = Math.max(15, Number(cfg.pollSec || 30)) * 1000;
  pollTimer = setInterval(pullFromSheet, ms);
}

function todayStr() { return new Date().toISOString().slice(0, 10); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m])); }

// Events
document.querySelectorAll(".nav li").forEach(li => li.addEventListener("click", () => switchPage(li.dataset.page)));
document.getElementById("btnQuickTx").addEventListener("click", () => switchPage("transfer"));
document.getElementById("btnSyncNow").addEventListener("click", pullFromSheet);
document.getElementById("btnPrintSlip").addEventListener("click", () => window.print());

["qMaster", "fMachine", "fStatus"].forEach(id => document.getElementById(id).addEventListener("input", renderMaster));
["qHist", "fTxType"].forEach(id => document.getElementById(id).addEventListener("input", renderHistory));

document.getElementById("partForm").addEventListener("submit", e => {
  e.preventDefault();
  const id = document.getElementById("pId").value.trim();
  const partNo = document.getElementById("pPartNo").value.trim();
  const size = document.getElementById("pSize").value.trim();
  const existingIdx = parts.findIndex(p => p.id === id);

  if (existingIdx === -1 && partNo && parts.some(p => normKey(p.partNo) === normKey(partNo) && String(p.size || "").trim().toUpperCase() === size.toUpperCase())) {
    toast("Warning: Possible duplicate (Part No + Size).");
  }

  const record = {
    id,
    dept: document.getElementById("pDept").value.trim() || "MNT",
    machine: document.getElementById("pMachine").value.trim(),
    brand: document.getElementById("pBrand").value.trim(),
    model: document.getElementById("pModel").value.trim(),
    name: document.getElementById("pName").value.trim(),
    partNo,
    size,
    uom: document.getElementById("pUom").value.trim() || "PCS",
    mainStock: existingIdx >= 0 ? parts[existingIdx].mainStock : Number(document.getElementById("pOpening").value || 0),
    subStock: existingIdx >= 0 ? parts[existingIdx].subStock : 0,
    minStock: Number(document.getElementById("pMin").value || 5),
    remarks: document.getElementById("pRemarks").value.trim()
  };

  if (existingIdx >= 0) parts[existingIdx] = record;
  else parts.unshift(record);
  saveAll();
  renderAll();
  toast("Part saved locally.");
});

document.getElementById("btnResetPartForm").addEventListener("click", () => {
  document.getElementById("partForm").reset();
  document.getElementById("entryTitle").textContent = "Add New Part";
});

document.getElementById("txForm").addEventListener("submit", async e => {
  e.preventDefault();
  const type = document.getElementById("txType").value;
  const partId = document.getElementById("txPart").value;
  const qty = Number(document.getElementById("txQty").value || 0);
  const ref = document.getElementById("txRef").value.trim();
  const part = parts.find(p => p.id === partId);
  if (!part || qty <= 0) return;

  let fromLoc = "", toLoc = "", prefix = "TX";
  if (type === "TRANSFER") {
    if (part.mainStock < qty) return toast("Insufficient Main Store stock.");
    part.mainStock -= qty; part.subStock += qty; fromLoc = "Main Store"; toLoc = "Substore"; prefix = "TRF";
  } else if (type === "SUBSTORE ISSUE") {
    if (part.subStock < qty) return toast("Insufficient Substore stock.");
    part.subStock -= qty; fromLoc = "Substore"; toLoc = ref; prefix = "SSI";
  } else {
    part.mainStock += qty; fromLoc = "DIRECT PHYSICAL ADD"; toLoc = "Main Store"; prefix = "DSR";
  }

  const txId = `${prefix}-${String(history.length + 1).padStart(6, "0")}`;
  history.unshift({ date: todayStr(), txId, type, partId: part.id, partName: part.name, machine: part.machine, qty, fromLoc, toLoc, ref, status: "POSTED" });
  saveAll();
  renderAll();
  await sendToSheet({ type, partId: part.id, qty, ref, date: todayStr() });
  e.target.reset();
  toast(`Posted ${txId}`);
});

document.getElementById("btnAddSlipItem").addEventListener("click", () => {
  const partId = document.getElementById("reqPart").value;
  const qty = Number(document.getElementById("reqQty").value || 0);
  const part = parts.find(p => p.id === partId);
  if (!part || qty <= 0) return;
  const found = slipItems.find(x => x.partId === partId);
  if (found) found.qty += qty;
  else slipItems.push({ partId: part.id, name: part.name, partNo: part.partNo, size: part.size, uom: part.uom || "PCS", qty });
  renderSlip();
});

document.getElementById("btnSaveReq").addEventListener("click", () => {
  if (!slipItems.length) return toast("Add at least one item.");
  const reqNo = document.getElementById("reqNo").value.trim() || `REQ-${Date.now().toString().slice(-5)}`;
  slipItems.forEach(it => reqs.unshift({ date: todayStr(), reqNo, partId: it.partId, partName: it.name, reqQty: it.qty, recQty: 0, pending: it.qty, status: "ACTIVE REQUISITION" }));
  slipItems = [];
  saveAll();
  renderAll();
  toast(`Requisition ${reqNo} saved.`);
});

document.getElementById("btnExportCsv").addEventListener("click", () => {
  const hdr = ["ID","Dept","Machine","Brand","Model","Name","PartNo","Size","UOM","MainStock","SubStock"];
  const csv = [hdr.join(","), ...parts.map(p => [p.id,p.dept,p.machine,p.brand,p.model,p.name,p.partNo,p.size,p.uom,p.mainStock,p.subStock].map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "UKDL_Spare_Parts.csv";
  a.click();
});

document.getElementById("cfgApiUrl").value = cfg.apiUrl || "";
document.getElementById("cfgUser").value = cfg.user || "STORE_USER";
document.getElementById("cfgPollSec").value = cfg.pollSec || 30;

document.getElementById("btnSaveCfg").addEventListener("click", () => {
  cfg.apiUrl = document.getElementById("cfgApiUrl").value.trim();
  cfg.user = document.getElementById("cfgUser").value.trim() || "STORE_USER";
  cfg.pollSec = Math.max(15, Number(document.getElementById("cfgPollSec").value || 30));
  saveAll();
  setupPolling();
  pullFromSheet();
  toast("Settings saved.");
});

document.getElementById("btnFlushQueue").addEventListener("click", flushQueue);
document.getElementById("btnResetLocal").addEventListener("click", () => {
  Object.values(STORAGE_KEYS).forEach(k => localStorage.removeItem(k));
  location.reload();
});

window.addEventListener("online", () => { setSyncBadge("SYNCING"); flushQueue().then(pullFromSheet); });
window.addEventListener("offline", () => setSyncBadge("OFFLINE"));

renderAll();
setupPolling();
pullFromSheet();
