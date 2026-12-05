const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEK_ORDER = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_NAMES = { monday: "Thứ Hai", tuesday: "Thứ Ba", wednesday: "Thứ Tư", thursday: "Thứ Năm", friday: "Thứ Sáu", saturday: "Thứ Bảy", sunday: "Chủ Nhật" };
const PLAN_KEY = "weekly-plan-tracker:plan";
const DONE_KEY = "weekly-plan-tracker:done";
const TIME_ZONE = "Asia/Ho_Chi_Minh";
const BUNDLED_PLAN = {
  version: 2,
  title: "Hôm nay",
  schedule: {
    monday: [
      { id: "php-backend", time: "Buổi sáng · 45–60 phút", task: "Học PHP/backend" },
      { id: "work", time: "08:15–17:00", task: "Đi làm" },
      { id: "walk-rest", time: "Buổi tối", task: "Đi bộ 20 phút, nghỉ ngơi" },
    ],
    tuesday: [
      { id: "english", time: "Buổi sáng · 45 phút", task: "Học tiếng Anh" },
      { id: "work", time: "08:15–17:00", task: "Đi làm" },
      { id: "rest", time: "Buổi tối", task: "Nghỉ ngơi" },
    ],
    wednesday: [
      { id: "recovery", time: "Buổi sáng", task: "Ngủ thêm hoặc vận động nhẹ" },
      { id: "work", time: "08:15–17:00", task: "Đi làm" },
      { id: "chinese-rest", time: "Buổi tối", task: "Học tiếng Trung 20 phút, nghỉ ngơi" },
    ],
    thursday: [
      { id: "php-debugging", time: "Buổi sáng · 45–60 phút", task: "Học PHP: SQL và debugging" },
      { id: "work", time: "08:15–17:00", task: "Đi làm" },
      { id: "english-light", time: "Buổi tối · 20 phút", task: "Học tiếng Anh nhẹ" },
    ],
    friday: [
      { id: "no-study", time: "Buổi sáng", task: "Không học, dành thời gian phục hồi" },
      { id: "work", time: "08:15–17:00", task: "Đi làm" },
      { id: "family-rest", time: "Buổi tối", task: "Nghỉ hoàn toàn, dành thời gian cho gia đình hoặc bạn bè" },
    ],
    saturday: [
      { id: "deep-backend", time: "Buổi sáng · 2 giờ", task: "Học chuyên sâu Java/PHP backend" },
      { id: "cook-tiktok", time: "Ban ngày · 1–2 giờ TikTok", task: "Nấu ăn, lên ý tưởng và quay TikTok" },
      { id: "active-rest", time: "Buổi tối", task: "Vận động, đi chơi hoặc nghỉ ngơi" },
    ],
    sunday: [
      { id: "languages", time: "Buổi sáng", task: "Tiếng Anh 45 phút, tiếng Trung 20 phút" },
      { id: "meal-prep", time: "Ban ngày", task: "Nấu ăn, mua và sơ chế thực phẩm" },
      { id: "tiktok-review", time: "Buổi tối", task: "Chỉnh hoặc đăng TikTok tối đa 45 phút, tổng kết tuần" },
    ],
  },
};

let defaultPlan;
let plan;
let toastTimer;
let doneState = {};
let accessToken = "";
let tokenExpires = 0;
const DEFAULT_SHEET_ID = "1ufs5q9e4jghKnwqpBTPgQmByX2xRVtvq9bdnbFLxg0Y";
let sheetId = localStorage.getItem("weekly-plan-tracker:sheet-id") || DEFAULT_SHEET_ID;
let clientId = localStorage.getItem("weekly-plan-tracker:client-id") || "";
let writeQueue = Promise.resolve();
let sheetRange = "'Trang tính1'!A1:B2";
let expiryTimer;
let authAttempt = 0;
let authFallbackTimer;
const SESSION_KEY = "weekly-plan-tracker:google-session";

function saveGoogleSession() {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ accessToken, tokenExpires, clientId, sheetId }));
}

function clearGoogleSession() {
  accessToken = "";
  tokenExpires = 0;
  sessionStorage.removeItem(SESSION_KEY);
}

function setConnectionState(connected) {
  clearTimeout(expiryTimer);
  if (connected) {
    expiryTimer = setTimeout(() => {
      restoreGoogleSession();
    }, Math.max(0, tokenExpires - Date.now() - 60000));
  }
}

function sheetUrl() {
  return `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(sheetRange)}`;
}

async function sheetRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error?.message || `Google Sheets HTTP ${response.status}`);
  }
  return response.json();
}

