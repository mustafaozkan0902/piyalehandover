import { db } from "./firebase-config.js";
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const STORAGE_KEY = "santiye_eksik_takip_v1";
const COLLECTION_NAME = "defects";

const PRESET_BLOCKS = ["B", "C", "D", "Hepsi"];
const PRESET_FLOORS = [
  "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11",
  "Zemin",
  "B1", "B2", "B3", "B4", "B5",
];
const PRESET_PARTS = [
  "Kablo",
  "Tava",
  "Montaj",
  "Pano",
  "Aydınlatma",
  "Priz / Anahtar",
  "Zayıf Akım",
  "Yangın Algılama",
  "Topraklama",
  "Busbar",
  "Boru / Altyapı",
  "Test / Devreye Alma",
];

const DEFAULT_ROWS = [
  {
    id: "r1",
    order: 1,
    name: "Daire 12 salon priz ve anahtar montajı",
    part: "Montaj",
    block: "B",
    floor: "3",
    hasMaterial: "var",
    projectReady: "evet",
    hasBlocker: "var",
    blockerNote: "Alçı ve astar boya bitmeden montaj yapılamıyor",
    blockerResolved: false,
    done: false,
  },
  {
    id: "r2",
    order: 2,
    name: "Otopark ana hat kablo tavası geçişi",
    part: "Tava",
    block: "C",
    floor: "B1",
    hasMaterial: "yok",
    projectReady: "evet",
    hasBlocker: "yok",
    blockerNote: "",
    blockerResolved: false,
    done: false,
  },
  {
    id: "r3",
    order: 3,
    name: "Kat panosu besleme kablosu çekimi",
    part: "Kablo",
    block: "D",
    floor: "Zemin",
    hasMaterial: "var",
    projectReady: "evet",
    hasBlocker: "yok",
    blockerNote: "",
    blockerResolved: false,
    done: true,
  },
];

let rows = loadLocalRows();
let activeFilter = "all";
let selectedBlock = "";
let selectedFloor = "";
let selectedPart = "";
let searchQuery = "";
let toastTimer = null;

// Firestore state
let cloudReady = false;
let cloudDisabled = false;
const pendingTimers = new Map();
const defectsCol = collection(db, COLLECTION_NAME);

const tableBody = document.getElementById("tableBody");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const filterBlock = document.getElementById("filterBlock");
const filterFloor = document.getElementById("filterFloor");
const filterPart = document.getElementById("filterPart");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");
const addRowBtn = document.getElementById("addRowBtn");
const mobileFabBtn = document.getElementById("mobileFabBtn");
const importExcelBtn = document.getElementById("importExcelBtn");
const importExcelInput = document.getElementById("importExcelInput");
const exportCsvBtn = document.getElementById("exportCsvBtn");
const printBtn = document.getElementById("printBtn");
const clearAllBtn = document.getElementById("clearAllBtn");
const saveStatus = document.getElementById("saveStatus");
const toastEl = document.getElementById("toast");

const statTotal = document.getElementById("statTotal");
const statBlocked = document.getElementById("statBlocked");
const statDone = document.getElementById("statDone");

function uid() {
  return "r_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
}

function norm(val) {
  return String(val || "").trim().toLocaleLowerCase("tr-TR");
}

function nextOrder() {
  if (rows.length === 0) return Date.now();
  const maxOrder = rows.reduce((m, r) => Math.max(m, Number(r.order) || 0), 0);
  return Math.max(maxOrder + 1, Date.now());
}

function setStatusBadge(text, mode) {
  saveStatus.textContent = text;
  saveStatus.classList.remove("is-online", "is-offline");
  if (mode === "online") saveStatus.classList.add("is-online");
  else if (mode === "offline") saveStatus.classList.add("is-offline");
}

function hasAnyFilter() {
  return (
    activeFilter !== "all" ||
    Boolean(searchQuery) ||
    Boolean(selectedBlock) ||
    Boolean(selectedFloor) ||
    Boolean(selectedPart)
  );
}

function loadLocalRows() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {
    // ignore storage errors
  }
  return [];
}

function saveLocalBackup() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
  } catch (_) {
    // ignore storage errors
  }
  updateStats();
}

function serializeRow(row) {
  return {
    order: Number(row.order) || Date.now(),
    name: String(row.name || ""),
    part: String(row.part || ""),
    block: String(row.block || ""),
    floor: String(row.floor || ""),
    hasMaterial: String(row.hasMaterial || ""),
    projectReady: String(row.projectReady || ""),
    hasBlocker: row.hasBlocker === "var" ? "var" : "yok",
    blockerNote: String(row.blockerNote || ""),
    blockerResolved: Boolean(row.blockerResolved),
    done: Boolean(row.done),
    updatedAt: Date.now(),
  };
}

