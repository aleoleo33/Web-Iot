const $ = (id) => document.getElementById(id);
const number = (value) => value.toLocaleString("id-ID");
const HOUR = 3600000;

const store = {
  get(key) {
    try {
      const raw = localStorage.getItem("donezo." + key);
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem("donezo." + key, JSON.stringify(value));
    } catch (error) {
      console.warn("[donezo] gagal menyimpan preferensi", error);
    }
  },
};

function initNavigation() {
  const rail = $("rail");
  const link = (page, label, icon, extra = "") => `
    <a class="rail-btn${extra}" href="#${page}" aria-label="${label}"${page === "nfc" ? ' title="NFC"' : ""}>
      <svg class="side-icon" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>
      <span class="rail-label">${label}</span>
    </a>`;
  rail.innerHTML = `
    <div class="rail-brand">
      <a class="logo" href="#dashboard" aria-label="AEGIS">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M12 3l7 3v5c0 4.4-2.9 8-7 10-4.1-2-7-5.6-7-10V6l7-3z"/>
          <path d="M8 12h1.8l1.4-2.8 2 5.6 1.4-2.8H16"/>
        </svg>
      </a>
      <a class="brand-text" href="#dashboard"><img src="images/aegis-wordmark.svg" width="157" height="66" alt="AEGIS, Sistem Keamanan Cerdas"></a>
    </div>
    <button type="button" class="rail-toggle" id="railToggle" aria-label="Tutup menu" aria-expanded="true" aria-controls="rail">
      <svg class="side-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg>
    </button>
    <nav class="rail-nav" aria-label="Menu utama">
      ${link("dashboard", "Dashboard", '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>')}
      ${link("riwayat", "Riwayat", '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7.5V12l3 1.8"/>')}
      ${link("nfc", "NFC", '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h.01m3-2a3 3 0 0 1 0 4m3-6a6 6 0 0 1 0 8"/>', " rail-nfc")}
      ${link("arsip", "Arsip", '<rect x="3" y="4" width="18" height="4.5" rx="1.5"/><path d="M5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8.5"/><path d="M10 12h4"/>')}
      ${link("pengaturan", "Pengaturan", '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-2.87 1.2V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 7 19.2l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 3.09 13H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.8 7L4.74 6.94a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 10 4.8V4.7a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 17 6l.06-.06a2 2 0 1 1 2.83 2.83L19.83 9A1.7 1.7 0 0 0 21 11h.09a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1Z"/>')}
    </nav>
    ${link("dashboard", "Beranda", '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>', " rail-bottom")}
  `;
  const toggle = $("railToggle");
  let open = store.get("railOpen") !== 0;
  const apply = (value) => {
    open = value;
    rail.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
  };
  apply(open);
  toggle.addEventListener("click", () => {
    apply(!open);
    store.set("railOpen", Number(open));
  });
}

initNavigation();

const refreshers = new Map();
function refreshPage() {
  if (document.hidden) return;
  for (const refresh of refreshers.get($("rail").dataset.page)) refresh();
}

