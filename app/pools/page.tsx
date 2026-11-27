"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { draftLibraryLockMessage, formatDraftLockTimeET, isDraftLibraryLocked, isDraftLocked } from "@/lib/draftLock";
import { isMissingSavedDraftTablesError, sameTeamSet, type SavedDraftPickRow } from "@/lib/savedDrafts";
import { supabase } from "../../lib/supabaseClient";
import { competitionPath, getCompetition, type CompetitionSlug } from "@/lib/competitions";
import { resolveActiveCompetitionFromLocation } from "@/lib/activeCompetition";
import AuthBar from "../login/AuthBar";
import { canUseLegacyMarchMadnessFallback } from "@/lib/competitionData";
import { UiEmptyState, UiErrorState, UiFormField, UiInput, UiLoadingState, UiStatus } from "../components/ui/primitives";

type PoolRow = {
  id: string;
  name: string;
  is_private: boolean | null;
  lock_time: string | null;
  competition_slug?: string;
};

type MembershipRow = {
  pool_id: string;
};

type DraftRow = {
  id: string;
  name: string;
  updated_at: string;
};

type LeaveEntryRow = {
  id: string;
  entry_name: string | null;
};

type StatusTone = "success" | "error" | "info";

type StatusMessage = {
  tone: StatusTone;
  text: string;
};

type TabKey = "my" | "discover";

function privacyLabel(pool: PoolRow) {
  return (pool.is_private ?? true) ? "Private" : "Public";
}

function sortPoolsByName(a: PoolRow, b: PoolRow) {
  return a.name.localeCompare(b.name);
}

function sortDraftsByUpdatedAt(a: DraftRow, b: DraftRow) {
  return Date.parse(b.updated_at) - Date.parse(a.updated_at);
}

function isMissingEntryNameError(message?: string) {
  if (!message) return false;
  return (
    message.includes("column entries.entry_name does not exist") ||
    message.includes("Could not find the 'entry_name' column of 'entries' in the schema cache")
  );
}

function isMissingSavedDraftIdError(message?: string) {
  if (!message) return false;
  return (
    message.includes("column entries.saved_draft_id does not exist") ||
    message.includes("Could not find the 'saved_draft_id' column of 'entries' in the schema cache")
  );
}

function isSingleEntryPerPoolConstraintError(message?: string) {
  if (!message) return false;
  const lowered = message.toLowerCase();
  return (
    lowered.includes("entries_pool_id_user_id_key") ||
    (lowered.includes("duplicate key") &&
      lowered.includes("pool_id") &&
      lowered.includes("user_id"))
  );
}

