document.getElementById("forgot-link").addEventListener("click", async (e) => {
  e.preventDefault();
  const email = document.getElementById("email").value;
  const errorEl = document.getElementById("login-error");

  errorEl.hidden = true;

  if (!email) {
    errorEl.textContent = "Introduce tu correo electrónico primero.";
    errorEl.hidden = false;
    return;
  }

  try {
    await fetch(`${API}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    errorEl.textContent = "Si el correo existe, recibirás un enlace para restablecer tu contraseña.";
    errorEl.hidden = false;
  } catch {
    errorEl.textContent = ERR_NETWORK;
    errorEl.hidden = false;
  }
});

const redirect = new URLSearchParams(window.location.search).get("redirect");
const safeRedirect =
  redirect &&
  !redirect.startsWith("http://") &&
  !redirect.startsWith("https://") &&
  !redirect.startsWith("//")
    ? redirect
    : null;

const registerLink = document.querySelector('.form-footer a[href="register.html"]');
if (registerLink && safeRedirect) {
  registerLink.href = `register.html?redirect=${encodeURIComponent(safeRedirect)}`;
}

document.getElementById("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  postForm(
    "/auth/login",
    {
      email: document.getElementById("email").value,
      password: document.getElementById("password").value,
    },
    document.getElementById("login-error"),
    (data) => {
      saveAuth(data);

      if (safeRedirect) {
        location.href = safeRedirect;
        return;
      }

      location.href = "profile.html";
    }
  );
});
