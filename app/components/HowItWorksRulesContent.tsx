"use client";

import type { ReactNode } from "react";
import {
  WORLD_CUP_DRAFT_TIERS,
  WORLD_CUP_LONGSHOT_BONUS_EVENTS,
  WORLD_CUP_SCORING_EVENTS,
  WORLD_CUP_VALUE_RUN_BONUS_EVENTS,
} from "@/lib/worldCupRules";
import type { CompetitionSlug } from "@/lib/competitions";
import WorldCupTeamLabel from "@/app/components/WorldCupTeamLabel";

const SEED_COSTS: Array<[number, number]> = [
  [1, 22], [2, 19], [3, 14], [4, 12], [5, 10], [6, 8], [7, 7], [8, 6],
  [9, 6], [10, 5], [11, 4], [12, 4], [13, 3], [14, 3], [15, 2], [16, 1],
];

const ROUND_POINTS: Array<[string, number]> = [
  ["Round of 64", 12],
  ["Round of 32", 36],
  ["Round of 16", 84],
  ["Round of 8", 180],
  ["Round of 4", 300],
  ["Championship", 360],
];

type Section = { id: string; title: string; body: ReactNode };

function RulesTable({
  columns,
  rows,
}: {
  columns: [string, string];
  rows: ReadonlyArray<readonly [ReactNode, ReactNode]>;
}) {
  return (
    <div className="rules-table-wrap">
      <table className="rules-table">
        <thead>
          <tr>
            <th scope="col">{columns[0]}</th>
            <th scope="col">{columns[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value], index) => (
            <tr key={index}>
              <td>{label}</td>
              <td className="num">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BASKETBALL_SECTIONS: Section[] = [
  {
    id: "budget",
    title: "Draft budget",
    body: (
      <>
        <p>
          Every entry gets <b>100 points</b> to spend. A team’s price depends on its seed: higher seeds cost
          more, lower seeds cost less. A 1-seed costs 22 points and a 16-seed costs 1.
        </p>
        <RulesTable columns={["Seed", "Price"]} rows={SEED_COSTS.map(([seed, cost]) => [`${seed}-seed`, cost])} />
      </>
    ),
  },
  {
    id: "scoring",
    title: "Points per win",
    body: (
      <>
        <p>
          You score for <b>every game a drafted team wins</b>, and points add up round by round. A champion
          that wins all 6 games earns 972 base points before bonuses.
        </p>
        <RulesTable columns={["Round won", "Points"]} rows={ROUND_POINTS} />
      </>
    ),
  },
  {
    id: "bonuses",
    title: "Bonuses",
    body: (
      <dl className="rules-list">
        <div>
          <dt>Upset bonus</dt>
          <dd>When your team wins as the underdog, it earns extra points on top of the base points. Bigger upsets earn more.</dd>
        </div>
        <div>
          <dt>Seed multiplier</dt>
          <dd>Each seed has a weighting that adjusts its win points. Underdog seeds get a bigger boost than top seeds. This is applied automatically.</dd>
        </div>
        <div>
          <dt>Historic upset bonus</dt>
          <dd>Rare first-round wins by <b>14-, 15- and 16-seeds</b> earn a one-time bonus. Lower seeds earn more.</dd>
        </div>
        <div>
          <dt>Perfect Round of 64</dt>
          <dd>
            If <b>all</b> of your drafted teams win in the Round of 64, you earn a one-time bonus based on how
            risky your draft is. You don’t need to spend exactly 100 points to qualify.
          </dd>
        </div>
      </dl>
    ),
  },
  {
    id: "draft-rules",
    title: "Draft limits",
    body: (
      <ul>
        <li>At most 2 one-seeds.</li>
        <li>At most 2 two-seeds.</li>
        <li>At most 6 teams seeded 14–16 combined.</li>
      </ul>
    ),
  },
  {
    id: "tie-breakers",
    title: "Tie-breakers",
    body: (
      <ol>
        <li>Total points.</li>
        <li>Most Round of 4 teams drafted.</li>
        <li>Most championship teams drafted.</li>
        <li>Split the pot, or the commissioner decides.</li>
      </ol>
    ),
  },
  {
    id: "faq",
    title: "Edge cases",
    body: (
      <dl className="rules-list">
        <div>
          <dt>Play-in teams</dt>
          <dd>Once decided, the winner takes the slot and its scoring.</dd>
        </div>
        <div>
          <dt>Vacated wins and forfeits</dt>
          <dd>Scoring follows official bracket advancement.</dd>
        </div>
        <div>
          <dt>When scores update</dt>
          <dd>Automatically when each game goes final.</dd>
        </div>
      </dl>
    ),
  },
];

const SOCCER_SECTIONS: Section[] = [
  {
    id: "budget",
    title: "Draft budget",
    body: (
      <>
        <p>
          Every entry gets <b>100 points</b> to draft any number of national teams. Prices reflect each
          team’s expected value across the whole tournament: group results, chances of advancing, draw
          difficulty and title odds.
        </p>
        <div className="rules-table-wrap">
          <table className="rules-table rules-table--tiers">
            <thead>
              <tr>
                <th scope="col">Tier</th>
                <th scope="col">Price</th>
                <th scope="col">Teams</th>
              </tr>
            </thead>
            <tbody>
              {WORLD_CUP_DRAFT_TIERS.map((tier) => (
                <tr key={tier.name}>
                  <th scope="row">{tier.name}</th>
                  <td className="num">{tier.cost}</td>
                  <td>
                    <span className="rules-team-list">
                      {tier.teams.map((team) => (
                        <WorldCupTeamLabel key={team} name={team} />
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ),
  },
  {
    id: "scoring",
    title: "Points per result",
    body: (
      <>
        <p>
          Points add up as the tournament goes on. Group-stage results score right away, and each knockout
          round is worth more than the last.
        </p>
        <RulesTable columns={["Result", "Points"]} rows={WORLD_CUP_SCORING_EVENTS} />
      </>
    ),
  },
  {
    id: "bonuses",
    title: "Bonuses for value picks",
    body: (
      <>
        <p>
          Cheaper teams earn extra points when they advance, on top of the base points. Every team still earns
          the same 6 points for a group-stage win; bonuses reward a low-priced team getting further than expected.
        </p>
        <div className="rules-table-pair">
          <div>
            <h3>Teams priced 10 or less</h3>
            <p className="rules-note">Bronze and Value tiers</p>
            <RulesTable columns={["Result", "Bonus"]} rows={WORLD_CUP_VALUE_RUN_BONUS_EVENTS} />
          </div>
          <div>
            <h3>Teams priced 5 or less</h3>
            <p className="rules-note">Longshot and Moonshot tiers, instead of the schedule on the left</p>
            <RulesTable columns={["Result", "Bonus"]} rows={WORLD_CUP_LONGSHOT_BONUS_EVENTS} />
          </div>
        </div>
      </>
    ),
  },
  {
    id: "prices",
    title: "Why prices differ",
    body: (
      <p>
        Price isn’t only about the chance to win the title. A team with a friendly group and an easier early
        knockout path can be worth more, because it’s likely to collect points before the final rounds.
      </p>
    ),
  },
  {
    id: "draft-rules",
    title: "Draft limits",
    body: (
      <ul>
        <li>Draft any number of national teams.</li>
        <li>Stay at or under the 100-point budget.</li>
        <li>Draft at most 3 teams priced 20 points or more (Gold tier and above).</li>
        <li>No limits by pot, group or roster size.</li>
      </ul>
    ),
  },
  {
    id: "tie-breakers",
    title: "Tie-breakers",
    body: (
      <ol>
        <li>Total points.</li>
        <li>Most semifinal teams drafted.</li>
        <li>Most finalists drafted.</li>
        <li>Split the pot, or the commissioner decides.</li>
      </ol>
    ),
  },
  {
    id: "faq",
    title: "Edge cases",
    body: (
      <dl className="rules-list">
        <div>
          <dt>Group-stage draws</dt>
          <dd>Each drafted team earns 2 points.</dd>
        </div>
        <div>
          <dt>Third-place qualifiers</dt>
          <dd>Advancing to the Round of 32 earns the same points as any other team.</dd>
        </div>
        <div>
          <dt>Extra time and penalties</dt>
          <dd>Knockout scoring follows official advancement.</dd>
        </div>
        <div>
          <dt>When scores update</dt>
          <dd>Automatically when each game goes final.</dd>
        </div>
      </dl>
    ),
  },
];

export default function HowItWorksRulesContent({
  competitionSlug,
  showContents = false,
  idPrefix = "",
}: {
  competitionSlug: CompetitionSlug;
  showContents?: boolean;
  /** Keeps section ids unique when the rules render in the pop-up as well as the page. */
  idPrefix?: string;
}) {
  const sections = competitionSlug === "world-cup" ? SOCCER_SECTIONS : BASKETBALL_SECTIONS;

  return (
    <div className="rules">
      {showContents ? (
        <nav className="rules-contents" aria-label="On this page">
          <h2>On this page</h2>
          <ul>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${idPrefix}${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {sections.map((section) => (
        <section
          key={section.id}
          id={`${idPrefix}${section.id}`}
          className="rules-section"
          aria-labelledby={`${idPrefix}${section.id}-title`}
        >
          <h2 id={`${idPrefix}${section.id}-title`}>{section.title}</h2>
          {section.body}
        </section>
      ))}
    </div>
  );
}
