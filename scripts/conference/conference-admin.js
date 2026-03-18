const params = new URLSearchParams(window.location.search);
let eventSlug = params.get("event") || sessionStorage.getItem("activeConferenceSlug") || "";

const pageStatusEl = document.getElementById("admin-page-status");
const metricsEl = document.getElementById("admin-metrics");
const staffListEl = document.getElementById("staff-list");
const standsListEl = document.getElementById("stands-list");
const entriesBodyEl = document.getElementById("entries-body");
const staffCreateFormEl = document.getElementById("staff-create-form");
const staffCreateStatusEl = document.getElementById("staff-create-status");
const standSelectEl = document.getElementById("staff-stand");
const adminCreateFormEl = document.getElementById("admin-create-form");
const adminCreateStatusEl = document.getElementById("admin-create-status");
const adminStandLinkEl = document.getElementById("admin-stand-link");
const adminProgressLinkEl = document.getElementById("admin-progress-link");
const pickWinnerBtnEl = document.getElementById("pick-winner-btn");
const winnerStatusEl = document.getElementById("winner-status");
const winnerResultEl = document.getElementById("winner-result");
const winnerNameEl = document.getElementById("winner-name");
const winnerMetaEl = document.getElementById("winner-meta");
const exportEntriesBtnEl = document.getElementById("export-entries-btn");
const exportStatusEl = document.getElementById("export-status");

// Start hidden until access check resolves current event permissions.
adminStandLinkEl.hidden = true;

let overviewCache = null;
const pickedWinnerIds = new Set();

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getAccessibleStands(access) {
  return Array.isArray(access?.stands) ? access.stands.filter((stand) => stand?.stand_code) : [];
}

function updateEventLinks() {
  if (!eventSlug) return;
  sessionStorage.setItem("activeConferenceSlug", eventSlug);
  adminStandLinkEl.href = `stand-admin.html?event=${encodeURIComponent(eventSlug)}`;
  adminProgressLinkEl.href = `event-progress.html?event=${encodeURIComponent(eventSlug)}`;
}

function setPageStatus(message, isError = false) {
  pageStatusEl.hidden = !message;
  pageStatusEl.textContent = message || "";
  pageStatusEl.style.color = isError ? "#ff9aa9" : "";
}

function setCreateStatus(message, isError = false) {
  staffCreateStatusEl.hidden = !message;
  staffCreateStatusEl.textContent = message || "";
  staffCreateStatusEl.style.color = isError ? "#ff9aa9" : "";
}

function setAdminCreateStatus(message, isError = false) {
  adminCreateStatusEl.hidden = !message;
  adminCreateStatusEl.textContent = message || "";
  adminCreateStatusEl.style.color = isError ? "#ff9aa9" : "";
}

function setWinnerStatus(message, isError = false) {
  winnerStatusEl.hidden = !message;
  winnerStatusEl.textContent = message || "";
  winnerStatusEl.style.color = isError ? "#ff9aa9" : "";
}

function setExportStatus(message, isError = false) {
  exportStatusEl.hidden = !message;
  exportStatusEl.textContent = message || "";
  exportStatusEl.style.color = isError ? "#ff9aa9" : "";
}

function getFilenameFromContentDisposition(value) {
  const headerValue = String(value || "");
  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }

  const plainMatch = headerValue.match(/filename="?([^";]+)"?/i);
  return plainMatch?.[1] || null;
}

