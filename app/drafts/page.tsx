"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { draftLibraryLockMessage, isDraftLibraryLocked } from "@/lib/draftLock";
import { supabase } from "@/lib/supabaseClient";
import { defaultDraftName, isMissingSavedDraftTablesError, type SavedDraftRow } from "@/lib/savedDrafts";
import { UiButton, UiEmptyState, UiErrorState, UiInput, UiLoadingState, UiStatus } from "../components/ui/primitives";
import { competitionPath, getCompetition, type CompetitionSlug } from "@/lib/competitions";
import { resolveActiveCompetitionFromLocation } from "@/lib/activeCompetition";
import AuthBar from "../login/AuthBar";
import { canUseLegacyMarchMadnessFallback, isMissingCompetitionSlugColumn } from "@/lib/competitionData";

type DraftRow = Pick<SavedDraftRow, "id" | "name" | "created_at" | "updated_at">;
type DraftPickRow = { draft_id: string };

function formatUpdatedAt(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

function sortDrafts(rows: DraftRow[]) {
  return [...rows].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
}

function competitionPathWithParams(
  path: string,
  competitionSlug: CompetitionSlug,
  params: Record<string, string>,
) {
  const search = new URLSearchParams(params);
  if (competitionSlug !== "march-madness") search.set("competition", competitionSlug);
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

function TrashIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function DraftsPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // URL first, then the competition the user last viewed.
  const competitionSlug = useMemo(
    () => resolveActiveCompetitionFromLocation(pathname, searchParams),
    [pathname, searchParams],
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const competition = getCompetition(competitionSlug);
  const returnPoolId = searchParams.get("returnPoolId")?.trim() ?? "";
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [userId, setUserId] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [pickCountByDraft, setPickCountByDraft] = useState<Record<string, number>>({});

  const [newDraftName, setNewDraftName] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const draftsLocked = isDraftLibraryLocked(competitionSlug);
  const lockMessage = draftLibraryLockMessage(competitionSlug);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setMessage("");
      setLoadError(false);

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;
      if (!user) {
        setUserId(null);
        setLoading(false);
        return;
      }

      setUserId(user.id);

      let { data: draftRows, error: draftErr } = await supabase
        .from("saved_drafts")
        .select("id,name,created_at,updated_at,user_id,competition_slug")
        .eq("user_id", user.id)
        .eq("competition_slug", competitionSlug)
        .order("updated_at", { ascending: false });

      if (canUseLegacyMarchMadnessFallback(competitionSlug, draftErr?.message)) {
        const fallback = await supabase
          .from("saved_drafts")
          .select("id,name,created_at,updated_at,user_id")
          .eq("user_id", user.id)
          .order("updated_at", { ascending: false });
        draftRows = (fallback.data ?? []).map((draft) => ({
          ...draft,
          competition_slug: null,
        }));
        draftErr = fallback.error;
      }

      if (draftErr) {
        console.warn(
          isMissingSavedDraftTablesError(draftErr.message) ? "Saved drafts tables missing:" : "Drafts failed to load:",
          draftErr.message,
        );
        setLoading(false);
        setLoadError(true);
        return;
      }

      const nextDrafts = sortDrafts(
        ((draftRows ?? []) as SavedDraftRow[]).map((row) => ({
          id: row.id,
          name: row.name,
          created_at: row.created_at,
          updated_at: row.updated_at,
        }))
      );
      setDrafts(nextDrafts);

      if (nextDrafts.length > 0) {
        const { data: pickRows, error: pickErr } = await supabase
          .from("saved_draft_picks")
          .select("draft_id")
          .in("draft_id", nextDrafts.map((row) => row.id));

        if (pickErr) {
          console.warn("Draft pick counts failed to load:", pickErr.message);
          setLoading(false);
          setLoadError(true);
          return;
        }

        const counts: Record<string, number> = {};
        for (const row of (pickRows ?? []) as DraftPickRow[]) {
          counts[row.draft_id] = (counts[row.draft_id] ?? 0) + 1;
        }
        setPickCountByDraft(counts);
      } else {
        setPickCountByDraft({});
      }

      setLoading(false);
    };

    void load();
  }, [competitionSlug, reloadKey]);

  async function createDraft() {
    if (isDraftLibraryLocked(competitionSlug)) {
      setMessage(lockMessage);
      return;
    }

    if (!userId) {
      setMessage("Log in to create a draft.");
      return;
    }

    const name = (newDraftName.trim() || defaultDraftName(drafts.length + 1)).slice(0, 80);
    setCreating(true);
    setMessage("");

    const { data: created, error } = await supabase
      .from("saved_drafts")
      .insert({
        user_id: userId,
        name,
        competition_slug: competitionSlug,
      })
      .select("id,name,created_at,updated_at")
      .single();

    if (error || !created) {
      setCreating(false);
      setMessage(
        isMissingCompetitionSlugColumn(error?.message)
          ? "Drafts for this competition aren’t available yet."
          : "We couldn’t create the draft. Try again.",
      );
      return;
    }

    const nextDraft: DraftRow = {
      id: created.id as string,
      name: created.name as string,
      created_at: created.created_at as string,
      updated_at: created.updated_at as string,
    };

    setDrafts((prev) => sortDrafts([nextDraft, ...prev]));
    setPickCountByDraft((prev) => ({ ...prev, [nextDraft.id]: 0 }));
    setNewDraftName("");
    setCreating(false);

    if (returnPoolId) {
      router.push(
        competitionPathWithParams(`/drafts/${nextDraft.id}`, competitionSlug, { returnPoolId }),
      );
      return;
    }

    setMessage(`Created "${nextDraft.name}".`);
  }

  async function deleteDraft(draftId: string, draftName: string) {
    const ok = window.confirm(`Delete "${draftName}"? This also removes it from any pools it’s entered in.`);
    if (!ok) return;

    setDeletingDraftId(draftId);
    setMessage("");

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setDeletingDraftId(null);
      setMessage("Log in to delete drafts.");
      return;
    }

    const res = await fetch("/api/drafts/delete", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ draftId }),
    });

    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setDeletingDraftId(null);
      setMessage(body.error ?? "We couldn’t delete the draft. Try again.");
      return;
    }

    setDrafts((prev) => prev.filter((row) => row.id !== draftId));
    setPickCountByDraft((prev) => {
      const next = { ...prev };
      delete next[draftId];
      return next;
    });
    setDeletingDraftId(null);
    setMessage(`Deleted "${draftName}".`);
  }

  const hasDrafts = useMemo(() => drafts.length > 0, [drafts]);
  const messageTone = /^(Created|Deleted)/.test(message) ? "success" : "error";

  return (
    <main className="pools-page">
      <AuthBar />
      <header className="pools-header">
        <div>
          <h1>Drafts</h1>
          <p title={draftsLocked ? lockMessage : undefined}>
            {competition.shortName}
            {userId && !loading ? ` · ${drafts.length} saved` : ""}
            {draftsLocked ? " · Drafts closed" : ""}
          </p>
        </div>
        <Link href={competitionPath("/pools", competitionSlug)} className="ui-btn ui-btn--md ui-btn--secondary">
          Go to pools
        </Link>
      </header>

      {userId && !draftsLocked ? (
        <form
          className="drafts-create"
          onSubmit={(event) => {
            event.preventDefault();
            void createDraft();
          }}
        >
          <label htmlFor="new-draft-name">New draft</label>
          <div className="drafts-create-row">
            <UiInput
              id="new-draft-name"
              value={newDraftName}
              onChange={(event) => setNewDraftName(event.target.value)}
              disabled={creating}
              placeholder={defaultDraftName(drafts.length + 1)}
              maxLength={80}
            />
            <UiButton type="submit" disabled={creating} variant="primary">
              {creating ? "Creating…" : "Create draft"}
            </UiButton>
          </div>
          <p className="drafts-create-hint">Leave the name blank to use “{defaultDraftName(drafts.length + 1)}”.</p>
        </form>
      ) : null}

      {message ? (
        <UiStatus role="status" aria-live="polite" tone={messageTone}>
          {message}
        </UiStatus>
      ) : null}

      {loading ? (
        <UiLoadingState title="Loading your drafts" description="One moment." />
      ) : !userId ? (
        <UiEmptyState
          as="div"
          title="Log in to see your drafts"
          description="Drafts you save will show up here."
          actions={
            <Link href="/login" className="ui-btn ui-btn--md ui-btn--primary">
              Log in
            </Link>
          }
        />
      ) : loadError ? (
        <UiErrorState
          as="div"
          title="We couldn’t load your drafts"
          description="Check your connection and try again."
          actions={
            <button type="button" className="ui-btn ui-btn--md ui-btn--secondary" onClick={() => setReloadKey((key) => key + 1)}>
              Try again
            </button>
          }
        />
      ) : hasDrafts ? (
        <ul className="pools-list">
          {drafts.map((draft) => {
            const draftHref = returnPoolId
              ? competitionPathWithParams(`/drafts/${draft.id}`, competitionSlug, { returnPoolId })
              : competitionPath(`/drafts/${draft.id}`, competitionSlug);
            const enterPoolHref = returnPoolId
              ? competitionPathWithParams(`/pool/${returnPoolId}/draft`, competitionSlug, { draftId: draft.id })
              : competitionPath("/pools", competitionSlug);
            const pickCount = pickCountByDraft[draft.id] ?? 0;

            return (
              <li key={draft.id} className="pools-row">
                <Link href={draftHref} className="pools-row-main">
                  <strong>{draft.name}</strong>
                  <span>
                    {pickCount} {pickCount === 1 ? "team" : "teams"} · Updated {formatUpdatedAt(draft.updated_at)}
                  </span>
                </Link>
                <div className="pools-row-actions">
                  <Link href={draftHref} className="ui-btn ui-btn--sm ui-btn--secondary">
                    {draftsLocked ? "View" : "Edit"}
                  </Link>
                  {draftsLocked && !returnPoolId ? null : (
                    <Link href={enterPoolHref} className="ui-btn ui-btn--sm ui-btn--primary">
                      {returnPoolId ? "Enter in pool" : "Enter in a pool"}
                    </Link>
                  )}
                  <button
                    type="button"
                    className="home-draft-icon-button"
                    data-tone="danger"
                    onClick={() => void deleteDraft(draft.id, draft.name)}
                    disabled={deletingDraftId === draft.id}
                    aria-label={deletingDraftId === draft.id ? `Deleting ${draft.name}` : `Delete ${draft.name}`}
                    title="Delete"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <UiEmptyState
          as="div"
          title="No drafts yet"
          description={
            draftsLocked
              ? "Drafts for this competition are closed."
              : "Create a draft above, pick your teams, then enter it in a pool."
          }
        />
      )}
    </main>
  );
}

export default function DraftsPage() {
  return (
    <Suspense fallback={null}>
      <DraftsPageContent />
    </Suspense>
  );
}
