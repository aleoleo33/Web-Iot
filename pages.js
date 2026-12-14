const initPage = {
  dashboard: initDashboard,
  riwayat: initHistory,
  nfc: initNfc,
  arsip: initArchive,
  pengaturan: initSettings,
};

function showPage() {
  const hash = location.hash.slice(1);
  const page = Object.hasOwn(initPage, hash) ? hash : "dashboard";
  $("rail").dataset.page = page;
  document.querySelector(".rail-nav [aria-current]")?.removeAttribute("aria-current");
  document.querySelector(`.rail-nav a[href="#${page}"]`).setAttribute("aria-current", "page");
  document.title = $(page).querySelector("h1").textContent + " · AEGIS";
  $("toast").classList.remove("show");
  $("main").scrollTop = 0;
  if (!refreshers.has(page)) {
    refreshers.set(page, []);
    initPage[page]();
  }
  refreshPage();
}

document.querySelector(".skip").addEventListener("click", (event) => {
  event.preventDefault();
  $("main").focus();
});
window.addEventListener("hashchange", () => {
  showPage();
  $("main").focus({ preventScroll: true });
});
showPage();
setInterval(refreshPage, 5000);
document.addEventListener("visibilitychange", refreshPage);

function initHistory() {
  const filters = $("historyFilters");
  let renderedDay;
  let lastMotionId;
  let allRows = [];
  let visibleRows = [];

  function renderTable() {
    if (lastMotionId === undefined) return;
    const active = filters.querySelector('[aria-pressed="true"]');
    const today = data.dayStart(Date.now());
    const from = active.dataset.range === "all" ? -Infinity
      : active.dataset.range === "7d" ? today - 6 * data.day : today;
    visibleRows = allRows.filter((row) => Date.parse(row.created_at) >= from);

    renderEventTable($("historyBody"), visibleRows, (row) => data.eventLabel(row.event_type),
      "Tidak ada deteksi dalam rentang ini.");
    $("tableHint").textContent = number(visibleRows.length) + " deteksi · WIB";
    $("exportHistory").disabled = !visibleRows.length;
  }

  async function load() {
    const [[latestMotion], [latestEvent], total] = await Promise.all([
      data.latest(data.motion),
      data.latest(),
      data.countMotion(),
    ]);
    const id = latestMotion?.id ?? null;
    const today = data.dayStart(Date.now());
    const changed = id !== lastMotionId || total !== allRows.length;
    if (changed) {
      allRows = (await data.motions()).sort(data.newestFirst);
      lastMotionId = id;
    }
    if (changed || today !== renderedDay) {
      const counts = countBy(allRows, (row) => data.jakartaDay(Date.parse(row.created_at)));
      const sum = renderHeatmap($("hmGrid"), $("hmMonths"), counts, today, 53);
      $("hmSummary").textContent = number(sum) + " deteksi dalam setahun terakhir";
      $("statTotal").textContent = number(allRows.length);
      $("statToday").textContent = number(counts.get(data.jakartaDay(today)) || 0);
      renderedDay = today;
      renderTable();
    } else if ($("tableHint").dataset.error) renderTable();
    delete $("tableHint").dataset.error;
    $("statMode").textContent = data.modeLabel(latestEvent?.system_state);
  }

  bindFilters(filters, renderTable);
  $("exportHistory").addEventListener("click", () => data.exportEvents("riwayat-deteksi.csv", visibleRows));
  const refresh = data.monitor(load, (error) => {
    console.warn("[riwayat]", error);
    $("tableHint").dataset.error = "true";
    $("tableHint").textContent = "Gagal memuat data Supabase. Mencoba lagi…";
    if (lastMotionId === undefined) $("hmSummary").textContent = "Aktivitas belum bisa dimuat.";
  });
  $("reloadHistory").addEventListener("click", refresh);
}

