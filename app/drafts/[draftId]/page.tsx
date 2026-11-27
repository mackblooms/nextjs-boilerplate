"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { draftLibraryLockMessage, isDraftLibraryLocked } from "@/lib/draftLock";
import { supabase } from "@/lib/supabaseClient";
import {
  DRAFT_BUDGET,
  MAX_14_TO_16_SEEDS,
  MAX_1_SEEDS,
  MAX_2_SEEDS,
  WORLD_CUP_MAX_ELITE_TEAMS,
  sortDraftTeamsForCompetition,
  summarizeDraft,
  type DraftableTeam,
} from "@/lib/draftRules";
import { isMissingSavedDraftTablesError } from "@/lib/savedDrafts";
import { competitionPath, getCompetition, normalizeCompetitionSlug, type CompetitionSlug } from "@/lib/competitions";
import { canUseLegacyMarchMadnessFallback } from "@/lib/competitionData";
import { toSchoolDisplayName } from "@/lib/teamNames";
import { getWorldCupTierForCost, withWorldCupDraftCost } from "@/lib/worldCupRules";
import WorldCupTeamLabel from "../../components/WorldCupTeamLabel";
import { UiButton, UiEmptyState, UiFormField, UiInput, UiLoadingState, UiStatus } from "../../components/ui/primitives";

type DraftRow = {
  id: string;
  name: string;
  updated_at: string;
  user_id: string;
  competition_slug?: string;
};

type TeamRow = DraftableTeam & {
  logo_url?: string | null;
};

type GameRow = {
  round: string;
  team1_id: string | null;
  team2_id: string | null;
};

type DraftPickRow = {
  team_id: string;
};

type LinkedPoolEntry = {
  poolId: string;
  poolName: string | null;
  lockTime: string | null;
  competitionSlug: CompetitionSlug;
  entryIds: string[];
};

const LOAD_ERROR_MESSAGE = "We couldn’t load this draft. Check your connection and refresh the page.";

