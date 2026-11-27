"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { resolveInvitePoolId } from "../../lib/poolInvite";
import { PASSWORD_MIN_LENGTH, generateStrongPassword } from "../../lib/accountPassword";
import { getStoredActiveCompetition } from "../../lib/activeCompetition";
import { UiButton, UiFormField, UiInput, UiLoadingState } from "../components/ui/primitives";
import AuthBar from "./AuthBar";

type Mode = "sign-in" | "sign-up";
type Status = "idle" | "sending" | "error" | "success";
const POST_LOGIN_PATH = "/";

// Supabase returns technical messages; translate the common ones into plain language.
function friendlyAuthError(message: string) {
  const text = message.toLowerCase();
  if (text.includes("invalid login credentials")) {
    return "That email and password don’t match. Try again, or reset your password.";
  }
  if (text.includes("email not confirmed")) {
    return "Confirm your email before logging in. Check your inbox for the link we sent.";
  }
  if (text.includes("already registered")) {
    return "An account with this email already exists. Log in instead.";
  }
  if (text.includes("rate limit") || text.includes("too many")) {
    return "Too many attempts. Wait a minute, then try again.";
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return "We couldn’t reach the server. Check your connection and try again.";
  }
  return message;
}

export default function LoginClient() {
  const router = useRouter();
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [msg, setMsg] = useState("");
  const [authChecked, setAuthChecked] = useState(false);

  const invitePoolId =
    typeof window !== "undefined"
      ? resolveInvitePoolId(new URLSearchParams(window.location.search))
      : null;
  const howItWorksHref =
    typeof window !== "undefined"
      ? `/how-it-works?competition=${getStoredActiveCompetition()}`
      : "/how-it-works";

  useEffect(() => {
    let canceled = false;

    const redirectIfSignedIn = async () => {
      const { data } = await supabase.auth.getSession();
      if (canceled) return;

      if (data.session) {
        router.replace(POST_LOGIN_PATH);
        return;
      }

      setAuthChecked(true);
    };

    void redirectIfSignedIn();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (canceled) return;
      if (session) {
        router.replace(POST_LOGIN_PATH);
      }
    });

    return () => {
      canceled = true;
      sub.subscription.unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    if (!authChecked || mode !== "sign-in") return;

    const focusHandle = window.requestAnimationFrame(() => {
      emailInputRef.current?.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(focusHandle);
  }, [authChecked, mode]);

  function buildAuthCallbackUrl(nextTargetPath = POST_LOGIN_PATH) {
    const params = new URLSearchParams({ next: nextTargetPath });
    if (invitePoolId) params.set("invitePoolId", invitePoolId);
    return `${window.location.origin}/auth/callback?${params.toString()}`;
  }

  function showError(message: string) {
    setStatus("error");
    setMsg(friendlyAuthError(message));
  }

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setMsg("");
    setStatus("idle");
    setAwaitingConfirmation(false);
  }

  async function resendConfirmation() {
    setStatus("sending");
    setMsg("");

    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: buildAuthCallbackUrl(),
      },
    });

    if (error) {
      showError(error.message);
      return;
    }

    setStatus("success");
    setMsg("We sent another confirmation email. Check your inbox and spam folder.");
  }

  async function sendPasswordReset() {
    if (!email) {
      setStatus("error");
      setMsg("Enter your email above, then select “Forgot password?” again.");
      emailInputRef.current?.focus();
      return;
    }

    setStatus("sending");
    setMsg("");

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login/reset-password`,
    });

    if (error) {
      showError(error.message);
      return;
    }

    setStatus("success");
    setMsg("Check your email for a link to reset your password.");
  }

  async function submitSignUp() {
    setStatus("sending");
    setMsg("");

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: buildAuthCallbackUrl(),
      },
    });

    if (error) {
      showError(error.message);
      return;
    }

    const hasIdentity = Boolean(data.user?.identities && data.user.identities.length > 0);
    const hasSession = Boolean(data.session);

    setStatus("success");
    if (hasSession) {
      setMsg("Account created. Taking you to bracketball…");
      window.location.replace(POST_LOGIN_PATH);
      return;
    }

    setAwaitingConfirmation(true);
    setMsg(
      hasIdentity
        ? "Account created. Open the confirmation email we just sent to finish signing up."
        : "If this email already has an account, log in instead. Otherwise, check your inbox for a confirmation email.",
    );
  }

  async function submitSignIn() {
    setStatus("sending");
    setMsg("");

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      showError(error.message);
      return;
    }

    setStatus("success");
    setMsg("Logged in. Taking you to bracketball…");
    window.location.replace(POST_LOGIN_PATH);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (mode === "sign-up") {
      if (password !== confirmPassword) {
        setStatus("error");
        setMsg("The passwords don’t match.");
        return;
      }
      if (!acceptedLegal) {
        setStatus("error");
        setMsg("Agree to the Terms of service and Privacy policy to create your account.");
        return;
      }

      await submitSignUp();
      return;
    }

    await submitSignIn();
  }

  function onGeneratePassword() {
    const suggestedPassword = generateStrongPassword();
    setPassword(suggestedPassword);
    setConfirmPassword(suggestedPassword);
    setStatus("idle");
    setMsg("We filled in a strong password. Save it in your password manager.");
  }

  if (!authChecked) {
    return (
      <main className="auth-page">
        <AuthBar />
        <div className="auth-column">
          <UiLoadingState title="Checking your session" description="One moment." />
        </div>
      </main>
    );
  }

  const isSignUp = mode === "sign-up";
  const sending = status === "sending";
  const passwordsMismatch = Boolean(isSignUp && confirmPassword && password !== confirmPassword);

  return (
    <main className="auth-page">
      <AuthBar />

      <div className="auth-column">
        {invitePoolId ? (
          <p className="auth-invite">You’ve been invited to a pool. Log in or create an account to join it.</p>
        ) : null}

        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-card-intro">
            <h1 id="auth-title">{isSignUp ? "Create your account" : "Log in"}</h1>
            <p>
              {isSignUp
                ? "Use your email and a password to save drafts and join pools."
                : "Welcome back. Log in to see your drafts, pools and standings."}
            </p>
          </div>

          <div className="auth-tabs" role="group" aria-label="Account">
            <button type="button" aria-pressed={!isSignUp} onClick={() => switchMode("sign-in")}>
              Log in
            </button>
            <button type="button" aria-pressed={isSignUp} onClick={() => switchMode("sign-up")}>
              Create account
            </button>
          </div>

          <form onSubmit={onSubmit} className="auth-form" autoComplete="on">
            <UiFormField label="Email" htmlFor="email">
              <UiInput
                ref={emailInputRef}
                id="email"
                name="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                inputMode="email"
                enterKeyHint="next"
                required
              />
            </UiFormField>

            <UiFormField
              label="Password"
              htmlFor={isSignUp ? "new-password" : "current-password"}
              helperText={isSignUp ? `At least ${PASSWORD_MIN_LENGTH} characters.` : undefined}
            >
              <UiInput
                id={isSignUp ? "new-password" : "current-password"}
                name={isSignUp ? "new-password" : "password"}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={PASSWORD_MIN_LENGTH}
                autoComplete={isSignUp ? "new-password" : "current-password"}
                enterKeyHint={isSignUp ? "next" : "done"}
              />
            </UiFormField>

            <div className="auth-field-actions">
              {isSignUp ? (
                <button type="button" className="auth-text-button" onClick={onGeneratePassword} disabled={sending}>
                  Suggest a strong password
                </button>
              ) : (
                <button type="button" className="auth-text-button" onClick={sendPasswordReset} disabled={sending}>
                  Forgot password?
                </button>
              )}
            </div>

            {isSignUp ? (
              <UiFormField
                label="Confirm password"
                htmlFor="confirm-password"
                error={passwordsMismatch ? "The passwords don’t match." : undefined}
              >
                <UiInput
                  id="confirm-password"
                  name="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={PASSWORD_MIN_LENGTH}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  aria-invalid={passwordsMismatch}
                />
              </UiFormField>
            ) : null}

            {isSignUp ? (
              <label className="auth-consent">
                <input
                  type="checkbox"
                  checked={acceptedLegal}
                  onChange={(event) => setAcceptedLegal(event.target.checked)}
                  required
                />
                <span>
                  I agree to the{" "}
                  <Link href="/terms" target="_blank" rel="noreferrer">
                    Terms of service
                  </Link>{" "}
                  and{" "}
                  <Link href="/privacy" target="_blank" rel="noreferrer">
                    Privacy policy
                  </Link>
                  .
                </span>
              </label>
            ) : null}

            <UiButton type="submit" disabled={sending} variant="primary" size="lg" fullWidth>
              {sending ? "One moment…" : isSignUp ? "Create account" : "Log in"}
            </UiButton>
          </form>

          {msg ? (
            <div
              className="auth-message"
              data-tone={status === "error" ? "error" : status === "success" ? "success" : "neutral"}
              role={status === "error" ? "alert" : "status"}
            >
              {msg}
              {isSignUp && awaitingConfirmation ? (
                <button
                  type="button"
                  className="auth-text-button"
                  onClick={resendConfirmation}
                  disabled={sending || !email}
                >
                  Resend confirmation email
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        <nav className="auth-links" aria-label="Help">
          <Link href={howItWorksHref}>How it works</Link>
          <Link href="/support">Support</Link>
        </nav>
      </div>
    </main>
  );
}