function initNfc() {
  const body = $("nfcBody");
  const status = $("nfcStatus");
  const refresh = monitorNfc(100, status, (events) => {
    renderEventTable(body, events, accessBadge, "Belum ada aktivitas NFC yang tercatat.");
  }, (count) => count ? `${count} aktivitas terbaru · WIB` : "0 aktivitas NFC", (error, firstLoad) => {
    console.warn("[nfc]", error);
    if (firstLoad) body.rows[0].cells[0].textContent = "Log NFC belum bisa dimuat.";
    status.textContent = "Gagal memuat log Supabase. Mencoba lagi…";
  });
  $("reloadNfc").addEventListener("click", refresh);
}

function initArchive() {
  const WD = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = data.jakartaDay;
  const weekStartMs = (offset) => data.weekStart(Date.now(), offset);

  let weekOffset = 0;
  let loadedWeek = null;
  let byDay = new Map();

  function level(n) {
    return n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4;
  }

  function buildEmpty(start) {
    const map = new Map();
    for (let i = 0; i < 7; i++) {
      const ms = start + i * data.day;
      const key = dayKey(ms);
      const name = WD[i] + " " + new Date(key).getUTCDate();
      map.set(key, { name, key, hours: Array(24).fill(0), rows: [] });
    }
    return map;
  }

  function weekLabel() {
    const start = weekStartMs(weekOffset);
    const a = new Date(dayKey(start));
    const b = new Date(dayKey(start + 6 * data.day));
    const end = b.getUTCDate() + " " + MONTHS[b.getUTCMonth()] + " " + b.getUTCFullYear();
    return a.getUTCDate() + " " + MONTHS[a.getUTCMonth()] + " – " + end;
  }

  function render() {
    const daysEl = $("calDays");
    const bodyEl = $("calBody");
    const entries = [...byDay.values()];
    const corner = document.createElement("div");
    corner.className = "cal-corner";
    daysEl.replaceChildren(corner);

    entries.forEach(({ name, key, rows }) => {
      const el = document.createElement("div");
      el.className = "cal-day";
      el.innerHTML =
        '<span class="cal-dn">' + name + "</span>" +
        '<span class="cal-dc">' + rows.length + "</span>" +
        '<button class="cal-dl" type="button" data-day="' + key + '" aria-label="Unduh ' + name + '"' + (rows.length ? '' : ' disabled') + '>↓</button>';
      daysEl.appendChild(el);
    });

    const frag = document.createDocumentFragment();
    for (let h = 0; h < 24; h++) {
      const rowEl = document.createElement("div");
      rowEl.className = "cal-row";
      const hourEl = document.createElement("span");
      hourEl.className = "cal-hour";
      hourEl.textContent = h % 3 === 0 ? pad(h) + ":00" : "";
      rowEl.appendChild(hourEl);
      entries.forEach((d) => {
        const count = d.hours[h];
        const cell = document.createElement("div");
        cell.className = "cal-slot";
        cell.dataset.level = String(level(count));
        cell.title = d.name + ", " + pad(h) + ":00 · " + count + " deteksi";
        rowEl.appendChild(cell);
      });
      frag.appendChild(rowEl);
    }
    bodyEl.replaceChildren(frag);

    const total = entries.reduce((sum, d) => sum + d.rows.length, 0);
    const label = weekLabel();
    $("calWeek").textContent = label;
    bodyEl.setAttribute("aria-label", "Kalender deteksi mingguan, " + label + ", total " + total + " deteksi");
    $("calHint").textContent = "Tingkat deteksi per jam · " + total + " deteksi";
    $("archiveWeekTotal").textContent = number(total);
    $("calNext").disabled = weekOffset === 0;
    $("exportArchive").disabled = !total;
    $("exportArchiveBottom").disabled = !total;
  }

  async function load() {
    const start = weekStartMs(weekOffset);
    const end = start + 7 * data.day;
    const rows = await data.motions({
      and: `(created_at.gte.${new Date(start).toISOString()},created_at.lt.${new Date(end).toISOString()})`,
    });
    if (start !== weekStartMs(weekOffset)) return;
    const map = buildEmpty(start);
    rows.sort((a, b) => data.newestFirst(b, a));
    for (const row of rows) {
      const time = Date.parse(row.created_at);
      const entry = map.get(dayKey(time));
      if (!entry) continue;
      const hour = Math.floor((time - data.dayStart(time)) / HOUR);
      entry.hours[hour]++;
      entry.rows.push(row);
    }
    loadedWeek = start;
    byDay = map;
    render();
  }

  function changeWeek(offset) {
    weekOffset = offset;
    $("calNext").disabled = weekOffset === 0;
    $("calWeek").textContent = weekLabel();
    $("calHint").textContent = "Memuat arsip…";
    $("archiveWeekTotal").textContent = "—";
    $("calDays").replaceChildren();
    $("calBody").replaceChildren();
    $("exportArchive").disabled = true;
    $("exportArchiveBottom").disabled = true;
    refresh().then(() => {
      if (offset === weekOffset && loadedWeek !== weekStartMs(offset) && !$("calHint").textContent.startsWith("Gagal")) refresh();
    });
  }

  const refresh = data.monitor(load, (error) => {
    console.warn("[arsip]", error);
    $("calHint").textContent = "Gagal memuat data Supabase. Mencoba lagi…";
  });
  $("reloadArchive").addEventListener("click", refresh);

  $("calPrev").addEventListener("click", () => changeWeek(weekOffset + 1));
  $("calNext").addEventListener("click", () => {
    if (weekOffset > 0) changeWeek(weekOffset - 1);
  });

  $("calDays").addEventListener("click", (event) => {
    const btn = event.target.closest(".cal-dl");
    if (!btn) return;
    const d = byDay.get(btn.dataset.day);
    if (!d?.rows.length || loadedWeek !== weekStartMs(weekOffset)) return;
    data.exportEvents("arsip-" + d.key + ".csv", d.rows);
    toast("Arsip " + d.key + " diunduh");
  });

  ["exportArchive", "exportArchiveBottom"].forEach((id) => {
    $(id).addEventListener("click", () => {
      if (loadedWeek !== weekStartMs(weekOffset)) return;
      const all = [...byDay.values()].flatMap((d) => d.rows);
      data.exportEvents("arsip-" + dayKey(loadedWeek) + ".csv", all);
      toast("Arsip minggu terpilih diunduh");
    });
  });
}

