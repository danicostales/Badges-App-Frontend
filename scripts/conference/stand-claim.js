const PENDING_STAND_TOKEN_KEY = "pending-stand-claim-token";

function getClaimTokenFromLocation() {
  const queryParams = new URLSearchParams(window.location.search);
  const hashText = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashText);

  const tokenCandidates = [
    queryParams.get("token"),
    queryParams.get("qr"),
    hashParams.get("token"),
    hashParams.get("qr"),
  ];

  const clean = tokenCandidates
    .map((value) => String(value || "").trim())
    .find((value) => value.length > 0);

  if (clean) {
    return clean;
  }

  const pathMatch = window.location.pathname.match(/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i);
  return pathMatch ? pathMatch[1] : "";
}

(async () => {
  const statusEl = document.getElementById("claim-status");
  const tokenFromQuery = getClaimTokenFromLocation();
  const token = tokenFromQuery || localStorage.getItem(PENDING_STAND_TOKEN_KEY);
  const authToken = getToken();

  if (!token) {
    statusEl.textContent = "QR no valido o incompleto.";
    return;
  }

  if (!authToken) {
    localStorage.setItem(PENDING_STAND_TOKEN_KEY, token);
    redirectToLogin(`stand-claim.html?token=${token}`);
    return;
  }

  try {
    const res = await fetch(`${API}/stands/qr/claim`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ token }),
    });

    const data = await res.json();
    if (!res.ok) {
      if (isAuthErrorStatus(res.status)) {
        localStorage.setItem(PENDING_STAND_TOKEN_KEY, token);
        redirectToLogin(`stand-claim.html?token=${token}`);
        return;
      }
      if (data.code === "stand_qr_invalid_or_expired") {
        statusEl.textContent = "Este QR no es valido o ya caduco. Pide al staff del stand que regenere uno nuevo.";
      } else {
        statusEl.textContent = data.error || "No se pudo reclamar la insignia.";
      }
      return;
    }

    localStorage.removeItem(PENDING_STAND_TOKEN_KEY);

    if (data.event_slug) {
      sessionStorage.setItem("activeConferenceSlug", data.event_slug);
    }

    if (data.already_registered) {
      if (data.badge_name) {
        statusEl.textContent = `Ya tenias reclamada la insignia ${data.badge_name}.`;
      } else {
        statusEl.textContent = `Este punto ya estaba registrado: ${data.stand_name}.`;
      }
      return;
    }

    if (data.badge_name) {
      statusEl.textContent = `Insignia reclamada correctamente: ${data.badge_name}.`;
    } else {
      statusEl.textContent = `Punto registrado correctamente: ${data.stand_name}.`;
    }

    setTimeout(() => {
      if (data.event_slug) {
        window.location.href = `event-progress.html?event=${encodeURIComponent(data.event_slug)}`;
        return;
      }
      window.location.href = "profile.html";
    }, 1800);
  } catch {
    statusEl.textContent = ERR_NETWORK;
  }
})();
