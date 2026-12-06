(() => {
  const STORAGE_KEY = "santiye_eksik_takip_v1";

  const DEFAULT_ROWS = [
    {
      id: "r1",
      name: "Daire 12 salon priz ve anahtar montajı",
      part: "Elektrik",
      block: "A Blok",
      floor: "3. Kat",
      hasMaterial: "var",
      projectReady: "evet",
      hasBlocker: "var",
      blockerNote: "Alçı ve astar boya bitmeden montaj yapılamıyor",
      blockerResolved: false,
      done: false,
    },
    {
      id: "r2",
      name: "Yangın dolabı bağlantısı ve basınç testi",
      part: "Mekanik",
      block: "B Blok",
      floor: "1. Kat",
      hasMaterial: "yok",
      projectReady: "evet",
      hasBlocker: "yok",
      blockerNote: "",
      blockerResolved: false,
      done: false,
    },
    {
      id: "r3",
      name: "Merdiven korkuluğu kaynak kontrolü",
      part: "İnce İşler",
      block: "A Blok",
      floor: "Zemin",
      hasMaterial: "var",
      projectReady: "evet",
      hasBlocker: "yok",
      blockerNote: "",
      blockerResolved: false,
      done: true,
    },
  ];

  let rows = loadRows();
  let activeFilter = "all";
  let searchQuery = "";
  let toastTimer = null;

  const tableBody = document.getElementById("tableBody");
  const emptyState = document.getElementById("emptyState");
  const searchInput = document.getElementById("searchInput");
  const addRowBtn = document.getElementById("addRowBtn");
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

  function loadRows() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {
      // ignore storage errors
    }
    return structuredClone(DEFAULT_ROWS);
  }

  function saveRows() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
      saveStatus.textContent = "Kaydedildi";
    } catch (_) {
      saveStatus.textContent = "Kaydedilemedi";
    }
    updateStats();
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2600);
  }

  function isActivelyBlocked(row) {
    return row.hasBlocker === "var" && !row.blockerResolved;
  }

  function updateStats() {
    const total = rows.length;
    const blocked = rows.filter((r) => isActivelyBlocked(r) && !r.done).length;
    const done = rows.filter((r) => r.done).length;
    statTotal.textContent = String(total);
    statBlocked.textContent = String(blocked);
    statDone.textContent = String(done);
  }

  function matchesFilter(row) {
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
      const q = searchQuery.toLocaleLowerCase("tr-TR");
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
      name: "",
      part: "",
      block: "",
      floor: "",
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
    // Make sure newly added row is visible
    if (activeFilter !== "all" && activeFilter !== "open") {
      setFilter("all");
    }
    if (searchQuery) {
      searchQuery = "";
      searchInput.value = "";
    }
    saveRows();
    render();
    if (focusAfter) {
      const input = tableBody.querySelector(`tr[data-id="${newRow.id}"] input[data-field="name"]`);
      if (input) input.focus();
    }
  }

  function deleteRow(id) {
    rows = rows.filter((r) => r.id !== id);
    saveRows();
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
        saveRows();
        render();
        if (row.hasBlocker === "var") {
          const blockerInput = tableBody.querySelector(`tr[data-blocker-for="${row.id}"] .blocker-input`);
          if (blockerInput) blockerInput.focus();
        }
        return;
      }

      saveRows();
      // If user is in a filter that might hide/show this row, keep view consistent
      if (activeFilter === "missing") render();
    });

    return select;
  }

  function buildTextInput(row, field, placeholder, listId) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "cell-input";
    input.dataset.field = field;
    input.value = row[field] || "";
    input.placeholder = placeholder;
    if (listId) input.setAttribute("list", listId);

    input.addEventListener("input", () => {
      row[field] = input.value;
      saveRows();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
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

  function render() {
    tableBody.innerHTML = "";
    const filtered = rows
      .map((row, index) => ({ row, num: index + 1 }))
      .filter(({ row }) => matchesFilter(row));

    emptyState.hidden = filtered.length > 0 || rows.length === 0;

    filtered.forEach(({ row, num }) => {
      const blocked = isActivelyBlocked(row);

      // Main Excel row
      const tr = document.createElement("tr");
      tr.className = "main-row";
      tr.dataset.id = row.id;
      if (blocked) tr.classList.add("is-blocked");
      if (row.done) tr.classList.add("is-done");

      // 1. No
      const tdNo = document.createElement("td");
      tdNo.className = "cell-no";
      tdNo.textContent = String(num);
      tr.appendChild(tdNo);

      // 2. İsim / Eksik Tanımı
      const tdName = document.createElement("td");
      tdName.appendChild(buildTextInput(row, "name", "Eksik açıklaması yazın..."));
      tr.appendChild(tdName);

      // 3. İlgili Kısım
      const tdPart = document.createElement("td");
      tdPart.appendChild(buildTextInput(row, "part", "Örn: Elektrik", "partSuggestions"));
      tr.appendChild(tdPart);

      // 4. Blok
      const tdBlock = document.createElement("td");
      tdBlock.appendChild(buildTextInput(row, "block", "A Blok"));
      tr.appendChild(tdBlock);

      // 5. Kat
      const tdFloor = document.createElement("td");
      tdFloor.appendChild(buildTextInput(row, "floor", "2. Kat"));
      tr.appendChild(tdFloor);

      // 6. Malzeme Var mı?
      const tdMat = document.createElement("td");
      tdMat.className = "cell-center";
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
      tdProj.className = "cell-center";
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
      tdBlocker.className = "cell-center";
      tdBlocker.appendChild(
        buildSelect(row, "hasBlocker", [
          ["yok", "Yok"],
          ["var", "Var"],
        ])
      );
      tr.appendChild(tdBlocker);

      // 9. Durum (Önce Engel veya Yapıldı)
      const tdStatus = document.createElement("td");
      tdStatus.className = "cell-center";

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
          saveRows();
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
      tdAct.className = "cell-center";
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

      // Sub-row right underneath when "Engel Var mı?" == "var"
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
        blockerInput.value = row.blockerNote || "";
        blockerInput.placeholder = "Engel nedir? Önce ne yapılmalı buraya yazın...";
        blockerInput.addEventListener("input", () => {
          row.blockerNote = blockerInput.value;
          saveRows();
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
          saveRows();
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

    // Bottom quick-add row (like Excel's next empty row)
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
  }

  function exportCsv() {
    if (rows.length === 0) {
      showToast("İndirilecek kayıt yok.");
      return;
    }

    const headers = [
      "No",
      "İsim / Eksik Tanımı",
      "İlgili Kısım",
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

    const escapeCsv = (val) => {
      const s = String(val ?? "");
      if (s.includes(";") || s.includes('"') || s.includes("\n")) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };

    const lines = [headers.map(escapeCsv).join(";")];

    rows.forEach((r, i) => {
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

      lines.push(
        [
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
        ]
          .map(escapeCsv)
          .join(";")
      );
    });

    // UTF-8 BOM for proper Turkish characters in Excel
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `santiye-eksik-takip-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Excel (CSV) dosyası indirildi.");
  }

  // Event listeners
  addRowBtn.addEventListener("click", () => addRow(true));

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim();
    render();
  });

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setFilter(btn.dataset.filter);
      render();
    });
  });

  exportCsvBtn.addEventListener("click", exportCsv);
  printBtn.addEventListener("click", () => window.print());

  clearAllBtn.addEventListener("click", () => {
    if (rows.length === 0) return;
    if (window.confirm("Listedeki tüm eksik kayıtları silinsin mi?")) {
      rows = [];
      saveRows();
      render();
      showToast("Tüm kayıtlar temizlendi.");
    }
  });

  render();
})();