async function persistRowToCloud(row) {
  saveLocalBackup();
  if (cloudDisabled) {
    setStatusBadge("Yerel kayıt (Bulut izni kapalı)", "offline");
    return;
  }
  try {
    setStatusBadge("Kaydediliyor...", "online");
    await setDoc(doc(db, COLLECTION_NAME, row.id), serializeRow(row), { merge: true });
    setStatusBadge("Bulut Senkron (Canlı)", "online");
  } catch (err) {
    handleCloudError(err);
  }
}

function schedulePersistRow(row, immediate = false) {
  saveLocalBackup();
  const prev = pendingTimers.get(row.id);
  if (prev) clearTimeout(prev);

  if (immediate) {
    pendingTimers.delete(row.id);
    persistRowToCloud(row);
    return;
  }

  const timer = setTimeout(() => {
    pendingTimers.delete(row.id);
    persistRowToCloud(row);
  }, 450);
  pendingTimers.set(row.id, timer);
}

async function deleteRowFromCloud(id) {
  const prev = pendingTimers.get(id);
  if (prev) {
    clearTimeout(prev);
    pendingTimers.delete(id);
  }
  saveLocalBackup();
  if (cloudDisabled) return;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, id));
  } catch (err) {
    handleCloudError(err);
  }
}

async function batchSaveRowsToCloud(list) {
  saveLocalBackup();
  if (cloudDisabled || list.length === 0) return;

  try {
    setStatusBadge("Yükleniyor...", "online");
    // Firestore batch limit is 500 writes per batch
    for (let i = 0; i < list.length; i += 400) {
      const chunk = list.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((row) => {
        batch.set(doc(db, COLLECTION_NAME, row.id), serializeRow(row), { merge: true });
      });
      await batch.commit();
    }
    setStatusBadge("Bulut Senkron (Canlı)", "online");
  } catch (err) {
    handleCloudError(err);
  }
}

async function batchDeleteAllFromCloud(ids) {
  if (cloudDisabled || ids.length === 0) return;
  try {
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((id) => batch.delete(doc(db, COLLECTION_NAME, id)));
      await batch.commit();
    }
  } catch (err) {
    handleCloudError(err);
  }
}

function handleCloudError(err) {
  console.error("Firestore hatası:", err);
  const code = err?.code || "";
  if (code === "permission-denied" || code === "unauthenticated") {
    cloudDisabled = true;
    setStatusBadge("Yerel mod (Firestore izni kapalı)", "offline");
    showToast("Firestore erişim izni yok — veriler şimdilik bu cihazda saklanıyor.");
  } else {
    setStatusBadge("Çevrimdışı (Bağlanınca senkronize olur)", "offline");
  }
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("show");
  }, 3000);
}

function isActivelyBlocked(row) {
  return row.hasBlocker === "var" && !row.blockerResolved;
}

function updateStats() {
  const visible = rows.filter(matchesFilter);
  const total = visible.length;
  const blocked = visible.filter((r) => isActivelyBlocked(r) && !r.done).length;
  const done = visible.filter((r) => r.done).length;
  statTotal.textContent = hasAnyFilter() ? `${total} / ${rows.length}` : String(total);
  statBlocked.textContent = String(blocked);
  statDone.textContent = String(done);
}

function collectUniqueValues(field, presets = []) {
  const map = new Map();
  presets.forEach((p) => {
    map.set(norm(p), p);
  });
  const extras = [];
  rows.forEach((r) => {
    const trimmed = String(r[field] || "").trim();
    if (!trimmed) return;
    const key = norm(trimmed);
    if (!map.has(key)) {
      map.set(key, trimmed);
      extras.push(trimmed);
    }
  });
  extras.sort((a, b) =>
    a.localeCompare(b, "tr-TR", { numeric: true, sensitivity: "base" })
  );
  return presets.length > 0 ? [...presets, ...extras] : extras;
}

function populateDropdown(selectEl, defaultLabel, values, currentVal) {
  selectEl.innerHTML = "";
  const defOpt = document.createElement("option");
  defOpt.value = "";
  defOpt.textContent = defaultLabel;
  selectEl.appendChild(defOpt);

  let matched = "";
  values.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    if (currentVal && norm(v) === norm(currentVal)) {
      opt.selected = true;
      matched = v;
    }
    selectEl.appendChild(opt);
  });

  selectEl.classList.toggle("has-value", Boolean(matched));
  return matched;
}

