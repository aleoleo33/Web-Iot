function initArchive() {
  const WD = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
  const FULL_MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = data.jakartaDay;
  const weekStartMs = (offset) => data.weekStart(Date.now(), offset);
  const monthOf = (ms) => {
    const d = new Date(dayKey(ms));
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
  };
  let weekOffset = 0;
  let loadedWeek = null;
  let byDay = new Map();
  let miniMonth = monthOf(weekStartMs(0));
  let initialized = false;
  function buildEmpty(start) {
    const map = new Map();
    for (let i = 0; i < 7; i++) {
      const ms = start + i * data.day;
      const key = dayKey(ms);
      const d = new Date(key);
      map.set(key, { key, name: WD[i], dayNum: d.getUTCDate(), hours: Array(24).fill(0), rows: [] });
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
  function renderMini() {
    const weekKeys = new Set(byDay.keys());
    const todayKey = dayKey(Date.now());
    const { y, m } = miniMonth;
    $("miniMonthLabel").textContent = FULL_MONTHS[m] + " " + y;
    const frag = document.createDocumentFragment();
    const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;
    for (let i = 0; i < lead; i++) frag.append(document.createElement("span"));
    const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const key = y + "-" + pad(m + 1) + "-" + pad(day);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mini-day";
      btn.textContent = day;
      btn.dataset.day = key;
      if (key === todayKey) btn.classList.add("is-today");
      if (weekKeys.has(key)) btn.classList.add("is-week");
      if (key > todayKey) btn.disabled = true;
      frag.append(btn);
    }
    $("miniGrid").replaceChildren(frag);
  }
  function render() {
    const entries = [...byDay.values()];
    const todayKey = dayKey(Date.now());
    renderMini();
    const daysEl = $("weekDays");
    daysEl.replaceChildren();
    const corner = document.createElement("div");
    corner.className = "cal-corner";
    daysEl.append(corner);
    entries.forEach((d) => {
      const el = document.createElement("div");
      el.className = "cal-day" + (d.key === todayKey ? " is-today" : "");
      const dn = document.createElement("span");
      dn.className = "cal-dn";
      dn.textContent = d.name;
      const dd = document.createElement("span");
      dd.className = "cal-dd";
      dd.textContent = d.dayNum;
      el.append(dn, dd);
      daysEl.append(el);
    });
    let minH = 6;
    let maxH = 22;
    entries.forEach((d) => d.hours.forEach((count, h) => {
      if (!count) return;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }));
    const bodyEl = $("calBody");
    const frag = document.createDocumentFragment();
    for (let h = minH; h <= maxH; h++) {
      const row = document.createElement("div");
      row.className = "cal-row";
      const hour = document.createElement("span");
      hour.className = "cal-hour";
      hour.textContent = pad(h) + ":00";
      row.append(hour);
      entries.forEach((d) => {
        const count = d.hours[h];
        const cell = document.createElement("div");
        cell.className = "cal-slot";
        if (count) {
          const block = document.createElement("div");
          block.className = "cal-event";
          block.dataset.level = String(data.levelFor(count));
          block.title = d.name + " " + d.dayNum + ", " + pad(h) + ":00 · " + number(count) + " deteksi";
          const title = document.createElement("span");
          title.className = "ce-title";
          title.textContent = pad(h) + ":00";
          const sub = document.createElement("span");
          sub.className = "ce-sub";
          sub.textContent = number(count) + " deteksi";
          block.append(title, sub);
          cell.append(block);
        }
        row.append(cell);
      });
      frag.append(row);
    }
    bodyEl.replaceChildren(frag);
    const list = $("calDays");
    const listFrag = document.createDocumentFragment();
    entries.forEach((d) => {
      const li = document.createElement("li");
      li.className = "cal-list-row" + (d.key === todayKey ? " is-today" : "");
      const info = document.createElement("div");
      info.className = "cl-info";
      const name = document.createElement("span");
      name.className = "cl-name";
      name.textContent = d.name + " " + d.dayNum;
      const count = document.createElement("span");
      count.className = "cl-count";
      count.textContent = number(d.rows.length) + " deteksi";
      info.append(name, count);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-dl";
      btn.dataset.day = d.key;
      btn.disabled = !d.rows.length;
      btn.title = "Unduh CSV hari ini";
      btn.setAttribute("aria-label", "Unduh arsip " + d.name + " " + d.dayNum);
      btn.textContent = "↓";
      li.append(info, btn);
      listFrag.append(li);
    });
    list.replaceChildren(listFrag);
    const total = entries.reduce((sum, d) => sum + d.rows.length, 0);
    const label = weekLabel();
    $("calWeek").textContent = label;
    bodyEl.setAttribute("aria-label", "Kalender deteksi mingguan, " + label + ", total " + total + " deteksi");
    $("calHint").textContent = "Tingkat deteksi per jam · " + total + " deteksi";
    $("archiveWeekTotal").textContent = number(total);
    $("calNext").disabled = weekOffset === 0;
    $("exportArchive").disabled = !total;
  }
  async function load() {
    if (!initialized) {
      initialized = true;
      const [latest] = await data.latest(data.motion);
      if (latest) {
        const offset = Math.round((weekStartMs(0) - data.weekStart(Date.parse(latest.created_at), 0)) / (7 * data.day));
        if (offset > 0) {
          weekOffset = offset;
          miniMonth = monthOf(weekStartMs(offset));
          $("calWeek").textContent = weekLabel();
          $("calNext").disabled = false;
          renderMini();
        }
      }
    }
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
    weekOffset = Math.max(0, offset);
    miniMonth = monthOf(weekStartMs(weekOffset));
    loadedWeek = null;
    byDay = new Map();
    $("calNext").disabled = weekOffset === 0;
    $("calWeek").textContent = weekLabel();
    $("calHint").textContent = "Memuat arsip…";
    $("archiveWeekTotal").textContent = "—";
    $("weekDays").replaceChildren();
    $("calBody").replaceChildren();
    $("calDays").replaceChildren();
    $("exportArchive").disabled = true;
    renderMini();
    refresh();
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
  $("calToday").addEventListener("click", () => {
    if (weekOffset !== 0) changeWeek(0);
    else refresh();
  });
  function shiftMini(delta) {
    const d = new Date(Date.UTC(miniMonth.y, miniMonth.m + delta, 1));
    miniMonth = { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    renderMini();
  }
  $("miniPrev").addEventListener("click", () => shiftMini(-1));
  $("miniNext").addEventListener("click", () => shiftMini(1));
  $("miniGrid").addEventListener("click", (event) => {
    const btn = event.target.closest(".mini-day");
    if (!btn || btn.disabled) return;
    const ms = Date.parse(btn.dataset.day + "T00:00:00+07:00");
    const offset = Math.round((weekStartMs(0) - data.weekStart(ms, 0)) / (7 * data.day));
    if (offset <= 0 && offset === weekOffset) return;
    if (offset >= 0) changeWeek(offset);
  });
  $("calDays").addEventListener("click", (event) => {
    const btn = event.target.closest(".cal-dl");
    if (!btn) return;
    const d = byDay.get(btn.dataset.day);
    if (!d?.rows.length || loadedWeek !== weekStartMs(weekOffset)) return;
    data.exportEvents("arsip-" + d.key + ".csv", d.rows);
    toast("Arsip " + d.key + " diunduh");
  });
  $("exportArchive").addEventListener("click", () => {
    if (loadedWeek !== weekStartMs(weekOffset)) return;
    const all = [...byDay.values()].flatMap((d) => d.rows);
    data.exportEvents("arsip-" + dayKey(loadedWeek) + ".csv", all);
    toast("Arsip minggu terpilih diunduh");
  });
}
