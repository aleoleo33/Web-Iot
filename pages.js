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
    renderEventTable(body, events, accessBadge, "Belum ada aktivitas NFC yang tercatat.", [cardCell]);
    const denied = events.filter((event) => event.event_type === "ACCESS_DENIED").length;
    $("nfcTotal").textContent = number(events.length);
    $("nfcAllowed").textContent = number(events.length - denied);
    $("nfcDenied").textContent = number(denied);
  }, (count) => count ? `${count} aktivitas terbaru · WIB` : "0 aktivitas NFC", (error, firstLoad) => {
    console.warn("[nfc]", error);
    if (firstLoad) body.rows[0].cells[0].textContent = "Log NFC belum bisa dimuat.";
    status.textContent = "Gagal memuat log Supabase. Mencoba lagi…";
  });
  $("reloadNfc").addEventListener("click", refresh);
}
function initSettings() {
  $("reloadSettings").addEventListener("click", () => window.location.reload());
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