function refreshFilterDropdowns() {
  selectedBlock = populateDropdown(
    filterBlock,
    "Tüm Bloklar",
    collectUniqueValues("block", PRESET_BLOCKS),
    selectedBlock
  );
  selectedFloor = populateDropdown(
    filterFloor,
    "Tüm Katlar",
    collectUniqueValues("floor", PRESET_FLOORS),
    selectedFloor
  );
  selectedPart = populateDropdown(
    filterPart,
    "Tüm Sistemler",
    collectUniqueValues("part", PRESET_PARTS),
    selectedPart
  );
  resetFiltersBtn.hidden = !hasAnyFilter();
}

function matchesFilter(row) {
  if (selectedBlock && norm(row.block) !== norm(selectedBlock)) {
    return false;
  }
  if (selectedFloor && norm(row.floor) !== norm(selectedFloor)) {
    return false;
  }
  if (selectedPart && norm(row.part) !== norm(selectedPart)) {
    return false;
  }

  if (activeFilter === "blocked") {
    if (!isActivelyBlocked(row)) return false;
  } else if (activeFilter === "missing") {
    if (row.hasMaterial !== "yok" && row.projectReady !== "hayir") return false;
  } else if (activeFilter === "open") {
    if (row.done) return false;
  } else if (activeFilter === "done") {
    if (!row.done) return false;
  }

  if (searchQuery) {
    const q = norm(searchQuery);
    const hay = [
      row.name,
      row.part,
      row.block,
      row.floor,
      row.blockerNote,
    ]
      .join(" ")
      .toLocaleLowerCase("tr-TR");
    if (!hay.includes(q)) return false;
  }

  return true;
}

function createEmptyRow() {
  return {
    id: uid(),
    order: nextOrder(),
    name: "",
    part: selectedPart || "",
    block: selectedBlock || "",
    floor: selectedFloor || "",
    hasMaterial: "",
    projectReady: "",
    hasBlocker: "yok",
    blockerNote: "",
    blockerResolved: false,
    done: false,
  };
}

function addRow(focusAfter = true) {
  const newRow = createEmptyRow();
  rows.push(newRow);
  if (activeFilter !== "all" && activeFilter !== "open") {
    setFilter("all");
  }
  if (searchQuery) {
    searchQuery = "";
    searchInput.value = "";
  }
  schedulePersistRow(newRow, true);
  render();
  if (focusAfter) {
    const input = tableBody.querySelector(`tr[data-id="${newRow.id}"] input[data-field="name"]`);
    if (input) input.focus();
  }
}

function deleteRow(id) {
  rows = rows.filter((r) => r.id !== id);
  deleteRowFromCloud(id);
  render();
}

function setFilter(filter) {
  activeFilter = filter;
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.filter === filter);
  });
}

function applySelectStyle(selectEl, field, value) {
  selectEl.classList.remove("val-yes", "val-no", "blocker-yes", "blocker-no");
  if (field === "hasBlocker") {
    if (value === "var") selectEl.classList.add("blocker-yes");
    else if (value === "yok") selectEl.classList.add("blocker-no");
  } else {
    if (value === "var" || value === "evet") selectEl.classList.add("val-yes");
    else if (value === "yok" || value === "hayir") selectEl.classList.add("val-no");
  }
}

function buildSelect(row, field, options) {
  const select = document.createElement("select");
  select.className = "yn-select";
  select.dataset.field = field;
  options.forEach(([val, label]) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = label;
    if (row[field] === val) opt.selected = true;
    select.appendChild(opt);
  });
  applySelectStyle(select, field, row[field]);

  select.addEventListener("change", () => {
    row[field] = select.value;
    applySelectStyle(select, field, row[field]);

    if (field === "hasBlocker") {
      if (row.hasBlocker === "var") {
        row.blockerResolved = false;
        if (row.done) {
          row.done = false;
          showToast("Engel eklendiği için önce engel giderilmeli.");
        }
      }
      schedulePersistRow(row, true);
      render();
      if (row.hasBlocker === "var") {
        const blockerInput = tableBody.querySelector(`tr[data-blocker-for="${row.id}"] .blocker-input`);
        if (blockerInput) blockerInput.focus();
      }
      return;
    }

    schedulePersistRow(row, true);
    if (activeFilter === "missing") render();
  });

  return select;
}

