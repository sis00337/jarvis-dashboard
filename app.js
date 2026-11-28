/* ==========================================================
   Jarvis Dashboard — app
   data/dashboard.json 하나만 갱신하면 화면 전체가 따라온다.
   ========================================================== */

(function () {
  "use strict";

  const DATA_URL = "./data/dashboard.json";
  const MEMO_KEY = "jarvis.memo.v1";

  /* PIN 잠금: 화면에는 평문 PIN 대신 SHA-256 해시만 둔다 */
  const PIN_HASH = "e25f201f9014599e00073db598a2603a9c05766965336d9b9c68c3d4081ee9a3";
  const UNLOCK_KEY = "jarvis.unlock.v1";
  const UNLOCK_MS = 7 * 24 * 60 * 60 * 1000;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const el = (id) => document.getElementById(id);

  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  const state = {
    data: null,
    memos: [],
    loadedAt: null,
  };

  /* ---------------- utils ---------------- */

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function parseISODate(iso) {
    if (!iso) return null;
    const parts = String(iso).split("-").map(Number);
    if (parts.length < 3 || parts.some(isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function dayDiff(iso) {
    const target = parseISODate(iso);
    if (!target) return null;
    return Math.round((target - startOfToday()) / 86400000);
  }

  function ddayText(diff) {
    if (diff == null) return "";
    if (diff === 0) return "오늘";
    if (diff > 0) return "D-" + diff;
    return "D+" + Math.abs(diff);
  }

  function ddayClass(diff) {
    if (diff == null) return "";
    if (diff === 0) return "today";
    if (diff > 0 && diff <= 3) return "soon";
    if (diff < 0) return "past";
    return "";
  }

  function shortDate(iso) {
    const d = parseISODate(iso);
    if (!d) return String(iso || "");
    return d.getMonth() + 1 + "/" + pad2(d.getDate());
  }

  function longDate(iso) {
    const d = parseISODate(iso);
    if (!d) return "";
    return d.getMonth() + 1 + "월 " + d.getDate() + "일 (" + WEEK[d.getDay()] + ")";
  }

  function kstDateLabel() {
    const d = new Date();
    return d.getMonth() + 1 + "월 " + d.getDate() + "일 " + WEEK[d.getDay()] + "요일";
  }

  function clockText() {
    const d = new Date();
    const h = d.getHours();
    const ampm = h < 12 ? "오전" : "오후";
    const hh = h % 12 === 0 ? 12 : h % 12;
    return ampm + " " + hh + ":" + pad2(d.getMinutes());
  }

  function toast(message) {
    const node = el("toast");
    if (!node) return;
    node.textContent = message;
    node.classList.add("show");
    window.clearTimeout(toast._t);
    toast._t = window.setTimeout(() => node.classList.remove("show"), 2000);
  }

  /* ---------------- lock ---------------- */

  const lock = { buffer: "", busy: false, started: false };

  function readUnlockUntil() {
    try {
      return parseInt(localStorage.getItem(UNLOCK_KEY), 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  function isUnlocked() {
    return readUnlockUntil() > Date.now();
  }

  function setUnlocked(on) {
    try {
      if (on) localStorage.setItem(UNLOCK_KEY, String(Date.now() + UNLOCK_MS));
      else localStorage.removeItem(UNLOCK_KEY);
    } catch (e) {
      /* 저장 못 해도 이번 방문은 그대로 쓴다 */
    }
    document.documentElement.classList.toggle("unlocked", !!on);
  }

  function sha256Hex(text) {
    const bytes = new TextEncoder().encode(text);
    return crypto.subtle.digest("SHA-256", bytes).then((digest) => {
      return Array.prototype.map
        .call(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
        .join("");
    });
  }

  function lockMessage(message) {
    const node = el("lockError");
    if (node) node.textContent = message || "";
  }

  function renderSlots() {
    document.querySelectorAll("#pinSlots .pin-slot").forEach((slot, i) => {
      slot.classList.toggle("filled", i < lock.buffer.length);
    });
  }

  function shakeLock() {
    const panel = $(".lock-inner");
    if (!panel) return;
    panel.classList.remove("shake");
    void panel.offsetWidth;
    panel.classList.add("shake");
  }

  function showLock() {
    document.documentElement.classList.remove("unlocked");
    lock.buffer = "";
    lock.busy = false;
    lockMessage("");
    renderSlots();
    window.scrollTo(0, 0);
  }

  function submitPin() {
    if (!window.crypto || !window.crypto.subtle) {
      lockMessage("이 브라우저에서는 잠금을 확인할 수 없어요 (https로 열어 주세요)");
      lock.busy = false;
      return;
    }
    const entered = lock.buffer;
    sha256Hex(entered)
      .then((hash) => {
        if (hash === PIN_HASH) {
          lock.busy = false;
          setUnlocked(true);
          lock.buffer = "";
          lockMessage("");
          renderSlots();
          startApp();
        } else {
          shakeLock();
          lockMessage("PIN이 맞지 않아요");
          window.setTimeout(() => {
            lock.buffer = "";
            renderSlots();
            lock.busy = false;
          }, 360);
        }
      })
      .catch(() => {
        lockMessage("잠금 확인 중 문제가 생겼어요");
        lock.busy = false;
      });
  }

  function pressKey(key) {
    if (lock.busy) return;
    if (key === "back") {
      lock.buffer = lock.buffer.slice(0, -1);
      lockMessage("");
      renderSlots();
      return;
    }
    if (!/^[0-9]$/.test(key)) return;
    if (lock.buffer.length >= 4) return;
    lock.buffer += key;
    lockMessage("");
    renderSlots();
    if (lock.buffer.length === 4) {
      lock.busy = true;
      window.setTimeout(submitPin, 110);
    }
  }

  function initLock() {
    const keypad = el("keypad");
    if (keypad) {
      keypad.addEventListener("click", (event) => {
        const btn = event.target.closest(".key");
        if (!btn || !btn.dataset.key) return;
        pressKey(btn.dataset.key);
      });
    }

    document.addEventListener("keydown", (event) => {
      if (isUnlocked()) return;
      if (/^[0-9]$/.test(event.key)) {
        pressKey(event.key);
        event.preventDefault();
      } else if (event.key === "Backspace") {
        pressKey("back");
        event.preventDefault();
      }
    });

    const lockBtn = el("lockBtn");
    if (lockBtn) {
      lockBtn.addEventListener("click", () => {
        setUnlocked(false);
        showLock();
      });
    }
  }

  function showBanner(message) {
    const node = el("banner");
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
  }

  /* ---------------- render: header ---------------- */

  function renderHeader() {
    el("todayLabel").textContent = kstDateLabel();
    el("clockLabel").textContent = clockText();
    el("heroDate").textContent = kstDateLabel();

    const updated = state.data && state.data.updatedAt ? state.data.updatedAt : "–";
    const timeMatch = String(updated).match(/(\d{1,2}:\d{2})/);
    el("updatedAt").textContent = timeMatch ? timeMatch[1] + " 갱신" : updated + " 갱신";
    el("updatedAt").title = updated;
    el("footerUpdated").textContent = updated;

    // 데이터가 오늘 것이 아니면 살짝 알린다.
    const dot = el("liveDot");
    const stamp = parseISODate(String(updated).slice(0, 10));
    if (stamp) {
      const days = Math.round((startOfToday() - stamp) / 86400000);
      if (days > 1) {
        dot.classList.add("is-stale");
        dot.classList.remove("is-off");
        showBanner("데이터가 " + days + "일 전 기준이에요. 새로고침해서 최신 상태를 확인하세요.");
      } else {
        dot.classList.remove("is-stale");
      }
    }
  }

  function weatherEmoji(condition) {
    const c = String(condition || "").toLowerCase();
    if (c.indexOf("snow") >= 0) return "🌨️";
    if (c.indexOf("thunder") >= 0) return "⛈️";
    if (c.indexOf("rain") >= 0 || c.indexOf("drizzle") >= 0 || c.indexOf("shower") >= 0) return "🌧️";
    if (c.indexOf("wind") >= 0) return "🌬️";
    if (c.indexOf("fog") >= 0 || c.indexOf("mist") >= 0) return "🌫️";
    if (c.indexOf("cloud") >= 0 || c.indexOf("overcast") >= 0) return "☁️";
    if (c.indexOf("partly") >= 0) return "⛅";
    if (c.indexOf("clear") >= 0 || c.indexOf("sun") >= 0) return "☀️";
    return "🌤️";
  }

  function renderWeather() {
    const w = (state.data && state.data.weather) || {};
    el("weatherIcon").textContent = weatherEmoji(w.condition);
    el("weatherTemp").textContent = w.temperature != null ? w.temperature : "–";
    el("weatherMeta").textContent =
      w.feelsLike != null ? "체감 " + w.feelsLike + "°" : "체감 –";
    el("weatherPlace").textContent = (w.place || "평택 고덕") + (w.label ? " · " + w.label : "");
    el("weatherDetail").textContent =
      w.high != null && w.low != null ? "최고 " + w.high + "° / 최저 " + w.low + "°" : "–";

    const air = el("airBadge");
    const grade = String(w.air || "");
    air.textContent = "미세먼지 " + (grade || "–");
    air.classList.remove("warn", "bad");
    if (grade.indexOf("나쁨") >= 0) air.classList.add("bad");
    else if (grade.indexOf("보통") >= 0) air.classList.add("warn");
    // "좋음~보통"처럼 섞여 있으면 한 단계 낮춰 표시
    if (grade.indexOf("나쁨") < 0 && grade.indexOf("좋음") < 0 && grade.indexOf("보통") >= 0) {
      air.classList.add("warn");
    }

    const noteBits = [];
    if (w.note) noteBits.push(w.note);
    if (w.tomorrowLow != null) noteBits.push("내일 아침 최저 " + w.tomorrowLow + "°");
    if (w.rainChance != null) noteBits.push("강수 확률 " + w.rainChance + "%");
    el("weatherNote").textContent = noteBits.join(" · ");

    if (w.attributionUrl) el("weatherAttr").href = w.attributionUrl;
    if (w.attribution) el("weatherAttr").textContent = w.attribution;
  }

  /* ---------------- render: briefing ---------------- */

  function renderBriefing() {
    const b = (state.data && state.data.briefing) || {};
    el("briefingTitle").textContent = b.headline || "오늘의 브리핑";

    const list = el("briefingList");
    list.innerHTML = "";
    (b.lines || []).forEach((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      list.appendChild(li);
    });

    const updated = (state.data && state.data.updatedAt) || "";
    const stamp = parseISODate(String(updated).slice(0, 10));
    el("briefingTitle").title = stamp ? "데이터 기준 " + updated : "";
  }

  /* ---------------- render: schedule ---------------- */

  function renderSchedule() {
    const items = ((state.data && state.data.schedule) || []).slice();
    const list = el("scheduleList");
    list.innerHTML = "";

    const upcoming = items
      .map((it) => ({ it: it, diff: dayDiff(it.date) }))
      .filter((x) => x.diff == null || x.diff >= -1)
      .sort((a, b2) => {
        const da = a.it.date + " " + (a.it.time || "99:99");
        const db = b2.it.date + " " + (b2.it.time || "99:99");
        return da < db ? -1 : da > db ? 1 : 0;
      });

    el("scheduleCount").textContent = upcoming.length ? upcoming.length + "건" : "일정 없음";

    if (!upcoming.length) {
      list.innerHTML = '<p class="footnote">등록된 일정이 없어요.</p>';
      return;
    }

    // 가장 가까운 일정 하나만 강조
    let nextKey = null;
    for (const x of upcoming) {
      if (x.diff != null && x.diff >= 0) {
        nextKey = x.it.date + "|" + (x.it.time || "");
        break;
      }
    }

    const groups = new Map();
    upcoming.forEach((x) => {
      if (!groups.has(x.it.date)) groups.set(x.it.date, []);
      groups.get(x.it.date).push(x);
    });

    groups.forEach((entries, date) => {
      const diff = dayDiff(date);
      const wrap = document.createElement("div");
      wrap.className = "day-group";

      const head = document.createElement("div");
      head.className = "day-head";
      const dt = document.createElement("span");
      dt.className = "day-date";
      dt.textContent = longDate(date);
      const dday = document.createElement("span");
      dday.className = "dday " + ddayClass(diff);
      dday.textContent = ddayText(diff);
      head.appendChild(dt);
      head.appendChild(dday);
      wrap.appendChild(head);

      entries.forEach((x) => {
        const it = x.it;
        const key = it.date + "|" + (it.time || "");
        const card = document.createElement("div");
        card.className = "event" + (key === nextKey ? " is-next" : "");

        const time = document.createElement("div");
        time.className = "event-time" + (it.time ? "" : " all-day");
        time.textContent = it.time || "종일";

        const body = document.createElement("div");
        body.className = "event-body";

        const title = document.createElement("div");
        title.className = "event-title";
        title.textContent = it.title || "";

        body.appendChild(title);

        if (it.note) {
          const note = document.createElement("div");
          note.className = "event-note";
          note.textContent = it.note;
          body.appendChild(note);
        }

        if (it.tag) {
          const tag = document.createElement("span");
          tag.className = "tag t-" + (it.type || "personal");
          tag.textContent = it.tag;
          body.appendChild(tag);
        }

        card.appendChild(time);
        card.appendChild(body);
        wrap.appendChild(card);
      });

      list.appendChild(wrap);
    });
  }

  /* ---------------- render: cheongyak ---------------- */

  function renderCheongyak() {
    const c = (state.data && state.data.cheongyak) || {};
    const summary = c.summary || {};

    el("cyActive").textContent = summary.activeCount != null ? summary.activeCount : "–";
    el("cyRegions").textContent = summary.regionCount != null ? summary.regionCount : "–";
    el("cyWaiting").textContent = (c.waiting || []).length;

    const waitingList = el("cyWaitingList");
    waitingList.innerHTML = "";
    (c.waiting || []).forEach((item) => {
      const diff = dayDiff(item.date);
      const card = document.createElement("div");
      card.className = "cy-card pending";
      card.innerHTML =
        '<div class="cy-main">' +
        '<div class="cy-name">' + esc(item.name) + "</div>" +
        '<div class="cy-meta">' + esc(item.meta || "") + "</div>" +
        (item.note ? '<div class="cy-note">' + esc(item.note) + "</div>" : "") +
        "</div>" +
        '<div class="cy-side">' +
        '<span class="dday ' + ddayClass(diff) + '">' + esc(ddayText(diff)) + "</span>" +
        '<span class="cy-time">' + esc(shortDate(item.date)) + " " + esc(item.time || "") + "</span>" +
        '<span class="cy-label">' + esc(item.label || "") + "</span>" +
        "</div>";
      waitingList.appendChild(card);
    });

    const upcomingList = el("cyUpcomingList");
    upcomingList.innerHTML = "";
    (c.upcoming || []).forEach((item) => {
      const diff = dayDiff(item.date);
      const card = document.createElement("div");
      card.className = "cy-card";
      card.innerHTML =
        '<div class="cy-main">' +
        '<div class="cy-name">' + esc(item.name) + "</div>" +
        '<div class="cy-meta">' + esc(item.meta || "") + "</div>" +
        (item.note ? '<div class="cy-note">' + esc(item.note) + "</div>" : "") +
        "</div>" +
        '<div class="cy-side">' +
        '<span class="dday ' + ddayClass(diff) + '">' + esc(ddayText(diff)) + "</span>" +
        '<span class="cy-time">' + esc(shortDate(item.date)) + " " + esc(item.time || "") + "</span>" +
        '<span class="cy-label">' + esc(item.label || "") + "</span>" +
        "</div>";
      upcomingList.appendChild(card);
    });
  }

  /* ---------------- render: portfolio ---------------- */

  function renderPortfolio() {
    const p = (state.data && state.data.portfolio) || {};

    el("pfAsOf").textContent = p.asOf ? p.asOf.replace(" KST", "") + " 기준" : "";

    const hold = p.hold || [];
    const dropped = p.dropped || [];

    el("pfHoldCount").textContent = hold.length;
    el("pfDroppedCount").textContent = dropped.length;

    const zero = p.newEntries === 0 || p.newEntries == null;
    el("pfSummary").innerHTML =
      '<span class="badge-zero">신규 ' + (p.newEntries == null ? "–" : p.newEntries) + "건</span>" +
      "<span>" + (zero ? "<strong>새로 들어온 신호는 없어요.</strong> " : "") +
      (p.basis ? esc(p.basis) : "") + "</span>";

    const holdList = el("pfHoldList");
    holdList.innerHTML = "";
    hold.forEach((t) => {
      const card = document.createElement("div");
      card.className = "ticker";
      card.innerHTML =
        '<span class="ticker-symbol">' + esc(t.symbol || "") + "</span>" +
        '<span class="ticker-name">' + esc(t.name || "") + "</span>" +
        '<span class="ticker-reason">' + esc(t.reason || "") + "</span>";
      holdList.appendChild(card);
    });

    const dropList = el("pfDroppedList");
    dropList.innerHTML = "";
    dropped.forEach((t) => {
      const card = document.createElement("div");
      card.className = "ticker";
      card.innerHTML =
        '<span class="ticker-symbol">' + esc(t.symbol || "") + "</span>" +
        '<span class="ticker-name">' + esc(t.name || "") + "</span>" +
        '<span class="ticker-reason">' + esc(t.reason || "") + "</span>";
      dropList.appendChild(card);
    });

    el("pfNote").textContent = p.note || "";
  }

  /* ---------------- render: links ---------------- */

  const LINK_ICONS = {
    home:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.4L12 4l8 6.4V19a1.5 1.5 0 0 1-1.5 1.5H15V14H9v6.5H5.5A1.5 1.5 0 0 1 4 19z"/></svg>',
    book:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5C10.3 5.2 8.2 4.5 5 4.5v13c3.2 0 5.3.7 7 2 1.7-1.3 3.8-2 7-2v-13c-3.2 0-5.3.7-7 2z"/><path d="M12 6.5v13"/></svg>',
    pen:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13.5 6.5l4 4"/></svg>',
    coin:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12.5" rx="3"/><path d="M3 10.5h18"/><path d="M6.5 14.5h4"/></svg>',
    chart:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v15.5a.5.5 0 0 0 .5.5H20"/><path d="M7.5 15.5l3.8-4.6 3 2.6 4.7-6"/></svg>',
    mail:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>',
  };

  function renderLinks() {
    const grid = el("linkGrid");
    grid.innerHTML = "";
    ((state.data && state.data.links) || []).forEach((link) => {
      const a = document.createElement("a");
      a.className = "link-card";
      a.href = link.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.innerHTML =
        '<span class="link-ico">' + (LINK_ICONS[link.icon] || LINK_ICONS.chart) + "</span>" +
        '<span class="link-txt">' +
        '<span class="link-name">' + esc(link.name) + "</span>" +
        '<span class="link-desc">' + esc(link.desc || "") + "</span>" +
        "</span>";
      grid.appendChild(a);
    });
  }

  /* ---------------- memo (localStorage) ---------------- */

  function loadMemos() {
    try {
      const raw = localStorage.getItem(MEMO_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      state.memos = Array.isArray(parsed)
        ? parsed.filter((m) => m && typeof m.text === "string")
        : [];
    } catch (e) {
      state.memos = [];
    }
  }

  function saveMemos() {
    try {
      localStorage.setItem(MEMO_KEY, JSON.stringify(state.memos));
    } catch (e) {
      toast("이 브라우저에는 저장할 수 없어요");
    }
  }

  function renderMemos() {
    const list = el("memoList");
    const empty = el("memoEmpty");
    const progress = el("memoProgress");
    const count = el("memoCount");

    list.innerHTML = "";

    const total = state.memos.length;
    const done = state.memos.filter((m) => m.done).length;

    count.textContent = total ? done + "/" + total + " 완료" : "";
    empty.hidden = total > 0;

    if (total) {
      progress.hidden = false;
      const pct = Math.round((done / total) * 100);
      el("memoProgressFill").style.width = pct + "%";
      el("memoProgressText").textContent = pct + "%";
    } else {
      progress.hidden = true;
    }

    state.memos.forEach((m) => {
      const li = document.createElement("li");
      li.className = "memo-item" + (m.done ? " done" : "");
      li.dataset.id = m.id;

      const check = document.createElement("button");
      check.type = "button";
      check.className = "memo-check";
      check.setAttribute("aria-label", m.done ? "완료 취소" : "완료 체크");
      check.setAttribute("aria-pressed", m.done ? "true" : "false");
      check.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>';
      check.addEventListener("click", () => toggleMemo(m.id));

      const text = document.createElement("span");
      text.className = "memo-text";
      text.textContent = m.text;

      const del = document.createElement("button");
      del.type = "button";
      del.className = "memo-del";
      del.setAttribute("aria-label", "메모 삭제");
      del.innerHTML = "&times;";
      del.addEventListener("click", () => removeMemo(m.id, li));

      li.appendChild(check);
      li.appendChild(text);
      li.appendChild(del);
      list.appendChild(li);
    });
  }

  function addMemo(text) {
    const clean = String(text || "").trim().replace(/\s+/g, " ");
    if (!clean) return;
    state.memos.unshift({
      id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      text: clean.slice(0, 120),
      done: false,
      at: new Date().toISOString(),
    });
    saveMemos();
    renderMemos();
  }

  function toggleMemo(id) {
    const item = state.memos.find((m) => m.id === id);
    if (!item) return;
    item.done = !item.done;
    saveMemos();
    renderMemos();
  }

  function removeMemo(id, node) {
    state.memos = state.memos.filter((m) => m.id !== id);
    saveMemos();
    if (node) {
      node.classList.add("removing");
      window.setTimeout(renderMemos, 180);
    } else {
      renderMemos();
    }
  }

  /* ---------------- loading ---------------- */

  function renderSkeleton() {
    el("briefingTitle").textContent = "오늘의 브리핑을 불러오는 중…";
    el("briefingList").innerHTML = "";
    const wrap = el("scheduleList");
    wrap.innerHTML = "";
    for (let i = 0; i < 3; i += 1) {
      const sk = document.createElement("div");
      sk.className = "skeleton sk-event";
      wrap.appendChild(sk);
    }
  }

  function renderError(message) {
    el("briefingTitle").textContent = "데이터를 불러오지 못했어요";
    el("briefingList").innerHTML = "";
    const box = document.createElement("div");
    box.className = "error-box";
    box.innerHTML =
      "<b>연결을 확인해 주세요</b>" +
      esc(message || "") +
      "<br />파일: data/dashboard.json";
    el("briefingList").appendChild(box);
    el("scheduleList").innerHTML = "";
    const dot = el("liveDot");
    dot.classList.add("is-off");
    dot.classList.remove("is-stale");
  }

  /* ---------------- data ---------------- */

  async function loadData(options) {
    const opts = options || {};
    const btn = el("refreshBtn");
    if (btn) btn.classList.add("spin");

    try {
      const res = await fetch(DATA_URL + (opts.bust ? "?t=" + Date.now() : ""), {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      state.data = json;
      state.loadedAt = new Date();

      renderHeader();
      renderWeather();
      renderBriefing();
      renderSchedule();
      renderCheongyak();
      renderPortfolio();
      renderLinks();

      el("banner").hidden = true;
      const dot = el("liveDot");
      dot.classList.remove("is-off");

      if (opts.announce) toast("최신 상태로 갱신했어요");
    } catch (err) {
      if (!state.data) renderError(String(err && err.message ? err.message : err));
      else toast("갱신에 실패했어요. 잠시 뒤 다시 시도해 주세요");
    } finally {
      if (btn) window.setTimeout(() => btn.classList.remove("spin"), 450);
    }
  }

  /* ---------------- navigation ---------------- */

  function initNav() {
    const nav = el("bottomNav");
    if (!nav) return;

    nav.addEventListener("click", (event) => {
      const btn = event.target.closest(".nav-item");
      if (!btn) return;
      const target = btn.dataset.target;
      const section = document.querySelector('[data-nav="' + target + '"]');
      if (section) {
        section.scrollIntoView({ behavior: "smooth", block: "start" });
        setActiveNav(target);
      }
    });

    const sections = Array.prototype.slice.call(document.querySelectorAll("[data-nav]"));

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) setActiveNav(entry.target.dataset.nav);
          });
        },
        { rootMargin: "-20% 0px -65% 0px", threshold: 0 }
      );
      sections.forEach((s) => observer.observe(s));
    }
  }

  function setActiveNav(target) {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.target === target);
    });
  }

  /* ---------------- boot ---------------- */

  function initMemoForm() {
    const form = el("memoForm");
    const input = el("memoInput");
    if (!form || !input) return;

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = input.value;
      if (!value.trim()) {
        input.focus();
        return;
      }
      addMemo(value);
      input.value = "";
      input.focus();
    });
  }

  function initRefresh() {
    const btn = el("refreshBtn");
    if (btn) btn.addEventListener("click", () => loadData({ bust: true, announce: true }));

    const weather = el("weatherCard");
    if (weather) {
      weather.addEventListener("click", () => {
        const w = (state.data && state.data.weather) || {};
        const bits = [];
        if (w.temperature != null) bits.push("현재 " + w.temperature + "°");
        if (w.feelsLike != null) bits.push("체감 " + w.feelsLike + "°");
        if (w.high != null && w.low != null) bits.push("최고 " + w.high + "° / 최저 " + w.low + "°");
        if (w.rainChance != null) bits.push("강수 " + w.rainChance + "%");
        if (w.airDetail) bits.push(w.airDetail);
        toast(bits.join(" · ") || "날씨 정보를 불러오는 중이에요");
      });
    }
  }

  function initClock() {
    window.setInterval(() => {
      el("clockLabel").textContent = clockText();
    }, 30000);
  }

  function initServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        /* 오프라인 캐시는 없어도 화면은 동작한다 */
      });
    });
  }

  function startApp() {
    if (lock.started) return;
    lock.started = true;
    renderSkeleton();
    loadMemos();
    renderMemos();
    initMemoForm();
    initRefresh();
    initNav();
    initClock();
    initServiceWorker();
    renderHeader();
    loadData({});
  }

  function boot() {
    initLock();
    if (isUnlocked()) {
      document.documentElement.classList.add("unlocked");
      startApp();
    } else {
      document.documentElement.classList.remove("unlocked");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
