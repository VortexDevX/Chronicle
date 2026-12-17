import styles from "./StoryScene.module.css";

/** Right lead centerpiece plate: original Chronicle Folio & Archivist Crest. */
export function StorySceneLeadPlate() {
  return (
    <div className={styles.lead}>
      <svg
        className={styles.leadSvg}
        viewBox="24 12 292 406"
        preserveAspectRatio="xMidYMid meet"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <pattern
            id="chronicle-story-dot-folio"
            width="9"
            height="9"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1.15" fill="var(--paper-dot)" />
          </pattern>
        </defs>

        {/* Tall outer editorial plate */}
        <rect
          x="44"
          y="26"
          width="264"
          height="376"
          rx="12"
          fill="var(--paper-shadow)"
          transform="rotate(3 176 214)"
        />
        <rect
          x="38"
          y="22"
          width="264"
          height="376"
          rx="10"
          fill="var(--bg-card)"
          stroke="var(--text-primary)"
          strokeWidth="2.2"
        />
        <rect
          x="48"
          y="32"
          width="244"
          height="356"
          rx="6"
          fill="url(#chronicle-story-dot-folio)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />

        {/* Speedline rays behind crest */}
        <g stroke="var(--border-strong)" strokeWidth="1.1" opacity="0.65">
          <line x1="170" y1="110" x2="62" y2="48" />
          <line x1="170" y1="110" x2="278" y2="48" />
          <line x1="170" y1="110" x2="54" y2="110" />
          <line x1="170" y1="110" x2="286" y2="110" />
          <line x1="170" y1="110" x2="72" y2="176" />
          <line x1="170" y1="110" x2="268" y2="176" />
        </g>

        {/* Theme-distinct archivist crest */}
        <g className="theme-art-light">
          <circle cx="170" cy="112" r="50" fill="var(--action)" opacity="0.35" />
          <circle
            cx="170"
            cy="112"
            r="36"
            fill="var(--bg-card)"
            stroke="var(--accent)"
            strokeWidth="2"
          />
          <g stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
            <line x1="170" y1="52" x2="170" y2="66" />
            <line x1="212" y1="70" x2="202" y2="80" />
            <line x1="230" y1="112" x2="216" y2="112" />
            <line x1="128" y1="70" x2="138" y2="80" />
            <line x1="110" y1="112" x2="124" y2="112" />
          </g>
          {/* Chronicle 'C' emblem inside crest */}
          <path
            d="M184 96h-15c-10 0-16 6.5-16 16s6 16 16 16h15v-9h-15a7 7 0 0 1 0-14h15Z"
            fill="var(--text-primary)"
          />
        </g>

        <g className="theme-art-dark">
          <circle cx="170" cy="112" r="52" fill="var(--accent-glow)" />
          <circle
            cx="170"
            cy="112"
            r="38"
            fill="var(--bg-raised)"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeDasharray="6 4"
          />
          <path
            d="M183 88a24 24 0 1 0 15 41 19 19 0 1 1-15-41Z"
            fill="var(--action)"
            stroke="var(--text-primary)"
            strokeWidth="1.6"
          />
          <path d="M116 74l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="var(--accent)" />
          <path d="M226 84l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="var(--action)" />
          <circle cx="216" cy="144" r="2.2" fill="var(--text-primary)" />
        </g>

        {/* Layered Tankobon Volumes on the Ledger */}
        <g>
          {/* Bottom volume III */}
          <rect
            x="76"
            y="290"
            width="188"
            height="34"
            rx="4"
            fill="var(--bg-raised)"
            stroke="var(--text-primary)"
            strokeWidth="2"
          />
          <rect
            x="86"
            y="290"
            width="14"
            height="34"
            fill="var(--action)"
            stroke="var(--text-primary)"
            strokeWidth="1.5"
          />
          <line
            x1="112"
            y1="307"
            x2="244"
            y2="307"
            stroke="var(--border-strong)"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Middle volume II */}
          <rect
            x="86"
            y="252"
            width="174"
            height="34"
            rx="4"
            fill="var(--bg-card)"
            stroke="var(--text-primary)"
            strokeWidth="2"
          />
          <rect
            x="96"
            y="252"
            width="14"
            height="34"
            fill="var(--accent)"
            stroke="var(--text-primary)"
            strokeWidth="1.5"
          />
          <line
            x1="122"
            y1="269"
            x2="240"
            y2="269"
            stroke="var(--border-strong)"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Top focal Folio Volume I */}
          <rect
            x="94"
            y="186"
            width="152"
            height="64"
            rx="5"
            fill="var(--bg-card)"
            stroke="var(--text-primary)"
            strokeWidth="2.2"
          />
          <rect
            x="94"
            y="186"
            width="22"
            height="64"
            rx="2"
            fill="var(--action)"
            stroke="var(--text-primary)"
            strokeWidth="2"
          />
          <line
            x1="130"
            y1="205"
            x2="226"
            y2="205"
            stroke="var(--text-primary)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <line
            x1="130"
            y1="218"
            x2="206"
            y2="218"
            stroke="var(--text-secondary)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect
            x="130"
            y="230"
            width="64"
            height="6"
            rx="3"
            fill="var(--accent-soft)"
            stroke="var(--accent)"
            strokeWidth="1.2"
          />
          <rect x="130" y="230" width="42" height="6" rx="3" fill="var(--accent)" />
        </g>

        {/* Subtle ruled colophon index bars along lower plate edge */}
        <g opacity="0.85">
          <line
            x1="76"
            y1="342"
            x2="264"
            y2="342"
            stroke="var(--border-strong)"
            strokeWidth="1.4"
          />
          <rect x="76" y="352" width="44" height="5" rx="2.5" fill="var(--accent-soft)" />
          <rect x="128" y="352" width="28" height="5" rx="2.5" fill="var(--border-strong)" />
        </g>

        {/* Hanging silk bookmark ribbon from top folio */}
        <path
          d="M214 22h22v70l-11-9-11 9Z"
          fill="var(--accent)"
          stroke="var(--text-primary)"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Folio corner ornaments */}
        <g stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round">
          <path d="M58 46h12M58 46v12" />
          <path d="M282 374h-12M282 374v-12" />
        </g>
      </svg>
    </div>
  );
}
