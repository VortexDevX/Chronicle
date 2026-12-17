import { StorySceneLeadPlate } from "./StoryScenePlates";
import styles from "./StoryScene.module.css";

/** Original Chronicle editorial plates; purely decorative and never tied to any user library. */
export function StoryScene() {
  return (
    <figure className={styles.scene} aria-label="Chronicle editorial manga spread">
      <div className={styles.orbit} aria-hidden="true" />

      {/* Top-left tilted panel: Anime & Donghua motif */}
      <div className={styles.panelTop}>
        <svg
          className={styles.panelSvg}
          viewBox="0 0 320 200"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <pattern
              id="chronicle-story-dot-top"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="2" cy="2" r="1.05" fill="var(--paper-dot)" />
            </pattern>
          </defs>

          <rect width="320" height="200" fill="var(--bg-raised)" />
          <rect width="320" height="200" fill="url(#chronicle-story-dot-top)" />

          {/* Diagonal manga speedlines */}
          <g stroke="var(--border-strong)" strokeWidth="1" opacity="0.7">
            <line x1="210" y1="-10" x2="335" y2="115" />
            <line x1="232" y1="-10" x2="335" y2="93" />
            <line x1="256" y1="-10" x2="335" y2="69" />
            <line x1="186" y1="-10" x2="335" y2="139" />
          </g>

          {/* Light edition celestial motif: daylight sun & cloud ribbons */}
          <g className="theme-art-light">
            <circle cx="236" cy="64" r="36" fill="var(--action)" opacity="0.45" />
            <circle
              cx="236"
              cy="64"
              r="22"
              fill="var(--bg-card)"
              stroke="var(--accent)"
              strokeWidth="2"
            />
            <g stroke="var(--accent)" strokeWidth="1.75" strokeLinecap="round">
              <line x1="236" y1="22" x2="236" y2="33" />
              <line x1="266" y1="34" x2="258" y2="42" />
              <line x1="278" y1="64" x2="267" y2="64" />
              <line x1="206" y1="34" x2="214" y2="42" />
              <line x1="194" y1="64" x2="205" y2="64" />
            </g>
            <path
              d="M28 52h58a10 10 0 0 1 0 20H40a10 10 0 0 1-12-20Z"
              fill="var(--bg-card)"
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
          </g>

          {/* Dark edition celestial motif: crescent moon, stars & suspended lantern */}
          <g className="theme-art-dark">
            <circle cx="238" cy="62" r="36" fill="var(--accent-glow)" />
            <path
              d="M248 39a24 24 0 1 0 18 39 20 20 0 1 1-18-39Z"
              fill="var(--action)"
              stroke="var(--text-primary)"
              strokeWidth="1.6"
            />
            <path
              d="M56 42l2.5 6.5 6.5 2.5-6.5 2.5L56 60l-2.5-6.5L47 51l6.5-2.5Z"
              fill="var(--accent)"
            />
            <circle cx="94" cy="36" r="2" fill="var(--action)" />
            <circle cx="192" cy="40" r="1.8" fill="var(--text-primary)" />
            <line
              x1="278"
              y1="12"
              x2="278"
              y2="42"
              stroke="var(--border-strong)"
              strokeWidth="1.4"
            />
            <rect
              x="268"
              y="42"
              width="20"
              height="24"
              rx="8"
              fill="var(--bg-card)"
              stroke="var(--accent)"
              strokeWidth="1.6"
            />
            <line x1="278" y1="44" x2="278" y2="64" stroke="var(--action)" strokeWidth="1.5" />
          </g>

          {/* Layered horizon & stylized torii archway */}
          <path
            d="M0 152 Q68 118 142 142 T320 132 L320 200 L0 200 Z"
            fill="var(--bg-card)"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
          />
          <path
            d="M0 168 Q105 144 196 164 T320 158 L320 200 L0 200 Z"
            fill="var(--accent-soft)"
            stroke="var(--accent)"
            strokeWidth="1.5"
          />

          {/* Archway silhouette */}
          <g
            stroke="var(--text-primary)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M98 76 Q142 84 186 76" strokeWidth="4" stroke="var(--accent)" />
            <line x1="108" y1="92" x2="176" y2="92" strokeWidth="2.5" stroke="var(--accent)" />
            <line x1="118" y1="79" x2="114" y2="156" strokeWidth="3.5" />
            <line x1="166" y1="79" x2="170" y2="156" strokeWidth="3.5" />
            <line x1="142" y1="79" x2="142" y2="92" strokeWidth="2.5" />
          </g>

          {/* Cel-frame corner registration marks */}
          <g stroke="var(--accent)" strokeWidth="1.5" opacity="0.8">
            <path d="M14 26V14h12" />
            <path d="M294 14h12v12" />
            <path d="M306 174v12h-12" />
          </g>
        </svg>
        <span>Anime · Donghua</span>
      </div>

      {/* Bottom-left tilted panel: Manhwa & Light Novels motif */}
      <div className={styles.panelBottom}>
        <svg
          className={styles.panelSvg}
          viewBox="0 0 280 180"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <pattern
              id="chronicle-story-dot-bottom"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1.8" cy="1.8" r="0.95" fill="var(--paper-dot)" />
            </pattern>
          </defs>

          <rect width="280" height="180" fill="var(--bg-raised)" />
          <rect width="280" height="180" fill="url(#chronicle-story-dot-bottom)" />

          {/* Stacked manuscript sheets */}
          <rect
            x="42"
            y="30"
            width="196"
            height="112"
            rx="4"
            fill="var(--paper-shadow)"
            transform="rotate(-3 140 86)"
          />
          <rect
            x="40"
            y="24"
            width="200"
            height="114"
            rx="4"
            fill="var(--bg-card)"
            stroke="var(--text-primary)"
            strokeWidth="1.8"
          />

          {/* Center book spine crease */}
          <line
            x1="140"
            y1="24"
            x2="140"
            y2="138"
            stroke="var(--border-strong)"
            strokeWidth="1.8"
          />
          <path
            d="M134 24c4 5 8 5 12 0"
            stroke="var(--text-primary)"
            strokeWidth="1.6"
            fill="none"
          />

          {/* Left page drop-cap and ruled chapter lines */}
          <rect
            x="56"
            y="42"
            width="22"
            height="22"
            rx="2"
            fill="var(--action)"
            stroke="var(--text-primary)"
            strokeWidth="1.5"
          />
          <path
            d="M64 49h7v8h-7"
            stroke="var(--text-invert)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <g stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" opacity="0.75">
            <line x1="86" y1="47" x2="124" y2="47" />
            <line x1="86" y1="57" x2="118" y2="57" />
            <line x1="56" y1="76" x2="124" y2="76" />
            <line x1="56" y1="88" x2="120" y2="88" />
            <line x1="56" y1="100" x2="112" y2="100" />
            <line x1="56" y1="112" x2="124" y2="112" />
          </g>

          {/* Right page panel frame & reading progress bar */}
          <rect
            x="156"
            y="42"
            width="68"
            height="44"
            rx="2"
            fill="var(--bg-raised)"
            stroke="var(--accent)"
            strokeWidth="1.5"
          />
          <path d="M164 78l18-20 14 14 10-11 10 17Z" fill="var(--action)" opacity="0.8" />
          <circle cx="206" cy="54" r="5" fill="var(--accent)" />
          <g stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" opacity="0.75">
            <line x1="156" y1="100" x2="224" y2="100" />
            <line x1="156" y1="112" x2="208" y2="112" />
          </g>

          {/* Signature notched bookmark ribbon */}
          <path
            d="M196 18h16v48l-8-6-8 6Z"
            fill="var(--accent)"
            stroke="var(--text-primary)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
        <span>Manhwa · Novels</span>
      </div>

      {/* Right lead centerpiece: Original Chronicle Folio & Archivist Crest */}
      <StorySceneLeadPlate />

      {/* Floating Chronicle folio stamp */}
      <div className={styles.caption}>
        <svg width="16" height="18" viewBox="0 0 16 18" fill="none" aria-hidden="true">
          <path
            d="M2 1.5h12v15l-6-4.2-6 4.2Z"
            fill="var(--bg-card)"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
        <span>Chronicle · Vol. I</span>
      </div>

      <figcaption className={styles.credits}>Original Chronicle editorial plates</figcaption>
    </figure>
  );
}
