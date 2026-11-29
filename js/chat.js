
const SUPABASE_URL = "https://mrxxueoqdrqtbslrsbjw.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_1ECYtGs_MCGe4IirZqjgEQ_1Zpdg76P";

const FUNCTION_URL =
  `${SUPABASE_URL}/functions/v1/quick-handler`;

const messages = document.getElementById("messages");
const input = document.getElementById("messageInput");
const form = document.getElementById("chatForm");
const sendButton = document.getElementById("sendButton");
const status = document.getElementById("status");
const usernameElement = document.getElementById("username");
const logoutButton = document.getElementById("logoutButton");
const welcome = document.getElementById("welcome");

const accessToken = localStorage.getItem("kotost_access_token");
const username = localStorage.getItem("kotost_username");

// Проверка входа
if (!accessToken) {
  window.location.href = "login.html";
}

// Отображение пользователя
usernameElement.textContent = username || "Пользователь";

// Создание отображения котенов
const creditsElement = document.createElement("span");

creditsElement.textContent = "🐾 Котены: загрузка...";
creditsElement.style.marginLeft = "12px";
creditsElement.style.fontWeight = "bold";

usernameElement.insertAdjacentElement("afterend", creditsElement);

// Получение баланса котенов
async function loadCredits() {
  creditsElement.textContent = "🐾 Котены: загрузка...";

  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/kotost_get_credits`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_KEY,
          "Authorization": `Bearer ${accessToken}`
        },
        body: JSON.stringify({})
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || data.error || "Ошибка загрузки");
    }

    if (typeof data.balance !== "number") {
      throw new Error("Некорректный баланс");
    }

    creditsElement.textContent =
      `🐾 Котены: ${data.balance.toLocaleString("ru-RU")}`;

  } catch (error) {
    creditsElement.textContent = "🐾 Котены: ошибка";
    console.error("Kotost credits:", error);
  }
}

// Загружаем котены при открытии чата
loadCredits();

// Выход из аккаунта
logoutButton.addEventListener("click", () => {
  localStorage.removeItem("kotost_access_token");
  localStorage.removeItem("kotost_refresh_token");
  localStorage.removeItem("kotost_username");

  window.location.href = "index.html";
});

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
  const response = await fetch(FUNCTION_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${accessToken}`
    },
    body: JSON.stringify({
      message: messageText
    })
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(`Сервер вернул некорректный ответ: ${response.status}`);
  }

  if (!response.ok) {
    throw new Error(data.error || `Ошибка сервера: ${response.status}`);
  }

  if (typeof data.answer !== "string" || !data.answer.trim()) {
    throw new Error("ИИ не вернул ответ.");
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
