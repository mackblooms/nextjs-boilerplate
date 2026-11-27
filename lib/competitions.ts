export type CompetitionSlug = "march-madness" | "world-cup";

export type Competition = {
  slug: CompetitionSlug;
  sport: string;
  name: string;
  shortName: string;
  description: string;
  href: string;
  status: "live" | "coming-soon";
  statusLabel: string;
  draftLockIso: string;
};

export const competitions: Competition[] = [
  {
    slug: "march-madness",
    sport: "NCAAB",
    name: "March Madness",
    shortName: "March Madness",
    description: "Draft teams by value, join pools, and follow the full NCAA tournament.",
    href: "/",
    status: "live",
    statusLabel: "Open",
    draftLockIso: "2026-03-19T16:15:00.000Z",
  },
  {
    slug: "world-cup",
    sport: "Soccer",
    name: "World Cup",
    shortName: "World Cup",
    description: "Build a World Cup squad and compete through the group stage and knockout rounds.",
    href: "/world-cup",
    status: "live",
    statusLabel: "Open",
    draftLockIso: "2026-06-11T19:00:00.000Z",
  },
];

// Preview navigation only: keep unfinished season drafts out of tournament APIs.
export const seasonPreview = {
  slug: "college-basketball",
  sport: "NCAAB · season",
  shortName: "CBB (Season)",
  description: "Build a 100-point squad and explore season-long college basketball.",
  href: "/college-basketball",
  status: "preview",
  statusLabel: "Preview",
} as const;

export const competitionChoices = [...competitions, seasonPreview];

// Drafting is open until the competition's draft lock (the same date the real lock uses).
export function isCompetitionOpen(competition: Competition, now: Date = new Date()) {
  return now.getTime() < Date.parse(competition.draftLockIso);
}

export function getOpenCompetition(now: Date = new Date()) {
  return competitions.find((competition) => isCompetitionOpen(competition, now)) ?? null;
}

export function competitionStatusLabel(slug: CompetitionSlug | typeof seasonPreview.slug, now: Date = new Date()) {
  if (slug === seasonPreview.slug) return seasonPreview.statusLabel;
  return isCompetitionOpen(getCompetition(slug), now) ? "Open" : "Drafts closed";
}

export function getCompetition(slug: CompetitionSlug) {
  return competitions.find((competition) => competition.slug === slug)!;
}

export const DEFAULT_COMPETITION_SLUG: CompetitionSlug = "march-madness";

export function normalizeCompetitionSlug(value: string | null | undefined): CompetitionSlug {
  return value === "world-cup" ? "world-cup" : DEFAULT_COMPETITION_SLUG;
}

export function competitionQuery(slug: CompetitionSlug) {
  return slug === DEFAULT_COMPETITION_SLUG ? "" : `?competition=${slug}`;
}

export function competitionPath(path: string, slug: CompetitionSlug) {
  return `${path}${competitionQuery(slug)}`;
}
