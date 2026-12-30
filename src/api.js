const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5001/api"
).replace(/\/+$/, "");

const TOKEN_KEY = "sri-dental-admin-token";

export function getAdminToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function getTokenExpirationMs() {
  const token = getAdminToken();
  if (!token) return null;

  try {
    const encodedPayload = token.split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const payload = JSON.parse(atob(encodedPayload));
    return Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function setAdminToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearAdminSession() {
  sessionStorage.clear();
}

export async function apiRequest(path, options = {}) {
  const token = getAdminToken();
  const headers = new Headers(options.headers || {});

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error("Unable to reach the Sri Dental backend.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    if (
      token &&
      !path.startsWith("/auth/login") &&
      (response.status === 401 || response.status === 403)
    ) {
      clearAdminSession();
      window.dispatchEvent(new Event("sri-dental-admin-unauthorized"));
    }

    throw new Error(data.message || "The request could not be completed.");
  }

  return data;
}