(() => {
  const table = `${window.SUPABASE_URL}/rest/v1/iot_logs`;
  const fields = "*";
  const motion = { event_type: "eq.MOTION_DETECTED" };
  const day = 86400000;
  const offset = 7 * HOUR;
  const jakartaDay = (ms) => new Date(ms + offset).toISOString().slice(0, 10);
  const dayStart = (ms) => Math.floor((ms + offset) / day) * day - offset;
  const weekStart = (ms, weeksAgo = 0) => {
    const weekday = (new Date(ms + offset).getUTCDay() + 6) % 7;
    return dayStart(ms) - (weekday + weeksAgo * 7) * day;
  };
  const newestFirst = (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id;
  const since = (ms) => ({ created_at: `gte.${new Date(ms).toISOString()}` });
  const eventLabels = {
    SYSTEM_START: "Sistem dinyalakan",
    MOTION_DETECTED: "Gerakan terdeteksi",
    MODE_CHANGED: "Mode keamanan berubah",
    ACCESS_DENIED: "Akses ditolak",
  };
  const eventLabel = (type) => Object.hasOwn(eventLabels, type) ? eventLabels[type] : type;
  const cardLabels = {
    "10AC485C": "Kartu Utama",
    "715277E7": "Kartu Cadangan",
    "9F3B120A": "Kartu Asing",
  };
  const cardLabel = (uid) => Object.hasOwn(cardLabels, uid) ? cardLabels[uid] : uid ? "Kartu tak dikenal" : "—";
  const modeLabel = (mode) => mode === "ARMED" || mode === "DISARMED" ? mode : "—";
  const modeClass = (mode) =>
    "mode-text" + (mode === "ARMED" ? " is-armed" : mode === "DISARMED" ? " is-disarmed" : "");
  const dateTime = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "medium",
  });
  const timestamp = (value) => dateTime.format(new Date(value));

  async function request(params, { count = false } = {}) {
    const headers = { apikey: window.SUPABASE_ANON_KEY };
    if (count) headers.Prefer = "count=exact";
    const response = await fetch(`${table}?${new URLSearchParams(params)}`, {
      headers, cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Supabase iot_logs: HTTP ${response.status}`);
    if (!count) return response.json();
    const total = Number(response.headers.get("Content-Range")?.split("/").at(-1));
    if (!Number.isSafeInteger(total)) throw new Error("Jumlah log Supabase tidak tersedia");
    return total;
  }

  const latest = (filters = {}, limit = 1) => request({
    select: fields, ...filters, order: "created_at.desc,id.desc", limit,
  });
  const latestNfc = (limit) => latest({ event_type: "in.(MODE_CHANGED,ACCESS_DENIED)", uid: "not.in.(BLYNK_APP,-)" }, limit);
  const countMotion = (filters = {}) => request({ select: "id", ...motion, ...filters, limit: 1 }, { count: true });

  async function logs(filters = {}) {
    const rows = [];
    let after = {};
    while (true) {
      const batch = await request({ select: fields, ...filters, ...after, order: "id.asc", limit: 1000 });
      if (!batch.length) break;
      rows.push(...batch);
      after = { id: `gt.${batch.at(-1).id}` };
    }
    return rows;
  }
  const motions = (filters = {}) => logs({ ...motion, ...filters });

  function monitor(load, onError) {
    let current;
    function refresh() {
      current ??= load().catch(onError).finally(() => { current = null; });
      return current;
    }
    refreshers.get($("rail").dataset.page).push(refresh);
    return refresh;
  }

  function downloadCsv(name, rows) {
    const csv = rows.map((row) => row.map((cell) => {
      const text = String(cell);
      const literal = /^[=+@\-\t\r\n]/.test(text) ? "'" + text : text;
      return '"' + literal.replaceAll('"', '""') + '"';
    }).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportEvents(name, events) {
    downloadCsv(name, [["waktu_iso", "kejadian", "mode"], ...events.map((event) => [
      event.created_at, eventLabel(event.event_type), modeLabel(event.system_state),
    ])]);
  }

  window.liveData = {
    day, dayStart, weekStart, jakartaDay, since, newestFirst, motion, latest, latestNfc,
    countMotion, logs, motions, monitor, eventLabel, cardLabel, modeLabel, modeClass, timestamp, exportEvents,
  };
})();

const data = window.liveData;

function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 1800);
}

function modeBadge(mode) {
  const label = document.createElement("span");
  label.className = data.modeClass(mode);
  label.textContent = data.modeLabel(mode);
  return label;
}

function accessBadge(event) {
  const denied = event.event_type === "ACCESS_DENIED";
  const result = document.createElement("span");
  result.className = denied ? "pill hot" : "pill ok";
  result.textContent = denied ? "Ditolak" : "Diterima";
  return result;
}

function cardCell(event) {
  const wrap = document.createElement("span");
  wrap.className = "card-cell";
  const name = document.createElement("span");
  name.className = "card-name";
  name.textContent = data.cardLabel(event.uid);
  wrap.append(name);
  if (event.uid) {
    const uid = document.createElement("span");
    uid.className = "card-uid";
    uid.textContent = event.uid;
    wrap.append(uid);
  }
  return wrap;
}

function renderEventTable(body, events, eventCell, emptyMessage, extraCells = []) {
  const rows = document.createDocumentFragment();
  for (const event of events) {
    const row = document.createElement("tr");
    row.insertCell().textContent = data.timestamp(event.created_at);
    for (const cell of extraCells) row.insertCell().append(cell(event));
    row.insertCell().append(eventCell(event));
    row.insertCell().append(modeBadge(event.system_state));
    rows.append(row);
  }
  if (!events.length) {
    const row = document.createElement("tr");
    const cell = row.insertCell();
    cell.colSpan = 3 + extraCells.length;
    cell.className = "muted";
    cell.textContent = emptyMessage;
    rows.append(row);
  }
  body.replaceChildren(rows);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const fullFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric",
});

function levelFor(n) {
  return n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4;
}

function renderHeatmap(grid, monthLabels, counts, today, weeks) {
  const start = data.weekStart(today, weeks - 1);
  const cells = document.createDocumentFragment();
  const months = document.createDocumentFragment();
  let total = 0;

  for (let w = 0; w < weeks; w++) {
    const weekStart = start + w * 7 * data.day;

    const monthCell = document.createElement("span");
    months.appendChild(monthCell);

    for (let d = 0; d < 7; d++) {
      const date = weekStart + d * data.day;
      const key = data.jakartaDay(date);
      if (key.endsWith("-01")) monthCell.textContent = MONTHS[new Date(key).getUTCMonth()];
      const cell = document.createElement("span");
      cell.className = "hm-cell";
      cells.appendChild(cell);

      if (date > today) {
        cell.style.visibility = "hidden";
        continue;
      }

      const count = counts.get(key) || 0;
      total += count;
      cell.dataset.level = String(levelFor(count));
      cell.title = fullFmt.format(date) + " \u00b7 " + count + " deteksi";
    }
  }

  grid.replaceChildren(cells);
  monthLabels.replaceChildren(months);
  grid.tabIndex = 0;
  grid.setAttribute("aria-label", "Deteksi gerakan selama " + weeks + " minggu kalender, total " + number(total) + " deteksi.");
  return total;
}

function countBy(rows, keyFor) {
  const counts = new Map();
  for (const row of rows) {
    const key = keyFor(row);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function bindFilters(container, onSelect) {
  const buttons = container.querySelectorAll("button.filter-btn");
  buttons.forEach((button) => button.addEventListener("click", () => {
    buttons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    onSelect(button.dataset);
  }));
  return buttons;
}

function monitorNfc(limit, status, render, statusText, onError) {
  let rendered;
  return data.monitor(async () => {
    const events = await data.latestNfc(limit);
    const snapshot = JSON.stringify(events);
    if (snapshot !== rendered) {
      render(events);
      rendered = snapshot;
    }
    const message = statusText(events.length);
    if (status.textContent !== message) status.textContent = message;
  }, (error) => onError(error, rendered === undefined));
}
