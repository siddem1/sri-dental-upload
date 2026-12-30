import { useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import AdminDashboard from "./AdminDashboard.jsx";
import { LoginPage } from "./AuthPages.jsx";
import {
  apiRequest,
  clearAdminSession,
  getAdminToken,
  getTokenExpirationMs,
} from "./api.js";
import "./AuthPages.css";

function AdminRoutes() {
  const [admin, setAdmin] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);

  const logout = useCallback(() => {
    clearAdminSession();
    setAdmin(null);
  }, []);

  useEffect(() => {
    function handleUnauthorized() {
      setAdmin(null);
    }

    window.addEventListener(
      "sri-dental-admin-unauthorized",
      handleUnauthorized
    );

    return () => {
      window.removeEventListener(
        "sri-dental-admin-unauthorized",
        handleUnauthorized
      );
    };
  }, []);

  useEffect(() => {
    if (!admin) return undefined;

    const expiresAt = getTokenExpirationMs();
    if (!expiresAt || expiresAt <= Date.now()) {
      logout();
      return undefined;
    }

    const timer = window.setTimeout(
      logout,
      Math.min(expiresAt - Date.now(), 2147483647)
    );
    return () => window.clearTimeout(timer);
  }, [admin, logout]);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      const token = getAdminToken();

      if (!token) {
        setCheckingSession(false);
        return;
      }

      try {
        const result = await apiRequest("/auth/profile");
        if (active) setAdmin(result.admin);
      } catch {
        if (active) {
          clearAdminSession();
          setAdmin(null);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    verifySession();

    return () => {
      active = false;
    };
  }, []);

  if (checkingSession) {
    return (
      <main className="sd-auth-loading" aria-live="polite">
        <span className="sd-auth-spinner" />
        <p>Verifying your secure session...</p>
      </main>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          admin ? (
            <Navigate to="/" replace />
          ) : (
            <LoginPage onAuthenticated={setAdmin} />
          )
        }
      />
      <Route
        path="*"
        element={
          admin ? (
            <AdminDashboard admin={admin} onLogout={logout} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
  );
}

export default function AdminApp() {
  return (
    <BrowserRouter>
      <AdminRoutes />
    </BrowserRouter>
  );
}
