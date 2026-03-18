function getEventSlug() {
  const slug = new URLSearchParams(window.location.search).get("event");
  return slug || sessionStorage.getItem("activeConferenceSlug") || "";
}

async function resolveEventSlug(token, currentSlug) {
  if (currentSlug) {
    return currentSlug;
  }

  if (!token) {
    return "";
  }

  try {
    const res = await fetch(`${API}/conference/events/active`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await res.json();
    if (!res.ok) {
      return "";
    }

    const events = data.events || [];
    return events[0]?.slug || "";
  } catch {
    return "";
  }
}

function canAccessConferenceAdmin(access) {
  return access?.is_admin === true;
}

function canAccessStandPanel(access) {
  return access?.is_stand_staff === true;
}

function getAccessibleStands(access) {
  return Array.isArray(access?.stands) ? access.stands.filter((stand) => stand?.stand_code) : [];
}

function standRow(stand) {
  const li = document.createElement("li");
  li.className = `stand-item ${stand.visited ? "is-visited" : ""}`;

  const type = stand.is_required ? "Obligatorio" : `Opcional (+${stand.entries_weight})`;
  const stateLabel = stand.visited ? "Visitado" : "Pendiente";
  const stateClass = stand.visited ? "state-ok" : "state-pending";

  li.innerHTML = `
    <div>
      <p class="stand-name">${stand.name}</p>
      <p class="stand-meta">${type}</p>
    </div>
    <span class="stand-state ${stateClass}">${stateLabel}</span>
  `;

  return li;
}

(async () => {
  const token = getToken();
  let slug = getEventSlug();
  const statusEl = document.getElementById("progress-status");
  const standLinkEl = document.getElementById("go-stand-panel");
  const adminLinkEl = document.getElementById("go-admin-panel");

  // Force hidden state on init to avoid stale UI from cached page snapshots.
  standLinkEl.hidden = true;
  standLinkEl.href = "#";
  adminLinkEl.hidden = true;
  adminLinkEl.href = "#";

  slug = await resolveEventSlug(token, slug);

  if (slug) {
    sessionStorage.setItem("activeConferenceSlug", slug);
  }

  if (!slug) {
    statusEl.hidden = false;
    statusEl.textContent = "No hay conferencia seleccionada. Vuelve al perfil y entra desde una conferencia activa.";
    return;
  }

  if (!token) {
    redirectToLogin(`event-progress.html?event=${slug}`);
    return;
  }

  try {
    const accessRes = await fetch(`${API}/conference/events/${slug}/opt-in`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    const accessData = await accessRes.json();
    if (!accessRes.ok) {
      if (isAuthErrorStatus(accessRes.status)) {
        redirectToLogin(`event-progress.html?event=${slug}`);
        return;
      }
      statusEl.hidden = false;
      statusEl.textContent = accessData.error || "No se pudo validar acceso al evento.";
      return;
    }

    const access = accessData.access || {};
    const accessibleStands = getAccessibleStands(access);

    if (canAccessStandPanel(access) && accessibleStands.length > 0) {
      standLinkEl.hidden = false;
      const firstStand = accessibleStands[0]?.stand_code || "";
      const standQuery = firstStand ? `&stand=${encodeURIComponent(firstStand)}` : "";
      standLinkEl.href = `stand-admin.html?event=${encodeURIComponent(slug)}${standQuery}`;
    }

    if (canAccessConferenceAdmin(access)) {
      adminLinkEl.hidden = false;
      adminLinkEl.href = `conference-admin.html?event=${encodeURIComponent(slug)}`;
    }

    const res = await fetch(`${API}/events/${slug}/progress`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await res.json();
    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        redirectToLogin(`event-progress.html?event=${slug}`);
        return;
      }
      statusEl.hidden = false;
      statusEl.textContent = data.error || "No se pudo cargar el progreso.";
      return;
    }

    document.getElementById("event-title").textContent = `Progreso ${data.event.name}`;

    const reqVisited = data.summary.required_visited;
    const reqTotal = data.summary.required_total;
    const eligible = data.summary.eligible_for_raffle;

    document.getElementById("required-metric").textContent = `${reqVisited}/${reqTotal}`;
    document.getElementById("optional-metric").textContent = `${data.summary.optional_visited}/${data.summary.optional_total}`;
    document.getElementById("entries-metric").textContent = String(data.summary.raffle_entries);
    document.getElementById("status-metric").textContent = eligible ? "Participa" : "Faltan obligatorios";

    const statusCard = document.getElementById("status-metric-card");
    statusCard.classList.toggle("metric-ok", eligible);
    statusCard.classList.toggle("metric-warn", !eligible);

    if (reqTotal > 0) {
      const pct = Math.round((reqVisited / reqTotal) * 100);
      const track = document.getElementById("req-progress-track");
      const fill = document.getElementById("req-progress-fill");
      track.hidden = false;
      fill.style.width = `${pct}%`;
    }

    const listEl = document.getElementById("stands-list");
    listEl.innerHTML = "";
    data.stands.forEach((stand) => listEl.appendChild(standRow(stand)));
    if (data.stands.length > 0) {
      document.getElementById("stands-header").hidden = false;
    }
  } catch {
    statusEl.hidden = false;
    statusEl.textContent = ERR_NETWORK;
  }
})();
