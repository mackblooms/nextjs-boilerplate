"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState } from "react";

// Pull down from the top of a page to reload it. Mobile browsers already provide this,
// so it only runs inside the native app, where the web view has no built-in version.
const TRIGGER_PX = 72;
const MAX_PULL_PX = 110;
// Finger travel is damped so the indicator moves slower than the finger, like native lists.
const RESISTANCE = 0.5;

type Phase = "idle" | "pulling" | "ready" | "refreshing";

function canStartPull(target: EventTarget | null) {
  if (window.scrollY > 0) return false;
  // A dialog or menu is open (they lock body scrolling) — let it handle its own touches.
  if (document.body.style.overflow === "hidden") return false;
  if (document.querySelector('[aria-modal="true"]')) return false;

  // Don't hijack pulls that start inside an element that is itself scrolled down.
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body) {
    if (node.scrollTop > 0) return false;
    node = node.parentElement;
  }
  return true;
}

export default function PullToRefresh() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [distance, setDistance] = useState(0);
  const startYRef = useRef<number | null>(null);
  const distanceRef = useRef(0);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;

    const reset = () => {
      startYRef.current = null;
      distanceRef.current = 0;
      setDistance(0);
      setPhase("idle");
    };

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !canStartPull(event.target)) {
        startYRef.current = null;
        return;
      }
      startYRef.current = event.touches[0].clientY;
    };

    const onMove = (event: TouchEvent) => {
      if (startYRef.current === null) return;
      const delta = event.touches[0].clientY - startYRef.current;
      if (delta <= 0 || window.scrollY > 0) {
        if (distanceRef.current !== 0) reset();
        return;
      }
      const next = Math.min(MAX_PULL_PX, delta * RESISTANCE);
      distanceRef.current = next;
      setDistance(next);
      setPhase(next >= TRIGGER_PX ? "ready" : "pulling");
    };

    const onEnd = () => {
      if (startYRef.current === null) return;
      if (distanceRef.current >= TRIGGER_PX) {
        startYRef.current = null;
        setPhase("refreshing");
        setDistance(TRIGGER_PX);
        window.location.reload();
        return;
      }
      reset();
    };

    // Passive listeners: native scrolling and iOS bounce are never blocked.
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", reset, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", reset);
    };
  }, []);

  if (phase === "idle") return null;

  const progress = Math.min(1, distance / TRIGGER_PX);
  const label = phase === "refreshing" ? "Refreshing…" : phase === "ready" ? "Release to refresh" : "Pull to refresh";

  return (
    <div
      className="ptr-indicator"
      data-phase={phase}
      role="status"
      aria-live="polite"
      style={{
        // Dynamic per-frame values; everything else lives in globals.css.
        transform: `translate(-50%, ${distance}px)`,
        opacity: progress,
      }}
    >
      <span className="ptr-icon" aria-hidden="true" style={{ transform: `rotate(${progress * 180}deg)` }}>
        ↓
      </span>
      <span>{label}</span>
    </div>
  );
}
