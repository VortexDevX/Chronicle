export function ShelfArtwork({ patternId }: { patternId: string }) {
  return (
    <svg
      viewBox="0 0 200 180"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={patternId} width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="1.8" cy="1.8" r="0.95" fill="var(--paper-dot)" />
        </pattern>
      </defs>

      <rect width="200" height="180" fill={`url(#${patternId})`} />

      {/* Shelf plank & brackets */}
      <rect
        x="20"
        y="136"
        width="160"
        height="10"
        rx="2"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />
      <path
        d="M36 146v16l16-16M164 146v16l-16-16"
        stroke="var(--border-strong)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      {/* Leaning book spines on left */}
      <g transform="rotate(-9 54 136)">
        <rect
          x="36"
          y="64"
          width="18"
          height="72"
          rx="2"
          fill="var(--bg-card)"
          stroke="var(--text-primary)"
          strokeWidth="1.8"
        />
        <line x1="36" y1="78" x2="54" y2="78" stroke="var(--accent)" strokeWidth="3" />
        <rect
          x="57"
          y="54"
          width="20"
          height="82"
          rx="2"
          fill="var(--action)"
          stroke="var(--text-primary)"
          strokeWidth="1.8"
        />
        <line x1="57" y1="118" x2="77" y2="118" stroke="var(--text-primary)" strokeWidth="2" />
      </g>

      {/* Reserved empty slot for the first story */}
      <rect
        x="88"
        y="52"
        width="36"
        height="82"
        rx="3"
        fill="var(--bg-card)"
        stroke="var(--accent)"
        strokeWidth="1.8"
        strokeDasharray="4 4"
      />
      <path
        d="M106 84v16M98 92h16"
        stroke="var(--accent)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Standing volumes on right */}
      <rect
        x="130"
        y="60"
        width="22"
        height="76"
        rx="2"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="1.8"
      />
      <rect
        x="135"
        y="72"
        width="12"
        height="24"
        rx="1"
        fill="var(--accent-soft)"
        stroke="var(--accent)"
        strokeWidth="1.2"
      />
      <rect
        x="155"
        y="74"
        width="16"
        height="62"
        rx="2"
        fill="var(--bg-raised)"
        stroke="var(--text-primary)"
        strokeWidth="1.8"
      />
      <line x1="155" y1="88" x2="171" y2="88" stroke="var(--action)" strokeWidth="3" />
    </svg>
  );
}

export function BundleArtwork({ patternId }: { patternId: string }) {
  return (
    <svg
      viewBox="0 0 180 150"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="1.6" cy="1.6" r="0.9" fill="var(--paper-dot)" />
        </pattern>
      </defs>

      <rect width="180" height="150" fill="var(--bg-raised)" />
      <rect width="180" height="150" fill={`url(#${patternId})`} />

      {/* Ground shadow */}
      <ellipse cx="90" cy="126" rx="62" ry="9" fill="var(--paper-shadow)" />

      {/* Bundle of 3 tied volumes */}
      <rect
        x="30"
        y="96"
        width="120"
        height="24"
        rx="3"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />
      <rect
        x="34"
        y="72"
        width="112"
        height="24"
        rx="3"
        fill="var(--bg-raised)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />
      <rect
        x="38"
        y="48"
        width="104"
        height="24"
        rx="3"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />

      {/* Volume spine accents */}
      <line
        x1="48"
        y1="60"
        x2="128"
        y2="60"
        stroke="var(--border-strong)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="44"
        y1="84"
        x2="132"
        y2="84"
        stroke="var(--border-strong)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="40"
        y1="108"
        x2="136"
        y2="108"
        stroke="var(--border-strong)"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Vertical lilac binding ribbon & bow */}
      <rect
        x="82"
        y="46"
        width="16"
        height="76"
        fill="var(--action)"
        stroke="var(--text-primary)"
        strokeWidth="1.8"
      />
      <path
        d="M90 46c-12-16-26-8-18 0h36c8-8-6-16-18 0Z"
        fill="var(--accent)"
        stroke="var(--text-primary)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      {/* Catalog tag */}
      <path
        d="M112 28h28v16l-8 5-20-5Z"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="122" cy="36" r="2.2" fill="var(--accent)" />
    </svg>
  );
}

export function PassageArtwork({ patternId }: { patternId: string }) {
  return (
    <svg
      viewBox="0 0 200 180"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={patternId} width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="1.8" cy="1.8" r="0.95" fill="var(--paper-dot)" />
        </pattern>
      </defs>

      <rect width="200" height="180" fill={`url(#${patternId})`} />

      {/* Open commonplace spread */}
      <rect
        x="24"
        y="46"
        width="152"
        height="100"
        rx="4"
        fill="var(--paper-shadow)"
        transform="translate(4 4)"
      />
      <rect
        x="24"
        y="46"
        width="152"
        height="100"
        rx="4"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />
      <line x1="100" y1="46" x2="100" y2="146" stroke="var(--border-strong)" strokeWidth="1.6" />

      {/* Left page highlighted quote */}
      <path
        d="M40 68c0-5 3-8 7-8v4c-2 0-3 1.5-3 4h3v5h-7Zm11 0c0-5 3-8 7-8v4c-2 0-3 1.5-3 4h3v5h-7Z"
        fill="var(--accent)"
      />
      <rect x="38" y="83" width="48" height="8" rx="2" fill="var(--action)" opacity="0.7" />
      <rect x="38" y="97" width="42" height="8" rx="2" fill="var(--action)" opacity="0.5" />
      <line
        x1="38"
        y1="117"
        x2="84"
        y2="117"
        stroke="var(--text-secondary)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <line
        x1="38"
        y1="128"
        x2="72"
        y2="128"
        stroke="var(--border-strong)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      {/* Right page lines */}
      <g stroke="var(--text-secondary)" strokeWidth="1.8" strokeLinecap="round" opacity="0.8">
        <line x1="114" y1="68" x2="158" y2="68" />
        <line x1="114" y1="81" x2="162" y2="81" />
        <line x1="114" y1="94" x2="150" y2="94" />
        <line x1="114" y1="107" x2="158" y2="107" />
      </g>

      {/* Fountain pen nib resting diagonally */}
      <g transform="rotate(-32 146 116)">
        <rect
          x="139"
          y="74"
          width="10"
          height="44"
          rx="2"
          fill="var(--bg-raised)"
          stroke="var(--text-primary)"
          strokeWidth="1.8"
        />
        <path
          d="M139 118l5 16 5-16Z"
          fill="var(--action)"
          stroke="var(--text-primary)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <line x1="144" y1="122" x2="144" y2="134" stroke="var(--text-primary)" strokeWidth="1.4" />
      </g>

      {/* Notched bookmark marker */}
      <path
        d="M142 36h14v34l-7-5-7 5Z"
        fill="var(--accent)"
        stroke="var(--text-primary)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
