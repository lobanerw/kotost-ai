
const SUPABASE_URL = "https://mrxxueoqdrqtbslrsbjw.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_1ECYtGs_MCGe4IirZqjgEQ_1Zpdg76P";

const FUNCTION_URL =
  `${SUPABASE_URL}/functions/v1/kotostchat`;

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

const username = localStorage.getItem("kotost_username");

let refreshingPromise = null;

// ========================================
// АВТОРИЗАЦИЯ
// ========================================

if (!accessToken || !refreshToken) {
  window.location.href = "login.html";
}

if (usernameElement) {
  usernameElement.textContent = username || "Пользователь";
}

// ========================================
// ВЫХОД
// ========================================

function logout() {
  localStorage.removeItem("kotost_access_token");
  localStorage.removeItem("kotost_refresh_token");
  localStorage.removeItem("kotost_username");

  window.location.href = "login.html";
}

if (logoutButton) {
  logoutButton.addEventListener("click", logout);
}

// ========================================
// ОБНОВЛЕНИЕ ТОКЕНА
// ========================================

async function refreshSession() {
  if (refreshingPromise) {
    return refreshingPromise;
  }

  refreshingPromise = (async () => {
    if (!refreshToken) {
      logout();
      throw new Error("Нет токена обновления. Войдите заново.");
    }

    let response;

    try {
      response = await fetch(
        `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": SUPABASE_KEY
          },
          body: JSON.stringify({
            refresh_token: refreshToken
          })
        }
      );
    } catch (error) {
      console.error("Refresh network error:", error);
      throw new Error("Не удалось связаться с сервером авторизации.");
    }

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("Некорректный ответ сервера авторизации.");
    }

    if (
      !response.ok ||
      !data.access_token ||
      !data.refresh_token
    ) {
      console.error("Refresh error:", data);
      logout();
      throw new Error("Сессия истекла. Войдите заново.");
    }

    accessToken = data.access_token;
    refreshToken = data.refresh_token;

    localStorage.setItem("kotost_access_token", accessToken);
    localStorage.setItem("kotost_refresh_token", refreshToken);

    return accessToken;
  })();

  try {
    return await refreshingPromise;
  } finally {
    refreshingPromise = null;
  }
}

// ========================================
// АВТОРИЗОВАННЫЕ ЗАПРОСЫ SUPABASE REST
// ========================================

async function authorizedFetch(url, options = {}) {
  const makeRequest = (token) => {
    const headers = new Headers(options.headers || {});

    headers.set("apikey", SUPABASE_KEY);
    headers.set("Authorization", `Bearer ${token}`);

    return fetch(url, {
      ...options,
      headers
    });
  };

  let response;

  try {
    response = await makeRequest(accessToken);
  } catch (error) {
    console.error("Network error:", error);

    throw new Error(
      "Не удалось связаться с сервером. Проверь интернет."
    );
  }

  if (response.status === 401) {
    await refreshSession();

    try {
      response = await makeRequest(accessToken);
    } catch (error) {
      console.error("Retry network error:", error);
      throw new Error("Не удалось повторить запрос.");
    }
  }

  return response;
}

// ========================================
// ЗАГРУЗКА БАЛАНСА
// ========================================

async function loadCredits() {
  const response = await authorizedFetch(
    `${SUPABASE_URL}/rest/v1/rpc/kotost_get_credits`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({})
    }
  );

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("Некорректный ответ сервера баланса.");
  }

  if (!response.ok) {
    console.error("Credits error:", data);

    throw new Error(
      data.message || data.error || "Не удалось загрузить котены."
    );
  }

  if (creditsElement) {
    creditsElement.textContent = `${data.balance} котенов`;
  }

  return data.balance;
}

// ========================================
// ДОБАВЛЕНИЕ СООБЩЕНИЯ
// ========================================

function addMessage(text, type) {
  if (welcome && welcome.isConnected) {
    welcome.remove();
  }

  const message = document.createElement("div");

  message.className = `message ${type}`;
  message.textContent = text;

  messages.appendChild(message);
  messages.scrollTop = messages.scrollHeight;

  return message;
}

// ========================================
// ЗАПРОС К КОТОСТИ AI
// ========================================

async function sendMessage(messageText) {
  async function makeFunctionRequest(token) {
    return fetch(FUNCTION_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain"
      },
      body: JSON.stringify({
        message: messageText,
        model: modelSelect?.value || "kotost-1.1",
        accessToken: token
      })
    });
  }

  let response;

  try {
    response = await makeFunctionRequest(accessToken);
  } catch (error) {
    console.error("Kotost network error:", error);

    throw new Error(
      "Не удалось связаться с Котость AI. Проверь соединение."
    );
  }

  // Если сессия истекла, обновляем токен
  if (response.status === 401) {
    await refreshSession();

    try {
      response = await makeFunctionRequest(accessToken);
    } catch (error) {
      console.error("Kotost retry error:", error);

      throw new Error(
        "Не удалось повторить запрос после обновления сессии."
      );
    }
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      `Некорректный ответ сервера: ${response.status}`
    );
  }

  if (!response.ok) {
    if (
      typeof data.balance === "number" &&
      creditsElement
    ) {
      creditsElement.textContent = `${data.balance} котенов`;
    }

    throw new Error(
      data.error || `Ошибка сервера: ${response.status}`
    );
  }

  if (
    typeof data.answer !== "string" ||
    !data.answer.trim()
  ) {
    throw new Error("ИИ не вернул ответ.");
  }

  if (
    creditsElement &&
    typeof data.balance === "number"
  ) {
    creditsElement.textContent = `${data.balance} котенов`;
  }

  return data.answer;
}

// ========================================
// ОТПРАВКА СООБЩЕНИЯ
// ========================================

if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const messageText = input.value.trim();

    if (!messageText || sendButton.disabled) {
      return;
    }

    addMessage(messageText, "user-message");

    input.value = "";
    input.focus();

    sendButton.disabled = true;
    status.textContent = "Котость AI думает...";

    const loadingMessage = addMessage(
      "Печатает...",
      "ai-message"
    );

    try {
      const answer = await sendMessage(messageText);

      loadingMessage.textContent = answer;
      status.textContent = "";

    } catch (error) {
      loadingMessage.textContent = `Ошибка: ${error.message}`;
      status.textContent = "Не удалось получить ответ.";

      console.error("Kotost AI:", error);

    } finally {
      sendButton.disabled = false;
      input.focus();
      messages.scrollTop = messages.scrollHeight;
    }
  });
}

// ========================================
// ENTER И SHIFT + ENTER
// ========================================

if (input) {
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
}

// ========================================
// ЗАПУСК ЧАТА
// ========================================

async function initializeChat() {
  try {
    await loadCredits();
    status.textContent = "";

  } catch (error) {
    console.error("Chat initialization:", error);
    status.textContent = error.message;
  }
}

initializeChat();