function normalizeDraftName(value: string | null | undefined) {
  return (value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function isPoolEntryLocked(pool: PoolRow, competitionSlug: CompetitionSlug) {
  return isDraftLocked(pool.lock_time ?? null, new Date(), competitionSlug);
}

function lockedEntriesMessage(pool: PoolRow, competitionSlug: CompetitionSlug) {
  return `Draft entries are locked for ${pool.name} (${formatDraftLockTimeET(pool.lock_time, competitionSlug)}).`;
}

function PoolsPageContent() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  // URL first, then the competition the user last viewed.
  const competitionSlug = useMemo(
    () => resolveActiveCompetitionFromLocation(pathname, searchParams),
    [pathname, searchParams],
  );
  const [reloadKey, setReloadKey] = useState(0);
  const competition = getCompetition(competitionSlug);
  const [loading, setLoading] = useState(true);
  const [allPools, setAllPools] = useState<PoolRow[]>([]);
  const [myPools, setMyPools] = useState<PoolRow[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("my");
  const [query, setQuery] = useState("");
  const [allPoolsMsg, setAllPoolsMsg] = useState("");
  const [myPoolsMsg, setMyPoolsMsg] = useState("");
  const [joinStatus, setJoinStatus] = useState<StatusMessage | null>(null);

  const [joinModalPool, setJoinModalPool] = useState<PoolRow | null>(null);
  const [joinPasswordInput, setJoinPasswordInput] = useState("");
  const [joiningPool, setJoiningPool] = useState(false);

  const [draftModalPool, setDraftModalPool] = useState<PoolRow | null>(null);
  const [draftModalLoading, setDraftModalLoading] = useState(false);
  const [draftModalSubmitting, setDraftModalSubmitting] = useState(false);
  const [draftModalMessage, setDraftModalMessage] = useState("");
  const [availableDrafts, setAvailableDrafts] = useState<DraftRow[]>([]);
  const [draftPickMap, setDraftPickMap] = useState<Map<string, Set<string>>>(new Map());
  const [alreadyEnteredDraftIds, setAlreadyEnteredDraftIds] = useState<Set<string>>(new Set());
  const [selectedDraftIds, setSelectedDraftIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setAllPoolsMsg("");
      setMyPoolsMsg("");
      setJoinStatus(null);

      let { data: allRows, error: allErr } = await supabase
        .from("pools")
        .select("id,name,is_private,lock_time,competition_slug")
        .eq("competition_slug", competitionSlug)
        .order("name", { ascending: true });

      if (canUseLegacyMarchMadnessFallback(competitionSlug, allErr?.message)) {
        const fallback = await supabase
          .from("pools")
          .select("id,name,is_private,lock_time")
          .order("name", { ascending: true });
        allRows = (fallback.data ?? []).map((pool) => ({
          ...pool,
          competition_slug: null,
        }));
        allErr = fallback.error;
      }

      if (allErr) {
        console.warn("Pools failed to load:", allErr.message);
        setAllPoolsMsg(allErr.message);
        setMyPoolsMsg(allErr.message);
        setLoading(false);
        return;
      }

      const pools = ((allRows ?? []) as PoolRow[]).sort(sortPoolsByName);
      setAllPools(pools);

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        setUserId(null);
        setMyPools([]);
        setActiveTab("discover");
        setLoading(false);
        return;
      }

      setUserId(user.id);

      const { data: memberships, error: memberErr } = await supabase
        .from("pool_members")
        .select("pool_id")
        .eq("user_id", user.id);

      if (memberErr) {
        console.warn("Pool memberships failed to load:", memberErr.message);
        setMyPools([]);
        setMyPoolsMsg(memberErr.message);
        setLoading(false);
        return;
      }

      const memberPoolIds = new Set((memberships ?? []).map((m) => (m as MembershipRow).pool_id));
      const memberPools = pools.filter((pool) => memberPoolIds.has(pool.id)).sort(sortPoolsByName);
      setMyPools(memberPools);

      if (memberPools.length === 0) {
        setActiveTab("discover");
      }

      setLoading(false);
    };

    void load();
  }, [competitionSlug, reloadKey]);

  function retryLoad() {
    setReloadKey((key) => key + 1);
  }

  const myPoolIds = useMemo(() => new Set(myPools.map((pool) => pool.id)), [myPools]);

  const discoverPools = useMemo(
    () => allPools.filter((pool) => !myPoolIds.has(pool.id)).sort(sortPoolsByName),
    [allPools, myPoolIds],
  );

  const filteredDiscoverPools = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return discoverPools;
    return discoverPools.filter((pool) => pool.name.toLowerCase().includes(needle));
  }, [discoverPools, query]);

  const selectedDraftCount = selectedDraftIds.size;
  const draftModalPoolLocked = draftModalPool ? isPoolEntryLocked(draftModalPool, competitionSlug) : false;
  const poolsLocked = isDraftLibraryLocked(competitionSlug);
  const poolsLockedMessage = draftLibraryLockMessage(competitionSlug);

  function rememberJoinedPool(pool: PoolRow) {
    setMyPools((prev) => {
      if (prev.some((row) => row.id === pool.id)) return prev;
      return [...prev, pool].sort(sortPoolsByName);
    });
  }

  function openJoinModal(pool: PoolRow) {
    setJoinStatus(null);

    if (!userId) {
      setJoinStatus({ tone: "error", text: "Log in first to join a pool." });
      return;
    }

    if (myPoolIds.has(pool.id) && isPoolEntryLocked(pool, competitionSlug)) {
      setJoinStatus({ tone: "error", text: lockedEntriesMessage(pool, competitionSlug) });
      return;
    }

    setJoinModalPool(pool);
    setJoinPasswordInput("");
  }

  function closeJoinModal() {
    if (joiningPool) return;
    setJoinModalPool(null);
    setJoinPasswordInput("");
  }

  function closeDraftModal() {
    if (draftModalSubmitting) return;
    setDraftModalPool(null);
    setDraftModalLoading(false);
    setDraftModalSubmitting(false);
    setDraftModalMessage("");
    setAvailableDrafts([]);
    setDraftPickMap(new Map());
    setAlreadyEnteredDraftIds(new Set());
    setSelectedDraftIds(new Set());
  }

  async function loadDraftModal(pool: PoolRow) {
    if (isPoolEntryLocked(pool, competitionSlug)) {
      setDraftModalPool(null);
      setDraftModalLoading(false);
      setDraftModalSubmitting(false);
      setDraftModalMessage("");
      setJoinStatus({ tone: "error", text: lockedEntriesMessage(pool, competitionSlug) });
      return;
    }

    setDraftModalPool(pool);
    setDraftModalLoading(true);
    setDraftModalMessage("");
    setAvailableDrafts([]);
    setDraftPickMap(new Map());
    setAlreadyEnteredDraftIds(new Set());
    setSelectedDraftIds(new Set());

    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user;
    if (!user) {
      setDraftModalLoading(false);
      setDraftModalMessage("Please log in first.");
      return;
    }

    let draftsQuery = await supabase
      .from("saved_drafts")
      .select("id,name,updated_at")
      .eq("user_id", user.id)
      .eq("competition_slug", competitionSlug)
      .order("updated_at", { ascending: false });

    if (canUseLegacyMarchMadnessFallback(competitionSlug, draftsQuery.error?.message)) {
      draftsQuery = await supabase
        .from("saved_drafts")
        .select("id,name,updated_at")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false });
    }

    if (draftsQuery.error) {
      setDraftModalLoading(false);
      if (isMissingSavedDraftTablesError(draftsQuery.error.message)) {
        setDraftModalMessage("Saved drafts aren’t available right now. Try again later.");
        return;
      }
      setDraftModalMessage(draftsQuery.error.message);
      return;
    }

    const drafts = ((draftsQuery.data ?? []) as DraftRow[]).sort(sortDraftsByUpdatedAt);
    setAvailableDrafts(drafts);

    if (drafts.length === 0) {
      setDraftModalLoading(false);
      setDraftModalMessage("No saved drafts yet. Create one first, then come back and join.");
      return;
    }

    const draftIds = drafts.map((draft) => draft.id);
    const picksQuery = await supabase
      .from("saved_draft_picks")
      .select("draft_id,team_id")
      .in("draft_id", draftIds);

    if (picksQuery.error) {
      setDraftModalLoading(false);
      if (isMissingSavedDraftTablesError(picksQuery.error.message)) {
        setDraftModalMessage("Saved drafts aren’t available right now. Try again later.");
        return;
      }
      setDraftModalMessage(picksQuery.error.message);
      return;
    }

    const nextPickMap = new Map<string, Set<string>>();
    for (const draftId of draftIds) {
      nextPickMap.set(draftId, new Set());
    }
    for (const row of (picksQuery.data ?? []) as SavedDraftPickRow[]) {
      const picks = nextPickMap.get(row.draft_id) ?? new Set<string>();
      picks.add(row.team_id);
      nextPickMap.set(row.draft_id, picks);
    }

    const entryRowsWithNamesQuery = await supabase
      .from("entries")
      .select("id,entry_name")
      .eq("pool_id", pool.id)
      .eq("user_id", user.id);

    if (entryRowsWithNamesQuery.error && !isMissingEntryNameError(entryRowsWithNamesQuery.error.message)) {
      setDraftModalLoading(false);
      setDraftModalMessage(entryRowsWithNamesQuery.error.message);
      return;
    }

    let entryRows: LeaveEntryRow[] = [];
    if (entryRowsWithNamesQuery.error && isMissingEntryNameError(entryRowsWithNamesQuery.error.message)) {
      const fallbackEntryRowsQuery = await supabase
        .from("entries")
        .select("id")
        .eq("pool_id", pool.id)
        .eq("user_id", user.id);

      if (fallbackEntryRowsQuery.error) {
        setDraftModalLoading(false);
        setDraftModalMessage(fallbackEntryRowsQuery.error.message);
        return;
      }

      entryRows = ((fallbackEntryRowsQuery.data ?? []) as Array<{ id: string }>).map((row) => ({
        id: row.id,
        entry_name: null,
      }));
    } else {
      entryRows = (entryRowsWithNamesQuery.data ?? []) as LeaveEntryRow[];
    }

    const entryIds = entryRows.map((row) => row.id);
    const entryPickMap = new Map<string, Set<string>>();
    if (entryIds.length > 0) {
      const entryPicksQuery = await supabase
        .from("entry_picks")
        .select("entry_id,team_id")
        .in("entry_id", entryIds);

      if (entryPicksQuery.error) {
        setDraftModalLoading(false);
        setDraftModalMessage(entryPicksQuery.error.message);
        return;
      }

      for (const entryId of entryIds) entryPickMap.set(entryId, new Set());
      for (const row of (entryPicksQuery.data ?? []) as Array<{ entry_id: string; team_id: string }>) {
        const picks = entryPickMap.get(row.entry_id) ?? new Set<string>();
        picks.add(row.team_id);
        entryPickMap.set(row.entry_id, picks);
      }
    }

    const enteredDrafts = new Set<string>();
    const draftIdsByName = new Map<string, string[]>();
    for (const draft of drafts) {
      const key = normalizeDraftName(draft.name);
      if (!key) continue;
      const list = draftIdsByName.get(key) ?? [];
      list.push(draft.id);
      draftIdsByName.set(key, list);
    }
    for (const entry of entryRows) {
      const matchingDraftIds = draftIdsByName.get(normalizeDraftName(entry.entry_name));
      if (!matchingDraftIds) continue;
      for (const draftId of matchingDraftIds) {
        enteredDrafts.add(draftId);
      }
    }

    for (const draft of drafts) {
      const draftPicks = nextPickMap.get(draft.id) ?? new Set<string>();
      if (draftPicks.size === 0) continue;
      for (const entryPicks of entryPickMap.values()) {
        if (entryPicks.size === 0) continue;
        if (sameTeamSet(draftPicks, entryPicks)) {
          enteredDrafts.add(draft.id);
          break;
        }
      }
    }

    setDraftPickMap(nextPickMap);
    setAlreadyEnteredDraftIds(enteredDrafts);
    setDraftModalLoading(false);
  }

  async function joinPoolThenPickDrafts() {
    const pool = joinModalPool;
    if (!pool) return;

    setJoinStatus(null);
    setJoiningPool(true);
    const entriesLocked = isPoolEntryLocked(pool, competitionSlug);

    if (myPoolIds.has(pool.id)) {
      if (entriesLocked) {
        setJoiningPool(false);
        setJoinStatus({ tone: "error", text: lockedEntriesMessage(pool, competitionSlug) });
        return;
      }
      setJoinModalPool(null);
      setJoinPasswordInput("");
      setJoiningPool(false);
      await loadDraftModal(pool);
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData.session;

    if (!session) {
      setJoiningPool(false);
      setJoinStatus({ tone: "error", text: "Session expired. Log in again to join this pool." });
      return;
    }

    const requiresPassword = (pool.is_private ?? true) !== false;
    const password = joinPasswordInput.trim();

    if (requiresPassword && password.length === 0) {
      setJoiningPool(false);
      setJoinStatus({ tone: "error", text: "Enter the pool password to continue." });
      return;
    }

    const res = await fetch("/api/pools/join", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        poolId: pool.id,
        password,
      }),
    });

    const body = (await res.json().catch(() => ({}))) as { error?: string };

    if (!res.ok) {
      setJoiningPool(false);
      setJoinStatus({ tone: "error", text: body.error ?? "Failed to join pool." });
      return;
    }

    rememberJoinedPool(pool);
    setActiveTab("my");
    setJoinModalPool(null);
    setJoinPasswordInput("");
    setJoiningPool(false);

    if (entriesLocked) {
      setJoinStatus({ tone: "info", text: `Joined ${pool.name}. ${lockedEntriesMessage(pool, competitionSlug)}` });
      return;
    }

    await loadDraftModal(pool);
  }

  async function createEntry(poolId: string, userIdValue: string, entryName: string, savedDraftId: string): Promise<{ id: string }> {
    const insertWithName = await supabase
      .from("entries")
      .insert({
        pool_id: poolId,
        user_id: userIdValue,
        entry_name: entryName,
        saved_draft_id: savedDraftId,
      })
      .select("id")
      .single();

    if (!insertWithName.error && insertWithName.data) {
      return { id: insertWithName.data.id as string };
    }

    if (!isMissingEntryNameError(insertWithName.error?.message) && !isMissingSavedDraftIdError(insertWithName.error?.message)) {
      if (isSingleEntryPerPoolConstraintError(insertWithName.error?.message)) {
        throw new Error(
          "Your database still allows only one entry per pool. Run db/migrations/20260318_entries_allow_multiple_per_pool.sql, then try again."
        );
      }
      throw new Error(insertWithName.error?.message ?? "Failed to create entry.");
    }

    const insertFallback = await supabase
      .from("entries")
      .insert({
        pool_id: poolId,
        user_id: userIdValue,
        ...(isMissingEntryNameError(insertWithName.error?.message) ? {} : { entry_name: entryName }),
        ...(isMissingSavedDraftIdError(insertWithName.error?.message) ? {} : { saved_draft_id: savedDraftId }),
      })
      .select("id")
      .single();

    if (insertFallback.error || !insertFallback.data) {
      if (isSingleEntryPerPoolConstraintError(insertFallback.error?.message)) {
        throw new Error(
          "Your database still allows only one entry per pool. Run db/migrations/20260318_entries_allow_multiple_per_pool.sql, then try again."
        );
      }
      throw new Error(insertFallback.error?.message ?? "Failed to create entry.");
    }

    return { id: insertFallback.data.id as string };
  }

  async function submitSelectedDrafts() {
    const pool = draftModalPool;
    if (!pool) return;

    if (isPoolEntryLocked(pool, competitionSlug)) {
      setDraftModalMessage(lockedEntriesMessage(pool, competitionSlug));
      return;
    }

    if (selectedDraftIds.size === 0) {
      setDraftModalMessage("Select at least one draft.");
      return;
    }

    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user;
    if (!user) {
      setDraftModalMessage("Please log in first.");
      return;
    }

    const selectedRows = availableDrafts.filter(
      (draft) => selectedDraftIds.has(draft.id) && !alreadyEnteredDraftIds.has(draft.id)
    );

    if (selectedRows.length === 0) {
      setDraftModalMessage("Selected draft(s) are already in this pool.");
      return;
    }

    const lockQuery = await supabase
      .from("pools")
      .select("lock_time")
      .eq("id", pool.id)
      .single();

    if (lockQuery.error) {
      setDraftModalMessage(lockQuery.error.message);
      return;
    }

    const latestLockTime = (lockQuery.data as { lock_time: string | null }).lock_time;
    if (isDraftLocked(latestLockTime, new Date(), competitionSlug)) {
      setDraftModalMessage(`Draft entries are locked for ${pool.name} (${formatDraftLockTimeET(latestLockTime, competitionSlug)}).`);
      return;
    }

    setDraftModalSubmitting(true);
    setDraftModalMessage("");

    let created = 0;
    let skippedEmpty = 0;

    try {
      for (const draft of selectedRows) {
        const draftPickSet = draftPickMap.get(draft.id) ?? new Set<string>();
        const draftPickIds = Array.from(draftPickSet);

        if (draftPickIds.length === 0) {
          skippedEmpty += 1;
          continue;
        }

        const createdEntry = await createEntry(pool.id, user.id, draft.name.trim() || "My Bracket", draft.id);
        const rows = draftPickIds.map((teamId) => ({
          entry_id: createdEntry.id,
          team_id: teamId,
        }));

        const insertPicks = await supabase.from("entry_picks").insert(rows);
        if (insertPicks.error) {
          throw new Error(insertPicks.error.message);
        }
        created += 1;
      }
    } catch (error: unknown) {
      setDraftModalSubmitting(false);
      setDraftModalMessage(error instanceof Error ? error.message : "Failed to enter selected drafts.");
      return;
    }

    setDraftModalSubmitting(false);

    if (created === 0) {
      if (skippedEmpty > 0) {
        setDraftModalMessage(
          "No entries were created because the selected draft(s) have no teams yet. Add picks to your drafts and try again."
        );
      } else {
        setDraftModalMessage("No entries were created. Adjust your selection and try again.");
      }
      return;
    }

    closeDraftModal();
    setJoinStatus({
      tone: "success",
      text:
        `Entered ${created} draft${created === 1 ? "" : "s"} into ${pool.name}.` +
        (skippedEmpty > 0 ? ` Skipped ${skippedEmpty} empty draft${skippedEmpty === 1 ? "" : "s"}.` : ""),
    });
  }

  function toggleDraftSelection(draftId: string) {
    if (alreadyEnteredDraftIds.has(draftId)) return;
    setSelectedDraftIds((prev) => {
      const next = new Set(prev);
      if (next.has(draftId)) {
        next.delete(draftId);
      } else {
        next.add(draftId);
      }
      return next;
    });
  }

  function selectAllDrafts() {
    setSelectedDraftIds(
      new Set(availableDrafts.filter((draft) => !alreadyEnteredDraftIds.has(draft.id)).map((draft) => draft.id))
    );
  }

  function clearDraftSelection() {
    setSelectedDraftIds(new Set());
  }

  const myCount = myPools.length;
  const poolHref = (pool: PoolRow, suffix = "") => competitionPath(`/pool/${pool.id}${suffix}`, competitionSlug);

  return (
    <main className="pools-page">
      <AuthBar />
      <header className="pools-header">
        <div>
          <h1>Pools</h1>
          <p title={poolsLocked ? poolsLockedMessage : undefined}>
            {competition.shortName}
            {poolsLocked ? " · Entries closed" : ""}
          </p>
        </div>
        {poolsLocked ? null : (
          <Link href={competitionPath("/pools/new", competitionSlug)} className="ui-btn ui-btn--md ui-btn--primary">
            Create pool
          </Link>
        )}
      </header>

      <div className="segmented" role="group" aria-label="Pool view">
        <button type="button" aria-pressed={activeTab === "my"} onClick={() => setActiveTab("my")}>
          My pools{userId && !loading ? ` (${myCount})` : ""}
        </button>
        <button type="button" aria-pressed={activeTab === "discover"} onClick={() => setActiveTab("discover")}>
          Find a pool
        </button>
      </div>

      {joinStatus ? (
        <UiStatus role="status" aria-live="polite" tone={joinStatus.tone}>
          {joinStatus.text}
        </UiStatus>
      ) : null}

      {activeTab === "my" ? (
        <section aria-label="My pools" className="pools-section">
          {loading ? (
            <UiLoadingState title="Loading your pools" description="One moment." />
          ) : !userId ? (
            <UiEmptyState
              as="div"
              title="Log in to see your pools"
              description="Pools you join will show up here."
              actions={
                <Link href="/login" className="ui-btn ui-btn--md ui-btn--primary">
                  Log in
                </Link>
              }
            />
          ) : myPoolsMsg ? (
            <UiErrorState
              as="div"
              title="We couldn’t load your pools"
              description="Check your connection and try again."
              actions={
                <button type="button" className="ui-btn ui-btn--md ui-btn--secondary" onClick={retryLoad}>
                  Try again
                </button>
              }
            />
          ) : myCount === 0 ? (
            <UiEmptyState
              as="div"
              title="You haven’t joined a pool yet"
              description="Find a pool to join, or create one and invite friends."
              actions={
                <>
                  <button type="button" onClick={() => setActiveTab("discover")} className="ui-btn ui-btn--md ui-btn--primary">
                    Find a pool
                  </button>
                  {poolsLocked ? null : (
                    <Link href={competitionPath("/pools/new", competitionSlug)} className="ui-btn ui-btn--md ui-btn--secondary">
                      Create pool
                    </Link>
                  )}
                </>
              }
            />
          ) : (
            <ul className="pools-list">
              {myPools.map((pool) => {
                const entriesLocked = isPoolEntryLocked(pool, competitionSlug);
                return (
                  <li key={pool.id} className="pools-row">
                    <Link href={poolHref(pool)} className="pools-row-main">
                      <strong>{pool.name}</strong>
                      <span>
                        {privacyLabel(pool)} ·{" "}
                        {entriesLocked
                          ? `Entries closed ${formatDraftLockTimeET(pool.lock_time, competitionSlug)}`
                          : "Entries open"}
                      </span>
                    </Link>
                    <div className="pools-row-actions">
                      <Link href={poolHref(pool, "/leaderboard")} className="ui-btn ui-btn--sm ui-btn--secondary">
                        Standings
                      </Link>
                      {entriesLocked ? null : (
                        <Link href={poolHref(pool, "/draft")} className="ui-btn ui-btn--sm ui-btn--primary">
                          Enter drafts
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {activeTab === "discover" ? (
        <section aria-label="Find a pool" className="pools-section">
          <div className="pools-search">
            <label htmlFor="pool-search">Search pools</label>
            <UiInput
              id="pool-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pool name"
            />
          </div>

          {loading ? (
            <UiLoadingState title="Loading pools" description="One moment." />
          ) : allPoolsMsg ? (
            <UiErrorState
              as="div"
              title="We couldn’t load pools"
              description="Check your connection and try again."
              actions={
                <button type="button" className="ui-btn ui-btn--md ui-btn--secondary" onClick={retryLoad}>
                  Try again
                </button>
              }
            />
          ) : filteredDiscoverPools.length === 0 ? (
            <UiEmptyState
              as="div"
              title={
                query.trim()
                  ? "No pools match your search"
                  : allPools.length === 0
                    ? `No ${competition.shortName} pools yet`
                    : "You’re already in every pool"
              }
              description={
                query.trim()
                  ? "Try a shorter name, or clear the search to see every pool."
                  : poolsLocked
                    ? "Entries for this competition are closed."
                    : "Create a pool and invite friends with a link."
              }
            />
          ) : (
            <>
              {!userId ? <p className="pools-hint">Log in to join a pool.</p> : null}
              <ul className="pools-list">
                {filteredDiscoverPools.map((pool) => {
                  const isPrivate = (pool.is_private ?? true) !== false;
                  return (
                    <li key={pool.id} className="pools-row">
                      <div className="pools-row-main">
                        <strong>{pool.name}</strong>
                        <span>{isPrivate ? "Private · Password required" : "Public · Anyone can join"}</span>
                      </div>
                      <div className="pools-row-actions">
                        <Link href={poolHref(pool, "/leaderboard")} className="ui-btn ui-btn--sm ui-btn--secondary">
                          Standings
                        </Link>
                        <button
                          type="button"
                          onClick={() => openJoinModal(pool)}
                          disabled={!userId}
                          className="ui-btn ui-btn--sm ui-btn--primary"
                          aria-label={`Join ${pool.name}`}
                        >
                          Join
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      ) : null}

      {joinModalPool ? (
        <div role="presentation" onClick={closeJoinModal} className="app-modal-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-pool-title"
            onClick={(event) => event.stopPropagation()}
            className="app-modal"
          >
            <h2 id="join-pool-title">
              {myPoolIds.has(joinModalPool.id) ? `Enter drafts in ${joinModalPool.name}` : `Join ${joinModalPool.name}`}
            </h2>
            <p className="app-modal-copy">
              {myPoolIds.has(joinModalPool.id)
                ? "You’re already in this pool. Next, choose which drafts to enter."
                : isPoolEntryLocked(joinModalPool, competitionSlug)
                  ? "You can still join to follow the standings, but entries are closed."
                  : (joinModalPool.is_private ?? true) !== false
                    ? "This pool is private. Enter its password, then choose which drafts to enter."
                    : "Join this pool, then choose which drafts to enter."}
            </p>

            {(joinModalPool.is_private ?? true) !== false && !myPoolIds.has(joinModalPool.id) ? (
              <UiFormField
                label="Pool password"
                htmlFor="join-pool-password"
                helperText="Ask the person who created the pool."
                error={joinStatus?.text === "Enter the pool password to continue." ? joinStatus.text : undefined}
              >
                <UiInput
                  id="join-pool-password"
                  type="password"
                  autoFocus
                  value={joinPasswordInput}
                  onChange={(event) => setJoinPasswordInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !joiningPool) {
                      void joinPoolThenPickDrafts();
                    }
                  }}
                  aria-invalid={joinStatus?.text === "Enter the pool password to continue."}
                />
              </UiFormField>
            ) : null}

            <div className="app-modal-actions">
              <button
                type="button"
                onClick={closeJoinModal}
                disabled={joiningPool}
                className="ui-btn ui-btn--md ui-btn--secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void joinPoolThenPickDrafts()}
                disabled={joiningPool}
                className="ui-btn ui-btn--md ui-btn--primary"
              >
                {joiningPool ? "Joining…" : isPoolEntryLocked(joinModalPool, competitionSlug) ? "Join pool" : "Continue"}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {draftModalPool ? (
        <div role="presentation" onClick={closeDraftModal} className="app-modal-backdrop app-modal-backdrop--raised">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="enter-drafts-title"
            onClick={(event) => event.stopPropagation()}
            className="app-modal app-modal--wide"
          >
            <div className="pools-modal-intro">
              <h2 id="enter-drafts-title">Enter drafts in {draftModalPool.name}</h2>
              <p className="app-modal-copy">
                Each draft you choose becomes its own entry in the standings, so you can try different strategies.
              </p>
            </div>

            {draftModalLoading ? <UiLoadingState title="Loading your drafts" description="One moment." /> : null}

            {!draftModalLoading && availableDrafts.length > 0 ? (
              <>
                <div className="app-modal-actions pools-modal-select">
                  <button
                    type="button"
                    onClick={selectAllDrafts}
                    disabled={draftModalSubmitting || draftModalPoolLocked}
                    className="ui-btn ui-btn--sm ui-btn--secondary"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={clearDraftSelection}
                    disabled={draftModalSubmitting || draftModalPoolLocked}
                    className="ui-btn ui-btn--sm ui-btn--ghost"
                  >
                    Clear
                  </button>
                </div>

                <div className="app-modal-option-list">
                  {availableDrafts.map((draft) => {
                    const pickCount = draftPickMap.get(draft.id)?.size ?? 0;
                    const isAlreadyEntered = alreadyEnteredDraftIds.has(draft.id);
                    const checked = isAlreadyEntered || selectedDraftIds.has(draft.id);

                    return (
                      <label key={draft.id} className="app-modal-option" data-checked={checked} data-disabled={isAlreadyEntered}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDraftSelection(draft.id)}
                          disabled={draftModalSubmitting || isAlreadyEntered || draftModalPoolLocked}
                        />
                        <span className="pools-draft-option">
                          <strong>{draft.name}</strong>
                          <span>
                            {pickCount} {pickCount === 1 ? "team" : "teams"}
                            {isAlreadyEntered ? " · Already entered" : ""}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            ) : null}

            {!draftModalLoading && availableDrafts.length === 0 ? (
              <UiEmptyState
                as="div"
                title="You don’t have any saved drafts"
                description="Create a draft first, then come back to enter it in this pool."
                actions={
                  <Link href={competitionPath("/drafts", competitionSlug)} className="ui-btn ui-btn--md ui-btn--primary">
                    Go to drafts
                  </Link>
                }
              />
            ) : null}

            {draftModalMessage && availableDrafts.length > 0 ? (
              <UiStatus
                tone={
                  draftModalMessage.toLowerCase().includes("created") || draftModalMessage.toLowerCase().includes("entered")
                    ? "success"
                    : "error"
                }
              >
                {draftModalMessage}
              </UiStatus>
            ) : null}

            <div className="app-modal-actions app-modal-actions--split">
              <Link
                href={competitionPath("/drafts", competitionSlug)}
                onClick={closeDraftModal}
                className="ui-btn ui-btn--md ui-btn--ghost"
              >
                Manage drafts
              </Link>
              <div className="app-modal-actions">
                <button
                  type="button"
                  onClick={closeDraftModal}
                  disabled={draftModalSubmitting}
                  className="ui-btn ui-btn--md ui-btn--secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void submitSelectedDrafts()}
                  disabled={draftModalSubmitting || selectedDraftCount === 0 || draftModalLoading || draftModalPoolLocked}
                  className="ui-btn ui-btn--md ui-btn--primary"
                >
                  {draftModalSubmitting
                    ? "Entering…"
                    : selectedDraftCount === 0
                      ? "Enter drafts"
                      : `Enter ${selectedDraftCount} ${selectedDraftCount === 1 ? "draft" : "drafts"}`}
                </button>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

export default function PoolsPage() {
  return (
    <Suspense fallback={null}>
      <PoolsPageContent />
    </Suspense>
  );
}
