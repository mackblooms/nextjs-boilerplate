import type { Metadata } from "next";
import { seasonPreview } from "@/lib/competitions";
import { seasonTeams } from "@/lib/cbbSeasonTeams";
import { seasonPricing } from "@/lib/cbbSeason";
import SeasonSquadBuilder from "./SeasonSquadBuilder";

export const metadata: Metadata = {
  title: "CBB (Season) | bracketball",
  description: "Build a 100-point college basketball squad and explore the 2026–27 season pricing preview.",
};

// Same arrival structure as the March Madness and World Cup dashboards:
// intro + next step, then a stats row, then the competition's main tool.
export default function CollegeBasketballPage() {
  return <>
    <section className="home-dashboard-hero home-dashboard-card console-panel" aria-labelledby="season-title">
      <div className="home-dashboard-intro">
        <span className="home-dashboard-kicker">{seasonPreview.shortName} dashboard</span>
        <h1 id="season-title">Build one squad for the whole season.</h1>
        <p>
          Pick {seasonPricing.squadSize} teams with exactly 100 points. Their combined record through
          conference tournaments is your score.
        </p>
      </div>

      <div className="home-next-card">
        <span>Next step</span>
        <strong>Start your squad</strong>
        <p>Drafts save on this device only. Prices are a preview and contest entry isn’t open yet.</p>
        <a href="#season-teams" className="ui-btn ui-btn--md ui-btn--primary">Choose teams</a>
      </div>
    </section>

    <section className="home-dashboard-stats" aria-label="Season at a glance">
      <div className="home-stat-card">
        <span>Competition</span>
        <strong className="num">{seasonPreview.shortName}</strong>
      </div>
      <div className="home-stat-card">
        <span>Budget</span>
        <strong className="num">100 pts</strong>
      </div>
      <div className="home-stat-card">
        <span>Squad size</span>
        <strong className="num">{seasonPricing.squadSize} teams</strong>
      </div>
      <div className="home-stat-card">
        <span>Teams to pick from</span>
        <strong className="num">{seasonTeams.length}</strong>
      </div>
    </section>

    <SeasonSquadBuilder teams={seasonTeams} />
  </>;
}