function buildTextInput(row, field, placeholder, listId) {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "cell-input";
  input.dataset.field = field;
  input.dataset.rowId = row.id;
  input.value = row[field] || "";
  input.placeholder = placeholder;
  if (listId) input.setAttribute("list", listId);

  input.addEventListener("input", () => {
    row[field] = input.value;
    if (field === "block" || field === "floor" || field === "part") {
      refreshFilterDropdowns();
    }
    schedulePersistRow(row, false);
  });

  input.addEventListener("blur", () => {
    if (pendingTimers.has(row.id)) {
      schedulePersistRow(row, true);
    }
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (pendingTimers.has(row.id)) {
        schedulePersistRow(row, true);
      }
      const visibleMainRows = Array.from(tableBody.querySelectorAll("tr.main-row"));
      const currentTr = input.closest("tr.main-row");
      const idx = visibleMainRows.indexOf(currentTr);
      if (idx >= 0 && idx < visibleMainRows.length - 1) {
        const nextInput = visibleMainRows[idx + 1].querySelector(`input[data-field="${field}"]`);
        if (nextInput) nextInput.focus();
      } else {
        addRow(true);
      }
    }
  });

  return input;
}

function captureFocusState() {
  const el = document.activeElement;
  if (!el || !tableBody.contains(el)) return null;
  if (el.classList.contains("cell-input")) {
    return {
      type: "cell",
      rowId: el.dataset.rowId,
      field: el.dataset.field,
      start: el.selectionStart,
      end: el.selectionEnd,
    };
  }
  if (el.classList.contains("blocker-input")) {
    return {
      type: "blocker",
      rowId: el.dataset.rowId,
      start: el.selectionStart,
      end: el.selectionEnd,
    };
  }
  return null;
}

function restoreFocusState(state) {
  if (!state) return;
  let target = null;
  if (state.type === "cell") {
    target = tableBody.querySelector(
      `input.cell-input[data-row-id="${state.rowId}"][data-field="${state.field}"]`
    );
  } else if (state.type === "blocker") {
    target = tableBody.querySelector(`input.blocker-input[data-row-id="${state.rowId}"]`);
  }
  if (target) {
    target.focus();
    try {
      if (typeof state.start === "number" && typeof state.end === "number") {
        target.setSelectionRange(state.start, state.end);
      }
    } catch (_) {
      // ignore selection errors
    }
  }
}