function sameSet(a: Set<string>, b: Set<string>) {
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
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

function isTeamRow(value: TeamRow | undefined): value is TeamRow {
  return Boolean(value);
}

export default function DraftDetailPage() {
  const params = useParams<{ draftId: string }>();
  const router = useRouter();
  const draftId = params.draftId;
  const [returnPoolId] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("returnPoolId")?.trim() ?? "";
  });

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const [draftName, setDraftName] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [savedSelected, setSavedSelected] = useState<Set<string>>(new Set());
  const [competitionSlug, setCompetitionSlug] = useState<CompetitionSlug>("world-cup");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [linkedPools, setLinkedPools] = useState<LinkedPoolEntry[]>([]);
  const [linkedPoolsLoading, setLinkedPoolsLoading] = useState(false);
  const [removingPoolId, setRemovingPoolId] = useState<string | null>(null);
  const [inspectedTeam, setInspectedTeam] = useState<TeamRow | null>(null);
  const draftsLocked = isDraftLibraryLocked(competitionSlug);
  const lockMessage = draftLibraryLockMessage(competitionSlug);

  const teamById = useMemo(() => {
    const map = new Map<string, TeamRow>();
    for (const row of teams) map.set(row.id, row);
    return map;
  }, [teams]);

  const selectedTeams = useMemo(
    () =>
      Array.from(selected)
        .map((teamId) => teamById.get(teamId))
        .filter(isTeamRow)
        .sort(sortDraftTeamsForCompetition(competitionSlug)),
    [competitionSlug, selected, teamById]
  );

  const summary = useMemo(
    () => summarizeDraft(selected, teamById, competitionSlug),
    [competitionSlug, selected, teamById],
  );
  const hasUnsavedChanges = useMemo(
    () => renameValue.trim() !== draftName.trim() || !sameSet(selected, savedSelected),
    [draftName, renameValue, savedSelected, selected]
  );

  async function loadLinkedPools(showLoading = false) {
    if (showLoading) setLinkedPoolsLoading(true);

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setLinkedPools([]);
      setLinkedPoolsLoading(false);
      return;
    }

    const res = await fetch("/api/drafts/linked-pools", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ draftId }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      entries?: LinkedPoolEntry[];
      error?: string;
    };

    if (!res.ok) {
      setLinkedPools([]);
      setLinkedPoolsLoading(false);
      setMessage(body.error ?? "Failed to load pool entries for this draft.");
      return;
    }

    setLinkedPools(body.entries ?? []);
    setLinkedPoolsLoading(false);
  }

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setMessage("");

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        setLoading(false);
        setMessage("Log in to see this draft.");
        return;
      }

      let { data: draftRow, error: draftErr } = await supabase
        .from("saved_drafts")
        .select("id,name,updated_at,user_id,competition_slug")
        .eq("id", draftId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (canUseLegacyMarchMadnessFallback("march-madness", draftErr?.message)) {
        const fallback = await supabase
          .from("saved_drafts")
          .select("id,name,updated_at,user_id")
          .eq("id", draftId)
          .eq("user_id", user.id)
          .maybeSingle();
        draftRow = fallback.data ? { ...fallback.data, competition_slug: null } : null;
        draftErr = fallback.error;
      }

      if (draftErr) {
        setLoading(false);
        if (isMissingSavedDraftTablesError(draftErr.message)) {
          setMessage("Saved drafts aren’t available right now. Try again later.");
          return;
        }
        console.warn("Draft failed to load:", draftErr.message);
        setMessage(LOAD_ERROR_MESSAGE);
        return;
      }

      if (!draftRow) {
        setLoading(false);
        setMessage("We couldn’t find this draft. It may have been deleted.");
        return;
      }

      const typedDraft = draftRow as DraftRow;
      const nextCompetitionSlug = normalizeCompetitionSlug(typedDraft.competition_slug);
      setCompetitionSlug(nextCompetitionSlug);
      setDraftName(typedDraft.name);
      setRenameValue(typedDraft.name);

      let { data: gameRows, error: gameErr } = await supabase
        .from("games")
        .select("round,team1_id,team2_id")
        .eq("competition_slug", nextCompetitionSlug);

      if (canUseLegacyMarchMadnessFallback(nextCompetitionSlug, gameErr?.message)) {
        const fallback = await supabase.from("games").select("round,team1_id,team2_id");
        gameRows = fallback.data;
        gameErr = fallback.error;
      }

      if (gameErr) {
        console.warn("Games failed to load:", gameErr.message);
        setLoading(false);
        setMessage(LOAD_ERROR_MESSAGE);
        return;
      }

      const r64TeamIds = Array.from(
        new Set(
          ((gameRows ?? []) as GameRow[])
            .filter((g) => nextCompetitionSlug === "world-cup" || g.round === "R64")
            .flatMap((g) => [g.team1_id, g.team2_id])
            .filter((id): id is string => Boolean(id))
        )
      );

      let teamQuery = supabase
        .from("teams")
        .select("id,name,seed,cost,logo_url")
        .eq("competition_slug", nextCompetitionSlug);
      if (r64TeamIds.length > 0) {
        teamQuery = teamQuery.in("id", r64TeamIds);
      }

      let { data: teamRows, error: teamErr } = await teamQuery;
      if (canUseLegacyMarchMadnessFallback(nextCompetitionSlug, teamErr?.message)) {
        const fallback = r64TeamIds.length > 0
          ? await supabase.from("teams").select("id,name,seed,cost,logo_url").in("id", r64TeamIds)
          : await supabase.from("teams").select("id,name,seed,cost,logo_url");
        teamRows = fallback.data;
        teamErr = fallback.error;
      }
      if (teamErr) {
        console.warn("Teams failed to load:", teamErr.message);
        setLoading(false);
        setMessage(LOAD_ERROR_MESSAGE);
        return;
      }
      const normalizedTeamRows = ((teamRows ?? []) as TeamRow[]).map((team) =>
        nextCompetitionSlug === "world-cup" ? withWorldCupDraftCost(team) : team,
      );
      setTeams(normalizedTeamRows.sort(sortDraftTeamsForCompetition(nextCompetitionSlug)));

      const { data: pickRows, error: pickErr } = await supabase
        .from("saved_draft_picks")
        .select("team_id")
        .eq("draft_id", draftId);

      if (pickErr) {
        console.warn("Draft picks failed to load:", pickErr.message);
        setLoading(false);
        setMessage(LOAD_ERROR_MESSAGE);
        return;
      }

      const picked = new Set(((pickRows ?? []) as DraftPickRow[]).map((row) => row.team_id));
      setSelected(new Set(picked));
      setSavedSelected(new Set(picked));

      if (nextCompetitionSlug === "march-madness" && r64TeamIds.length === 0) {
        setMessage("The tournament field isn’t set yet. Teams will appear here once it is.");
      }

      setLoading(false);
      void loadLinkedPools(true);
    };

    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId]);

  function toggleTeam(teamId: string) {
    if (isDraftLibraryLocked(competitionSlug)) {
      setMessage(lockMessage);
      return;
    }

    setMessage("");
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) {
        next.delete(teamId);
        return next;
      }

      next.add(teamId);
      const nextSummary = summarizeDraft(next, teamById, competitionSlug);
      if (!nextSummary.isValid) {
        setMessage(nextSummary.error ?? "That selection breaks draft constraints.");
        return prev;
      }
      return next;
    });
  }

  async function saveDraft() {
    if (isDraftLibraryLocked(competitionSlug)) {
      setMessage(lockMessage);
      return;
    }

    const nextName = renameValue.trim().slice(0, 80);
    if (!nextName) {
      setMessage("Enter a draft name.");
      return;
    }

    if (!summary.isValid) {
      setMessage(summary.error ?? "Draft is invalid.");
      return;
    }

    setSaving(true);
    setMessage("");

    const touchedAt = new Date().toISOString();

    const { error: updateErr } = await supabase
      .from("saved_drafts")
      .update({
        name: nextName,
        updated_at: touchedAt,
      })
      .eq("id", draftId);

    if (updateErr) {
      setSaving(false);
      setMessage(updateErr.message);
      return;
    }

    const { error: deleteErr } = await supabase
      .from("saved_draft_picks")
      .delete()
      .eq("draft_id", draftId);

    if (deleteErr) {
      setSaving(false);
      setMessage(deleteErr.message);
      return;
    }

    const rows = Array.from(selected).map((teamId) => ({
      draft_id: draftId,
      team_id: teamId,
    }));
    if (rows.length > 0) {
      const { error: insertErr } = await supabase
        .from("saved_draft_picks")
        .insert(rows);
      if (insertErr) {
        setSaving(false);
        setMessage(insertErr.message);
        return;
      }
    }

    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (sessionErr || !accessToken) {
      setSaving(false);
      setMessage(
        sessionErr
          ? `Draft saved, but linked pool entries were not updated: ${sessionErr.message}`
          : "Draft saved, but linked pool entries were not updated: missing auth token."
      );
      return;
    }

    const syncRes = await fetch("/api/drafts/sync-linked-entries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ draftId }),
    });
    const syncJson = (await syncRes.json().catch(() => ({}))) as {
      syncedEntries?: number;
      error?: string;
    };
    if (!syncRes.ok) {
      setSaving(false);
      setMessage(`Draft saved, but linked pool entries were not updated: ${syncJson.error ?? "Unknown error"}`);
      return;
    }

    setDraftName(nextName);
    setRenameValue(nextName);
    setSavedSelected(new Set(selected));
    setSaving(false);

    if (returnPoolId) {
      router.push(
        competitionPathWithParams(`/pool/${returnPoolId}/draft`, competitionSlug, { draftId }),
      );
      return;
    }

    setMessage(
      syncJson.syncedEntries && syncJson.syncedEntries > 0
        ? `Draft saved and updated ${syncJson.syncedEntries} pool ${syncJson.syncedEntries === 1 ? "entry" : "entries"}.`
        : "Draft saved."
    );
  }

  async function deleteDraft() {
    const ok = window.confirm(`Delete "${draftName || "this draft"}" permanently? This removes it from every pool too.`);
    if (!ok) return;

    setDeleting(true);
    setMessage("");

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setDeleting(false);
      setMessage("Please log in first.");
      return;
    }

    const res = await fetch("/api/drafts/delete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ draftId }),
    });

    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setDeleting(false);
      setMessage(body.error ?? "Failed to delete draft.");
      return;
    }

    router.push(competitionPath("/drafts", competitionSlug));
  }

  async function removeDraftFromPool(entry: LinkedPoolEntry) {
    const poolName = entry.poolName ?? "this pool";
    const ok = window.confirm(`Remove "${draftName || "this draft"}" from ${poolName}? The saved draft will stay in your drafts.`);
    if (!ok) return;

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setMessage("Please log in first.");
      return;
    }

    setRemovingPoolId(entry.poolId);
    setMessage("");

    const res = await fetch("/api/pools/leave", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        poolId: entry.poolId,
        entryIds: entry.entryIds,
      }),
    });

    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setRemovingPoolId(null);
      setMessage(body.error ?? "Failed to remove draft from pool.");
      return;
    }

    setLinkedPools((prev) => prev.filter((row) => row.poolId !== entry.poolId));
    setRemovingPoolId(null);
    setMessage(`Removed "${draftName || "draft"}" from ${poolName}.`);
  }

  const competition = getCompetition(competitionSlug);
  const draftsListHref = returnPoolId
    ? competitionPathWithParams("/drafts", competitionSlug, { returnPoolId })
    : competitionPath("/drafts", competitionSlug);
  const messageTone: "success" | "info" | "error" =
    /^(Draft saved|Removed)/.test(message) && !message.includes("but ")
      ? "success"
      : message === lockMessage || message.startsWith("The tournament field")
        ? "info"
        : "error";
  const spent = summary.totalCost;
  const saveLabel = saving ? "Saving…" : draftsLocked ? "Drafts closed" : hasUnsavedChanges ? "Save draft" : "Saved";
  const saveDisabled = saving || draftsLocked || !hasUnsavedChanges || !summary.isValid;
  const teamMeta = (team: TeamRow) =>
    competitionSlug === "world-cup"
      ? `${getWorldCupTierForCost(team.cost)?.name ?? "World Cup"} tier`
      : `Seed ${team.seed}`;
  const teamName = (team: TeamRow) =>
    competitionSlug === "world-cup" ? (
      <WorldCupTeamLabel name={team.name} logoUrl={team.logo_url} />
    ) : (
      toSchoolDisplayName(team.name)
    );

  if (loading) {
    return (
      <main className="draft-editor">
        <UiLoadingState title="Loading your draft" description="One moment." />
      </main>
    );
  }

  return (
    <main className="draft-editor">
      <header className="draft-editor-header">
        <Link href={draftsListHref} className="draft-back">
          ← All drafts
        </Link>
        <div className="draft-editor-title">
          <div>
            <h1>{draftName || "Draft"}</h1>
            <p>
              {competition.shortName} ·{" "}
              {draftsLocked ? lockMessage : `Pick teams within the ${DRAFT_BUDGET}-point budget, then save.`}
            </p>
          </div>
          <div className="draft-editor-actions">
            <button
              type="button"
              className="auth-text-button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("bb:open-how-it-works", { detail: { competitionSlug } }))
              }
            >
              How scoring works
            </button>
            <button type="button" className="draft-delete" onClick={() => void deleteDraft()} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete draft"}
            </button>
          </div>
        </div>
      </header>

      {message ? (
        <UiStatus role="status" aria-live="polite" tone={messageTone}>
          {message}
        </UiStatus>
      ) : null}

      <div className="draft-editor-layout">
        <section className="draft-team-panel" aria-labelledby="draft-teams-title">
          <div className="draft-panel-head">
            <h2 id="draft-teams-title">Teams</h2>
            <span>{selected.size} selected</span>
          </div>

          {teams.length === 0 ? (
            <UiEmptyState
              as="div"
              title="Teams aren’t available yet"
              description="Teams appear here once the field is set."
            />
          ) : (
            <ul className="draft-team-list">
              {teams.map((team) => {
                const checked = selected.has(team.id);
                const inputId = `team-${team.id}`;
                return (
                  <li key={team.id} className="draft-team-row" data-selected={checked}>
                    <input
                      id={inputId}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTeam(team.id)}
                      disabled={draftsLocked || saving}
                    />
                    <label htmlFor={inputId} className="draft-team-name">
                      <strong>{teamName(team)}</strong>
                      <span>{teamMeta(team)}</span>
                    </label>
                    <span className="draft-team-cost num">
                      {team.cost}
                      <small> pts</small>
                    </span>
                    <button
                      type="button"
                      onClick={() => setInspectedTeam(team)}
                      className="draft-team-detail"
                      aria-label={`Details for ${toSchoolDisplayName(team.name)}`}
                    >
                      Details
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="draft-summary" aria-label="Draft summary">
          <section className="draft-summary-card" id="draft-save">
            <UiFormField label="Draft name" htmlFor="draft-name">
              <UiInput
                id="draft-name"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                disabled={draftsLocked || saving}
                maxLength={80}
              />
            </UiFormField>

            <div className="draft-budget">
              <div>
                <span>Spent</span>
                <strong className="num">{spent}</strong>
              </div>
              <div>
                <span>Left</span>
                <strong className="num" data-negative={summary.remaining < 0}>
                  {summary.remaining}
                </strong>
              </div>
              <div>
                <span>Teams</span>
                <strong className="num">{selected.size}</strong>
              </div>
            </div>
            <progress
              className="draft-budget-bar"
              max={DRAFT_BUDGET}
              value={Math.min(spent, DRAFT_BUDGET)}
              aria-label={`${spent} of ${DRAFT_BUDGET} points spent`}
            />

            <dl className="draft-limits">
              {competitionSlug === "march-madness" ? (
                <>
                  <div>
                    <dt>1-seeds</dt>
                    <dd>{summary.count1} of {MAX_1_SEEDS}</dd>
                  </div>
                  <div>
                    <dt>2-seeds</dt>
                    <dd>{summary.count2} of {MAX_2_SEEDS}</dd>
                  </div>
                  <div>
                    <dt>Seeds 14–16</dt>
                    <dd>{summary.count141516} of {MAX_14_TO_16_SEEDS}</dd>
                  </div>
                </>
              ) : (
                <div>
                  <dt>Gold tier and above</dt>
                  <dd>{summary.countWorldCupElite} of {WORLD_CUP_MAX_ELITE_TEAMS}</dd>
                </div>
              )}
            </dl>

            {summary.isValid ? null : (
              <p className="draft-invalid" role="alert">
                {summary.error ?? "This draft breaks a draft rule."}
              </p>
            )}

            <UiButton type="button" onClick={() => void saveDraft()} disabled={saveDisabled} variant="primary" size="lg" fullWidth>
              {saveLabel}
            </UiButton>
            {hasUnsavedChanges && !draftsLocked ? <p className="draft-unsaved">You have unsaved changes.</p> : null}
          </section>

          <section className="draft-summary-card" aria-labelledby="draft-selected-title">
            <div className="draft-panel-head">
              <h2 id="draft-selected-title">Your teams</h2>
              <span>{selectedTeams.length}</span>
            </div>
            {selectedTeams.length === 0 ? (
              <p className="draft-muted">No teams yet. Check teams in the list to add them.</p>
            ) : (
              <ul className="draft-selected-list">
                {selectedTeams.map((team) => (
                  <li key={team.id}>
                    <span className="draft-selected-name">
                      {teamName(team)}
                      <small>{teamMeta(team)}</small>
                    </span>
                    <span className="num">{team.cost}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="draft-summary-card" aria-labelledby="draft-pools-title">
            <div className="draft-panel-head">
              <h2 id="draft-pools-title">Pools using this draft</h2>
              <button
                type="button"
                className="auth-text-button"
                onClick={() => void loadLinkedPools(true)}
                disabled={linkedPoolsLoading}
              >
                {linkedPoolsLoading ? "Refreshing…" : "Refresh"}
              </button>
            </div>
            {linkedPools.length === 0 ? (
              <p className="draft-muted">
                {linkedPoolsLoading ? "Checking pools…" : "Not entered in any pools yet."}
              </p>
            ) : (
              <>
                <ul className="draft-selected-list">
                  {linkedPools.map((entry) => (
                    <li key={entry.poolId}>
                      <span className="draft-selected-name">
                        <Link href={competitionPath(`/pool/${entry.poolId}`, entry.competitionSlug)}>
                          {entry.poolName ?? "Pool"}
                        </Link>
                        <small>
                          {entry.entryIds.length} {entry.entryIds.length === 1 ? "entry" : "entries"}
                        </small>
                      </span>
                      <button
                        type="button"
                        className="draft-delete"
                        onClick={() => void removeDraftFromPool(entry)}
                        disabled={removingPoolId === entry.poolId}
                      >
                        {removingPoolId === entry.poolId ? "Removing…" : "Remove"}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="draft-muted">Saving this draft updates its entries in these pools.</p>
              </>
            )}
          </section>
        </aside>
      </div>

      {/* Phones: keep the budget and Save in reach while scrolling the team list. */}
      <div className="draft-savebar">
        <div>
          <strong className="num">
            {spent} / {DRAFT_BUDGET}
          </strong>
          <span>
            {selected.size} {selected.size === 1 ? "team" : "teams"}
            {summary.isValid ? "" : " · Over a limit"}
          </span>
        </div>
        <UiButton type="button" onClick={() => void saveDraft()} disabled={saveDisabled} variant="primary">
          {saveLabel}
        </UiButton>
      </div>

      {inspectedTeam ? (
        <div role="presentation" onClick={() => setInspectedTeam(null)} className="app-sheet-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-sheet-title"
            onClick={(event) => event.stopPropagation()}
            className="app-bottom-sheet"
          >
            <div className="app-sheet-grabber" aria-hidden="true" />
            <div className="app-sheet-header">
              <h2 id="team-sheet-title">{teamName(inspectedTeam)}</h2>
              <button
                type="button"
                onClick={() => setInspectedTeam(null)}
                className="ui-btn ui-btn--sm ui-btn--secondary"
                autoFocus
              >
                Close
              </button>
            </div>
            <div className="team-detail-grid">
              <div>
                <span>Price</span>
                <strong>{inspectedTeam.cost} pts</strong>
              </div>
              <div>
                <span>{competitionSlug === "world-cup" ? "Tier" : "Seed"}</span>
                <strong>
                  {competitionSlug === "world-cup"
                    ? getWorldCupTierForCost(inspectedTeam.cost)?.name ?? "World Cup"
                    : inspectedTeam.seed}
                </strong>
              </div>
              <div>
                <span>In your draft</span>
                <strong>{selected.has(inspectedTeam.id) ? "Yes" : "No"}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleTeam(inspectedTeam.id)}
              disabled={draftsLocked || saving}
              className="ui-btn ui-btn--md ui-btn--primary"
            >
              {selected.has(inspectedTeam.id) ? "Remove from draft" : "Add to draft"}
            </button>
          </section>
        </div>
      ) : null}
    </main>
  );
}