function initSettings() {
  document.querySelectorAll(".switch").forEach((sw) => {
    const key = sw.getAttribute("aria-label") || "switch";
    const saved = store.get("sw." + key);
    if (saved != null) sw.setAttribute("aria-checked", String(saved));
    sw.addEventListener("click", () => {
      const next = sw.getAttribute("aria-checked") !== "true";
      sw.setAttribute("aria-checked", String(next));
      store.set("sw." + key, next);
    });
  });

  const deviceName = $("deviceName");
  deviceName.value = store.get("deviceName") ?? deviceName.value;

  $("reloadSettings").addEventListener("click", () => window.location.reload());
  $("saveSettings").addEventListener("click", () => {
    store.set("deviceName", deviceName.value.trim());
    toast("Preferensi browser tersimpan");
  });

  const host = new URL(window.SUPABASE_URL).host;
  $("projectHost").textContent = host;
  $("projectHost").title = host;
  document.querySelectorAll("[data-device-id]").forEach((el) => { el.textContent = window.DEVICE_ID; });

  const status = $("connectionState");
  const refresh = data.monitor(async () => {
    const [event] = await data.latest();
    status.textContent = "Terhubung";
    status.classList.replace("offline", "lime");
    $("deviceLastEvent").textContent = event ? data.timestamp(event.created_at) + " WIB" : "Belum ada log";
  }, (error) => {
    console.warn("[pengaturan]", error);
    status.textContent = "Gagal terhubung";
    status.classList.replace("lime", "offline");
    $("deviceLastEvent").textContent = "Data belum tersedia";
  });
  $("testConnection").addEventListener("click", async () => {
    await refresh();
    toast("Supabase · " + status.textContent);
  });
}