function render(preserveFocus = false) {
  const focusState = preserveFocus ? captureFocusState() : null;

  refreshFilterDropdowns();
  tableBody.innerHTML = "";

  const filtered = rows
    .map((row, index) => ({ row, num: index + 1 }))
    .filter(({ row }) => matchesFilter(row));

  emptyState.hidden = filtered.length > 0 || rows.length === 0;

  filtered.forEach(({ row, num }) => {
    const blocked = isActivelyBlocked(row);

    const tr = document.createElement("tr");
    tr.className = "main-row";
    tr.dataset.id = row.id;
    if (blocked) tr.classList.add("is-blocked");
    if (row.hasBlocker === "var") tr.classList.add("has-subrow");
    if (row.done) tr.classList.add("is-done");

    // 1. No
    const tdNo = document.createElement("td");
    tdNo.className = "cell-no td-no";
    tdNo.textContent = String(num);
    tr.appendChild(tdNo);

    // 2. İsim / Eksik Tanımı
    const tdName = document.createElement("td");
    tdName.className = "td-name";
    tdName.dataset.label = "Eksik Tanımı";
    tdName.appendChild(buildTextInput(row, "name", "Eksik açıklaması yazın..."));
    tr.appendChild(tdName);

    // 3. İlgili Kısım / Sistem
    const tdPart = document.createElement("td");
    tdPart.className = "td-part";
    tdPart.dataset.label = "Sistem / Kısım";
    tdPart.appendChild(buildTextInput(row, "part", "Kablo, Tava, Montaj...", "partSuggestions"));
    tr.appendChild(tdPart);

    // 4. Blok
    const tdBlock = document.createElement("td");
    tdBlock.className = "td-block";
    tdBlock.dataset.label = "Blok";
    tdBlock.appendChild(buildTextInput(row, "block", "B / C / D", "blockSuggestions"));
    tr.appendChild(tdBlock);

    // 5. Kat
    const tdFloor = document.createElement("td");
    tdFloor.className = "td-floor";
    tdFloor.dataset.label = "Kat";
    tdFloor.appendChild(buildTextInput(row, "floor", "Kat / B1-B5", "floorSuggestions"));
    tr.appendChild(tdFloor);

    // 6. Malzeme Var mı?
    const tdMat = document.createElement("td");
    tdMat.className = "cell-center td-mat";
    tdMat.dataset.label = "Malzeme";
    tdMat.appendChild(
      buildSelect(row, "hasMaterial", [
        ["", "Seç"],
        ["var", "Var"],
        ["yok", "Yok"],
      ])
    );
    tr.appendChild(tdMat);

    // 7. Proje Hazır mı?
    const tdProj = document.createElement("td");
    tdProj.className = "cell-center td-proj";
    tdProj.dataset.label = "Proje";
    tdProj.appendChild(
      buildSelect(row, "projectReady", [
        ["", "Seç"],
        ["evet", "Evet"],
        ["hayir", "Hayır"],
      ])
    );
    tr.appendChild(tdProj);

    // 8. Engel Var mı?
    const tdBlocker = document.createElement("td");
    tdBlocker.className = "cell-center td-blocker";
    tdBlocker.dataset.label = "Engel";
    tdBlocker.appendChild(
      buildSelect(row, "hasBlocker", [
        ["yok", "Yok"],
        ["var", "Var"],
      ])
    );
    tr.appendChild(tdBlocker);

    // 9. Durum
    const tdStatus = document.createElement("td");
    tdStatus.className = "cell-center td-status";

    if (blocked) {
      const tag = document.createElement("span");
      tag.className = "status-blocked-tag";
      tag.textContent = "Önce Engel";
      tag.title = "Önce alttaki engeli giderildi olarak işaretleyin";
      tdStatus.appendChild(tag);
    } else {
      const label = document.createElement("label");
      label.className = "status-label";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = Boolean(row.done);
      cb.addEventListener("change", () => {
        row.done = cb.checked;
        schedulePersistRow(row, true);
        render();
      });
      const span = document.createElement("span");
      span.textContent = row.done ? "Yapıldı" : "Bekliyor";
      label.appendChild(cb);
      label.appendChild(span);
      tdStatus.appendChild(label);
    }
    tr.appendChild(tdStatus);

    // 10. Sil
    const tdAct = document.createElement("td");
    tdAct.className = "cell-center td-actions";
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "del-btn";
    delBtn.title = "Satırı sil";
    delBtn.setAttribute("aria-label", "Satırı sil");
    delBtn.textContent = "×";
    delBtn.addEventListener("click", () => deleteRow(row.id));
    tdAct.appendChild(delBtn);
    tr.appendChild(tdAct);

    tableBody.appendChild(tr);

    // Sub-row directly underneath when "Engel Var mı?" == "var"
    if (row.hasBlocker === "var") {
      const subTr = document.createElement("tr");
      subTr.className = "blocker-subrow" + (row.blockerResolved ? " is-resolved" : "");
      subTr.dataset.blockerFor = row.id;

      const subTd = document.createElement("td");
      subTd.colSpan = 10;

      const bar = document.createElement("div");
      bar.className = "blocker-bar";

      const prefix = document.createElement("span");
      prefix.className = "blocker-prefix";
      prefix.textContent = row.blockerResolved
        ? "↳ Engel Giderildi:"
        : "↳ Önce Giderilecek Engel:";

      const blockerInput = document.createElement("input");
      blockerInput.type = "text";
      blockerInput.className = "blocker-input";
      blockerInput.dataset.rowId = row.id;
      blockerInput.value = row.blockerNote || "";
      blockerInput.placeholder = "Engel nedir? Önce ne yapılmalı buraya yazın...";
      blockerInput.addEventListener("input", () => {
        row.blockerNote = blockerInput.value;
        schedulePersistRow(row, false);
      });
      blockerInput.addEventListener("blur", () => {
        if (pendingTimers.has(row.id)) {
          schedulePersistRow(row, true);
        }
      });

      const resolveLabel = document.createElement("label");
      resolveLabel.className = "blocker-resolve-label";
      const resolveCb = document.createElement("input");
      resolveCb.type = "checkbox";
      resolveCb.checked = Boolean(row.blockerResolved);
      resolveCb.addEventListener("change", () => {
        row.blockerResolved = resolveCb.checked;
        if (!row.blockerResolved && row.done) {
          row.done = false;
        }
        schedulePersistRow(row, true);
        render();
        if (row.blockerResolved) {
          showToast("Engel giderildi. Artık eksik tamamlanabilir.");
        }
      });
      const resolveText = document.createElement("span");
      resolveText.textContent = row.blockerResolved ? "Giderildi" : "Engeli Giderildi İşaretle";
      resolveLabel.appendChild(resolveCb);
      resolveLabel.appendChild(resolveText);

      bar.appendChild(prefix);
      bar.appendChild(blockerInput);
      bar.appendChild(resolveLabel);
      subTd.appendChild(bar);
      subTr.appendChild(subTd);

      tableBody.appendChild(subTr);
    }
  });

  // Bottom quick-add row
  const addTr = document.createElement("tr");
  addTr.className = "quick-add-row";
  const addTd = document.createElement("td");
  addTd.colSpan = 10;
  const quickBtn = document.createElement("button");
  quickBtn.type = "button";
  quickBtn.className = "quick-add-btn";
  quickBtn.textContent = "+ Yeni eksik satırı ekle...";
  quickBtn.addEventListener("click", () => addRow(true));
  addTd.appendChild(quickBtn);
  addTr.appendChild(addTd);
  tableBody.appendChild(addTr);

  updateStats();
  if (focusState) restoreFocusState(focusState);
}

