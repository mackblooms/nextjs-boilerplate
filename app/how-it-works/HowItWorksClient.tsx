"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  resolveActiveCompetitionFromLocation,
  setStoredActiveCompetition,
} from "@/lib/activeCompetition";
import { competitions, seasonPreview, type CompetitionSlug } from "@/lib/competitions";
import HowItWorksRulesContent from "../components/HowItWorksRulesContent";
import AuthBar from "../login/AuthBar";

export default function HowItWorksClient() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [competitionSlug, setCompetitionSlug] = useState<CompetitionSlug>(() =>
    resolveActiveCompetitionFromLocation(pathname, searchParams),
  );

  function selectCompetition(nextCompetitionSlug: CompetitionSlug) {
    setCompetitionSlug(nextCompetitionSlug);
    setStoredActiveCompetition(nextCompetitionSlug);
    const url = new URL(window.location.href);
    url.searchParams.set("competition", nextCompetitionSlug);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  return (
    <main className="rules-page">
      <AuthBar />

      <header className="rules-header">
        <h1>How it works</h1>
        <p>How drafting, scoring and bonuses work in each competition.</p>

        <div className="segmented" role="group" aria-label="Competition">
          {competitions.map((competition) => (
            <button
              key={competition.slug}
              type="button"
              aria-pressed={competitionSlug === competition.slug}
              onClick={() => selectCompetition(competition.slug)}
            >
              {competition.shortName}
            </button>
          ))}
        </div>
        <p className="rules-note">
          Playing {seasonPreview.shortName}? Its rules are on the{" "}
          <Link href={`${seasonPreview.href}#season-rules`}>squad builder page</Link>.
        </p>
      </header>

      <HowItWorksRulesContent competitionSlug={competitionSlug} showContents />
    </main>
  );
}
