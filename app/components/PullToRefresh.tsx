"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState } from "react";

// Pull down from the top of a page to reload it, using each platform's standard control
// (the iOS spoke spinner, the Android material circle). Mobile browsers already have
// pull to refresh, so this only runs inside the native app.
const TRIGGER_PX = 72;
const MAX_PULL_PX = 120;
// Finger travel is damped so the control moves slower than the finger, like native lists.
const RESISTANCE = 0.5;
// Let the spinner be seen turning before the page reloads.
const RELOAD_DELAY_MS = 450;
const IOS_SPOKES = 12;

type Phase = "idle" | "pulling" | "refreshing";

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

function IosSpinner({ progress, spinning }: { progress: number; spinning: boolean }) {
  // Spokes appear one by one, clockwise from the top, as the pull approaches the trigger.
  const visibleSpokes = spinning ? IOS_SPOKES : Math.floor(progress * IOS_SPOKES);
  return (
    <svg className="ptr-ios" data-spinning={spinning} viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
      {Array.from({ length: IOS_SPOKES }, (_, index) => (
        <rect
          key={index}
          x="12.75"
          y="2"
          width="2.5"
          height="7"
          rx="1.25"
          transform={`rotate(${index * (360 / IOS_SPOKES)} 14 14)`}
          opacity={spinning ? 1 - index / IOS_SPOKES : index < visibleSpokes ? 1 : 0}
        />
      ))}
    </svg>
  );
}

function AndroidSpinner({ progress, spinning }: { progress: number; spinning: boolean }) {
  // The arc grows with the pull and the whole control rotates, as in Material's refresh indicator.
  const circumference = 2 * Math.PI * 8;
  const arc = spinning ? circumference * 0.75 : circumference * 0.8 * progress;
  return (
    <svg
      className="ptr-android-arc"
      data-spinning={spinning}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      style={spinning ? undefined : { transform: `rotate(${progress * 270}deg)` }}
    >
      <circle
        cx="12"
        cy="12"
        r="8"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={`${arc} ${circumference}`}
      />
    </svg>
  );
}

export default function PullToRefresh() {
  const [platform, setPlatform] = useState<"ios" | "android" | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [distance, setDistance] = useState(0);
  const startYRef = useRef<number | null>(null);
  const distanceRef = useRef(0);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    const nativePlatform = Capacitor.getPlatform() === "android" ? "android" : "ios";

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
      setPlatform(nativePlatform);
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
      setPhase("pulling");
    };

    const onEnd = () => {
      if (startYRef.current === null) return;
      startYRef.current = null;
      if (distanceRef.current >= TRIGGER_PX) {
        setPhase("refreshing");
        setDistance(TRIGGER_PX);
        window.setTimeout(() => window.location.reload(), RELOAD_DELAY_MS);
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

  if (phase === "idle" || !platform) return null;

  const progress = Math.min(1, distance / TRIGGER_PX);
  const spinning = phase === "refreshing";

  return (
    <div className="ptr" data-platform={platform} role="status" aria-live="polite">
      <span className="ptr-sr">{spinning ? "Refreshing" : ""}</span>
      {platform === "ios" ? (
        // iOS: the spinner sits in the gap the native bounce opens above the content.
        <div className="ptr-ios-wrap" style={{ transform: `translate(-50%, ${Math.max(0, distance / 2 - 14)}px)` }}>
          <IosSpinner progress={progress} spinning={spinning} />
        </div>
      ) : (
        // Android: a disc slides down from under the header and fades in.
        <div
          className="ptr-android"
          style={{ transform: `translate(-50%, ${distance - 48}px)`, opacity: Math.min(1, progress * 1.5) }}
        >
          <AndroidSpinner progress={progress} spinning={spinning} />
        </div>
      )}
    </div>
  );
}
