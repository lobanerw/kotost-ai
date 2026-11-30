
const SUPABASE_URL = "https://mrxxueoqdrqtbslrsbjw.supabase.co";
const SUPABASE_KEY = "sb_publishable_1ECYtGs_MCGe4IirZqjgEQ_1Zpdg76P";

const FUNCTION_URL =
  "https://mrxxueoqdrqtbslrsbjw.supabase.co/functions/v1/quick-handler";

const MODEL_NAMES = {
  "kotost-1.1": "Kotost 1.1",
  "kotost-2.1": "Kotost 2.1"
};

const MODEL_COSTS = {
  "kotost-1.1": 10,
  "kotost-2.1": 20
};

const messages = document.getElementById("messages");
const input = document.getElementById("messageInput");
const form = document.getElementById("chatForm");
const sendButton = document.getElementById("sendButton");
const status = document.getElementById("status");
const usernameElement = document.getElementById("username");
const logoutButton = document.getElementById("logoutButton");
const welcome = document.getElementById("welcome");
const creditsElement = document.getElementById("credits");
const modelSelect = document.getElementById("modelSelect");

let accessToken = localStorage.getItem("kotost_access_token");
let refreshToken = localStorage.getItem("kotost_refresh_token");
let isSending = false;
let refreshPromise = null;
let creditsPromise = null;
let balanceVersion = 0;
let displayedBalance = null;

function getSelectedModel() {
  return modelSelect?.value || "kotost-1.1";
}

function updateModelStatus() {
  if (isSending) return;

  const model = getSelectedModel();
  const name = MODEL_NAMES[model] || "Kotost AI";
  const cost = MODEL_COSTS[model];

  status.textContent = cost === undefined
    ? `${name} выбрана`
    : `${name} готова к работе · ${cost} котенят за сообщение`;
}

function balanceCacheKey() {
  try {
    const payload = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const userId = JSON.parse(atob(payload)).sub;
    return userId ? `kotost_balance_${userId}` : null;
  } catch {
    return null;
  }
}

function showBalance(balance, pending = false) {
  if (!creditsElement) return;

  displayedBalance = balance;
  creditsElement.textContent =
    `${balance.toLocaleString("ru-RU")} 🧶${pending ? " ↻" : ""}`;

  creditsElement.title = pending
    ? "Сохранённый баланс. Обновляем данные сервера…"
    : "Баланс котенят. Нажмите, чтобы обновить.";
}

function saveBalance(balance) {
  if (!Number.isFinite(balance)) return;

  balanceVersion++;
  showBalance(balance);

  try {
    const key = balanceCacheKey();
    if (key) {
      localStorage.setItem(key, JSON.stringify({ balance }));
    }
  } catch {
    // Баланс работает и при недоступном хранилище.
  }
}

function hasToken(value) {
  return Boolean(value && value !== "undefined" && value !== "null");
}

function requireLogin() {
  ["kotost_access_token", "kotost_refresh_token", "kotost_username"]
    .forEach((key) => localStorage.removeItem(key));

  window.location.replace("login.html");
}

if (!hasToken(accessToken) || !hasToken(refreshToken)) {
  requireLogin();
}

if (usernameElement) {
  usernameElement.textContent =
    localStorage.getItem("kotost_username") || "Пользователь";
}

if (logoutButton) {
  logoutButton.addEventListener("click", () => {
    localStorage.removeItem("kotost_access_token");
    localStorage.removeItem("kotost_refresh_token");
    localStorage.removeItem("kotost_username");

    window.location.href = "login.html";
  });
}

async function refreshSession() {
  if (refreshPromise) return refreshPromise;

  refreshPromise = performRefresh();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

async function performRefresh() {
  refreshToken = localStorage.getItem("kotost_refresh_token");

  if (!hasToken(refreshToken)) {
    requireLogin();
    throw new Error("Сессия завершена. Войдите заново.");
  }

  const response = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
    {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_KEY
      },
      body: JSON.stringify({
        refresh_token: refreshToken
      })
    }
  );

  const data = await response.json();

  if (!response.ok || !data.access_token || !data.refresh_token) {
    if ([400, 401, 403].includes(response.status)) {
      requireLogin();
    }

    throw new Error("Не удалось обновить сессию. Войдите заново.");
  }

  accessToken = data.access_token;
  refreshToken = data.refresh_token;

  localStorage.setItem("kotost_access_token", accessToken);
  localStorage.setItem("kotost_refresh_token", refreshToken);

  return accessToken;
}

