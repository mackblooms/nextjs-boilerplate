"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";
import { resolveInvitePoolId } from "../../../lib/poolInvite";
import { PASSWORD_MIN_LENGTH, generateStrongPassword } from "../../../lib/accountPassword";
import { UiButton, UiFormField, UiInput, UiLoadingState } from "../../components/ui/primitives";
import AuthBar from "../AuthBar";

type Phase = "checking" | "ready" | "invalid";
type Message = { tone: "error" | "success" | "neutral"; text: string } | null;

export default function LoginResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [phase, setPhase] = useState<Phase>("checking");
  const [message, setMessage] = useState<Message>(null);

  const searchParams =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search)
      : null;
  const nextPath = searchParams?.get("next") || "/pools";
  const invitePoolId = searchParams ? resolveInvitePoolId(searchParams) : null;
  const passwordsMismatch = Boolean(confirmPassword && password !== confirmPassword);

  useEffect(() => {
    const bootstrapSession = async () => {
      try {
        const url = new URL(window.location.href);
        const code = url.searchParams.get("code");

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        }

        const hash = window.location.hash.startsWith("#")
          ? window.location.hash.slice(1)
          : window.location.hash;

        if (hash) {
          const hashParams = new URLSearchParams(hash);
          const access_token = hashParams.get("access_token");
          const refresh_token = hashParams.get("refresh_token");

          if (access_token && refresh_token) {
            const { error } = await supabase.auth.setSession({
              access_token,
              refresh_token,
            });
            if (error) throw error;
          }
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        setPhase(data.session ? "ready" : "invalid");
      } catch (e: unknown) {
        console.warn("Reset link validation failed:", e);
        setPhase("invalid");
      }
    };

    void bootstrapSession();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    if (password !== confirmPassword) {
      setMessage({ tone: "error", text: "The passwords don’t match." });
      return;
    }

    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);

    if (error) {
      setMessage({ tone: "error", text: error.message });
      return;
    }

    setMessage({ tone: "success", text: "Password updated. Taking you to log in…" });
    await supabase.auth.signOut();

    const loginParams = new URLSearchParams({
      next: nextPath.startsWith("/") ? nextPath : "/pools",
    });

    if (invitePoolId) {
      loginParams.set("invitePoolId", invitePoolId);
    }

    router.replace(`/login?${loginParams.toString()}`);
  }

  function onGeneratePassword() {
    const suggestedPassword = generateStrongPassword();
    setPassword(suggestedPassword);
    setConfirmPassword(suggestedPassword);
    setMessage({ tone: "neutral", text: "We filled in a strong password. Save it in your password manager." });
  }

  return (
    <main className="auth-page">
      <AuthBar />

      <div className="auth-column">
        <section className="auth-card" aria-labelledby="reset-title">
          <div className="auth-card-intro">
            <h1 id="reset-title">Set a new password</h1>
            <p>Choose a new password for your bracketball account.</p>
          </div>

          {phase === "checking" ? (
            <UiLoadingState title="Checking your reset link" description="One moment." />
          ) : null}

          {phase === "invalid" ? (
            <div className="auth-message" data-tone="error" role="alert">
              This reset link has expired or was already used. Request a new one from the log in page.
              <Link href="/login" className="auth-text-button">
                Go to log in
              </Link>
            </div>
          ) : null}

          {phase === "ready" ? (
            <form onSubmit={onSubmit} className="auth-form">
              <UiFormField
                label="New password"
                htmlFor="reset-password"
                helperText={`At least ${PASSWORD_MIN_LENGTH} characters.`}
              >
                <UiInput
                  id="reset-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={PASSWORD_MIN_LENGTH}
                  autoComplete="new-password"
                  required
                />
              </UiFormField>

              <div className="auth-field-actions">
                <button type="button" className="auth-text-button" onClick={onGeneratePassword} disabled={saving}>
                  Suggest a strong password
                </button>
              </div>

              <UiFormField
                label="Confirm new password"
                htmlFor="reset-confirm-password"
                error={passwordsMismatch ? "The passwords don’t match." : undefined}
              >
                <UiInput
                  id="reset-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={PASSWORD_MIN_LENGTH}
                  autoComplete="new-password"
                  required
                  aria-invalid={passwordsMismatch}
                />
              </UiFormField>

              <UiButton type="submit" disabled={saving} variant="primary" size="lg" fullWidth>
                {saving ? "Saving…" : "Save new password"}
              </UiButton>
            </form>
          ) : null}

          {message ? (
            <div
              className="auth-message"
              data-tone={message.tone}
              role={message.tone === "error" ? "alert" : "status"}
            >
              {message.text}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