/* ==================== EXCEL EXPORT (.xlsx / .csv) ==================== */

function exportExcel() {
  const list = rows.filter(matchesFilter);
  if (list.length === 0) {
    showToast("İndirilecek kayıt yok.");
    return;
  }

  const headers = [
    "No",
    "İsim / Eksik Tanımı",
    "İlgili Kısım / Sistem",
    "Blok",
    "Kat",
    "Malzeme Var mı",
    "Proje Hazır mı",
    "Engel Var mı",
    "Önce Giderilecek Engel",
    "Engel Durumu",
    "Eksik Durumu",
  ];

  const mapVal = {
    var: "Var",
    yok: "Yok",
    evet: "Evet",
    hayir: "Hayır",
    "": "",
  };

  const dataRows = list.map((r, i) => {
    const blockerStatus =
      r.hasBlocker === "var"
        ? r.blockerResolved
          ? "Engel Giderildi"
          : "Önce Engel Giderilmeli"
        : "-";

    const mainStatus = isActivelyBlocked(r)
      ? "Önce Engel"
      : r.done
      ? "Yapıldı"
      : "Bekliyor";

    return [
      i + 1,
      r.name,
      r.part,
      r.block,
      r.floor,
      mapVal[r.hasMaterial] ?? "",
      mapVal[r.projectReady] ?? "",
      mapVal[r.hasBlocker] ?? "",
      r.hasBlocker === "var" ? r.blockerNote : "",
      blockerStatus,
      mainStatus,
    ];
  });

  const today = new Date().toISOString().slice(0, 10);

  // Use SheetJS for real .xlsx export when available
  if (window.XLSX) {
    const aoa = [headers, ...dataRows];
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [
      { wch: 6 },
      { wch: 38 },
      { wch: 20 },
      { wch: 10 },
      { wch: 10 },
      { wch: 15 },
      { wch: 15 },
      { wch: 14 },
      { wch: 36 },
      { wch: 22 },
      { wch: 14 },
    ];
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Eksik Takip");
    window.XLSX.writeFile(wb, `santiye-eksik-takip-${today}.xlsx`);
    showToast(
      hasAnyFilter()
        ? `Filtrelenmiş ${list.length} kayıt Excel (.xlsx) olarak indirildi.`
        : `${list.length} kayıt Excel (.xlsx) olarak indirildi.`
    );
    return;
  }

  // Fallback CSV if SheetJS CDN is offline
  const escapeCsv = (val) => {
    const s = String(val ?? "");
    if (s.includes(";") || s.includes('"') || s.includes("\n")) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  };
  const lines = [headers.map(escapeCsv).join(";")];
  dataRows.forEach((rowArr) => lines.push(rowArr.map(escapeCsv).join(";")));

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `santiye-eksik-takip-${today}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Excel (CSV) dosyası indirildi.");
}

/* ==================== EXCEL IMPORT (.xlsx / .xls / .csv) ==================== */

function parseYesNo(raw, yesVal, noVal) {
  const v = norm(raw);
  if (!v || v === "-" || v === "seç" || v === "sec") return "";
  if (["var", "evet", "yes", "hazır", "hazir", "tamam", "ok", "1", "true", "x", "✓", "yapıldı", "yapildi"].includes(v)) {
    return yesVal;
  }
  if (["yok", "hayır", "hayir", "no", "değil", "degil", "0", "false", "bekliyor"].includes(v)) {
    return noVal;
  }
  return "";
}

function mapHeaderToField(headerText) {
  const h = norm(headerText).replace(/[_/.-]+/g, " ").replace(/\s+/g, " ");
  if (!h) return null;
  if (h === "no" || h === "numara" || h === "#" || h === "sıra" || h === "sira") return "no";
  if (h.includes("engel durum") || h.includes("engel çöz") || h.includes("engel coz")) return "blockerStatus";
  if (h.includes("giderilecek") || h.includes("engel not") || h.includes("engel aç") || h.includes("engel ac") || h.includes("engel neden")) {
    return "blockerNote";
  }
  if (h.includes("engel")) return "hasBlocker";
  if (h.includes("malzeme")) return "hasMaterial";
  if (h.includes("proje")) return "projectReady";
  if (h.includes("blok")) return "block";
  if (h === "kat" || h.includes("kat ")) return "floor";
  if (h.includes("kısım") || h.includes("kisim") || h.includes("sistem") || h.includes("branş") || h.includes("brans") || h.includes("disiplin") || h.includes("iş kolu")) {
    return "part";
  }
  if (h.includes("durum")) return "status";
  if (h.includes("isim") || h.includes("eksik") || h.includes("tanım") || h.includes("tanim") || h.includes("açıklama") || h.includes("aciklama") || h.includes("iş") || h.includes("madde")) {
    return "name";
  }
  return null;
}

async function handleExcelImport(file) {
  if (!file) return;
  if (!window.XLSX) {
    showToast("Excel okuyucu yüklenemedi (internet bağlantısını kontrol edin).");
    return;
  }

  try {
    const buffer = await file.arrayBuffer();
    const workbook = window.XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      showToast("Excel dosyasında sayfa bulunamadı.");
      return;
    }

    const sheet = workbook.Sheets[firstSheetName];
    const matrix = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    const nonEmptyRows = matrix.filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? "").trim() !== ""));

    if (nonEmptyRows.length === 0) {
      showToast("Excel dosyası boş.");
      return;
    }

    // Detect if first row is a header row
    const firstRow = nonEmptyRows[0];
    const colMap = {};
    let headerMatches = 0;
    firstRow.forEach((cell, idx) => {
      const mapped = mapHeaderToField(cell);
      if (mapped && colMap[mapped] === undefined) {
        colMap[mapped] = idx;
        headerMatches++;
      }
    });

    let startIndex = 0;
    if (headerMatches >= 2) {
      startIndex = 1;
    } else {
      // Fallback positional order: No | İsim | Kısım | Blok | Kat | Malzeme | Proje | Engel | Engel Notu
      // If first cell isn't numeric, assume col 0 is İsim directly
      const firstIsNum = /^\d+$/.test(String(firstRow[0] ?? "").trim());
      const offset = firstIsNum ? 1 : 0;
      colMap.name = offset;
      colMap.part = offset + 1;
      colMap.block = offset + 2;
      colMap.floor = offset + 3;
      colMap.hasMaterial = offset + 4;
      colMap.projectReady = offset + 5;
      colMap.hasBlocker = offset + 6;
      colMap.blockerNote = offset + 7;
    }

    const baseOrder = nextOrder();
    const imported = [];

    for (let i = startIndex; i < nonEmptyRows.length; i++) {
      const r = nonEmptyRows[i];
      const get = (key) => (colMap[key] !== undefined ? String(r[colMap[key]] ?? "").trim() : "");

      const name = get("name");
      const part = get("part");
      const block = get("block");
      const floor = get("floor");
      const blockerNote = get("blockerNote");

      // Skip rows that have no useful content at all
      if (!name && !part && !block && !floor && !blockerNote) continue;

      const hasMaterial = parseYesNo(get("hasMaterial"), "var", "yok");
      const projectReady = parseYesNo(get("projectReady"), "evet", "hayir");
      let hasBlocker = parseYesNo(get("hasBlocker"), "var", "yok") || "yok";
      if (blockerNote && hasBlocker !== "var") {
        hasBlocker = "var";
      }

      const blockerStatusText = norm(get("blockerStatus"));
      const blockerResolved =
        hasBlocker === "var" &&
        (blockerStatusText.includes("giderildi") || blockerStatusText.includes("çözüldü") || blockerStatusText.includes("cozuldu"));

      const statusText = norm(get("status"));
      const done =
        !(hasBlocker === "var" && !blockerResolved) &&
        (statusText.includes("yapıldı") || statusText.includes("yapildi") || statusText.includes("tamam") || statusText === "bitti");

      imported.push({
        id: uid(),
        order: baseOrder + imported.length,
        name,
        part,
        block,
        floor,
        hasMaterial,
        projectReady,
        hasBlocker,
        blockerNote,
        blockerResolved,
        done,
      });
    }

    if (imported.length === 0) {
      showToast("Excel dosyasında içe aktarılacak satır bulunamadı.");
      return;
    }

    rows = [...rows, ...imported];
    render();
    await batchSaveRowsToCloud(imported);
    showToast(`${imported.length} satır Excel'den yüklendi.`);
  } catch (err) {
    console.error("Excel okuma hatası:", err);
    showToast("Excel dosyası okunamadı. Lütfen .xlsx, .xls veya .csv dosyası seçin.");
  } finally {
    importExcelInput.value = "";
  }
}

