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

function SignInPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!authClient) return;

    setBusy(true);
    setMessage(null);

    try {
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result?.error) {
        setMessage(result.error.message || "Sign-in failed.");
        return;
      }

      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign-in failed.");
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
        <p>Sign in with your Demo Board account.</p>

        <form onSubmit={signIn}>
          <label>
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>

          {message && <div className="auth-message auth-message--error">{message}</div>}

          <button type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign In"}
          </button>
        </form>

        <small>
          Access must be granted by an ArrKann Demo Board Manager or Corporate administrator.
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

  if (sessionState === "signed-out") return <SignInPage />;
  return <AuthorizedStaffApp />;
}

export function StaffAuthGate() {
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

  return <ConfiguredAuthGate />;
}
