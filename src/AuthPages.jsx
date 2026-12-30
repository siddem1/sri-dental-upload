import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { apiRequest, setAdminToken } from "./api.js";

function AuthLayout({ children, eyebrow, title, description }) {
  return (
    <main className="sd-auth-page admin-login">
      <section className="sd-auth-brand login-brand">
        <div className="sd-auth-logo">
          <span className="sd-auth-logo-icon">
            <Sparkles size={28} />
          </span>
          <span>
            <strong>Sri Dental</strong>
            <small>CARE · COMFORT · CONFIDENCE</small>
          </span>
        </div>

        <div className="sd-auth-brand-copy">
          <span className="sd-auth-pill">
            <ShieldCheck size={15} />
            SECURE CLINIC ADMINISTRATION
          </span>
          <h1>Better care starts with a <em>well-connected</em> team.</h1>
          <p>
            Manage clinic operations in one calm, secure workspace
            designed around the people in your care.
          </p>
          <div className="sd-auth-promise">
            <Sparkles size={18} />
            <span>Thoughtful care. Confident coordination.</span>
          </div>
        </div>

        <span className="sd-auth-brand-footer">
          Sri Dental Clinic · Admin Workspace
        </span>
      </section>

      <section className="sd-auth-panel login-content">
        <div className="sd-auth-card login-card">
          <div className="sd-auth-mobile-brand">
            <span className="sd-auth-logo-icon">
              <Sparkles size={25} />
            </span>
            <strong>Sri Dental</strong>
          </div>
          <span className="sd-auth-eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
          <p className="sd-auth-description">{description}</p>
          {children}
          <p className="sd-auth-legal">
            Authorized clinic administrators only.
          </p>
        </div>
        <span className="sd-auth-panel-footer">
          © {new Date().getFullYear()} Sri Dental Clinic
        </span>
      </section>
    </main>
  );
}

function PasswordInput({ value, onChange }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="sd-auth-field admin-field">
      <label htmlFor="login-password">Password</label>
      <div className="sd-auth-password">
        <input
          id="login-password"
          name="password"
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete="current-password"
          required
        />
        <button
          type="button"
          className="sd-auth-eye"
          onClick={() => setVisible((previous) => !previous)}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}

export function LoginPage({ onAuthenticated }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const result = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setAdminToken(result.token);
      onAuthenticated(result.admin);
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="WELCOME BACK"
      title="Sign in to your workspace"
      description="Use your administrator account to continue."
    >
      <form className="sd-auth-form" onSubmit={handleSubmit}>
        <div         className="sd-auth-field admin-field">
          <label htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <PasswordInput
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && (
          <p className="sd-auth-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="sd-auth-submit admin-btn"
          type="submit"
          disabled={submitting}
        >
          {submitting ? (
            <>
              <span className="sd-auth-spinner" />
              Signing in...
            </>
          ) : (
            <>
              Sign In
              <ArrowRight size={18} />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
