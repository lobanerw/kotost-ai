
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

// Выход из аккаунта
function logout() {
  localStorage.removeItem("kotost_access_token");
  localStorage.removeItem("kotost_refresh_token");
  localStorage.removeItem("kotost_username");

  window.location.href = "login.html";
}

if (!accessToken || !refreshToken) {
  logout();
}

// Отображение пользователя
usernameElement.textContent = username || "Пользователь";

// Обновление токена
async function refreshSession() {
  if (!refreshToken) {
    logout();
    throw new Error("Сессия истекла. Войдите заново.");
  }

  const response = await fetch(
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

  const data = await response.json();

  if (
    !response.ok ||
    !data.access_token ||
    !data.refresh_token
  ) {
    console.error("Session refresh error:", data);
    logout();
    throw new Error("Не удалось обновить сессию. Войдите заново.");
  }

  accessToken = data.access_token;
  refreshToken = data.refresh_token;

  localStorage.setItem("kotost_access_token", accessToken);
  localStorage.setItem("kotost_refresh_token", refreshToken);

  return accessToken;
}

// Запрос с автоматическим обновлением токена
async function authorizedFetch(url, options = {}) {
  const makeRequest = (token) =>
    fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${token}`
      }
    });

  let response = await makeRequest(accessToken);

  if (response.status === 401) {
    await refreshSession();
    response = await makeRequest(accessToken);
  }

  return response;
}

// Загрузка баланса котенов
async function loadCredits() {
  try {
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

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || data.error || "Ошибка загрузки баланса");
    }

    if (creditsElement) {
      creditsElement.textContent =
        `${data.balance} котенов`;
    }

    return data.balance;

  } catch (error) {
    console.error("Kotost credits:", error);

    if (status) {
      status.textContent = "Не удалось загрузить баланс котенов.";
    }

    throw error;
  }
}

// Выход из аккаунта
logoutButton.addEventListener("click", logout);

// Добавление сообщения
function addMessage(text, type) {
  if (welcome) {
    welcome.remove();
  }

  const message = document.createElement("div");
  message.className = `message ${type}`;
  message.textContent = text;

  messages.appendChild(message);
  messages.scrollTop = messages.scrollHeight;

  return message;
}

// Отправка запроса ИИ
async function sendMessage(messageText) {
  const response = await authorizedFetch(FUNCTION_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: messageText,
      model: modelSelect?.value || "kotost-1.1"
    })
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      `Сервер вернул некорректный ответ: ${response.status}`
    );
  }

  if (!response.ok) {
    if (typeof data.balance === "number" && creditsElement) {
      creditsElement.textContent = `${data.balance} котенов`;
    }

    throw new Error(data.error || `Ошибка сервера: ${response.status}`);
  }

  if (typeof data.answer !== "string" || !data.answer.trim()) {
    throw new Error("ИИ не вернул ответ.");
  }

  if (creditsElement && typeof data.balance === "number") {
    creditsElement.textContent = `${data.balance} котенов`;
  }

  return data.answer;
}

// Обработка отправки сообщения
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

  const loadingMessage = addMessage("Печатает...", "ai-message");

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

// Enter отправляет сообщение, Shift + Enter переносит строку
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

// Проверяем сессию и загружаем баланс при запуске
async function initializeChat() {
  try {
    await loadCredits();
    status.textContent = "";
  } catch (error) {
    console.error("Chat initialization:", error);
  }
}

initializeChat();
