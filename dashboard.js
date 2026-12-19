function initDashboard() {
  const hourFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false,
  });

  const range = $("trackerRange");
  const plot = $("bars");
  let readings = [];
  let updatedAt;

  function renderGraph() {
    if (!updatedAt) return;
    const recent = range.value === "30m";
    const unit = recent ? HOUR / 60 : HOUR;
    const slots = recent ? 30 : 7;
    const end = Math.floor(updatedAt / unit) * unit;
    const start = end - (slots - 1) * unit;
    const counts = Array(slots).fill(0);
    for (const { created_at } of readings) {
      const slot = Math.floor((Date.parse(created_at) - start) / unit);
      if (slot >= 0 && slot < slots) counts[slot]++;
    }
    $("trackerDetail").textContent = recent ? "Deteksi per menit · WIB" : "Deteksi per jam · WIB";
    const labels = counts.map((_, i) => hourFmt.format(start + i * unit));
    const scale = 4 * Math.max(1, Math.ceil(Math.max(...counts) / 4));
    const positions = counts.map((_, i) => i / (slots - 1));
    $("yLabels").innerHTML = [4, 3, 2, 1, 0].map(i => `<span>${number(scale * i / 4)}</span>`).join("");
    $("xLabels").innerHTML = [0, 1 / 3, 2 / 3, 1].map(fraction => {
      const index = Math.round(fraction * (slots - 1));
      return `<span style="left:${positions[index] * 100}%">${labels[index]}</span>`;
    }).join("");
    if (!counts.some(Boolean)) {
      const empty = recent ? "Tidak ada gerakan dalam 30 menit terakhir." : "Tidak ada gerakan dalam 7 jam terakhir.";
      plot.ariaLabel = empty;
      plot.innerHTML = `<p class="chart-empty">${empty}</p>`;
      return;
    }

    const details = labels.map((label, i) => `${label} WIB: ${number(counts[i])} deteksi`);
    plot.ariaLabel = details.join(", ");
    const points = counts.map((count, i) => `${positions[i] * 600},${100 - count * 100 / scale}`).join(" ");
    plot.innerHTML = `
      <svg viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon class="tracker-fill" points="0,100 ${points} 600,100"/>
        <polyline class="tracker-line" points="${points}" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="tracker-hover" aria-hidden="true">${details.map(detail => `<span title="${detail}"></span>`).join("")}</div>`;
  }
  range.addEventListener("change", renderGraph);

  const motionGapMs = 6000;
  const motionHoldMs = 4000;
  const motionActiveMs = 10000;
  const motionPlot = $("motionBars");

  function burstMs(times) {
    let best = 0;
    let start = 0;
    for (let i = 1; i <= times.length; i++) {
      if (i === times.length || times[i] - times[i - 1] > motionGapMs) {
        if (i - start > 1) best = Math.max(best, times[i - 1] - times[start] + motionHoldMs);
        start = i;
      }
    }
    return best;
  }

  function renderActivityGraph() {
    if (!updatedAt) return;
    const slots = 7;
    const end = Math.floor(updatedAt / HOUR) * HOUR;
    const start = end - (slots - 1) * HOUR;
    const events = Array.from({ length: slots }, () => []);
    for (const { created_at } of readings) {
      const slot = Math.floor((Date.parse(created_at) - start) / HOUR);
      if (slot >= 0 && slot < slots) events[slot].push(Date.parse(created_at));
    }
    events.forEach((times) => times.sort((a, b) => a - b));
    const counts = events.map((times) => times.length);
    const max = Math.max(1, ...counts);
    const details = events.map((times, i) => {
      const label = hourFmt.format(start + i * HOUR);
      const dur = burstMs(times);
      return `${label} WIB: ${number(times.length)} deteksi` + (dur ? `, ${Math.round(dur / 1000)} detik` : "");
    });
    motionPlot.ariaLabel = counts.some(Boolean)
      ? details.join(", ")
      : "Tidak ada gerakan dalam 7 jam terakhir.";
    motionPlot.innerHTML = events.map((times, i) => {
      const count = counts[i];
      const now = i === slots - 1;
      const label = now ? hourFmt.format(updatedAt) : hourFmt.format(start + i * HOUR);
      const dur = burstMs(times);
      const height = count ? Math.max(16, Math.round(count / max * 96)) : 58;
      const cls = count ? "bar is-on" : "bar is-empty";
      return `<div class="bar-slot${now ? " is-now" : ""}" title="${details[i]}">
        <div class="bar-track">
          ${dur ? `<span class="bar-pill">${Math.round(dur / 1000)} dtk</span>` : ""}
          ${count ? '<i class="bar-dot"></i>' : ""}
          <div class="${cls}" style="height:${height}px"></div>
        </div>
        <span class="bar-label">${label}</span>
      </div>`;
    }).join("");
  }

  function renderMotion(motion, now) {
    const active = Boolean(motion) && now - Date.parse(motion.created_at) <= motionActiveMs;
    $("motionCard").classList.toggle("is-active", active);
    $("motionLevel").textContent = active ? "HIGH" : "LOW";
    $("motionMeta").textContent = (active ? "Aktif" : "Standby") + " · GPIO 13";
  }

  function formatUptime(ms) {
    const m = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    const min = m % 60;
    if (d) return d + "h " + h + "j " + min + "m";
    if (h) return h + "j " + min + "m";
    return min + "m";
  }

  function renderDevice(event, boot, now) {
    const rssiEl = $("deviceRssi");
    const rssiSub = $("deviceRssiSub");
    const rssi = event?.rssi;
    if (typeof rssi === "number" && Number.isFinite(rssi)) {
      const quality = rssi >= -60 ? "Kuat" : rssi >= -70 ? "Cukup" : rssi >= -80 ? "Lemah" : "Sangat lemah";
      rssiEl.textContent = rssi + " dBm · " + quality;
      rssiEl.classList.toggle("is-weak", rssi < -75);
      rssiSub.textContent = "Dilaporkan " + timeFmt.format(new Date(event.created_at)).slice(0, 5) + " WIB";
    } else {
      rssiEl.textContent = "—";
      rssiEl.classList.remove("is-weak");
      rssiSub.textContent = "Belum dilaporkan ESP32";
    }
    const uptimeEl = $("deviceUptime");
    const uptimeSub = $("deviceUptimeSub");
    const bootAt = boot && Date.parse(boot.created_at);
    if (bootAt) {
      uptimeEl.textContent = "Aktif " + formatUptime(now - bootAt);
      uptimeSub.textContent = "Sejak " + dateFmt.format(bootAt) + " · " + timeFmt.format(bootAt).slice(0, 5) + " WIB";
    } else {
      uptimeEl.textContent = "—";
      uptimeSub.textContent = "Belum ada log mulai";
    }
  }

  const heatGrid = $("dashHeatGrid");
  const heatSummary = $("dashHeatSummary");
  const heatDate = $("dashHeatDate");
  const heatWeeks = 24;
  let heatDay;
  let heatCount;
  let heatHistory;
  let selectedCell = -1;

  function selectHeatCell(index) {
    const cell = heatGrid.children[index];
    if (!cell?.title) return;
    heatGrid.children[selectedCell]?.classList.remove("is-selected");
    selectedCell = index;
    cell.classList.add("is-selected");
    heatDate.textContent = cell.title;
  }
  heatGrid.addEventListener("click", ({ target }) => {
    if (target.classList.contains("hm-cell")) {
      selectHeatCell([...heatGrid.children].indexOf(target));
    }
  });
  heatGrid.addEventListener("keydown", (event) => {
    const moves = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    if (!Object.hasOwn(moves, event.key)) return;
    event.preventDefault();
    if (selectedCell < 0) selectHeatCell([...heatGrid.children].findLastIndex(cell => cell.title));
    else selectHeatCell(selectedCell + moves[event.key]);
    heatGrid.children[selectedCell]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  async function updateHeatmap(day, today) {
    try {
      const newDay = heatDay !== day;
      if (newDay) {
        const start = data.weekStart(day, heatWeeks - 1);
        const history = await data.motions({
          and: `(created_at.gte.${new Date(start).toISOString()},created_at.lt.${new Date(day).toISOString()})`,
        });
        heatHistory = countBy(history, ({ created_at }) => data.jakartaDay(Date.parse(created_at)));
        heatDay = day;
        heatCount = undefined;
        selectedCell = -1;
        heatDate.textContent = "Pilih tanggal untuk melihat jumlah deteksi";
      }
      if (today !== heatCount) {
        heatHistory.set(data.jakartaDay(day), today);
        renderHeatmap(heatGrid, $("dashHeatMonths"), heatHistory, day, heatWeeks);
        selectHeatCell(selectedCell);
        if (newDay) {
          const scroller = heatGrid.closest(".hm-scroll");
          scroller.scrollLeft = scroller.scrollWidth;
        }
        heatCount = today;
      }
      heatSummary.textContent = heatWeeks + " minggu kalender · WIB";
    } catch (error) {
      console.warn("[dashboard kalender]", error);
      heatSummary.textContent = heatHistory ? "Menampilkan kalender terakhir." : "Kalender belum bisa dimuat.";
    }
  }

  const dateFmt = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric",
  });
  function renderSummary(total, today, motion) {
    $("totalDeteksi").textContent = number(total);
    $("todayCount").textContent = number(today);
    const time = motion && new Date(motion.created_at);
    $("lastTriggered").textContent = time ? timeFmt.format(time) : "—";
    $("motionDate").textContent = time ? dateFmt.format(time) + " · WIB" : "Belum ada gerakan";
  }

  const hero = $("heroStatus");
  const heroMode = $("heroMode");
  const heroState = $("heroState");
  const heroCopy = $("heroCopy");
  const timeFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  let dataUpdated = null;

  function renderHero(mode) {
    const label = data.modeLabel(mode);
    if (heroMode.textContent !== label) heroMode.textContent = label;
    hero.classList.remove("is-armed", "is-disarmed", "is-unknown");
    if (mode === "ARMED") {
      hero.classList.add("is-armed");
      heroState.textContent = "Rumah terlindungi";
      heroCopy.textContent = "Sensor aktif memantau gerakan.";
    } else if (mode === "DISARMED") {
      hero.classList.add("is-disarmed");
      heroState.textContent = "Sistem nonaktif";
      heroCopy.textContent = "Aktifkan dengan kartu NFC.";
    } else {
      hero.classList.add("is-unknown");
      heroState.textContent = "Status belum tersedia";
      heroCopy.textContent = "Belum ada log keamanan.";
    }
  }

  async function load() {
    const date = Date.now();
    const start = Math.floor(date / HOUR) * HOUR - 6 * HOUR;
    const day = data.dayStart(date);
    const [[latestEvent], [lastMotion], total, today, recentMotions, [bootEvent]] = await Promise.all([
      data.latest(),
      data.latest(data.motion),
      data.countMotion(),
      data.countMotion(data.since(day)),
      data.motions(data.since(start)),
      data.latest({ event_type: "eq.SYSTEM_START" }),
    ]);

    renderSummary(total, today, lastMotion);
    renderHero(latestEvent?.system_state);
    renderMotion(lastMotion, date);
    renderDevice(latestEvent, bootEvent, date);
    $("onlineBadge").textContent = "Terhubung";
    $("onlineBadge").classList.replace("offline", "lime");
    $("staleBanner").hidden = true;
    dataUpdated = new Date();
    $("heroUpdated").textContent = "Diperbarui " + timeFmt.format(dataUpdated) + " WIB";
    readings = recentMotions;
    updatedAt = date;
    renderGraph();
    renderActivityGraph();
    await updateHeatmap(day, today);
  }

  data.monitor(load, (error) => {
    console.warn("[dashboard]", error);
    $("onlineBadge").textContent = "Gagal memuat";
    $("onlineBadge").classList.replace("lime", "offline");
    if (dataUpdated) {
      const banner = $("staleBanner");
      banner.hidden = false;
      banner.textContent = "Koneksi terputus — menampilkan data terakhir dari pukul " +
        timeFmt.format(dataUpdated) + " WIB. Mencoba menyambung lagi…";
    } else {
      renderHero(undefined);
      heroState.textContent = "Status belum tersedia";
      heroCopy.textContent = "Mencoba menyambung lagi…";
      $("bars").innerHTML = '<p class="chart-empty">Grafik belum tersedia.</p>';
      $("motionBars").innerHTML = '<p class="chart-empty">Grafik belum tersedia.</p>';
    }
  });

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

  monitorNfc(3, $("recentNfcStatus"), (events) => {
    const rows = events.map((event) => {
      const row = document.createElement("li");
      const time = document.createElement("time");
      time.dateTime = event.created_at;
      time.textContent = data.timestamp(event.created_at) + " WIB";
      row.append(accessBadge(event), modeBadge(event.system_state), time);
      return row;
    });
    $("nfcRecent").replaceChildren(...rows);
  }, (count) => count ? "" : "Belum ada aktivitas NFC.", (error) => {
    console.warn("[dashboard NFC]", error);
    $("recentNfcStatus").textContent = "Gagal memuat log NFC. Mencoba lagi…";
  });
}
