"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  getStoredActiveCompetition,
  resolveActiveCompetitionFromLocation,
} from "@/lib/activeCompetition";
import { getCompetition, normalizeCompetitionSlug, type CompetitionSlug } from "@/lib/competitions";
import HowItWorksRulesContent from "./HowItWorksRulesContent";

export default function HowItWorksRulesModal() {
  const [open, setOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [competitionSlug, setCompetitionSlug] = useState<CompetitionSlug>(() =>
    getStoredActiveCompetition(),
  );

  useEffect(() => {
    const onOpen = (event: Event) => {
      const requestedCompetition = (event as CustomEvent<{ competitionSlug?: CompetitionSlug }>).detail?.competitionSlug;
      setCompetitionSlug(
        requestedCompetition
          ? normalizeCompetitionSlug(requestedCompetition)
          : resolveActiveCompetitionFromLocation(pathname, searchParams),
      );
      setOpen(true);
    };
    window.addEventListener("bb:open-how-it-works", onOpen);
    return () => window.removeEventListener("bb:open-how-it-works", onOpen);
  }, [pathname, searchParams]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  const competition = getCompetition(competitionSlug);

  return (
    <div role="presentation" className="rules-modal-backdrop" onClick={() => setOpen(false)}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-modal-title"
        className="rules-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="rules-modal-head">
          <div>
            <h2 id="rules-modal-title">How it works</h2>
            <p>{competition.shortName} drafting, scoring and bonuses.</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="ui-btn ui-btn--sm ui-btn--secondary"
            onClick={() => setOpen(false)}
          >
            Close
          </button>
        </div>

        <HowItWorksRulesContent competitionSlug={competitionSlug} idPrefix="modal-" />

        <Link
          href={`/how-it-works?competition=${competitionSlug}`}
          className="rules-modal-link"
          onClick={() => setOpen(false)}
        >
          Open the full rules page
        </Link>
      </section>
    </div>
  );
}
