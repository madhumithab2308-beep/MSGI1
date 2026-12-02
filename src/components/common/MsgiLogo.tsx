import React, { useId } from 'react';

interface MsgiLogoProps {
  /** 'crest' renders the compact monogram badge; 'full' renders the monogram, column divider, and institution wordmark. */
  variant?: 'crest' | 'full';
  /** 'light' uses navy M-G-I & antique gold S on an ivory/white surface; 'dark' uses white M-G-I & bright gold S on a navy surface. */
  theme?: 'light' | 'dark';
  /** Optional wrapper className */
  className?: string;
  /** Size preset for the crest badge */
  size?: 'sm' | 'md' | 'lg';
}

const FONT_STACK = "'Cinzel', 'Cormorant Garamond', Georgia, 'Times New Roman', serif";

export const MsgiLogo: React.FC<MsgiLogoProps> = ({
  variant = 'full',
  theme = 'light',
  className = '',
  size = 'md',
}) => {
  const uid = useId().replace(/:/g, '');
  const sTopClipId = `msgi-s-top-${uid}`;
  const sBottomLeftClipId = `msgi-s-bl-${uid}`;

  const primaryColor = theme === 'light' ? '#09234B' : '#FFFFFF';
  const goldColor = theme === 'light' ? '#A68346' : '#E9B52E';
  const knockoutColor = theme === 'light' ? '#FAF9F6' : '#09285C';

  const monogramSvg = (
    <svg
      viewBox={variant === 'crest' ? '14 8 232 98' : '0 0 260 112'}
      className="w-full h-auto block select-none overflow-visible"
      role="img"
      aria-label="MSGI Monogram"
    >
      <defs>
        {/* Top & main sweep of S (crosses OVER M's right leg and OVER G) */}
        <clipPath id={sTopClipId}>
          <path d="M 0 0 H 260 V 112 H 116 V 72 H 0 Z" />
        </clipPath>
        {/* Bottom-left serif of S (passes BEHIND M's right leg) */}
        <clipPath id={sBottomLeftClipId}>
          <rect x="0" y="70" width="118" height="42" />
        </clipPath>
      </defs>

      {/* Layer 1: G and I */}
      <text
        x="166"
        y="90"
        textAnchor="middle"
        fill={primaryColor}
        style={{
          fontFamily: FONT_STACK,
          fontSize: '74px',
          fontWeight: 600,
          letterSpacing: '0.01em',
        }}
      >
        G
      </text>
      <text
        x="217"
        y="90"
        textAnchor="middle"
        fill={primaryColor}
        style={{
          fontFamily: FONT_STACK,
          fontSize: '74px',
          fontWeight: 600,
        }}
      >
        I
      </text>

      {/* Layer 2: Bottom-left foot of S (tucked behind M) */}
      <g clipPath={`url(#${sBottomLeftClipId})`}>
        <text
          x="124"
          y="97"
          textAnchor="middle"
          fill={goldColor}
          style={{
            fontFamily: FONT_STACK,
            fontSize: '104px',
            fontWeight: 500,
          }}
        >
          S
        </text>
      </g>

      {/* Layer 3: M (crosses in front of S's bottom-left foot) */}
      <text
        x="62"
        y="90"
        textAnchor="middle"
        fill={primaryColor}
        stroke={knockoutColor}
        strokeWidth="2.5"
        style={{
          fontFamily: FONT_STACK,
          fontSize: '74px',
          fontWeight: 600,
          paintOrder: 'stroke fill',
        }}
      >
        M
      </text>

      {/* Layer 4: Main S arch, spine, and lower curve (crosses in front of M & G) */}
      <g clipPath={`url(#${sTopClipId})`}>
        <text
          x="124"
          y="97"
          textAnchor="middle"
          fill={goldColor}
          stroke={knockoutColor}
          strokeWidth="3.5"
          strokeLinejoin="round"
          style={{
            fontFamily: FONT_STACK,
            fontSize: '104px',
            fontWeight: 500,
            paintOrder: 'stroke fill',
          }}
        >
          S
        </text>
      </g>
    </svg>
  );

  if (variant === 'crest') {
    const sizeClasses = {
      sm: 'w-11 h-11 rounded-xl px-1 py-1',
      md: 'w-14 h-13 rounded-xl px-1.5 py-1',
      lg: 'w-18 h-16 rounded-2xl px-2 py-1.5',
    }[size];

    return (
      <div
        className={`${sizeClasses} ${
          theme === 'light'
            ? 'bg-[#FAF9F6] border border-[#C6A25A]/80 shadow-md'
            : 'bg-[#09285C] border border-[#E9B52E]/60 shadow-md'
        } flex flex-col items-center justify-center shrink-0 ${className}`}
      >
        <div className="w-full">{monogramSvg}</div>
        <div className="w-full flex items-center justify-center gap-1 mt-0.5">
          <span className="h-[0.5px] flex-1 max-w-[8px]" style={{ backgroundColor: goldColor, opacity: 0.8 }} />
          <span
            className="font-brand text-[7px] font-bold tracking-[0.28em] uppercase leading-none"
            style={{ color: primaryColor }}
          >
            ONE
          </span>
          <span className="h-[0.5px] flex-1 max-w-[8px]" style={{ backgroundColor: goldColor, opacity: 0.8 }} />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex flex-col items-center text-center ${
        theme === 'light' ? 'bg-[#FAF9F6] text-[#09234B]' : 'text-white'
      } ${className}`}
    >
      {/* Interlocking MSGI Monogram */}
      <div className="w-48 sm:w-56">{monogramSvg}</div>

      {/* ONE Sub-mark in matching Cinzel serif */}
      <div className="font-brand flex items-center justify-center gap-2 mt-0.5 mb-1">
        <span
          className="text-[13px] sm:text-[14px] font-bold tracking-[0.45em] uppercase pl-[0.45em]"
          style={{ color: goldColor }}
        >
          ONE
        </span>
      </div>

      {/* Classical Column Divider */}
      <div className="w-full max-w-[250px] flex items-center gap-2.5 my-2">
        <span
          className="h-[1px] flex-1"
          style={{ backgroundColor: goldColor, opacity: 0.75 }}
        />
        <svg
          viewBox="0 0 24 22"
          className="w-5 h-4 shrink-0"
          fill="none"
          aria-hidden="true"
        >
          {/* Capital / Top pediment */}
          <rect x="3" y="2" width="18" height="2.2" rx="0.6" fill={goldColor} />
          <path
            d="M4.5 4.5 H19.5 L18 6.8 H6 Z"
            fill={goldColor}
            opacity="0.9"
          />
          {/* Fluted Column Shaft */}
          <rect x="6.5" y="7.2" width="2.2" height="9.6" fill={goldColor} />
          <rect x="10.9" y="7.2" width="2.2" height="9.6" fill={goldColor} />
          <rect x="15.3" y="7.2" width="2.2" height="9.6" fill={goldColor} />
          {/* Base Plinth */}
          <rect x="5" y="17.2" width="14" height="1.8" rx="0.4" fill={goldColor} />
          <rect x="3.5" y="19.3" width="17" height="2" rx="0.5" fill={goldColor} />
        </svg>
        <span
          className="h-[1px] flex-1"
          style={{ backgroundColor: goldColor, opacity: 0.75 }}
        />
      </div>

      {/* Institution Wordmark in Cinzel */}
      <div className="font-brand leading-tight">
        <div
          className="text-[12px] sm:text-[13px] font-semibold tracking-[0.08em] uppercase"
          style={{ color: primaryColor }}
        >
          Meenakshi Sundararajan
        </div>
        <div
          className="text-[9px] sm:text-[10px] font-medium tracking-[0.26em] uppercase mt-0.5"
          style={{ color: theme === 'light' ? '#1E293B' : '#CBD5E1' }}
        >
          Group of Institutions
        </div>
      </div>
    </div>
  );
};