function connectGoogle({ silent = false } = {}) {
  if (!clientId) { if (!silent) openClientDialog(); return; }
  if (!window.google?.accounts?.oauth2) {
    if (!silent) showStatus("Không tải được Google Identity Services.");
    return;
  }
  const attempt = ++authAttempt;
  let answered = false;
  clearTimeout(authFallbackTimer);
  if (silent) authFallbackTimer = setTimeout(() => {
    if (attempt === authAttempt && !answered) openClientDialog();
  }, 8000);
  const client = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    error_callback: () => {
      if (attempt !== authAttempt) return;
      answered = true;
      clearTimeout(authFallbackTimer);
      if (silent) openClientDialog();
    },
    callback: async (result) => {
      if (attempt !== authAttempt) return;
      answered = true;
      clearTimeout(authFallbackTimer);
      if (result.error) { if (silent) openClientDialog(); else showStatus(result.error); return; }
      accessToken = result.access_token;
      tokenExpires = Date.now() + (result.expires_in || 3600) * 1000;
      try { await resolveSheetRange(); await loadSheet(); saveGoogleSession(); setConnectionState(true); showStatus("Đã kết nối Google Sheets."); }
      catch (error) { clearGoogleSession(); if (silent) openClientDialog(); showStatus(`Không đồng bộ được: ${error.message}`); }
    },
  });
  client.requestAccessToken({ prompt: silent ? "none" : "" });
}

async function restoreGoogleSession() {
  if (!clientId) { openClientDialog(); return; }
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    if (saved?.clientId === clientId && saved.sheetId === sheetId && saved.tokenExpires > Date.now() + 60000) {
      accessToken = saved.accessToken;
      tokenExpires = saved.tokenExpires;
      await resolveSheetRange();
      await loadSheet();
      setConnectionState(true);
      return;
    }
  } catch {
    // The cached token may have expired or been revoked. Request a new one below.
  }
  clearGoogleSession();
  // The Identity Services script loads asynchronously, independently of app.js.
  for (let i = 0; i < 40 && !window.google?.accounts?.oauth2; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!window.google?.accounts?.oauth2) {
    openClientDialog();
    showStatus("Không tải được dịch vụ đăng nhập Google. Hãy thử tải lại trang.");
    return;
  }
  connectGoogle({ silent: true });
}

