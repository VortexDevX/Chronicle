import { BundleArtwork, PassageArtwork, ShelfArtwork } from "./EditorialCollectionPlates";

export type EditorialMotif = "desk" | "folio" | "shelf" | "bundle" | "passage";
export type EditorialVariant = "portrait" | "welcome" | "postcard";

function DeskArtwork({ patternId, tone }: { patternId: string; tone: "light" | "dark" }) {
  return (
    <svg
      viewBox="0 0 220 210"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={patternId} width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="var(--paper-dot)" />
        </pattern>
      </defs>

      <rect width="220" height="210" fill={`url(#${patternId})`} />

      {/* Arched window backdrop */}
      <path
        d="M52 146V74a58 58 0 0 1 116 0v72Z"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />
      <line x1="110" y1="16" x2="110" y2="146" stroke="var(--border-strong)" strokeWidth="1.4" />
      <line x1="52" y1="88" x2="168" y2="88" stroke="var(--border-strong)" strokeWidth="1.4" />

      {tone === "dark" ? (
        <g>
          <circle cx="136" cy="54" r="22" fill="var(--accent-glow)" />
          <path
            d="M142 39a15 15 0 1 0 11 25 12 12 0 1 1-11-25Z"
            fill="var(--action)"
            stroke="var(--text-primary)"
            strokeWidth="1.5"
          />
          <path d="M78 46l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="var(--accent)" />
          <circle cx="96" cy="36" r="1.8" fill="var(--text-primary)" />
          <line x1="78" y1="18" x2="78" y2="62" stroke="var(--border-strong)" strokeWidth="1.3" />
          <rect
            x="70"
            y="62"
            width="16"
            height="20"
            rx="6"
            fill="var(--bg-raised)"
            stroke="var(--accent)"
            strokeWidth="1.5"
          />
        </g>
      ) : (
        <g>
          <circle cx="138" cy="52" r="20" fill="var(--action)" opacity="0.45" />
          <circle
            cx="138"
            cy="52"
            r="12"
            fill="var(--bg-raised)"
            stroke="var(--accent)"
            strokeWidth="1.8"
          />
          <g stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round">
            <line x1="138" y1="28" x2="138" y2="34" />
            <line x1="156" y1="36" x2="152" y2="40" />
            <line x1="162" y1="52" x2="156" y2="52" />
            <line x1="120" y1="36" x2="124" y2="40" />
          </g>
          <path
            d="M62 66h38a7 7 0 0 1 0 14H68a7 7 0 0 1-6-14Z"
            fill="var(--bg-raised)"
            stroke="var(--border-strong)"
            strokeWidth="1.3"
          />
        </g>
      )}

      {/* Desk surface */}
      <line
        x1="18"
        y1="146"
        x2="202"
        y2="146"
        stroke="var(--text-primary)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Open reading journal */}
      <path
        d="M36 168l10-32h58l8 5 8-5h58l10 32H36Z"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <line x1="112" y1="141" x2="112" y2="168" stroke="var(--border-strong)" strokeWidth="1.5" />
      <g stroke="var(--text-secondary)" strokeWidth="1.6" strokeLinecap="round" opacity="0.8">
        <line x1="54" y1="146" x2="98" y2="146" />
        <line x1="51" y1="155" x2="98" y2="155" />
        <line x1="126" y1="146" x2="170" y2="146" />
        <line x1="126" y1="155" x2="164" y2="155" />
      </g>

      {/* Draped notched bookmark */}
      <path
        d="M148 136h13v44l-6.5-5-6.5 5Z"
        fill="var(--accent)"
        stroke="var(--text-primary)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* Tea cup & gentle steam */}
      <path
        d="M164 114h24v18a12 12 0 0 1-24 0v-18Z"
        fill="var(--bg-raised)"
        stroke="var(--text-primary)"
        strokeWidth="1.8"
      />
      <path d="M188 119h5a5 5 0 0 1 0 10h-5" stroke="var(--text-primary)" strokeWidth="1.6" />
      <path
        d="M172 108c-3-5 3-8 0-13M180 108c-3-5 3-8 0-13"
        stroke="var(--accent)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FolioArtwork({ patternId }: { patternId: string }) {
  return (
    <svg
      viewBox="0 0 220 210"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={patternId} width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.05" fill="var(--paper-dot)" />
        </pattern>
      </defs>

      <rect width="220" height="210" fill={`url(#${patternId})`} />

      {/* Arched folio frame */}
      <path
        d="M36 184V84a74 74 0 0 1 148 0v100Z"
        fill="var(--bg-card)"
        stroke="var(--border-strong)"
        strokeWidth="1.6"
      />

      {/* Registration crosshairs */}
      <g stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" opacity="0.85">
        <path d="M52 34h10M57 29v10" />
        <path d="M158 34h10M163 29v10" />
      </g>

      {/* Stacked volumes */}
      <rect
        x="46"
        y="156"
        width="128"
        height="22"
        rx="3"
        fill="var(--bg-raised)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />
      <rect
        x="56"
        y="156"
        width="12"
        height="22"
        fill="var(--action)"
        stroke="var(--text-primary)"
        strokeWidth="1.5"
      />
      <line
        x1="78"
        y1="167"
        x2="160"
        y2="167"
        stroke="var(--border-strong)"
        strokeWidth="2"
        strokeLinecap="round"
      />

      <rect
        x="52"
        y="132"
        width="118"
        height="22"
        rx="3"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2"
      />
      <rect
        x="62"
        y="132"
        width="12"
        height="22"
        fill="var(--accent)"
        stroke="var(--text-primary)"
        strokeWidth="1.5"
      />
      <line
        x1="84"
        y1="143"
        x2="156"
        y2="143"
        stroke="var(--border-strong)"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Upright lead volume */}
      <rect
        x="66"
        y="54"
        width="88"
        height="76"
        rx="4"
        fill="var(--bg-card)"
        stroke="var(--text-primary)"
        strokeWidth="2.2"
      />
      <rect
        x="66"
        y="54"
        width="18"
        height="76"
        rx="2"
        fill="var(--action)"
        stroke="var(--text-primary)"
        strokeWidth="1.8"
      />
      <circle
        cx="116"
        cy="84"
        r="15"
        fill="var(--accent-soft)"
        stroke="var(--accent)"
        strokeWidth="1.6"
      />
      <path
        d="M122 77h-7c-4.5 0-7.5 3-7.5 7s3 7 7.5 7h7v-4h-7a3 3 0 0 1 0-6h7Z"
        fill="var(--text-primary)"
      />
      <line
        x1="94"
        y1="110"
        x2="140"
        y2="110"
        stroke="var(--text-secondary)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="94"
        y1="119"
        x2="130"
        y2="119"
        stroke="var(--border-strong)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      {/* Trailing silk bookmark */}
      <path
        d="M134 54h14v44l-7-6-7 6Z"
        fill="var(--accent)"
        stroke="var(--text-primary)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Original Chronicle editorial spot illustrations; purely decorative and theme-aware. */
export function EditorialArt({
  motif = "desk",
  tone,
  variant = "portrait",
}: {
  motif?: EditorialMotif;
  tone?: "light" | "dark";
  variant?: EditorialVariant;
}) {
  const patternId = `chronicle-art-dot-${motif}-${tone || "default"}`;

  return (
    <figure
      className={`editorial-art editorial-art--${variant}`}
      data-motif={motif}
      aria-hidden="true"
    >
      <div className="editorial-art-window">
        {motif === "desk" ? (
          <DeskArtwork patternId={patternId} tone={tone || "light"} />
        ) : motif === "folio" ? (
          <FolioArtwork patternId={patternId} />
        ) : motif === "shelf" ? (
          <ShelfArtwork patternId={patternId} />
        ) : motif === "bundle" ? (
          <BundleArtwork patternId={patternId} />
        ) : (
          <PassageArtwork patternId={patternId} />
        )}
      </div>
    </figure>
  );
}
