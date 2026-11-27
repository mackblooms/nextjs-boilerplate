"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";
import { trackEvent } from "@/lib/analytics";
import { UiButton, UiFormField, UiInput } from "../../components/ui/primitives";
import { competitionPath, getCompetition } from "@/lib/competitions";
import { resolveActiveCompetitionFromLocation } from "@/lib/activeCompetition";
import AuthBar from "../../login/AuthBar";
import { draftLibraryLockMessage, isDraftLibraryLocked } from "@/lib/draftLock";

function NewPoolPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const competitionSlug = useMemo(
    () => resolveActiveCompetitionFromLocation(pathname, searchParams),
    [pathname, searchParams],
  );
  const competition = getCompetition(competitionSlug);
  const poolsLocked = isDraftLibraryLocked(competitionSlug);
  const poolsLockedMessage = draftLibraryLockMessage(competitionSlug);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  async function createPool(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");

    if (poolsLocked) {
      setMsg(poolsLockedMessage);
      trackEvent({
        eventName: "pool_create_failure",
        metadata: { reason: "draft_locked" },
      });
      return;
    }

    setSaving(true);

    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData.session;
    if (!session) {
      setMsg("Log in to create a pool.");
      trackEvent({
        eventName: "pool_create_failure",
        metadata: { reason: "not_authenticated" },
      });
      setSaving(false);
      return;
    }

    const poolName = name.trim();
    const poolPassword = password.trim();
    const confirmation = confirmPassword.trim();
    trackEvent({
      eventName: "pool_create_attempt",
      metadata: {
        has_pool_name: Boolean(poolName),
        password_length: poolPassword.length,
      },
    });

    if (!poolName) {
      setMsg("Enter a pool name.");
      trackEvent({
        eventName: "pool_create_failure",
        metadata: { reason: "missing_pool_name" },
      });
      setSaving(false);
      return;
    }

    if (poolPassword.length < 4) {
      setMsg("Enter a pool password with at least 4 characters.");
      trackEvent({
        eventName: "pool_create_failure",
        metadata: { reason: "short_password" },
      });
      setSaving(false);
      return;
    }

    if (poolPassword !== confirmation) {
      setMsg("The passwords don’t match.");
      trackEvent({
        eventName: "pool_create_failure",
        metadata: { reason: "password_mismatch" },
      });
      setSaving(false);
      return;
    }

    const res = await fetch("/api/pools/create", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        name: poolName,
        password: poolPassword,
        competitionSlug,
      }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      poolId?: string;
      error?: string;
    };

    if (!res.ok || !body.poolId) {
      setMsg(body.error ?? "We couldn’t create the pool. Try again.");
      trackEvent({
        eventName: "pool_create_failure",
        metadata: { reason: body.error ?? "api_error" },
      });
      setSaving(false);
      return;
    }

    trackEvent({
      eventName: "pool_create_success",
      poolId: body.poolId,
    });

    router.push(competitionPath(`/pool/${body.poolId}/draft`, competitionSlug));
  }

  const passwordTooShort = password.trim().length > 0 && password.trim().length < 4;
  const passwordsMismatch = Boolean(confirmPassword && password !== confirmPassword);

  return (
    <main className="auth-page">
      <AuthBar />
      <div className="auth-column">
        <section className="auth-card" aria-labelledby="new-pool-title">
          <div className="auth-card-intro">
            <h1 id="new-pool-title">Create a pool</h1>
            <p>
              {poolsLocked
                ? `Pool creation for ${competition.shortName} is closed. ${poolsLockedMessage}`
                : `Start a private ${competition.shortName} pool. Friends join with the password you set.`}
            </p>
          </div>

          {poolsLocked ? (
            <Link href={competitionPath("/pools", competitionSlug)} className="ui-btn ui-btn--lg ui-btn--secondary ui-btn--full">
              Back to pools
            </Link>
          ) : (
            <form onSubmit={createPool} className="auth-form">
              <UiFormField
                label="Pool name"
                htmlFor="pool-name"
                helperText="A name your group will recognize."
                error={name.trim().length === 0 && msg === "Enter a pool name." ? msg : undefined}
              >
                <UiInput
                  id="pool-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={saving}
                  placeholder="Office pool 2026"
                  required
                  aria-invalid={name.trim().length === 0 && msg === "Enter a pool name."}
                />
              </UiFormField>

              <UiFormField
                label="Pool password"
                htmlFor="pool-password"
                helperText="At least 4 characters. Share it with the people you invite."
                error={passwordTooShort ? "Use at least 4 characters." : undefined}
              >
                <UiInput
                  id="pool-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={saving}
                  minLength={4}
                  required
                  autoComplete="new-password"
                  aria-invalid={passwordTooShort}
                />
              </UiFormField>

              <UiFormField
                label="Confirm password"
                htmlFor="pool-confirm-password"
                error={passwordsMismatch ? "The passwords don’t match." : undefined}
              >
                <UiInput
                  id="pool-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={saving}
                  minLength={4}
                  required
                  autoComplete="new-password"
                  aria-invalid={passwordsMismatch}
                />
              </UiFormField>

              <UiButton type="submit" disabled={saving} variant="primary" size="lg" fullWidth>
                {saving ? "Creating pool…" : "Create pool"}
              </UiButton>
            </form>
          )}

          {msg && !(name.trim().length === 0 && msg === "Enter a pool name.") ? (
            <div className="auth-message" data-tone="error" role="alert">
              {msg}
            </div>
          ) : null}
        </section>

        {poolsLocked ? null : (
          <nav className="auth-links" aria-label="Pools">
            <Link href={competitionPath("/pools", competitionSlug)}>Back to pools</Link>
          </nav>
        )}
      </div>
    </main>
  );
}

export default function NewPoolPage() {
  return (
    <Suspense fallback={null}>
      <NewPoolPageContent />
    </Suspense>
  );
}
