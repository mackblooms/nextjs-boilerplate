"use client";

import { Capacitor } from "@capacitor/core";
import { Haptics } from "@capacitor/haptics";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ACTIVE_POOL_CHANGED_EVENT,
  getStoredActivePoolId,
  setStoredActivePoolId,
} from "../../lib/activePool";
import { getStoredActiveCompetition, setStoredActiveCompetition } from "../../lib/activeCompetition";
import { withAvatarFallback } from "../../lib/avatar";
import {
  competitionChoices,
  seasonPreview,
  competitionPath,
  getCompetition,
  normalizeCompetitionSlug,
  type CompetitionSlug,
} from "../../lib/competitions";
import { canUseLegacyMarchMadnessFallback, isMissingCompetitionSlugColumn } from "../../lib/competitionData";
import { supabase } from "../../lib/supabaseClient";
import { useAutoHideOnScroll } from "./useAutoHideOnScroll";

type Pool = { id: string; name: string; created_by: string; competition_slug?: string | null };
type Theme = "light" | "dark";

const COMPACT_NAV_QUERY = "(max-width: 780px)";
const DOCK_HOLD_DELAY_MS = 130;
const SELECTION_HAPTIC_FALLBACK_MS = 7;

function getPreferredTheme(): Theme {
  if (typeof window === "undefined") return "light";

  const stored = window.localStorage.getItem("theme");
  if (stored === "light" || stored === "dark") return stored;

  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function vibrateSelectionFallback() {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  navigator.vibrate(SELECTION_HAPTIC_FALLBACK_MS);
}

function triggerSelectionStartHaptic() {
  if (!Capacitor.isNativePlatform()) {
    vibrateSelectionFallback();
    return;
  }

  void Haptics.selectionStart().catch(vibrateSelectionFallback);
}

function triggerSelectionChangedHaptic() {
  if (!Capacitor.isNativePlatform()) {
    vibrateSelectionFallback();
    return;
  }

  void Haptics.selectionChanged().catch(vibrateSelectionFallback);
}

function triggerSelectionEndHaptic() {
  if (!Capacitor.isNativePlatform()) return;

  void Haptics.selectionEnd().catch(() => {});
}

function HomeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M3 10.5 12 3l9 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 9.8V20h13V9.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.6 20v-5.5h4.8V20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChecklistIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <rect
        x="4"
        y="4"
        width="16"
        height="16"
        rx="3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="m7.4 9.1 1.5 1.7 2.5-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.8 8.7h3.8M12.8 12.3h3.8M7.4 15.1l1.5 1.7 2.5-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GroupIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="9" cy="9" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="16.2" cy="10" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M4.8 18.4c.5-2.7 2.7-4.4 5.4-4.4s4.9 1.7 5.4 4.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M14.2 18.4c.4-1.9 2-3.2 4-3.2.5 0 1 0 1.5.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BracketIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M3.8 4.5h5.2v6.1h5.9v2.8H9v6.1H3.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20.2 4.5H15v6.1H9.1v2.8H15v6.1h5.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PodiumIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M3.5 19.8h17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="9.3" y="9" width="5.4" height="10.8" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3.8" y="12.3" width="4.1" height="7.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="16.1" y="13.6" width="4.1" height="6.2" rx="1" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M10.8 7.2h2.4M5 10.6h1.6M17.3 12h1.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function AppTopNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [userId, setUserId] = useState<string | null>(null);
  const [storedCompetitionSlug, setStoredCompetitionSlug] = useState<CompetitionSlug>(() =>
    getStoredActiveCompetition(),
  );
  const [activePoolId, setActivePoolId] = useState<string | null>(null);
  const [activePool, setActivePool] = useState<Pool | null>(null);
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => getPreferredTheme());
  const [isCompact, setIsCompact] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const [dockExpanded, setDockExpanded] = useState(false);
  const [scrubActive, setScrubActive] = useState(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const isAutoHidden = useAutoHideOnScroll({
    scrollDelta: isCompact ? 11 : 14,
    showAtTop: 72,
    hideAfter: isCompact ? 110 : 146,
  });

  const holdTimerRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const scrubIndexRef = useRef<number | null>(null);
  const scrubHapticsActiveRef = useRef(false);
  const dockRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null);
  const wasDrawerOpenRef = useRef(false);
  const drawerPanelRef = useRef<HTMLDivElement | null>(null);
  const sportRailRef = useRef<HTMLDivElement | null>(null);
  const suppressClickRef = useRef(false);

  const poolIdFromPath = useMemo(() => {
    const match = pathname.match(/^\/pool\/([^/]+)/);
    return match?.[1] ?? null;
  }, [pathname]);

  const explicitCompetition = searchParams.get("competition");
  const isSeasonPreview = pathname === seasonPreview.href || pathname.startsWith(`${seasonPreview.href}/`);
  const isSeasonStandings = pathname.startsWith(`${seasonPreview.href}/standings`);
  const competitionSlug =
    pathname === "/world-cup"
      ? "world-cup"
      : explicitCompetition
        ? normalizeCompetitionSlug(explicitCompetition)
        : storedCompetitionSlug;
  const isHomeRoute = pathname === "/" || pathname === "/world-cup" || isSeasonPreview;

  useEffect(() => {
    setIsNativeApp(Capacitor.isNativePlatform());
  }, []);

  useEffect(() => {
    setStoredCompetitionSlug(competitionSlug);
    setStoredActiveCompetition(competitionSlug);
  }, [competitionSlug]);

  useEffect(() => {
    if (!isNativeApp) return;
    if (!isHomeRoute) return;

    const activeSport = sportRailRef.current?.querySelector<HTMLElement>(
      `[data-sport-slug="${isSeasonPreview ? seasonPreview.slug : competitionSlug}"]`
    );
    activeSport?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [competitionSlug, isNativeApp, isHomeRoute, isSeasonPreview]);

  useEffect(() => {
    let canceled = false;
    const skipAuthSync = pathname.startsWith("/cbb/player-projections");

    const resetNav = () => {
      if (canceled) return;
      setUserId(null);
      setActivePoolId(null);
      setActivePool(null);
      setProfileAvatarUrl(null);
    };

    const syncAuth = async () => {
      if (skipAuthSync) {
        resetNav();
        return;
      }

      try {
        const { data: authData } = await supabase.auth.getUser();
        const user = authData.user;
        if (!user) {
          resetNav();
          return;
        }

        if (canceled) return;
        setUserId(user.id);
      } catch {
        resetNav();
      }
    };

    void syncAuth();

    if (skipAuthSync) {
      return () => {
        canceled = true;
      };
    }

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        resetNav();
        return;
      }

      if (canceled) return;
      setUserId(session.user.id);
    });

    return () => {
      canceled = true;
      sub.subscription.unsubscribe();
    };
  }, [pathname]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    window.localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia(COMPACT_NAV_QUERY);
    const syncCompact = () => setIsCompact(media.matches);
    syncCompact();

    const onChange = (event: MediaQueryListEvent) => {
      setIsCompact(event.matches);
    };

    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    }

    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, []);

  useEffect(() => {
    let canceled = false;

    const loadAvatar = async () => {
      if (!userId) {
        if (!canceled) setProfileAvatarUrl(null);
        return;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("user_id", userId)
        .maybeSingle();

      if (canceled) return;

      if (error) {
        setProfileAvatarUrl(withAvatarFallback(userId, null));
        return;
      }

      const row = (data as { avatar_url: string | null } | null) ?? null;
      setProfileAvatarUrl(withAvatarFallback(userId, row?.avatar_url ?? null));
    };

    void loadAvatar();

    return () => {
      canceled = true;
    };
  }, [userId]);

  useEffect(() => {
    let canceled = false;

    const loadPoolContext = async () => {
      if (!userId) {
        if (!canceled) {
          setActivePoolId(null);
          setActivePool(null);
        }
        return;
      }

      const { data: memberships } = await supabase
        .from("pool_members")
        .select("pool_id")
        .eq("user_id", userId)
        .order("joined_at", { ascending: true });

      if (canceled) return;

      const membershipPoolIds = (memberships ?? []).map((m) => m.pool_id);
      let poolRows: Pool[] = [];

      if (membershipPoolIds.length > 0) {
        let { data, error } = await supabase
          .from("pools")
          .select("id,name,created_by,competition_slug")
          .in("id", membershipPoolIds);

        if (canUseLegacyMarchMadnessFallback(competitionSlug, error?.message)) {
          const fallback = await supabase
            .from("pools")
            .select("id,name,created_by")
            .in("id", membershipPoolIds);
          data = (fallback.data ?? []).map((pool) => ({ ...pool, competition_slug: null }));
          error = fallback.error;
        }

        if (!error) poolRows = (data ?? []) as Pool[];
      }

      const competitionPoolRows = poolRows.filter(
        (pool) => normalizeCompetitionSlug(pool.competition_slug) === competitionSlug,
      );
      const competitionPoolIds = new Set(competitionPoolRows.map((pool) => pool.id));
      const storedPoolId = getStoredActivePoolId();
      const selectedPoolId =
        poolIdFromPath ??
        (storedPoolId && competitionPoolIds.has(storedPoolId) ? storedPoolId : null) ??
        competitionPoolRows[0]?.id ??
        null;

      setActivePoolId(selectedPoolId);
      setStoredActivePoolId(selectedPoolId);

      if (!selectedPoolId) {
        setActivePool(null);
        return;
      }

      let poolData = competitionPoolRows.find((pool) => pool.id === selectedPoolId) ?? null;

      if (!poolData) {
        let { data, error } = await supabase
          .from("pools")
          .select("id,name,created_by,competition_slug")
          .eq("id", selectedPoolId)
          .single();

        if (canUseLegacyMarchMadnessFallback(competitionSlug, error?.message)) {
          const fallback = await supabase
            .from("pools")
            .select("id,name,created_by")
            .eq("id", selectedPoolId)
            .single();
          data = fallback.data ? { ...fallback.data, competition_slug: null } : null;
          error = fallback.error;
        }

        poolData = data as Pool | null;
      }

      if (canceled) return;
      setActivePool(poolData ?? null);
      if (poolIdFromPath && poolData) {
        const nextCompetitionSlug = normalizeCompetitionSlug(poolData.competition_slug);
        setStoredCompetitionSlug(nextCompetitionSlug);
        setStoredActiveCompetition(nextCompetitionSlug);
      }
    };

    void loadPoolContext();

    return () => {
      canceled = true;
    };
  }, [competitionSlug, poolIdFromPath, userId]);

  useEffect(() => {
    if (poolIdFromPath || !userId) return;

    let canceled = false;

    const onActivePoolChanged = async (event: Event) => {
      const customEvent = event as CustomEvent<{ poolId?: string | null }>;
      const nextPoolId = customEvent.detail?.poolId?.trim() ?? null;

      if (canceled) return;
      setActivePoolId(nextPoolId);

      if (!nextPoolId) {
        setActivePool(null);
        return;
      }

      let { data: poolData, error } = await supabase
        .from("pools")
        .select("id,name,created_by,competition_slug")
        .eq("id", nextPoolId)
        .single();

      if (isMissingCompetitionSlugColumn(error?.message)) {
        const fallback = await supabase
          .from("pools")
          .select("id,name,created_by")
          .eq("id", nextPoolId)
          .single();
        poolData = fallback.data ? { ...fallback.data, competition_slug: null } : null;
        error = fallback.error;
      }

      if (canceled) return;
      setActivePool(poolData ?? null);
      if (poolData) {
        const nextCompetitionSlug = normalizeCompetitionSlug(poolData.competition_slug);
        setStoredCompetitionSlug(nextCompetitionSlug);
        setStoredActiveCompetition(nextCompetitionSlug);
      }
    };

    window.addEventListener(ACTIVE_POOL_CHANGED_EVENT, onActivePoolChanged as EventListener);

    return () => {
      canceled = true;
      window.removeEventListener(ACTIVE_POOL_CHANGED_EVENT, onActivePoolChanged as EventListener);
    };
  }, [poolIdFromPath, userId]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setDrawerOpen(false);
      setHelpOpen(false);
      setDockExpanded(false);
      setScrubActive(false);
      setScrubIndex(null);
      scrubIndexRef.current = null;
      if (scrubHapticsActiveRef.current) {
        triggerSelectionEndHaptic();
        scrubHapticsActiveRef.current = false;
      }
    };

    const onPointerDown = (event: MouseEvent) => {
      if (!drawerOpen) return;
      if (!drawerPanelRef.current) return;
      if (drawerPanelRef.current.contains(event.target as Node)) return;
      setDrawerOpen(false);
    };

    document.addEventListener("keydown", onEscape);
    document.addEventListener("mousedown", onPointerDown);

    return () => {
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (!userId) return;

    document.body.classList.add("has-app-shell");
    return () => {
      document.body.classList.remove("has-app-shell");
    };
  }, [userId]);

  useEffect(() => {
    const shouldShowHomeSportRail = Boolean(userId) && isHomeRoute;
    document.body.classList.toggle("has-home-sport-rail", shouldShowHomeSportRail);
    document.body.classList.toggle(
      "has-web-home-sport-rail",
      shouldShowHomeSportRail && !isNativeApp
    );

    return () => {
      document.body.classList.remove("has-home-sport-rail");
      document.body.classList.remove("has-web-home-sport-rail");
    };
  }, [isHomeRoute, isNativeApp, userId]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };
  }, []);

  function clearHoldTimer() {
    if (!holdTimerRef.current) return;
    clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
  }

  function pickDockIndex(clientX: number) {
    if (!dockRef.current) return null;

    const rect = dockRef.current.getBoundingClientRect();
    if (!rect.width) return null;

    const relativeX = clamp(clientX - rect.left, 0, rect.width - 0.001);
    const rawIndex = Math.floor((relativeX / rect.width) * 5);
    return clamp(rawIndex, 0, 4);
  }

  function navigateDockItem(index: number | null, dockItems: { href: string }[]) {
    if (index === null) return;

    const selectedItem = dockItems[index];
    if (!selectedItem) return;
    if (selectedItem.href === pathname) return;

    router.push(selectedItem.href);
  }

  function updateScrubIndex(index: number | null, shouldTick: boolean) {
    if (index === scrubIndexRef.current) return;

    scrubIndexRef.current = index;
    setScrubIndex(index);

    if (shouldTick && index !== null && scrubHapticsActiveRef.current) {
      triggerSelectionChangedHaptic();
    }
  }

  async function signOut() {
    setUserId(null);
    setActivePoolId(null);
    setActivePool(null);
    setProfileAvatarUrl(null);
    setDrawerOpen(false);
    setHelpOpen(false);
    setStoredActivePoolId(null);

    try {
      await supabase.auth.signOut();
    } catch {
      // Keep redirect behavior even if revoke request fails.
    }

    router.replace("/");
    router.refresh();
  }

  // Move focus into the menu when it opens and back to the menu button when it closes.
  useEffect(() => {
    if (drawerOpen) {
      drawerCloseRef.current?.focus();
    } else if (wasDrawerOpenRef.current) {
      menuButtonRef.current?.focus({ preventScroll: true });
    }
    wasDrawerOpenRef.current = drawerOpen;
  }, [drawerOpen]);

  function openHowItWorksModal() {
    setDrawerOpen(false);
    setHelpOpen(false);
    if (isSeasonPreview) {
      router.push(`${seasonPreview.href}#season-rules`);
      return;
    }
    window.dispatchEvent(new CustomEvent("bb:open-how-it-works"));
  }

  if (!userId) return null;

  const resolvedAvatarUrl = withAvatarFallback(userId, profileAvatarUrl);
  const competition = getCompetition(competitionSlug);
  const homeHref = isSeasonPreview ? seasonPreview.href : competition.href;
  const activePoolPathId = poolIdFromPath ?? activePoolId;
  const activePoolBasePath =
    activePoolPathId && (!activePool || normalizeCompetitionSlug(activePool.competition_slug) === competitionSlug)
      ? `/pool/${activePoolPathId}`
      : null;

  const isHomeActive = isSeasonPreview || pathname === "/" || pathname === competition.href;
  const isDraftsActive = pathname === "/drafts" || pathname.startsWith("/drafts/");
  const isPoolsActive = pathname === "/pools" || pathname.startsWith("/pools/");
  const isSportsActive = pathname === "/sports";
  const isProfileActive = pathname === "/profile";
  const isTermsActive = pathname === "/terms";
  const isPrivacyActive = pathname === "/privacy";
  const isLeaderboardActive = activePoolBasePath
    ? pathname === `${activePoolBasePath}/leaderboard` ||
      pathname.startsWith(`${activePoolBasePath}/leaderboard/`)
    : false;
  const isAdminActive = activePoolBasePath
    ? pathname === `${activePoolBasePath}/admin` ||
      pathname.startsWith(`${activePoolBasePath}/admin/`)
    : false;
  const isBracketActive = activePoolBasePath
    ? (pathname === activePoolBasePath || pathname.startsWith(`${activePoolBasePath}/`)) &&
      !isLeaderboardActive &&
      !isAdminActive
    : false;

  const tournamentDockItems = [
    { key: "home", label: "Home", href: competition.href, isActive: isHomeActive, Icon: HomeIcon },
    {
      key: "drafts",
      label: "Drafts",
      href: competitionPath("/drafts", competitionSlug),
      isActive: isDraftsActive,
      Icon: ChecklistIcon,
    },
    { key: "pools", label: "Pools", href: competitionPath("/pools", competitionSlug), isActive: isPoolsActive, Icon: GroupIcon },
    {
      key: "bracket",
      label: "Bracket",
      href: activePoolBasePath ? `${activePoolBasePath}/bracket` : competitionPath("/pools", competitionSlug),
      isActive: isBracketActive,
      Icon: BracketIcon,
    },
    {
      key: "leaderboard",
      label: "Standings",
      href: activePoolBasePath ? `${activePoolBasePath}/leaderboard` : competitionPath("/pools", competitionSlug),
      isActive: isLeaderboardActive,
      Icon: PodiumIcon,
    },
  ];
  const dockItems = isSeasonPreview ? [
    { key: "home", label: "Season", href: homeHref, isActive: !isSeasonStandings, Icon: HomeIcon },
    { key: "teams", label: "Teams", href: `${homeHref}#season-teams`, isActive: false, Icon: ChecklistIcon },
    { key: "squad", label: "My squad", href: `${homeHref}#season-squad`, isActive: false, Icon: GroupIcon },
    { key: "standings", label: "Standings", href: `${homeHref}/standings`, isActive: isSeasonStandings, Icon: PodiumIcon },
    { key: "sports", label: "Sports", href: "/sports", isActive: false, Icon: PodiumIcon },
  ] : tournamentDockItems;
  const tournamentMenuItems = [
    { label: "Home", href: competition.href, isActive: isHomeActive },
    { label: "Sports", href: "/sports", isActive: isSportsActive },
    { label: "Drafts", href: competitionPath("/drafts", competitionSlug), isActive: isDraftsActive },
    { label: "Pools", href: competitionPath("/pools", competitionSlug), isActive: isPoolsActive },
    {
      label: "Bracket",
      href: activePoolBasePath ? `${activePoolBasePath}/bracket` : competitionPath("/pools", competitionSlug),
      isActive: isBracketActive,
    },
    {
      label: "Standings",
      href: activePoolBasePath ? `${activePoolBasePath}/leaderboard` : competitionPath("/pools", competitionSlug),
      isActive: isLeaderboardActive,
    },
  ];

  const primaryMenuItems = isSeasonPreview
    ? dockItems.map(item => ({ label: item.label, href: item.href, isActive: item.isActive }))
    : tournamentMenuItems;

  const settledActiveIndex = Math.max(0, dockItems.findIndex((item) => item.isActive));
  const emphasizedIndex = scrubActive && scrubIndex !== null ? scrubIndex : settledActiveIndex;
  const isChromeHidden = isAutoHidden && !drawerOpen && !helpOpen && !dockExpanded && !scrubActive;
  const isTopBarHidden = isNativeApp ? !isHomeActive && isChromeHidden : isChromeHidden;
  // Only show context the competition switcher does not already show.
  const headerContext = activePool && !isSeasonPreview ? activePool.name : null;

  // Press-and-slide across the tab bar is a touch gesture (with haptics in the native app).
  // Mouse, keyboard and plain taps use the links directly.
  function handleDockPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse") return;

    activePointerIdRef.current = event.pointerId;

    const pointerIndex = pickDockIndex(event.clientX);
    updateScrubIndex(pointerIndex, false);

    const target = event.currentTarget;
    const pointerId = event.pointerId;
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      try {
        target.setPointerCapture(pointerId);
      } catch {
        // Pointer already released; the tap falls through to the link.
      }
      setDockExpanded(true);
      setScrubActive(true);
      scrubHapticsActiveRef.current = true;
      triggerSelectionStartHaptic();
    }, DOCK_HOLD_DELAY_MS);
  }

  function handleDockPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (activePointerIdRef.current !== event.pointerId) return;
    if (!scrubActive) return;

    const pointerIndex = pickDockIndex(event.clientX);
    updateScrubIndex(pointerIndex, true);
  }

  function stopScrub(pointerId: number, shouldNavigate: boolean) {
    if (activePointerIdRef.current !== pointerId) return;

    clearHoldTimer();

    if (scrubActive && shouldNavigate) {
      suppressClickRef.current = true;
      navigateDockItem(scrubIndexRef.current, dockItems);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 220);
    }

    if (scrubHapticsActiveRef.current) {
      triggerSelectionEndHaptic();
      scrubHapticsActiveRef.current = false;
    }

    setDockExpanded(false);
    setScrubActive(false);
    setScrubIndex(null);
    scrubIndexRef.current = null;
    activePointerIdRef.current = null;
  }

  return (
    <>
      <header
        className="app-header"
        data-native={isNativeApp}
        data-hidden={isTopBarHidden}
      >
        <div className="app-header-inner">
          <button
            ref={menuButtonRef}
            className="app-icon-button"
            type="button"
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="app-drawer"
            onClick={() => setDrawerOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>

          <Link href={homeHref} aria-label="bracketball home" className="app-header-brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- small static mark; next/image adds no value here */}
            <img src="/bracketball-logo-mark.png" alt="" width={84} height={24} />
          </Link>
          {headerContext ? <span className="app-header-context">{headerContext}</span> : null}

          <nav className="app-header-nav" aria-label="Main">
            {dockItems.map((item) => (
              <Link key={item.key} href={item.href} aria-current={item.isActive ? "page" : undefined}>
                {item.label}
              </Link>
            ))}
          </nav>

          <Link
            className="app-icon-button app-avatar-button"
            href="/profile"
            aria-label="Profile"
            aria-current={isProfileActive ? "page" : undefined}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- avatar URLs come from arbitrary hosts */}
            <img src={resolvedAvatarUrl} alt="" width={40} height={40} />
          </Link>
        </div>

        {isHomeActive ? (
          <nav className="app-rail" aria-label="Competitions">
            <div className="app-rail-inner" ref={sportRailRef}>
              {competitionChoices.map((sportCompetition) => {
                const isSelected = isSeasonPreview
                  ? sportCompetition.slug === seasonPreview.slug
                  : sportCompetition.slug === competitionSlug;
                const sportHref =
                  sportCompetition.slug === "march-madness" ? "/?competition=march-madness" : sportCompetition.href;

                return (
                  <Link
                    key={sportCompetition.slug}
                    href={sportHref}
                    data-sport-slug={sportCompetition.slug}
                    aria-current={isSelected ? "page" : undefined}
                    onClick={() => {
                      if (sportCompetition.slug !== "college-basketball") {
                        setStoredCompetitionSlug(sportCompetition.slug);
                        setStoredActiveCompetition(sportCompetition.slug);
                      }
                    }}
                  >
                    {sportCompetition.slug === "college-basketball" ? "College season" : sportCompetition.shortName}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}
      </header>

      <nav
        ref={dockRef}
        className="app-tabbar"
        data-native={isNativeApp}
        aria-label="Main"
        onPointerDown={handleDockPointerDown}
        onPointerMove={handleDockPointerMove}
        onPointerUp={(event) => stopScrub(event.pointerId, true)}
        onPointerCancel={(event) => stopScrub(event.pointerId, false)}
      >
        {dockItems.map((item, index) => {
          const isCurrent = scrubActive ? index === emphasizedIndex : item.isActive;
          return (
            <Link
              key={item.key}
              href={item.href}
              data-active={isCurrent}
              aria-current={item.isActive ? "page" : undefined}
              onClick={(event) => {
                if (suppressClickRef.current || scrubActive) event.preventDefault();
              }}
            >
              <item.Icon />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {drawerOpen ? (
        <div role="presentation" className="app-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <aside
            id="app-drawer"
            ref={drawerPanelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-drawer-title"
            className="app-drawer"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="app-drawer-header">
              <div>
                <h2 id="app-drawer-title">Menu</h2>
                <p>{activePool ? `Active pool: ${activePool.name}` : "No pool selected"}</p>
              </div>
              <button
                ref={drawerCloseRef}
                className="app-icon-button"
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6.5 6.5 11 11m0-11-11 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <section className="app-drawer-section" aria-labelledby="app-drawer-navigate">
              <h3 id="app-drawer-navigate">Navigate</h3>
              {primaryMenuItems.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  className="app-drawer-item"
                  aria-current={item.isActive ? "page" : undefined}
                >
                  {item.label}
                </Link>
              ))}
              {activePoolId && activePool?.created_by === userId ? (
                <Link
                  href={`/pool/${activePoolId}/admin`}
                  onClick={() => setDrawerOpen(false)}
                  className="app-drawer-item"
                  aria-current={isAdminActive ? "page" : undefined}
                >
                  Pool admin
                </Link>
              ) : null}
            </section>

            <section className="app-drawer-section" aria-labelledby="app-drawer-account">
              <h3 id="app-drawer-account">Account</h3>
              <Link
                href="/profile"
                onClick={() => setDrawerOpen(false)}
                className="app-drawer-item"
                aria-current={isProfileActive ? "page" : undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- avatar URLs come from arbitrary hosts */}
                <img src={resolvedAvatarUrl} alt="" width={24} height={24} />
                Profile
              </Link>
              <button type="button" onClick={signOut} className="app-drawer-item">
                Log out
              </button>
            </section>

            <section className="app-drawer-section" aria-labelledby="app-drawer-support">
              <h3 id="app-drawer-support">Support</h3>
              <button type="button" onClick={openHowItWorksModal} className="app-drawer-item">
                How it works
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setHelpOpen(true);
                }}
                className="app-drawer-item"
              >
                Help
              </button>
              <a href="mailto:mack@bracketball.io" className="app-drawer-item">
                Contact support
              </a>
            </section>

            <section className="app-drawer-section" aria-labelledby="app-drawer-legal">
              <h3 id="app-drawer-legal">Legal</h3>
              <Link
                href="/terms"
                onClick={() => setDrawerOpen(false)}
                className="app-drawer-item"
                aria-current={isTermsActive ? "page" : undefined}
              >
                Terms of service
              </Link>
              <Link
                href="/privacy"
                onClick={() => setDrawerOpen(false)}
                className="app-drawer-item"
                aria-current={isPrivacyActive ? "page" : undefined}
              >
                Privacy policy
              </Link>
            </section>

            <button
              type="button"
              role="switch"
              aria-checked={theme === "dark"}
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="app-drawer-item app-drawer-theme"
            >
              Dark mode
              <span className="app-switch-track" aria-hidden="true" />
            </button>
          </aside>
        </div>
      ) : null}

      {helpOpen ? (
        <div role="presentation" onClick={() => setHelpOpen(false)} className="app-modal-backdrop app-help-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-help-title"
            onClick={(event) => event.stopPropagation()}
            className="app-modal"
          >
            <div className="app-help-header">
              <h2 id="app-help-title">Help and support</h2>
              <button type="button" onClick={() => setHelpOpen(false)} className="ui-btn ui-btn--sm ui-btn--ghost">
                Close
              </button>
            </div>
            <p className="app-modal-copy">
              Send questions, bug reports and support requests to{" "}
              <a href="mailto:mack@bracketball.io">mack@bracketball.io</a>. Include your pool name, device and a
              screenshot so we can help faster.
            </p>
            <p className="app-modal-copy">A full help center with FAQs and troubleshooting guides is coming.</p>
          </section>
        </div>
      ) : null}
    </>
  );
}
