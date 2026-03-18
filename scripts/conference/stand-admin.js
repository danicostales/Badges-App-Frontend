const QR_RETRY_DELAY_MS = 5000;
const fullscreenMode = new URLSearchParams(window.location.search).get("fullscreen") === "1";
const queryEventSlug = new URLSearchParams(window.location.search).get("event") || "";
const queryStandCode = new URLSearchParams(window.location.search).get("stand") || "";

const statusEl = document.getElementById("admin-status");
const sessionEl = document.getElementById("stand-session");
const outputEl = document.getElementById("qr-output");
const claimUrlEl = document.getElementById("claim-url");
const countdownEl = document.getElementById("countdown");
const countdownRowEl = document.getElementById("countdown-row");
const rotationStatusEl = document.getElementById("rotation-status");
const qrImageEl = document.getElementById("qr-image");
const sessionStandNameEl = document.getElementById("session-stand-name");
const sessionStandMetaEl = document.getElementById("session-stand-meta");
const standSelectorEl = document.getElementById("stand-selector");
const fullscreenLinkEl = document.getElementById("fullscreen-link");
const manualRefreshBtn = document.getElementById("manual-refresh-btn");
const logoutBtn = document.getElementById("logout-btn");
const standAdminLinkEl = document.getElementById("stand-admin-link");
const standProgressLinkEl = document.getElementById("stand-progress-link");

// Start hidden until access check resolves current event permissions.
standAdminLinkEl.hidden = true;

let currentUser = getAuthUser();
let currentEventSlug = queryEventSlug || sessionStorage.getItem("activeConferenceSlug") || "";
let currentQr = null;
let countdownIntervalId = null;
let refreshTimeoutId = null;
let isGenerating = false;

if (fullscreenMode) {
  document.body.classList.add("stand-fullscreen-mode");
}

ensureProgressLink();

function getStandStorageKey(eventSlug) {
  return `activeStandCode:${eventSlug}`;
}

function buildStandAdminUrl() {
  const params = new URLSearchParams();
  if (fullscreenMode) params.set("fullscreen", "1");
  if (currentEventSlug) params.set("event", currentEventSlug);
  const standCode = getSelectedStandCode() || queryStandCode;
  if (standCode) params.set("stand", standCode);
  const qs = params.toString();
  return `stand-admin.html${qs ? `?${qs}` : ""}`;
}

function updateEventLinks() {
  if (!currentEventSlug) return;
  sessionStorage.setItem("activeConferenceSlug", currentEventSlug);
  standAdminLinkEl.href = `conference-admin.html?event=${encodeURIComponent(currentEventSlug)}`;
  standProgressLinkEl.href = `event-progress.html?event=${encodeURIComponent(currentEventSlug)}`;
}

function resolveKnownEventSlug() {
  return currentEventSlug || currentUser?.event_slug || sessionStorage.getItem("activeConferenceSlug") || "";
}

function ensureProgressLink() {
  const slug = resolveKnownEventSlug();
  if (!slug) return false;

  currentEventSlug = slug;
  sessionStorage.setItem("activeConferenceSlug", slug);
  standProgressLinkEl.href = `event-progress.html?event=${encodeURIComponent(slug)}`;
  return true;
}

function getSelectedStandCode() {
  return standSelectorEl.value || queryStandCode || "";
}

function clearTimers() {
  if (countdownIntervalId) {
    clearInterval(countdownIntervalId);
    countdownIntervalId = null;
  }
  if (refreshTimeoutId) {
    clearTimeout(refreshTimeoutId);
    refreshTimeoutId = null;
  }
}

function setStatus(message, isError = false) {
  statusEl.hidden = !message;
  statusEl.textContent = message || "";
  statusEl.style.color = isError ? "#ff9aa9" : "";
}

function setRotationStatus(message = "") {
  if (!rotationStatusEl) return;
  rotationStatusEl.textContent = message;
}

function handleAuthFailure() {
  clearCurrentSession();
  redirectToLogin(buildStandAdminUrl());
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  let data = {};

  try {
    data = await res.json();
  } catch {
    data = {};
  }

  return { res, data };
}