async function downloadCsvFromEndpoint(endpointPath, fallbackFileName) {
  const token = getToken();
  if (!token || !eventSlug) {
    setExportStatus("Debes iniciar sesion para exportar.", true);
    return;
  }

  const response = await fetch(`${API}${endpointPath}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    if (isAuthErrorStatus(response.status)) {
      redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
      return;
    }
    let message = "No se pudo exportar el CSV.";
    try {
      const payload = await response.json();
      message = payload.error || message;
    } catch {
      // no-op: fallback message is enough
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const contentDisposition = response.headers.get("content-disposition");
  const filename = getFilenameFromContentDisposition(contentDisposition) || fallbackFileName;

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(blobUrl);
}

function renderWinner(winner) {
  if (!winner) {
    winnerResultEl.hidden = true;
    winnerNameEl.textContent = "";
    winnerMetaEl.textContent = "";
    return;
  }

  const displayName = winner.display_name || winner.username || winner.email || "Sin nombre";
  const metaParts = [`Participaciones ${winner.raffle_entries}`];
  if (winner.email) {
    metaParts.push(winner.email);
  }

  winnerNameEl.textContent = displayName;
  winnerMetaEl.textContent = metaParts.join(" · ");
  winnerResultEl.hidden = false;
}

function renderMetrics(summary) {
  const cards = [
    ["Stands", summary.stands_total],
    ["Staff de stand", summary.total_staff_accounts],
    ["Usuarios con participaciones", summary.total_entries_users],
  ];

  metricsEl.innerHTML = cards
    .map(
      ([label, value]) => `
        <article class="metric">
          <p>${escapeHtml(label)}</p>
          <strong>${escapeHtml(value)}</strong>
        </article>
      `
    )
    .join("");
}

function renderStandOptions(stands) {
  standSelectEl.innerHTML = stands
    .map((stand) => `<option value="${escapeHtml(stand.code)}">${escapeHtml(stand.name)}</option>`)
    .join("");
}

function normalizeRoleLabel(user) {
  if (user.role === "conference_admin") {
    return "Admin conferencia";
  }
  return `Staff ${user.stand_name || "Sin stand"}`;
}

function renderStaff(staffRows) {
  if (!staffRows.length) {
    staffListEl.innerHTML = '<li class="admin-list-item">No hay cuentas con roles asignados todavia.</li>';
    return;
  }

  const grouped = new Map();
  staffRows.forEach((row) => {
    const key = String(row.id);
    if (!grouped.has(key)) {
      grouped.set(key, {
        username: row.username,
        email: row.email,
        roles: new Set(),
      });
    }
    grouped.get(key).roles.add(normalizeRoleLabel(row));
  });

  const users = [...grouped.values()].sort((a, b) => a.username.localeCompare(b.username));
  staffListEl.innerHTML = users
    .map((user) => {
      const roles = [...user.roles]
        .map((role) => `<span class="role-chip">${escapeHtml(role)}</span>`)
        .join("");

      return `
        <li class="admin-list-item">
          <strong>${escapeHtml(user.username)}</strong>
          <div class="admin-subtext">${escapeHtml(user.email)}</div>
          <div class="roles-inline">${roles}</div>
        </li>
      `;
    })
    .join("");
}

function renderStandStaffChips(stand) {
  if (!stand.staff.length) {
    return '<p class="admin-subtext">Sin staff asignado.</p>';
  }

  return stand.staff
    .map(
      (user) => `
        <div class="stand-staff-row">
          <span>${escapeHtml(user.username)} · ${escapeHtml(user.email)}</span>
          <button class="ghost-btn stand-staff-remove-btn" type="button" data-stand-code="${escapeHtml(
            stand.code
          )}" data-staff-email="${escapeHtml(user.email)}">Quitar</button>
        </div>
      `
    )
    .join("");
}

function renderStands(stands) {
  standsListEl.innerHTML = stands
    .map((stand) => {
      const staffHtml = renderStandStaffChips(stand);

      return `
        <li class="admin-list-item stand-card" data-stand-code="${escapeHtml(stand.code)}">
          <div class="stand-card-head">
            <strong>${escapeHtml(stand.name)}</strong>
          </div>
          <div class="admin-subtext">${stand.is_required ? "Obligatorio" : "Opcional"} · peso ${escapeHtml(
            stand.entries_weight
          )}</div>
          <div class="admin-subtext">Medalla vinculada: ${escapeHtml(stand.badge_name || "Sin medalla")}</div>
          <div class="admin-subtext">Visitas unicas: ${escapeHtml(stand.unique_visitors)}</div>

          <div class="stand-staff-editor">
            <h3>Staff de ${escapeHtml(stand.name)}</h3>
            <div class="stand-staff-list">${staffHtml}</div>

            <form class="admin-form-grid stand-staff-add-form" data-stand-code="${escapeHtml(stand.code)}">
              <input type="email" name="email" placeholder="correo@usuario.com" required>
              <button class="ghost-btn" type="submit">Anadir staff</button>
              <p class="status-message" data-stand-staff-status="${escapeHtml(stand.code)}" hidden></p>
            </form>
          </div>
        </li>
      `;
    })
    .join("");
}

function renderEntries(entries) {
  if (!entries.length) {
    entriesBodyEl.innerHTML = '<tr><td colspan="4">Aun no hay participaciones acumuladas.</td></tr>';
    return;
  }

  entriesBodyEl.innerHTML = entries
    .map(
      (entry) => `
        <tr>
          <td>
            <strong>${escapeHtml(entry.display_name || entry.username || entry.email || "Sin nombre")}</strong>
            <div class="admin-subtext">${escapeHtml(entry.email || "")}</div>
          </td>
          <td>${escapeHtml(entry.required_visited)}/${escapeHtml(entry.required_total)}</td>
          <td>${escapeHtml(entry.optional_entries)}</td>
          <td>${escapeHtml(entry.raffle_entries)}</td>
        </tr>
      `
    )
    .join("");
}

function setInlineStatus(attrName, standCode, message, isError = false) {
  const el = standsListEl.querySelector(`[${attrName}="${CSS.escape(standCode)}"]`);
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || "";
  el.style.color = isError ? "#ff9aa9" : "";
}

async function loadOverview() {
  const token = getToken();
  if (!token) {
    redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
    return;
  }

  try {
    if (!eventSlug) {
      const activeRes = await fetch(`${API}/conference/events/active`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const activeData = await activeRes.json();
      if (!activeRes.ok) {
        if (isAuthErrorStatus(activeRes.status)) {
          redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
          return;
        }
        setPageStatus(activeData.error || "No se pudieron cargar eventos activos.", true);
        return;
      }

      const adminEvent = (activeData.events || []).find((eventItem) => eventItem.can_access_admin);
      if (!adminEvent) {
        setPageStatus("No tienes permisos de administracion en ningun evento activo.", true);
        return;
      }

      eventSlug = adminEvent.slug;
    }

    updateEventLinks();

    const meRes = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const meData = await meRes.json();

    if (!meRes.ok) {
      redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
      return;
    }

    const accessRes = await fetch(`${API}/conference/events/${eventSlug}/opt-in`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const accessData = await accessRes.json();

    if (!accessRes.ok) {
      if (isAuthErrorStatus(accessRes.status)) {
        redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
        return;
      }
      setPageStatus(accessData.error || "No se pudo validar el acceso al evento.", true);
      return;
    }

    if (accessData.destination !== "admin") {
      if (accessData.destination === "stand") {
        location.href = `stand-admin.html?event=${encodeURIComponent(eventSlug)}`;
        return;
      }
      location.href = `event-progress.html?event=${encodeURIComponent(eventSlug)}`;
      return;
    }

    adminStandLinkEl.hidden = getAccessibleStands(accessData.access).length === 0;

    saveAuth({ token, user: { ...meData.user, role: "conference_admin" } });

    const overviewRes = await fetch(`${API}/admin/events/${eventSlug}/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const overviewData = await overviewRes.json();

    if (!overviewRes.ok) {
      if (isAuthErrorStatus(overviewRes.status)) {
        redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
        return;
      }
      setPageStatus(overviewData.error || "No se pudo cargar la administracion.", true);
      return;
    }

    overviewCache = overviewData;
    setPageStatus("");
    renderMetrics(overviewData.summary);
    renderStandOptions(overviewData.stands);
    renderStaff(overviewData.staff);
    renderStands(overviewData.stands);
    renderEntries(overviewData.entries);
  } catch (error) {
    setPageStatus(error instanceof Error ? error.message : ERR_NETWORK, true);
  }
}

staffCreateFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = getToken();
  setCreateStatus("");

  try {
    const res = await fetch(`${API}/admin/events/${eventSlug}/staff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        email: document.getElementById("staff-email").value.trim(),
        stand_code: standSelectEl.value,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
        return;
      }
      setCreateStatus(data.error || "No se pudo vincular el staff.", true);
      return;
    }

    staffCreateFormEl.reset();
    if (overviewCache) {
      standSelectEl.value = overviewCache.stands[0]?.code || "";
    }
    setCreateStatus(`Staff vinculado: ${data.staff.username} en ${data.staff.stand_name}.`);
    await loadOverview();
  } catch {
    setCreateStatus(ERR_NETWORK, true);
  }
});

adminCreateFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = getToken();
  setAdminCreateStatus("");

  try {
    const payload = {
      email: document.getElementById("admin-email").value.trim(),
    };

    const res = await fetch(`${API}/admin/events/${eventSlug}/admins`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
        return;
      }
      setAdminCreateStatus(data.error || "No se pudo promover el administrador.", true);
      return;
    }

    adminCreateFormEl.reset();
    setAdminCreateStatus(`Administrador promovido: ${data.admin.username}.`);
    await loadOverview();
  } catch {
    setAdminCreateStatus(ERR_NETWORK, true);
  }
});

standsListEl.addEventListener("click", async (event) => {
  const removeBtn = event.target.closest(".stand-staff-remove-btn");
  if (!removeBtn) return;

  const standCode = removeBtn.dataset.standCode;
  const staffEmail = removeBtn.dataset.staffEmail;
  if (!standCode || !staffEmail) return;

  removeBtn.disabled = true;
  setInlineStatus("data-stand-staff-status", standCode, "Quitando staff...");

  try {
    const res = await fetch(`${API}/admin/events/${eventSlug}/stands/${encodeURIComponent(standCode)}/staff`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getToken()}`,
      },
      body: JSON.stringify({ email: staffEmail }),
    });

    const data = await res.json();
    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
        return;
      }
      setInlineStatus("data-stand-staff-status", standCode, data.error || "No se pudo quitar el staff.", true);
      removeBtn.disabled = false;
      return;
    }

    setInlineStatus("data-stand-staff-status", standCode, "Staff eliminado.");
    await loadOverview();
  } catch {
    setInlineStatus("data-stand-staff-status", standCode, ERR_NETWORK, true);
    removeBtn.disabled = false;
  }
});

