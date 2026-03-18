const API = "/api";
const ERR_NETWORK = "Error de red. Por favor, comprueba tu conexión.";
const DEFAULT_AUTH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_FORM_ERROR = "Algo salió mal. Por favor, inténtalo de nuevo.";
const AUTH_STORAGE_KEY = "token";

function hideError(errorEl) {
  if (!errorEl) return;
  errorEl.hidden = true;
}

function showError(errorEl, message) {
  if (!errorEl) return;
  errorEl.textContent = message;
  errorEl.hidden = false;
}

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// ── Shared form helper ────────────────────────────────────────────────────────
async function postForm(endpoint, body, errorEl, onSuccess) {
  hideError(errorEl);
  try {
    const res = await fetch(`${API}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await parseJsonSafe(res);

    if (!res.ok) {
      showError(errorEl, data.error || DEFAULT_FORM_ERROR);
      return;
    }

    if (typeof onSuccess === "function") {
      onSuccess(data);
    }
  } catch {
    showError(errorEl, ERR_NETWORK);
  }
}

// ── Token helpers ─────────────────────────────────────────────────────────────
function parseJwtPayload(token) {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length < 2) return null;

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

function getTokenExpiryFromJwt(token) {
  const payload = parseJwtPayload(token);
  if (!payload || typeof payload.exp !== "number") return null;
  return payload.exp * 1000;
}

function buildAuthItem(authPayload) {
  const now = Date.now();
  const jwtExpiry = getTokenExpiryFromJwt(authPayload.token);
  return {
    token: authPayload.token,
    user: authPayload.user || null,
    expiry: jwtExpiry && jwtExpiry > now ? jwtExpiry : now + DEFAULT_AUTH_TTL_MS,
  };
}

function parseStoredAuth() {
  const itemStr = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!itemStr) return null;

  try {
    return JSON.parse(itemStr);
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

function isStoredAuthValid(item) {
  return !!item && typeof item.token === "string" && typeof item.expiry === "number";
}

function saveAuth(authPayload) {
  const item = buildAuthItem(authPayload);
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(item));
}

function saveToken(token) {
  saveAuth({ token, user: null });
}

function getAuth() {
  const item = parseStoredAuth();

  if (!isStoredAuthValid(item)) {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }

  if (Date.now() > item.expiry) {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }

  return item;
}

function getToken() {
  const auth = getAuth();
  return auth ? auth.token : null;
}

function getAuthUser() {
  const auth = getAuth();
  return auth ? auth.user : null;
}

function clearAuth() {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}

function getCurrentRelativePath() {
  const currentFile = window.location.pathname.split("/").pop() || "profile.html";
  return `${currentFile}${window.location.search || ""}`;
}

function buildLoginRedirectUrl(redirectPath) {
  const target = redirectPath || getCurrentRelativePath();
  return `login.html?redirect=${encodeURIComponent(target)}`;
}

function redirectToLogin(redirectPath) {
  clearAuth();
  window.location.href = buildLoginRedirectUrl(redirectPath);
}

function isAuthErrorStatus(statusCode) {
  return statusCode === 401;
}