/* ==================== FIRESTORE REALTIME SYNC ==================== */

function startCloudSync() {
  setStatusBadge("Bağlanıyor...", "");
  const q = query(defectsCol, orderBy("order", "asc"));

  onSnapshot(
    q,
    async (snapshot) => {
      cloudDisabled = false;
      const isFromCache = snapshot.metadata.fromCache;
      setStatusBadge(
        isFromCache ? "Çevrimdışı Önbellek" : "Bulut Senkron (Canlı)",
        isFromCache ? "offline" : "online"
      );

      const remoteRows = snapshot.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          order: Number(data.order) || 0,
          name: data.name || "",
          part: data.part || "",
          block: data.block || "",
          floor: data.floor || "",
          hasMaterial: data.hasMaterial || "",
          projectReady: data.projectReady || "",
          hasBlocker: data.hasBlocker === "var" ? "var" : "yok",
          blockerNote: data.blockerNote || "",
          blockerResolved: Boolean(data.blockerResolved),
          done: Boolean(data.done),
        };
      });

      // On first real server snapshot, if cloud is empty, migrate local rows or seed defaults
      if (!cloudReady && !isFromCache) {
        cloudReady = true;
        if (remoteRows.length === 0) {
          const seed = rows.length > 0 ? rows : structuredClone(DEFAULT_ROWS);
          rows = seed.map((r, idx) => ({ ...r, order: Number(r.order) || idx + 1 }));
          render();
          await batchSaveRowsToCloud(rows);
          return;
        }
      }

      if (!isFromCache) cloudReady = true;

      // Preserve any unsaved debounced text edits currently in progress on this device
      const merged = remoteRows.map((remote) => {
        if (pendingTimers.has(remote.id)) {
          const local = rows.find((r) => r.id === remote.id);
          if (local) return local;
        }
        return remote;
      });

      // Include any newly added local rows whose write is still queued
      rows.forEach((local) => {
        if (pendingTimers.has(local.id) && !merged.some((m) => m.id === local.id)) {
          merged.push(local);
        }
      });

      rows = merged;
      saveLocalBackup();
      render(true);
    },
    (err) => {
      handleCloudError(err);
      if (rows.length === 0) {
        rows = structuredClone(DEFAULT_ROWS);
        saveLocalBackup();
      }
      render();
    }
  );
}