standsListEl.addEventListener("submit", async (event) => {
  const addStaffForm = event.target.closest(".stand-staff-add-form");
  if (addStaffForm) {
    event.preventDefault();
    const standCode = addStaffForm.dataset.standCode;
    if (!standCode) return;

    const formData = new FormData(addStaffForm);
    const email = String(formData.get("email") || "").trim();
    setInlineStatus("data-stand-staff-status", standCode, "Anadiendo staff...");

    try {
      const res = await fetch(`${API}/admin/events/${eventSlug}/stands/${encodeURIComponent(standCode)}/staff`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (isAuthErrorStatus(res.status)) {
          redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
          return;
        }
        setInlineStatus("data-stand-staff-status", standCode, data.error || "No se pudo anadir staff.", true);
        return;
      }

      addStaffForm.reset();
      setInlineStatus("data-stand-staff-status", standCode, "Staff anadido.");
      await loadOverview();
    } catch {
      setInlineStatus("data-stand-staff-status", standCode, ERR_NETWORK, true);
    }
  }
});

pickWinnerBtnEl.addEventListener("click", async () => {
  const token = getToken();
  if (!token || !eventSlug) {
    setWinnerStatus("Debes iniciar sesion para elegir ganador.", true);
    return;
  }

  pickWinnerBtnEl.disabled = true;
  setWinnerStatus("Eligiendo ganador...");

  try {
    const res = await fetch(`${API}/admin/events/${eventSlug}/pick-winner`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        exclude_user_ids: [...pickedWinnerIds],
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        redirectToLogin(eventSlug ? `conference-admin.html?event=${eventSlug}` : "conference-admin.html");
        return;
      }
      if (data.code === "no_eligible_entries" && pickedWinnerIds.size > 0) {
        pickedWinnerIds.clear();
        setWinnerStatus(
          "Se agotaron los participantes no repetidos. Vuelve a pulsar para reiniciar el bombo.",
          true
        );
      } else {
        setWinnerStatus(data.error || "No se pudo elegir ganador.", true);
      }
      return;
    }

    pickedWinnerIds.add(data.winner.user_id);
    renderWinner(data.winner);
    setWinnerStatus(`Ganador seleccionado entre ${data.pool.candidates} candidatos.`);
  } catch {
    setWinnerStatus(ERR_NETWORK, true);
  } finally {
    pickWinnerBtnEl.disabled = false;
  }
});

exportEntriesBtnEl.addEventListener("click", async () => {
  exportEntriesBtnEl.disabled = true;
  setExportStatus("Exportando participantes y pesos...");

  try {
    await downloadCsvFromEndpoint(
      `/admin/events/${encodeURIComponent(eventSlug)}/export/entries.csv`,
      "raffle-entries.csv"
    );
    setExportStatus("Participantes y pesos exportados correctamente.");
  } catch (error) {
    setExportStatus(error instanceof Error ? error.message : ERR_NETWORK, true);
  } finally {
    exportEntriesBtnEl.disabled = false;
  }
});

updateEventLinks();
loadOverview();
