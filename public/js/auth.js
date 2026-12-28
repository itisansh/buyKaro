import { apiRequest } from "./api.js";

function syncAdminLink(isAdmin) {
  const navLinks = document.getElementById("nav-links");
  if (!navLinks) return;

  let adminLink = document.getElementById("admin-nav-link");
  if (!isAdmin) {
    if (adminLink) adminLink.remove();
    return;
  }

  if (adminLink) return;
  adminLink = document.createElement("a");
  adminLink.href = "/admin";
  adminLink.id = "admin-nav-link";
  adminLink.className = "nav-link";
  adminLink.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7l7-4Z"/><path d="M9.5 12l1.8 1.8L15 10"/></svg>Admin`;

  const authLinks = document.getElementById("auth-links");
  if (authLinks) navLinks.insertBefore(adminLink, authLinks);
  else navLinks.appendChild(adminLink);

  adminLink.addEventListener("click", () => {
    navLinks.classList.remove("open");
    document.getElementById("hamburger-btn")?.classList.remove("active");
  });
}

// Checks if a session is active and toggles the navbar accordingly.
async function checkAuth() {
  const res = await apiRequest("/auth/me");
  const authLinks = document.getElementById("auth-links");
  const userInfo = document.getElementById("user-info");
  const userEmailSpan = document.getElementById("user-email");
  const isAdmin = Boolean(res.ok && res.userWithoutPassword?.role === "admin");

  if (res.ok && res.userWithoutPassword) {
    if (authLinks) authLinks.style.display = "none";
    if (userInfo) userInfo.style.display = "inline-flex";
    if (userEmailSpan) userEmailSpan.textContent = res.userWithoutPassword.email;
  } else {
    if (authLinks) authLinks.style.display = "inline-flex";
    if (userInfo) userInfo.style.display = "none";
  }
  syncAdminLink(isAdmin);
  return res.ok;
}

async function handleLogin() {
  const loginBtn = document.getElementById("login-btn");
  if (loginBtn?.disabled) return;

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const errorBox = document.getElementById("login-error");
  errorBox.style.display = "none";

  if (loginBtn) loginBtn.disabled = true;
  let redirecting = false;
  try {
    const res = await apiRequest("/auth/login", "POST", { email, password });
    if (res.ok) {
      redirecting = true;
      window.location.href = "/home";
    } else {
      document.getElementById("login-error-text").textContent = res.message || "Login failed.";
      errorBox.style.display = "flex";
    }
  } finally {
    if (loginBtn && !redirecting) loginBtn.disabled = false;
  }
}

async function handleSignup() {
  const signupBtn = document.getElementById("signup-btn");
  if (signupBtn?.disabled) return;

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const errorBox = document.getElementById("signup-error");
  errorBox.style.display = "none";

  if (signupBtn) signupBtn.disabled = true;
  let redirecting = false;
  try {
    const res = await apiRequest("/auth/signup", "POST", { email, password });
    if (res.ok) {
      redirecting = true;
      window.location.href = "/login";
    } else {
      document.getElementById("signup-error-text").textContent = res.message || "Signup failed.";
      errorBox.style.display = "flex";
    }
  } finally {
    if (signupBtn && !redirecting) signupBtn.disabled = false;
  }
}

async function handleLogout() {
  await apiRequest("/auth/logout", "POST");
  window.location.href = "/login";
}

// Toggles between light and dark mode and remembers the choice.
function initThemeToggle() {
  const toggleBtn = document.getElementById("theme-toggle-btn");
  if (!toggleBtn) return;

  toggleBtn.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    if (isDark) {
      document.documentElement.removeAttribute("data-theme");
      localStorage.setItem("theme", "light");
    } else {
      document.documentElement.setAttribute("data-theme", "dark");
      localStorage.setItem("theme", "dark");
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  checkAuth();
  initThemeToggle();

  const logoutBtn = document.getElementById("logout-btn");
  if (logoutBtn) logoutBtn.addEventListener("click", handleLogout);

  const loginForm = document.getElementById("login-form");
  const loginBtn = document.getElementById("login-btn");
  if (loginForm) {
    loginForm.addEventListener("submit", (e) => {
      e.preventDefault();
      handleLogin();
    });
  } else if (loginBtn) {
    loginBtn.addEventListener("click", handleLogin);
  }

  const signupForm = document.getElementById("signup-form");
  const signupBtn = document.getElementById("signup-btn");
  if (signupForm) {
    signupForm.addEventListener("submit", (e) => {
      e.preventDefault();
      handleSignup();
    });
  } else if (signupBtn) {
    signupBtn.addEventListener("click", handleSignup);
  }

  // Hamburger menu — toggles the nav open/closed on small screens
  const hamburgerBtn = document.getElementById("hamburger-btn");
  const navLinks = document.getElementById("nav-links");
  if (hamburgerBtn && navLinks) {
    hamburgerBtn.addEventListener("click", () => {
      navLinks.classList.toggle("open");
      hamburgerBtn.classList.toggle("active");
    });

    // Close the menu automatically if a link inside it is clicked
    navLinks.querySelectorAll("a, button").forEach((el) => {
      el.addEventListener("click", () => {
        navLinks.classList.remove("open");
        hamburgerBtn.classList.remove("active");
      });
    });
  }
});

export { checkAuth };