function setGeneratingState(generating) {
  isGenerating = generating;
  manualRefreshBtn.disabled = generating;
  manualRefreshBtn.textContent = generating ? "Generando..." : "Regenerar ahora";
}

function clearCurrentSession() {
  clearTimers();
  currentQr = null;
  currentUser = null;
  clearAuth();
  sessionEl.hidden = true;
  outputEl.hidden = true;
  countdownEl.textContent = "--";
  countdownRowEl.hidden = false;
  claimUrlEl.textContent = "";
  claimUrlEl.removeAttribute("href");
  qrImageEl.removeAttribute("src");
  standSelectorEl.innerHTML = "";
  setRotationStatus("");
  setStatus("");
}

function updateFullscreenLink() {
  let href = "stand-admin.html?fullscreen=1";
  const standCode = getSelectedStandCode();
  if (currentEventSlug) {
    href += `&event=${encodeURIComponent(currentEventSlug)}`;
  }
  if (standCode) {
    href += `&stand=${encodeURIComponent(standCode)}`;
  }
  fullscreenLinkEl.dataset.href = href;
}

function updateCountdown() {
  if (currentQr?.persistent) {
    countdownEl.textContent = "--";
    return;
  }
  if (!currentQr?.expiresAt) {
    countdownEl.textContent = "--";
    return;
  }
  const remainingMs = currentQr.expiresAt.getTime() - Date.now();
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  countdownEl.textContent = `${seconds} s`;
  if (seconds === 0) {
    setRotationStatus("Caducado. Generando QR nuevo...");
  }
}

function renderStandSelector(stands) {
  standSelectorEl.innerHTML = "";
  stands.forEach((stand) => {
    const option = document.createElement("option");
    option.value = stand.stand_code;
    option.textContent = stand.stand_name;
    standSelectorEl.appendChild(option);
  });

  const stored = localStorage.getItem(getStandStorageKey(currentEventSlug));
  const preferred = queryStandCode || stored;
  const canUsePreferred = stands.some((s) => s.stand_code === preferred);
  const selected = canUsePreferred ? preferred : stands[0]?.stand_code || "";
  standSelectorEl.value = selected;
}

function renderQr(data) {
  const persistent = Boolean(data.qr_persistent) || !data.expires_at;
  currentQr = {
    expiresAt: persistent ? null : new Date(data.expires_at),
    persistent,
  };

  sessionStandNameEl.textContent = data.stand_name || "Stand";
  sessionStandMetaEl.textContent = currentUser.event_name || currentEventSlug;
  claimUrlEl.href = data.claim_url;
  claimUrlEl.textContent = data.claim_url;
  countdownRowEl.hidden = currentQr.persistent;
  countdownEl.textContent = currentQr.persistent ? "--" : `${data.ttl_seconds || 0} s`;
  qrImageEl.src = `https://api.qrserver.com/v1/create-qr-code/?size=720x720&data=${encodeURIComponent(data.claim_url)}`;
  outputEl.hidden = false;

  clearTimers();
  updateCountdown();
  setRotationStatus("");
  if (!currentQr.persistent) {
    countdownIntervalId = setInterval(updateCountdown, 1000);
    refreshTimeoutId = setTimeout(() => {
      setRotationStatus("Tiempo agotado. Regenerando...");
      void generateQr();
    }, Math.max(250, currentQr.expiresAt.getTime() - Date.now() + 250));
  }
}

