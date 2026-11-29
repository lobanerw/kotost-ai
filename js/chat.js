
const SUPABASE_URL = "https://mrxxueoqdrqtbslrsbjw.supabase.co";
const SUPABASE_KEY = "sb_publishable_1ECYtGs_MCGe4IirZqjgEQ_1Zpdg76P";

const FUNCTION_URL =
  "https://mrxxueoqdrqtbslrsbjw.supabase.co/functions/v1/quick-handler";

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

// Имя пользователя
if (usernameElement) {
  usernameElement.textContent =
    localStorage.getItem("kotost_username") || "Пользователь";
}

// Выход из аккаунта
if (logoutButton) {
  logoutButton.addEventListener("click", () => {
    localStorage.removeItem("kotost_access_token");
    localStorage.removeItem("kotost_refresh_token");
    localStorage.removeItem("kotost_username");

    window.location.href = "login.html";
  });
}

// Обновление сессии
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
    if ([400, 401, 403].includes(response.status)) requireLogin();
    throw new Error("Не удалось обновить сессию. Войдите заново.");
  }

  accessToken = data.access_token;
  refreshToken = data.refresh_token;

  localStorage.setItem("kotost_access_token", accessToken);
  localStorage.setItem("kotost_refresh_token", refreshToken);

  return accessToken;
}

// Авторизованный запрос к Supabase REST API
async function authorizedFetch(url, options = {}) {
  const headers = {
    ...(options.headers || {}),
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${accessToken}`
  };

  let response = await fetch(url, {
    ...options,
    headers
  });

  if (response.status === 401) {
    await refreshSession();

    headers.Authorization = `Bearer ${accessToken}`;

    response = await fetch(url, {
      ...options,
      headers
    });
  }

  return response;
}

// Загрузка баланса котенят
async function loadCredits() {
  if (!creditsElement) return;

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
      throw new Error(data.message || data.error || "Не удалось загрузить баланс");
    }

    const balance = Number(typeof data === "number" || typeof data === "string"
      ? data : data?.balance);
    if (!Number.isFinite(balance)) throw new Error("Некорректный баланс");

    creditsElement.textContent =
      `${Number(balance).toLocaleString("ru-RU")} 🧶`;

  } catch (error) {
    console.error("Ошибка баланса:", error);
    creditsElement.textContent = "Баланс недоступен";
  }
}

// Добавление сообщения в чат
function addMessage(role, text) {
  const message = document.createElement("div");

  message.className = `message ${role === "user" ? "user-message" : "ai-message"}`;
  message.textContent = text;

  messages.appendChild(message);
  messages.scrollTop = messages.scrollHeight;

  return message;
}

// Отправка запроса к Kotost AI
async function makeFunctionRequest(messageText, token) {
  return fetch(FUNCTION_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      message: messageText,
      model: modelSelect?.value || "kotost-1.1",
      accessToken: token
    })
  });
}

// Получение ответа от ИИ
async function sendMessage(messageText) {
  accessToken = localStorage.getItem("kotost_access_token");
  let expiresAt = 0;
  try {
    const payload = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    expiresAt = Number(JSON.parse(atob(payload)).exp) * 1000;
  } catch {
    // Некорректный токен восстанавливается через сохранённую сессию.
  }
  if (!expiresAt || expiresAt < Date.now() + 60000) await refreshSession();
  let response = await makeFunctionRequest(messageText, accessToken);

  // Если токен устарел, обновляем его и повторяем запрос
  if (response.status === 401) {
    await refreshSession();
    response = await makeFunctionRequest(messageText, accessToken);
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

// Обработка отправки сообщения
if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (isSending) return;

    const messageText = input.value.trim();

    if (!messageText) return;

    if (messageText.length > 4000) {
      status.textContent = "Сообщение слишком длинное. Максимум 4000 символов.";
      return;
    }

    isSending = true;
    sendButton.disabled = true;

    if (welcome) {
      welcome.style.display = "none";
    }

    addMessage("user", messageText);

    input.value = "";

    const loadingMessage = addMessage("assistant", "🐱 Котость думает...");

    status.textContent = "Отправляем сообщение...";

    try {
      const data = await sendMessage(messageText);

      loadingMessage.textContent = data.answer;

      if (creditsElement && typeof data.balance === "number") {
        creditsElement.textContent =
          `${data.balance.toLocaleString("ru-RU")} 🧶`;
      } else {
        await loadCredits();
      }

      status.textContent =
        `Модель: ${data.model || "Kotost 1.1"} · Стоимость: ${data.cost ?? 10} котенят`;

    } catch (error) {
      console.error("Ошибка чата:", error);

      loadingMessage.textContent =
        `Ошибка: ${error.message}`;

      status.textContent = "Не удалось получить ответ.";

      await loadCredits();

    } finally {
      isSending = false;
      sendButton.disabled = false;
      input.focus();
    }
  });
}

// Enter отправляет сообщение, Shift + Enter переносит строку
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

// Запуск чата
async function initializeChat() {
  await loadCredits();
}

initializeChat();