async function resolveSheetRange() {
  const metadata = await sheetRequest(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?fields=sheets(properties(title,index))`);
  const first = metadata.sheets?.map(({ properties }) => properties).sort((a, b) => a.index - b.index)[0];
  if (!first?.title) throw new Error("Bảng tính chưa có trang tính.");
  sheetRange = `'${first.title.replaceAll("'", "''")}'!A1:B2`;
}

function openClientDialog() {
  const dialog = document.querySelector("#oauth-dialog");
  const input = document.querySelector("#oauth-client-id");
  input.value = clientId;
  dialog.querySelector("#oauth-sheet-url").value = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("#oauth-sheet-url").focus();
}

function createClientDialog() {
  const dialog = document.createElement("dialog");
  dialog.id = "oauth-dialog";
  dialog.innerHTML = `
    <form id="oauth-form" method="dialog">
      <h2>Kết nối Google Sheets</h2>
      <label for="oauth-sheet-url">Google Sheet</label>
      <input id="oauth-sheet-url" type="url" required />
      <label for="oauth-client-id">OAuth Client ID</label>
      <input id="oauth-client-id" type="text" autocomplete="off" required
        placeholder="...apps.googleusercontent.com" />
      <p id="oauth-error" role="alert" hidden>URL Google Sheet hoặc OAuth Client ID không hợp lệ.</p>
      <div class="oauth-actions">
        <button type="button" id="oauth-cancel">Hủy</button>
        <button type="submit">Lưu và kết nối</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const input = dialog.querySelector("#oauth-client-id");
  const error = dialog.querySelector("#oauth-error");
  dialog.querySelector("#oauth-cancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  input.addEventListener("input", () => { error.hidden = true; });
  dialog.querySelector("#oauth-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const nextClient = input.value.trim();
    const sheetInput = dialog.querySelector("#oauth-sheet-url");
    const nextSheet = sheetInput.value.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:\/|$)/)?.[1];
    if (!nextSheet || !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(nextClient)) {
      error.hidden = false;
      (nextSheet ? input : sheetInput).focus();
      return;
    }
    if (clientId !== nextClient || sheetId !== nextSheet) clearGoogleSession();
    clientId = nextClient;
    sheetId = nextSheet;
    localStorage.setItem("weekly-plan-tracker:client-id", clientId);
    localStorage.setItem("weekly-plan-tracker:sheet-id", sheetId);
    dialog.close();
    connectGoogle();
  });
}

async function loadSheet() {
  const response = await sheetRequest(sheetUrl());
  const rows = response.values || [];
  const remotePlan = rows.find((row) => row[0] === "plan")?.[1];
  const remoteDone = rows.find((row) => row[0] === "done")?.[1];
  if (remotePlan) plan = validatePlan(JSON.parse(remotePlan));
  else {
    const saved = localStorage.getItem(PLAN_KEY);
    plan = saved ? validatePlan(JSON.parse(saved)) : defaultPlan;
  }
  doneState = remoteDone ? JSON.parse(remoteDone) : readLegacyDone();
  if (!doneState || typeof doneState !== "object" || Array.isArray(doneState)) throw new Error("Dữ liệu hoàn thành không hợp lệ.");
  if (!remotePlan || !remoteDone) await persistSheet();
  localStorage.removeItem(PLAN_KEY);
  localStorage.removeItem(DONE_KEY);
  render();
}

function persistSheet() {
  if (!accessToken || Date.now() >= tokenExpires) return Promise.reject(new Error("Phiên Google đã hết hạn; hãy kết nối lại."));
  const values = [["plan", JSON.stringify(plan)], ["done", JSON.stringify(doneState)]];
  const targetUrl = `${sheetUrl()}?valueInputOption=RAW`;
  const operation = writeQueue.catch(() => {}).then(() => sheetRequest(targetUrl, {
    method: "PUT", body: JSON.stringify({ range: sheetRange, majorDimension: "ROWS", values }),
  }));
  writeQueue = operation;
  return operation;
}

async function updateSheet(mutate) {
  if (!accessToken || Date.now() >= tokenExpires) { setConnectionState(false); showStatus("Hãy kết nối Google Sheets trước khi chỉnh sửa."); return; }
  const previousPlan = plan;
  const previousDone = { ...doneState };
  mutate();
  render();
  try { await persistSheet(); return true; }
  catch (error) { plan = previousPlan; doneState = previousDone; render(); setConnectionState(false); showStatus(`Lưu thất bại: ${error.message}`); return false; }
}

function zonedToday() {
  const now = new Date();
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "short" }).format(now);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(now)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, value]),
  );
  const dayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
  return { year: Number(parts.year), month: Number(parts.month), date: Number(parts.day), dayIndex, day: DAYS[dayIndex] };
}

function calendarDay(offset = 0) {
  const today = zonedToday();
  const date = new Date(Date.UTC(today.year, today.month - 1, today.date + offset));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return {
    key: `${year}-${month}-${day}`,
    short: `${day}/${month}`,
    long: new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", day: "2-digit", month: "long", year: "numeric" }).format(date),
  };
}

function currentWeek() {
  const today = zonedToday();
  const mondayOffset = today.dayIndex === 0 ? -6 : 1 - today.dayIndex;
  return WEEK_ORDER.map((day, index) => ({ day, ...calendarDay(mondayOffset + index) }));
}

function validatePlan(value) {
  if (!value || typeof value !== "object" || !value.schedule || typeof value.schedule !== "object") {
    throw new Error("File cần có thuộc tính schedule.");
  }
  for (const day of DAYS) {
    if (!Array.isArray(value.schedule[day])) throw new Error(`Thiếu danh sách ${day}.`);
    for (const item of value.schedule[day]) {
      if (!item || typeof item.id !== "string" || typeof item.task !== "string" || typeof item.time !== "string") {
        throw new Error(`Mỗi việc trong ${day} cần có id, task và time.`);
      }
    }
    if (new Set(value.schedule[day].map(({ id }) => id)).size !== value.schedule[day].length) {
      throw new Error(`id trong ${day} không được trùng nhau.`);
    }
  }
  return value;
}

function readLegacyDone() {
  try { return JSON.parse(localStorage.getItem(DONE_KEY)) || {}; }
  catch { return {}; }
}

function readDone() { return doneState; }

function setCompleted(dateKey, itemId, completed) {
  const done = doneState;
  const key = `${dateKey}:${itemId}`;
  if (completed) done[key] = true;
  else delete done[key];
}

function showStatus(message) {
  const status = document.querySelector("#import-status");
  status.textContent = message;
  status.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => status.classList.remove("show"), 3200);
}

function renderToday() {
  const today = zonedToday();
  const date = calendarDay();
  const items = plan.schedule[today.day];
  const done = readDone();
  const tasks = document.querySelector("#tasks");

  tasks.replaceChildren();
  document.querySelector("#empty-state").hidden = items.length > 0;

  items.forEach((item, index) => {
    const key = `${date.key}:${item.id}`;
    const label = document.createElement("label");
    label.className = `task${done[key] ? " done" : ""}`;
    const number = document.createElement("span");
    number.className = "task-index";
    number.textContent = String(index + 1).padStart(2, "0");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(done[key]);
    checkbox.setAttribute("aria-label", `Hoàn thành: ${item.task}`);
    const text = document.createElement("strong");
    text.textContent = item.task;
    const time = document.createElement("small");
    time.textContent = item.time;

    checkbox.addEventListener("change", () => {
      updateSheet(() => setCompleted(date.key, item.id, checkbox.checked));
    });
    label.append(number, text, time, checkbox);
    tasks.append(label);
  });

}

function renderWeek() {
  const week = currentWeek();
  const todayKey = calendarDay().key;
  const done = readDone();
  const grid = document.querySelector("#week-grid");
  let total = 0;
  let completed = 0;

  grid.replaceChildren();
  for (const date of week) {
    const items = plan.schedule[date.day];
    const dayCompleted = items.filter(({ id }) => done[`${date.key}:${id}`]).length;
    total += items.length;
    completed += dayCompleted;

    const card = document.createElement("article");
    card.className = `day-card${date.key === todayKey ? " today" : ""}`;
    const head = document.createElement("div");
    head.className = "day-head";
    const title = document.createElement("h3");
    title.textContent = DAY_NAMES[date.day];
    const count = document.createElement("span");
    count.textContent = `${dayCompleted}/${items.length}`;
    head.append(title, count);

    const progress = document.createElement("div");
    progress.className = "day-progress";
    const progressValue = document.createElement("div");
    progressValue.style.width = items.length ? `${(dayCompleted / items.length) * 100}%` : "0%";
    progress.append(progressValue);

    const list = document.createElement("div");
    list.className = "week-tasks";
    for (const item of items) {
      const key = `${date.key}:${item.id}`;
      const label = document.createElement("label");
      label.className = `week-task${done[key] ? " done" : ""}`;
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(done[key]);
      checkbox.setAttribute("aria-label", `${DAY_NAMES[date.day]}: ${item.task}`);
      const text = document.createElement("span");
      text.textContent = item.task;
      checkbox.addEventListener("change", () => {
        updateSheet(() => setCompleted(date.key, item.id, checkbox.checked));
      });
      label.append(checkbox, text);
      list.append(label);
    }
    card.append(head, progress, list);
    grid.append(card);
  }

  const percent = total ? Math.round((completed / total) * 100) : 0;
  document.querySelector("#week-percent").textContent = `${percent}%`;
  document.querySelector("#week-progress-ring").style.setProperty("--progress", `${percent * 3.6}deg`);
  document.querySelector("#week-done").textContent = completed;
  document.querySelector("#week-left").textContent = total - completed;
}

function render() {
  if (document.body.dataset.page === "week") renderWeek();
  else if (document.body.dataset.page === "today") renderToday();
  animatePage();
}

function animatePage() {
  if (!window.gsap || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  gsap.registerPlugin(window.ScrollTrigger);
  gsap.from(".topbar", { y: -24, opacity: 0, duration: 0.7, ease: "power3.out" });
  gsap.from(".stat-card, .manage-card", { y: 32, opacity: 0, stagger: 0.1, duration: 0.7, delay: 0.28, ease: "power3.out" });
  const trigger = document.querySelector(".task-list, .week-grid");
  if (trigger) {
    gsap.from(".task, .day-card", { y: 54, opacity: 0, stagger: 0.07, duration: 0.7, ease: "power2.out", scrollTrigger: { trigger, start: "top 88%" } });
  }
}

document.querySelector("#plan-file")?.addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const imported = validatePlan(JSON.parse(await file.text()));
    await updateSheet(() => { plan = imported; });
  } catch (error) {
    showStatus(`Không import được: ${error.message}`);
  } finally {
    event.target.value = "";
  }
});

document.querySelector("#restore-plan")?.addEventListener("click", () => {
  updateSheet(() => { plan = defaultPlan; });
});

document.querySelector("#reset-all-data")?.addEventListener("click", () => {
  const confirmed = window.confirm("Xóa toàn bộ tiến độ và khôi phục kế hoạch mẫu trên Google Sheets?");
  if (!confirmed) return;
  updateSheet(() => { doneState = {}; plan = defaultPlan; });
});

async function start() {
  try {
    try {
      const response = await fetch("plan.json");
      if (!response.ok) throw new Error("Không tải được plan.json.");
      defaultPlan = validatePlan(await response.json());
    } catch {
      // shortcut: direct file:// access cannot fetch JSON; keep this fallback synchronized with plan.json.
      defaultPlan = validatePlan(BUNDLED_PLAN);
    }
    plan = defaultPlan;
    createClientDialog();
    restoreGoogleSession();
  } catch (error) {
    showStatus(`Không mở được kế hoạch: ${error.message}`);
  }
}

start();
