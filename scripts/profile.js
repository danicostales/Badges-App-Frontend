let loadedBadges = [];

function getHoneycombConfig(galleryWidth) {
  const hexGap = galleryWidth <= 520 ? 10 : 14;
  const minHexWidth = galleryWidth <= 520 ? 72 : 100;
  const maxHexWidth = galleryWidth <= 520 ? 150 : 200;

  // Start with 4/3 and reduce columns on narrow displays.
  const longRowCapacity = galleryWidth <= 420 ? 2 : galleryWidth <= 760 ? 3 : 4;

  const totalGap = hexGap * (longRowCapacity - 1);
  const maxHexWidthByColumns = Math.floor((galleryWidth - totalGap) / longRowCapacity);
  const hexWidth = Math.max(minHexWidth, Math.min(maxHexWidth, maxHexWidthByColumns));
  const hexHeight = Math.round(hexWidth * 1.1547);

  const shortRowCapacity = Math.max(1, longRowCapacity - 1);

  const gridColTrack = (hexWidth + hexGap) / 2;
  const gridColCount = longRowCapacity * 2;
  const gridRowStep = Math.round(hexHeight * 0.75 + hexGap * 0.5);

  return {
    hexWidth,
    hexHeight,
    hexGap,
    longRowCapacity,
    shortRowCapacity,
    gridColTrack,
    gridColCount,
    gridRowStep,
  };
}

function renderHoneycombBadges() {
  const gallery = document.getElementById("hexGallery");
  gallery.innerHTML = "";

  if (!loadedBadges.length) {
    return;
  }

  const config = getHoneycombConfig(gallery.clientWidth || window.innerWidth);
  gallery.style.setProperty("--hex-width", `${config.hexWidth}px`);
  gallery.style.setProperty("--hex-height", `${config.hexHeight}px`);
  gallery.style.setProperty("--hex-gap", `${config.hexGap}px`);
  gallery.style.setProperty("--grid-col-track", `${config.gridColTrack}px`);
  gallery.style.setProperty("--grid-col-count", String(config.gridColCount));
  gallery.style.setProperty("--grid-row-step", `${config.gridRowStep}px`);

  const fragment = document.createDocumentFragment();
  let badgeIndex = 0;
  let row = 1;
  const isSingleBadge = loadedBadges.length === 1;

  while (badgeIndex < loadedBadges.length) {
    const isShortRow = row % 2 === 0;
    const rowCapacity = isShortRow ? config.shortRowCapacity : config.longRowCapacity;
    let colStart = isShortRow ? 2 : 1;

    if (isSingleBadge && row === 1) {
      colStart = Math.floor(config.gridColCount / 2);
    }

    for (let i = 0; i < rowCapacity && badgeIndex < loadedBadges.length; i += 1) {
      const b = loadedBadges[badgeIndex];
      const hex = document.createElement("div");
      hex.className = "hex";
      hex.style.gridRow = String(row);
      hex.style.gridColumn = `${colStart + i * 2} / span 2`;

      const img = document.createElement("img");
      img.src = b.image_url;
      img.alt = b.name || "badge";

      hex.appendChild(img);
      fragment.appendChild(hex);
      badgeIndex += 1;
    }

    row += 1;
  }

  gallery.appendChild(fragment);
}

async function loadBadges() {
  const token = getToken();
  if (!token) {
    redirectToLogin("profile.html");
    return;
  }

  const statusEl = document.getElementById("badges-status");

  try {
    const res = await fetch(`${API}/my-badges`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        redirectToLogin("profile.html");
        return;
      }
      statusEl.textContent = "No se pudieron cargar las medallas. Por favor, inicia sesión de nuevo.";
      statusEl.hidden = false;
      return;
    }

    loadedBadges = await res.json();

    if (!loadedBadges.length) {
      statusEl.textContent = "Aún no tienes medallas.";
      statusEl.hidden = false;
      return;
    }

    statusEl.hidden = true;
    renderHoneycombBadges();
  } catch {
    statusEl.textContent = ERR_NETWORK;
    statusEl.hidden = false;
  }
}

let resizeTimer = null;
window.addEventListener("resize", () => {
  if (!loadedBadges.length) {
    return;
  }

  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    //timeout prevents excesive rendering while resizing window
    renderHoneycombBadges();
  }, 120);
});

function eventCard(eventData) {
  const card = document.createElement("article");
  card.className = "conference-card";

  const title = document.createElement("h3");
  title.textContent = eventData.name;

  const button = document.createElement("button");
  button.className = "conference-enter-btn";
  button.type = "button";
  button.textContent = "Ver progreso";

  card.appendChild(title);
  card.appendChild(button);

  button.addEventListener("click", async () => {
    const token = getToken();
    if (!token) {
      redirectToLogin("profile.html");
      return;
    }

    button.disabled = true;
    button.textContent = "Entrando...";

    try {
      const res = await fetch(`${API}/conference/events/${eventData.slug}/opt-in`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json();
      if (!res.ok) {
        if (isAuthErrorStatus(res.status)) {
          redirectToLogin("profile.html");
          return;
        }
        throw new Error(data.error || "No se pudo entrar al evento.");
      }

      sessionStorage.setItem("activeConferenceSlug", eventData.slug);
      sessionStorage.setItem(`conferenceAccess:${eventData.slug}`, JSON.stringify(data.access || {}));
      location.href = `event-progress.html?event=${encodeURIComponent(eventData.slug)}`;
    } catch (error) {
      button.disabled = false;
      button.textContent = "Ver progreso";
      const statusEl = document.getElementById("conference-status");
      statusEl.hidden = false;
      statusEl.textContent = error instanceof Error ? error.message : ERR_NETWORK;
    }
  });

  return card;
}

async function loadConferencePortal() {
  const token = getToken();
  const statusEl = document.getElementById("conference-status");
  const eventsEl = document.getElementById("conference-events");

  if (!token) {
    return;
  }

  try {
    const res = await fetch(`${API}/conference/events/active`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await res.json();
    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        redirectToLogin("profile.html");
        return;
      }
      statusEl.hidden = false;
      statusEl.textContent = data.error || "No se pudieron cargar las conferencias activas.";
      return;
    }

    const events = data.events || [];
    const sectionEl = document.querySelector(".conference-portal");

    if (!events.length) {
      if (sectionEl) sectionEl.hidden = true;
      return;
    }

    if (sectionEl) sectionEl.hidden = false;
    statusEl.hidden = true;
    eventsEl.innerHTML = "";
    events.forEach((eventData) => {
      eventsEl.appendChild(eventCard(eventData));
    });
  } catch {
    statusEl.hidden = false;
    statusEl.textContent = ERR_NETWORK;
  }
}

const logoutLink = document.getElementById("logout-link");
if (logoutLink) {
  logoutLink.addEventListener("click", () => {
    localStorage.removeItem("token");
  });
}

loadBadges();
loadConferencePortal();
