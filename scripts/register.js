const redirect = new URLSearchParams(window.location.search).get("redirect");
const safeRedirect =
  redirect &&
  !redirect.startsWith("http://") &&
  !redirect.startsWith("https://") &&
  !redirect.startsWith("//")
    ? redirect
    : null;

const loginLink = document.querySelector('.form-footer a[href="login.html"]');
if (loginLink && safeRedirect) {
  loginLink.href = `login.html?redirect=${encodeURIComponent(safeRedirect)}`;
}

document.getElementById("register-form").addEventListener("submit", (e) => {
  e.preventDefault();
  postForm(
    "/auth/register",
    {
      email: document.getElementById("email").value,
      username: document.getElementById("username").value,
      password: document.getElementById("password").value,
    },
    document.getElementById("register-error"),
    () => {
      clearAuth();
      location.href = safeRedirect
        ? `login.html?redirect=${encodeURIComponent(safeRedirect)}`
        : "login.html";
    }
  );
});
