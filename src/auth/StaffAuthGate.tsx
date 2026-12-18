import { useEffect, useState, type FormEvent } from "react";
import { StaffPage, type StaffIdentity } from "../app/StaffPage";
import { authClient, getAuthJwtToken } from "./authClient";

function apiBaseUrl() {
  const value = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (!value) throw new Error("VITE_API_BASE_URL is not configured");
  return value.replace(/\/$/, "");
}

async function loadStaffIdentity(): Promise<StaffIdentity> {
  if (!authClient) throw new Error("Neon Auth is not configured");
  const token = await getAuthJwtToken();
  if (!token) throw new Error("No authenticated token is available");

  const response = await fetch(`${apiBaseUrl()}/api/staff/me`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(payload?.error || `Staff API returned ${response.status}`) as Error & { code?: string };
    error.code = payload?.code;
    throw error;
  }

  return payload as StaffIdentity;
}

function AuthPage() {
  const [mode, setMode] = useState<"signin" | "create">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  function cleanEmail() {
    return email.trim().toLowerCase();
  }

  async function requestPasswordSetup() {
    if (!authClient) return;

    const targetEmail = cleanEmail();
    if (!targetEmail.endsWith("@arrkannrv.com")) {
      setMessage("Enter your ArrKann RV email address first.");
      return;
    }

    setBusy(true);
    setMessage(null);
    setInfoMessage(null);

    try {
      const redirectTo = `${window.location.origin}/?view=app&auth=reset`;
      const result = await (authClient as any).requestPasswordReset({
        email: targetEmail,
        redirectTo,
      });

      if (result?.error) {
        setMessage(result.error.message || "Unable to send the password setup email.");
        return;
      }

      setInfoMessage("Password setup email sent. Check your ArrKann inbox and follow the link.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to send the password setup email.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!authClient) return;

    const targetEmail = cleanEmail();
    if (!targetEmail.endsWith("@arrkannrv.com")) {
      setMessage("Use your ArrKann RV email address.");
      return;
    }
    if (password.length < 10) {
      setMessage("Use a password with at least 10 characters.");
      return;
    }
    if (mode === "create" && !name.trim()) {
      setMessage("Enter your name.");
      return;
    }

    setBusy(true);
    setMessage(null);
    setInfoMessage(null);

    try {
      const result = mode === "create"
        ? await authClient.signUp.email({
            email: targetEmail,
            password,
            name: name.trim(),
          })
        : await authClient.signIn.email({
            email: targetEmail,
            password,
          });

      if (result?.error) {
        if (mode === "create") {
          setMessage("That email may already have a Demo Board account. Use “Set up / reset password” below.");
        } else {
          setMessage(result.error.message || "Sign-in failed.");
        }
        return;
      }

      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
        <span className="eyebrow">ArrKann RV</span>
        <h1>Demo Tracking</h1>
        <p>
          {mode === "signin"
            ? "Sign in with your Demo Board account."
            : "Create your Demo Board account using your ArrKann RV email."}
        </p>

        <div className="auth-mode">
          <button
            type="button"
            className={mode === "signin" ? "is-active" : ""}
            onClick={() => {
              setMode("signin");
              setMessage(null);
              setInfoMessage(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={mode === "create" ? "is-active" : ""}
            onClick={() => {
              setMode("create");
              setMessage(null);
              setInfoMessage(null);
            }}
          >
            First-Time Setup
          </button>
        </div>

        <form onSubmit={submit}>
          {mode === "create" && (
            <label>
              <span>Name</span>
              <input
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
          )}

          <label>
            <span>ArrKann Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@arrkannrv.com"
              required
            />
          </label>

          <label>
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === "create" ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={10}
              required
            />
          </label>

          {message && <div className="auth-message auth-message--error">{message}</div>}
          {infoMessage && <div className="auth-message auth-message--success">{infoMessage}</div>}

          <button type="submit" disabled={busy}>
            {busy
              ? "Working…"
              : (mode === "create" ? "Create Account" : "Sign In")}
          </button>

          <button
            type="button"
            className="auth-secondary-button"
            disabled={busy}
            onClick={requestPasswordSetup}
          >
            Set up / reset password
          </button>
        </form>

        <small>
          Creating an account does not grant access by itself. Your email must already be approved by a Demo Board Manager or Corporate administrator.
        </small>
      </section>
    </main>
  );
}

function AuthorizedStaffApp() {
  const [identity, setIdentity] = useState<StaffIdentity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    loadStaffIdentity()
      .then((nextIdentity) => {
        if (!mounted) return;
        setIdentity(nextIdentity);
        setError(null);
      })
      .catch((reason: Error & { code?: string }) => {
        if (!mounted) return;
        setError(reason.message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  async function signOut() {
    if (authClient) await authClient.signOut();
    window.location.assign("/?view=app");
  }

  if (loading) {
    return (
      <main className="auth-page">
        <section className="auth-card auth-card--status">
          <strong>Checking Demo Board access…</strong>
        </section>
      </main>
    );
  }

  if (!identity) {
    return (
      <main className="auth-page">
        <section className="auth-card auth-card--status">
          <span className="eyebrow">Signed In</span>
          <h1>Access not granted</h1>
          <p>{error || "This account does not currently have Demo Board access."}</p>
          <button type="button" onClick={signOut}>Sign Out</button>
        </section>
      </main>
    );
  }

  return <StaffPage identity={identity} onSignOut={signOut} />;
}

function ConfiguredAuthGate() {
  const [sessionState, setSessionState] = useState<"loading" | "signed-out" | "signed-in">("loading");

  useEffect(() => {
    let mounted = true;

    (authClient as any).getSession()
      .then((result: { data?: unknown }) => {
        if (!mounted) return;
        setSessionState(result.data ? "signed-in" : "signed-out");
      })
      .catch(() => {
        if (mounted) setSessionState("signed-out");
      });

    return () => {
      mounted = false;
    };
  }, []);

  if (sessionState === "loading") {
    return (
      <main className="auth-page">
        <section className="auth-card auth-card--status">
          <strong>Loading sign-in…</strong>
        </section>
      </main>
    );
  }

  if (sessionState === "signed-out") return <AuthPage />;
  return <AuthorizedStaffApp />;
}

function ResetPasswordPage() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token");
  const resetError = params.get("error");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(
    resetError ? "This password setup link is invalid or has expired." : null,
  );
  const [complete, setComplete] = useState(false);

  async function resetPassword(event: FormEvent) {
    event.preventDefault();
    if (!authClient || !token) {
      setMessage("This password setup link is invalid or has expired.");
      return;
    }

    if (password.length < 10) {
      setMessage("Password must be at least 10 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setBusy(true);
    setMessage(null);

    try {
      const result = await (authClient as any).resetPassword({
        newPassword: password,
        token,
      });

      if (result?.error) {
        setMessage(result.error.message || "Unable to set your password.");
        return;
      }

      setComplete(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to set your password.");
    } finally {
      setBusy(false);
    }
  }

  if (complete) {
    return (
      <main className="auth-page">
        <section className="auth-card auth-card--status">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <span className="eyebrow">ArrKann RV</span>
          <h1>Password set</h1>
          <p>Your Demo Board password is ready.</p>
          <button type="button" onClick={() => window.location.assign("/?view=app")}>
            Continue to Sign In
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
        <span className="eyebrow">ArrKann RV</span>
        <h1>Set your Demo Board password</h1>
        <p>Create a password for your Demo Board account. Do not use your Microsoft password.</p>

        <form onSubmit={resetPassword}>
          <label>
            <span>New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={10}
              required
            />
          </label>

          <label>
            <span>Confirm password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={10}
              required
            />
          </label>

          {message && <div className="auth-message auth-message--error">{message}</div>}

          <button type="submit" disabled={busy || !token}>
            {busy ? "Setting password…" : "Set Password"}
          </button>
        </form>
      </section>
    </main>
  );
}

export function StaffAuthGate() {
  const authMode = new URLSearchParams(window.location.search).get("auth");

  if (!authClient) {
    return (
      <main className="auth-page">
        <section className="auth-card auth-card--status">
          <h1>Staff authentication is not configured.</h1>
          <p>The display board remains available, but the staff workspace requires Neon Auth.</p>
        </section>
      </main>
    );
  }

  if (authMode === "reset") return <ResetPasswordPage />;

  return <ConfiguredAuthGate />;
}
