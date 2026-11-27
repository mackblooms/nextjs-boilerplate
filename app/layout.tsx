import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Analytics } from "@vercel/analytics/react";
import { Barlow_Condensed, IBM_Plex_Mono, Manrope } from "next/font/google";
import AppDeepLinkHandler from "./components/AppDeepLinkHandler";
import AppHaptics from "./components/AppHaptics";
import AppLaunchIntro from "./components/AppLaunchIntro";
import AppPushNotifications from "./components/AppPushNotifications";
import AppTopNav from "./components/AppTopNav";
import InstructionsModal from "./components/InstructionsModal";
import HowItWorksRulesModal from "./components/HowItWorksRulesModal";
import ProfileCompletionGate from "./components/ProfileCompletionGate";
import PullToRefresh from "./components/PullToRefresh";
import TeamPathAnnouncement from "./components/TeamPathAnnouncement";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-app-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-app-mono",
  weight: ["400", "500", "600"],
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  variable: "--font-brand-display",
  weight: ["500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "bracketball",
  description: "draft, track, and compete across the biggest tournaments in sports",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#16181b" },
  ],
};

// Runs before first paint so the saved theme applies without a flash, and so the
// launch intro (once per session) never flashes on reloads.
// Must stay in sync with getPreferredTheme() in AppTopNav.
const themeInitScript = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t);if(sessionStorage.getItem("bracketball.launchIntro.seen")==="1")document.documentElement.classList.add("intro-seen")}catch(e){}})()`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${manrope.variable} ${ibmPlexMono.variable} ${barlowCondensed.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased">
        <AppLaunchIntro />
        <AppDeepLinkHandler />
        <AppHaptics />
        <AppPushNotifications />
        <PullToRefresh />
        <div className="app-launch-content">
          <Suspense fallback={null}>
            <ProfileCompletionGate>
              <Suspense fallback={null}>
                <AppTopNav />
              </Suspense>
              <Suspense fallback={null}>
                <InstructionsModal />
              </Suspense>
              <HowItWorksRulesModal />
              <Suspense fallback={null}>
                <TeamPathAnnouncement />
              </Suspense>

              <main className="site-main">{children}</main>
              <Analytics />
              <footer className="site-disclaimer">
                <p>
                  bracketball is an independent, unofficial platform and is not
                  affiliated with, endorsed by, or sponsored by any league, governing
                  body, tournament organizer, team, or school. All team names,
                  trademarks, and other intellectual property are the property of their
                  respective owners and are used solely for identification purposes.
                </p>
                <nav aria-label="Legal" className="site-disclaimer-links">
                  <Link href="/terms">Terms of service</Link>
                  <Link href="/privacy">Privacy policy</Link>
                  <Link href="/support">Support</Link>
                </nav>
              </footer>
            </ProfileCompletionGate>
          </Suspense>
        </div>
      </body>
    </html>
  );
}
