function initDashboardLog(timeFmt) {
  let logDay;
  let logSnapshot;
  let logEvents = [];
  let filteredLogs = [];
  let logType = "all";
  let logError = false;
  function renderLog() {
    if (logDay === undefined) return;
    filteredLogs = logType === "all" ? logEvents : logEvents.filter((event) => event.event_type === logType);
    const lines = filteredLogs.slice(0, 16).map((event) => {
      const line = document.createElement("p");
      line.className = "log-row";
      const time = document.createElement("time");
      time.className = "log-time";
      time.dateTime = event.created_at;
      time.title = data.timestamp(event.created_at) + " WIB";
      time.textContent = timeFmt.format(new Date(event.created_at)).replaceAll(":", ".");
      const label = document.createElement("span");
      line.dataset.type = event.event_type;
      label.className = "log-event" + (event.event_type === "ACCESS_DENIED" ? " is-alert" : "");
      label.textContent = data.eventLabel(event.event_type);
      const mode = document.createElement("span");
      mode.className = "log-mode";
      mode.textContent = data.modeLabel(event.system_state);
      line.append(time, label, mode);
      return line;
    });
    if (!lines.length) {
      const empty = document.createElement("p");
      empty.className = "log-empty";
      empty.textContent = "tidak ada kejadian untuk filter ini";
      lines.push(empty);
    }
    $("log").replaceChildren(...lines);
    $("exportCsv").disabled = filteredLogs.length === 0;
    $("exportCsv").title = filteredLogs.length ? "Ekspor log sesuai filter aktif" : "Belum ada log untuk diekspor";
    const detail = filteredLogs.length
      ? `${number(Math.min(16, filteredLogs.length))} dari ${number(filteredLogs.length)} log. CSV mencakup semua hasil filter.`
      : "";
    const message = logError
      ? "Koneksi terputus. Menampilkan log terakhir yang dimuat." + (detail ? " " + detail : "")
      : detail;
    $("logStatus").textContent = message;
    $("logStatus").hidden = !message;
  }
  const logButtons = bindFilters($("logFilters"), ({ event }) => {
    if (logType === event) return;
    logType = event;
    renderLog();
  });
  $("exportCsv").addEventListener("click", () => data.exportEvents(`aegis-log-${logDay}.csv`, filteredLogs));
  data.monitor(async () => {
    const now = Date.now();
    const day = data.jakartaDay(now);
    const events = await data.logs(data.since(data.dayStart(now)));
    const snapshot = JSON.stringify(events);
    const recovered = logError;
    logError = false;
    if (day === logDay && snapshot === logSnapshot && !recovered) return;
    logDay = day;
    logSnapshot = snapshot;
    logEvents = events.sort(data.newestFirst);
    const counts = countBy(logEvents, (event) => event.event_type);
    logButtons.forEach((button) => {
      const type = button.dataset.event;
      button.querySelector("span").textContent = number(type === "all" ? logEvents.length : (counts.get(type) || 0));
    });
    renderLog();
  }, (error) => {
    console.warn("[dashboard log]", error);
    if (logError) return;
    logError = true;
    if (logDay === undefined) {
      $("logStatus").hidden = false;
      $("logStatus").textContent = "Log Supabase belum bisa dimuat. Mencoba lagi…";
    } else renderLog();
  });
}
