import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ArrowRight, BookOpen, Check, Layers3, BellRing, Bookmark } from "lucide-react";
import styles from "./landing.module.css";
import { StoryScene } from "@/components/marketing/StoryScene";
import { LinkPendingIndicator } from "@/components/LinkPendingIndicator";
import { JsonLd } from "@/components/marketing/JsonLd";
import {
  LandingFinalAction,
  LandingHeroActions,
  MarketingFooter,
  MarketingHeader,
} from "@/components/marketing/MarketingChrome";
import { verifyAuthToken } from "@/lib/auth";
import { siteConfig } from "@/lib/site";

const title = "Manhwa & Donghua Release Tracker for Anime & Novels | Chronicle X";
const description =
  "Hosted personal media tracking platform with automatic manhwa and donghua release checks, Android and Telegram alerts, manual anime and light novel tracking, shelves, stats, and a novel reading room.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/" },
  openGraph: {
    title,
    description,
    url: "/",
    images: [
      {
        url: "/api/og",
        width: 1200,
        height: 630,
        alt: "Chronicle X media tracker",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/api/og"],
  },
};

const features = [
  {
    icon: BellRing,
    title: "Track new releases automatically",
    description:
      "Link supported manhwa and donghua sources for scheduled release checks, updates inbox deltas, and Android or Telegram alerts. Your progress stays yours to update.",
  },
  {
    icon: Bookmark,
    title: "Pick up where you left off",
    description:
      "Log chapters and episodes down to the decimal, so you know exactly where to resume across every format.",
  },
  {
    icon: Layers3,
    title: "Organize every story your way",
    description:
      "Group favorites into custom shelves, keep ratings and notes beside each title, and read administrator-published novels in the built-in reading room.",
  },
];

const mediaFormats = [
  {
    id: "manhwa",
    name: "Manhwa",
    summary:
      "Chapters, covers, notes, and automatic release checks with alerts for supported tracker URLs.",
  },
  {
    id: "donghua",
    name: "Donghua",
    summary:
      "Episodes, covers, notes, and automatic release checks with alerts for supported tracker URLs.",
  },
  {
    id: "anime",
    name: "Anime",
    summary: "Manual episode progress, watch links, ratings, covers, and notes.",
  },
  {
    id: "novels",
    name: "Light novels",
    summary:
      "Manual chapter progress and notes, plus a built-in reading room for administrator-published hosted novels.",
  },
];

const structuredData = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.name,
    alternateName: siteConfig.shortName,
    url: siteConfig.url,
    description,
    inLanguage: "en",
  },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: siteConfig.name,
    alternateName: siteConfig.shortName,
    url: siteConfig.url,
    description,
    applicationCategory: "LifestyleApplication",
    applicationSubCategory: "Media tracking and personal watchlist",
    operatingSystem: "Web browser, Android 8.0+",
    browserRequirements: "Requires JavaScript and a modern web browser",
    downloadUrl: `${siteConfig.url}/download`,
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    author: {
      "@type": "Person",
      name: siteConfig.creator,
      url: siteConfig.creatorUrl,
    },
    featureList: [
      ...features.map(({ title }) => title),
      "Built-in novel reading room for administrator-published catalogue novels",
      "Export and restore your library as JSON",
    ],
  },
];

export default async function LandingPage() {
  const cookieStore = await cookies();
  const isAuthenticated = Boolean(verifyAuthToken(cookieStore.get("auth_token")?.value));

  return (
    <div className={`${styles.landing} marketing-site`}>
      <JsonLd data={structuredData} />
      <MarketingHeader isAuthenticated={isAuthenticated} />
      <main>
        <section className={styles.hero}>
          <div className={`${styles.heroGrid} marketing-container`}>
            <div className={styles.heroCopy} data-motion-reveal>
              <span className={styles.kicker}>
                <span aria-hidden="true">✦</span> HOSTED RELEASE &amp; MEDIA TRACKER
              </span>
              <h1>
                Your worlds.
                <br />
                <em>Your pace.</em>
              </h1>
              <p>
                Automatic release tracking for manhwa and donghua, plus anime, light novels, and a
                built-in reading room — all in one hosted library.
              </p>
              <LandingHeroActions isAuthenticated={isAuthenticated} />
              <p className={styles.promise}>
                <Check size={15} aria-hidden="true" /> Web &amp; Android. No setup required; your
                library is private by default.
              </p>
            </div>
            <div className={styles.heroArt} data-motion-reveal>
              <StoryScene />
            </div>
          </div>
          <nav
            className={`${styles.heroFooter} marketing-container`}
            aria-label="Supported formats"
          >
            <span>Track your</span>
            {mediaFormats.map(({ id, name }) => (
              <a key={id} href={`#format-${id}`}>
                {name}
              </a>
            ))}
          </nav>
        </section>
        <section
          className={`${styles.features} marketing-container`}
          id="features"
          aria-labelledby="feature-title"
        >
          <div className={styles.sectionIntro} data-motion-reveal>
            <h2 id="feature-title">
              The plot gets complicated.
              <br />
              <em>Your list shouldn’t.</em>
            </h2>
          </div>
          <div className={styles.featureRows}>
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title} data-motion-reveal>
                <Icon className={styles.featureIcon} size={25} aria-hidden="true" />
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section className={styles.formats} id="trackers" aria-labelledby="formats-title">
          <div className={`${styles.formatsGrid} marketing-container`}>
            <div className={styles.formatStatement} data-motion-reveal>
              <h2 id="formats-title">
                Different worlds.
                <br />
                <em>One home.</em>
              </h2>
              <p>Anime tonight. A novel tomorrow. Your progress stays with each story.</p>
              <Link
                href={isAuthenticated ? "/library" : "/login?mode=register"}
                className={styles.secondaryLink}
              >
                {isAuthenticated ? "Browse your library" : "Start your library"}{" "}
                <ArrowRight size={17} aria-hidden="true" />
                <LinkPendingIndicator />
              </Link>
            </div>
            <ul className={styles.formatList}>
              {mediaFormats.map(({ id, name, summary }) => (
                <li key={id} id={`format-${id}`} data-motion-reveal>
                  <div>
                    <h3>{name}</h3>
                    <p>{summary}</p>
                  </div>
                  <BookOpen size={20} aria-hidden="true" />
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section
          className={`${styles.closing} marketing-container`}
          aria-labelledby="closing-title"
          data-motion-reveal
        >
          <h2 id="closing-title">
            Keep the stories.
            <br />
            <em>Lose the scattered lists.</em>
          </h2>
          <p>Save a backup of your collection or take it with you in the Android app.</p>
          <LandingFinalAction isAuthenticated={isAuthenticated} />
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