async function authorizedFetch(url, options = {}) {
  const headers = {
    ...(options.headers || {}),
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${accessToken}`
  };

  let response = await fetch(url, {
    ...options,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(12000)
  });

  if (response.status === 401) {
    await refreshSession();

    headers.Authorization = `Bearer ${accessToken}`;

    response = await fetch(url, {
      ...options,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
  }

  return response;
}

async function loadCredits() {
  if (!creditsElement) return;
  if (creditsPromise) return creditsPromise;

  creditsPromise = updateCredits();

  try {
    return await creditsPromise;
  } finally {
    creditsPromise = null;
  }
}

async function updateCredits() {
  const version = balanceVersion;

  if (displayedBalance !== null) {
    showBalance(displayedBalance, true);
  } else {
    creditsElement.textContent = "🐾 Загрузка…";
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await authorizedFetch(
        `${SUPABASE_URL}/rest/v1/rpc/kotost_get_credits`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: "{}"
        }
      );

      const data = await response.json();

      if (!response.ok) {
        const error = new Error(
          data.message || data.error || "Не удалось загрузить баланс"
        );

        error.retryable =
          response.status === 429 || response.status >= 500;

        throw error;
      }

      const balance = Number(
        typeof data === "number" || typeof data === "string"
          ? data
          : data?.balance
      );

      if (!Number.isFinite(balance)) {
        throw new Error("Некорректный баланс");
      }

      if (version === balanceVersion) {
        saveBalance(balance);
      }

      return;

    } catch (error) {
      if (version !== balanceVersion) return;

      if (attempt === 0 && error.retryable !== false) {
        continue;
      }

      console.error("Ошибка баланса:", error);

      if (displayedBalance !== null) {
        creditsElement.textContent =
          `${displayedBalance.toLocaleString("ru-RU")} 🧶 ⚠`;

        creditsElement.title =
          "Сохранённый баланс: сервер не ответил. Нажмите, чтобы повторить.";
      } else {
        creditsElement.textContent = "Повторить загрузку котенят ↻";
        creditsElement.title =
          "Не удалось получить баланс. Нажмите, чтобы повторить.";
      }
    }
  }
}

if (creditsElement) {
  creditsElement.tabIndex = 0;
  creditsElement.setAttribute("role", "button");
  creditsElement.style.cursor = "pointer";

  creditsElement.addEventListener("click", () => {
    void loadCredits();
  });

  creditsElement.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      void loadCredits();
    }
  });
}

function addMessage(role, text) {
  const message = document.createElement("div");

  message.className =
    `message ${role === "user" ? "user-message" : "ai-message"}`;

  message.textContent = text;

  messages.appendChild(message);
  messages.scrollTop = messages.scrollHeight;

  return message;
}

async function makeFunctionRequest(messageText, token, selectedModel) {
  const requestUrl =
    `${FUNCTION_URL}?request_id=${crypto.randomUUID()}`;

  return fetch(requestUrl, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      message: messageText,
      model: selectedModel,
      accessToken: token
    })
  });
}

async function sendMessage(messageText, selectedModel) {
  accessToken = localStorage.getItem("kotost_access_token");

  let expiresAt = 0;

  try {
    const payload =
      accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");

    expiresAt = Number(JSON.parse(atob(payload)).exp) * 1000;
  } catch {
    // Некорректный токен восстанавливается через сохранённую сессию.
  }

  if (!expiresAt || expiresAt < Date.now() + 60000) {
    await refreshSession();
  }

  let response = await makeFunctionRequest(
    messageText,
    accessToken,
    selectedModel
  );

  if (response.status === 401) {
    await refreshSession();

    response = await makeFunctionRequest(
      messageText,
      accessToken,
      selectedModel
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorMessage =
      data.error ||
      data.message ||
      data.msg ||
      `Ошибка сервера: ${response.status}`;

    throw new Error(errorMessage);
  }

  if (!data.answer) {
    throw new Error("Сервер не вернул ответ ИИ.");
  }

  return data;
}

if (modelSelect) {
  modelSelect.addEventListener("change", updateModelStatus);
  updateModelStatus();
}

if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (isSending) return;

    const messageText = input.value.trim();

    if (!messageText) return;

    if (messageText.length > 4000) {
      status.textContent =
        "Сообщение слишком длинное. Максимум 4000 символов.";

      return;
    }

    const selectedModel = getSelectedModel();

    isSending = true;
    sendButton.disabled = true;

    if (modelSelect) {
      modelSelect.disabled = true;
    }

    if (welcome) {
      welcome.style.display = "none";
    }

    addMessage("user", messageText);
    input.value = "";

    const loadingMessage =
      addMessage("assistant", "🐱 Котость думает...");

    status.textContent =
      `${MODEL_NAMES[selectedModel] || "Kotost AI"} отвечает...`;

    try {
      const data = await sendMessage(messageText, selectedModel);

      loadingMessage.textContent = data.answer;

      if (creditsElement && typeof data.balance === "number") {
        saveBalance(data.balance);
      } else {
        void loadCredits();
      }

      status.textContent =
        `Модель: ${data.model || MODEL_NAMES[selectedModel] || "Kotost AI"} · ` +
        `Стоимость: ${data.cost ?? MODEL_COSTS[selectedModel] ?? "?"} котенят`;

    } catch (error) {
      console.error("Ошибка чата:", error);

      const timedOut =
        error.name === "TimeoutError" || error.name === "AbortError";

      loadingMessage.textContent = timedOut
        ? "Ответ не получен за 45 секунд. Ожидание остановлено — можно отправить новое сообщение. Сервер мог продолжить обработку; проверьте баланс перед повтором."
        : `Ошибка: ${error.message}`;

      status.textContent = "Не удалось получить ответ.";

      if (timedOut && !input.value) {
        input.value = messageText;
      }

      void loadCredits();

    } finally {
      isSending = false;
      sendButton.disabled = false;

      if (modelSelect) {
        modelSelect.disabled = false;
      }

      input.focus();

      if (!status.textContent.startsWith("Не удалось")) {
        updateModelStatus();
      }
    }
  });
}

if (input) {
  input.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
}

async function initializeChat() {
  try {
    const key = balanceCacheKey();
    const cached = key && JSON.parse(localStorage.getItem(key));

    if (cached && Number.isFinite(cached.balance)) {
      showBalance(cached.balance, true);
    }
  } catch {
    // Повреждённый кеш заменится ответом сервера.
  }

  updateModelStatus();
  await loadCredits();
}

initializeChat();