/* ==================== EVENT LISTENERS ==================== */

addRowBtn.addEventListener("click", () => addRow(true));
if (mobileFabBtn) {
  mobileFabBtn.addEventListener("click", () => {
    addRow(true);
    const lastRow = tableBody.querySelector("tr.main-row:last-of-type");
    if (lastRow) lastRow.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

importExcelBtn.addEventListener("click", () => importExcelInput.click());
importExcelInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) handleExcelImport(file);
});

exportCsvBtn.addEventListener("click", exportExcel);
printBtn.addEventListener("click", () => window.print());

searchInput.addEventListener("input", () => {
  searchQuery = searchInput.value.trim();
  render();
});

filterBlock.addEventListener("change", () => {
  selectedBlock = filterBlock.value;
  render();
});

filterFloor.addEventListener("change", () => {
  selectedFloor = filterFloor.value;
  render();
});

filterPart.addEventListener("change", () => {
  selectedPart = filterPart.value;
  render();
});

resetFiltersBtn.addEventListener("click", () => {
  selectedBlock = "";
  selectedFloor = "";
  selectedPart = "";
  searchQuery = "";
  searchInput.value = "";
  setFilter("all");
  render();
});

document.querySelectorAll(".filter-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    setFilter(btn.dataset.filter);
    render();
  });
});

clearAllBtn.addEventListener("click", async () => {
  if (rows.length === 0) return;
  if (window.confirm("Listedeki tüm eksik kayıtları silinsin mi?")) {
    const ids = rows.map((r) => r.id);
    rows = [];
    saveLocalBackup();
    render();
    await batchDeleteAllFromCloud(ids);
    showToast("Tüm kayıtlar temizlendi.");
  }
});

// Initial paint + start Firestore sync
render();
startCloudSync();