async function generateQr() {
  if (!currentUser || isGenerating) return;

  const authToken = getToken();
  if (!authToken) {
    handleAuthFailure();
    return;
  }

  const standCode = getSelectedStandCode();
  if (!standCode) {
    setStatus("No hay stand seleccionado.", true);
    return;
  }

  localStorage.setItem(getStandStorageKey(currentEventSlug), standCode);
  updateFullscreenLink();
  setGeneratingState(true);

  try {
    const { res, data } = await fetchJson(`${API}/events/${currentEventSlug}/stands/qr/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ stand_code: standCode }),
    });

    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        handleAuthFailure();
        return;
      }
      throw new Error(data.error || "No se pudo generar el QR del stand.");
    }

    setStatus("");
    renderQr(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : ERR_NETWORK;
    setStatus(message, true);
    setRotationStatus(`Error regenerando QR. Reintento en ${QR_RETRY_DELAY_MS / 1000} s...`);
    clearTimers();
    refreshTimeoutId = setTimeout(() => {
      void generateQr();
    }, QR_RETRY_DELAY_MS);
  } finally {
    setGeneratingState(false);
  }
}

function showSessionForUser(user) {
  currentUser = user;
  sessionEl.hidden = false;
  renderStandSelector(user.stands || []);
  updateEventLinks();
  updateFullscreenLink();
}

async function resolveEventSlugFromActiveEvents(token) {
  if (currentEventSlug) return currentEventSlug;

  const { res, data } = await fetchJson(`${API}/conference/events/active`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    if (isAuthErrorStatus(res.status)) {
      handleAuthFailure();
      return null;
    }
    throw new Error(data.error || "No se pudieron cargar los eventos activos.");
  }

  const standEvents = (data.events || []).filter((eventItem) => eventItem.stand_count > 0);
  if (!standEvents.length) {
    throw new Error("No tienes permisos de stand en ningun evento activo.");
  }

  currentEventSlug = standEvents[0].slug;
  return currentEventSlug;
}

async function bootstrapFromToken() {
  const token = getToken();
  if (!token) {
    redirectToLogin(buildStandAdminUrl());
    return;
  }

  try {
    const { res: meRes, data: meData } = await fetchJson(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!meRes.ok) {
      handleAuthFailure();
      return;
    }

    const resolvedEvent = await resolveEventSlugFromActiveEvents(token);
    if (!resolvedEvent) {
      return;
    }

    const { res: accessRes, data: accessData } = await fetchJson(`${API}/conference/events/${currentEventSlug}/opt-in`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!accessRes.ok) {
      if (isAuthErrorStatus(accessRes.status)) {
        handleAuthFailure();
        return;
      }
      setStatus(accessData.error || "No tienes acceso a este evento.", true);
      return;
    }

    if (!accessData.access?.is_stand_staff) {
      if (accessData.access?.is_admin) {
        location.href = `conference-admin.html?event=${encodeURIComponent(currentEventSlug)}`;
        return;
      }
      location.href = `event-progress.html?event=${encodeURIComponent(currentEventSlug)}`;
      return;
    }

    standAdminLinkEl.hidden = !Boolean(accessData.access?.is_admin);

    const sessionUser = {
      id: meData.user.id,
      email: meData.user.email,
      username: meData.user.username,
      event_slug: accessData.event.slug,
      event_name: accessData.event.name,
      role: accessData.access.role,
      stands: accessData.access.stands || [],
    };

    saveAuth({ token, user: sessionUser });
    showSessionForUser(sessionUser);
    await generateQr();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : ERR_NETWORK, true);
  }
}

standSelectorEl.addEventListener("change", () => {
  setRotationStatus("Cambiando de stand y regenerando QR...");
  void generateQr();
});

manualRefreshBtn.addEventListener("click", () => {
  setRotationStatus("Regenerando QR manualmente...");
  void generateQr();
});

standProgressLinkEl.addEventListener("click", (event) => {
  if (ensureProgressLink()) {
    return;
  }

  event.preventDefault();
  setStatus("No se pudo resolver el evento activo para mostrar el progreso.", true);
});

fullscreenLinkEl.addEventListener("click", async () => {
  const targetHref = fullscreenLinkEl.dataset.href || "stand-admin.html?fullscreen=1";

  if (!fullscreenMode) {
    location.href = targetHref;
    return;
  }

  if (!document.fullscreenElement) {
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      // Ignore: browser can block fullscreen if gesture constraints are not met.
    }
  }
});

logoutBtn.addEventListener("click", () => {
  clearCurrentSession();
});

bootstrapFromToken();
