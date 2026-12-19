/** Artwork for the driver role-selection screen. Decorative: hidden from screen readers. */

const CROSS = 'M-4 -12h8v8h8v8h-8v8h-8v-8h-8v-8h8z'

export function AmbulanceIllustration() {
  return (
    <svg className="rs-art" viewBox="0 0 160 140" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="rsAmbBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E8FBF7" />
          <stop offset="1" stopColor="#C4EFE4" />
        </linearGradient>
        <linearGradient id="rsAmbBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E3ECF3" />
        </linearGradient>
        <linearGradient id="rsAmbGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8FD3FF" />
          <stop offset="1" stopColor="#2F86DB" />
        </linearGradient>
      </defs>
      <circle cx="80" cy="70" r="66" fill="url(#rsAmbBg)" />
      <g fill="#FFFFFF" opacity="0.85">
        <path d="M28 34a7 7 0 0 1 13-3 6 6 0 0 1 8 6H25a4 4 0 0 1 3-3z" />
        <path d="M116 27a6 6 0 0 1 11-2 5 5 0 0 1 7 5h-21a3 3 0 0 1 3-3z" />
      </g>
      <ellipse cx="80" cy="114" rx="66" ry="5" fill="#0B6B5D" opacity="0.18" />

      {/* Emergency lights */}
      <g stroke="#FF6B6B" strokeWidth="2.4" strokeLinecap="round">
        <path d="M83 30l-5-4M92 27v-7M101 30l5-4" />
      </g>
      <path d="M82 44v-4a6 6 0 0 1 6-6h4v10z" fill="#F0353F" />
      <path d="M92 34h4a6 6 0 0 1 6 6v4H92z" fill="#2F86DB" />
      <rect x="79" y="42" width="26" height="4" rx="2" fill="#22305F" />

      {/* Body */}
      <path
        d="M14 101V54a9 9 0 0 1 9-9h89c6 0 10 2 13 7l10 18c7 2 11 6 11 13v13a5 5 0 0 1-5 5z"
        fill="url(#rsAmbBody)"
        stroke="#C3D3DF"
        strokeWidth="1.2"
      />
      <path d="M14 83h132v7H14z" fill="#E8343F" />
      <path d="M14 92h132v2.5H14z" fill="#009F87" />
      <path d="M14 97h132a5 5 0 0 1-5 4H14z" fill="#B9C8D4" />

      {/* Windows and door */}
      <path d="M103 53h9c4 0 6 1 8 4l8 15h-25z" fill="url(#rsAmbGlass)" />
      <path d="M108 53h5l-7 19h-3v-6z" fill="#FFFFFF" opacity="0.35" />
      <rect x="21" y="53" width="19" height="15" rx="3" fill="url(#rsAmbGlass)" />
      <path d="M25 53h6l-7 15h-3v-6z" fill="#FFFFFF" opacity="0.35" />
      <path d="M98 47v53" stroke="#C3D3DF" strokeWidth="1.4" />
      <rect x="103" y="77" width="8" height="2.6" rx="1.3" fill="#7F93A8" />

      <path d={CROSS} transform="translate(69 63)" fill="#E8343F" />

      {/* Headlight and bumper */}
      <path d="M140 76c4 2 6 4 6 8h-6a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3z" fill="#FFD25E" />
      <rect x="136" y="95" width="13" height="6" rx="3" fill="#7F93A8" />

      {/* Wheels */}
      {[43, 116].map((x) => (
        <g key={x} transform={`translate(${x} 102)`}>
          <path d="M-16 0a16 16 0 0 1 32 0z" fill="#94A6B8" />
          <circle r="12.5" fill="#1B2547" />
          <circle r="6.5" fill="#DCE6EE" />
          <circle r="2.4" fill="#7F93A8" />
        </g>
      ))}
    </svg>
  )
}

export function MedicineDeliveryIllustration() {
  return (
    <svg className="rs-art" viewBox="0 0 160 140" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="rsMedBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E8FBF7" />
          <stop offset="1" stopColor="#C4EFE4" />
        </linearGradient>
        <linearGradient id="rsMedTeal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#14BFA3" />
          <stop offset="1" stopColor="#008A75" />
        </linearGradient>
      </defs>
      <circle cx="80" cy="70" r="66" fill="url(#rsMedBg)" />
      <path
        d="M118 38a6 6 0 0 1 11-2 5 5 0 0 1 7 5h-21a3 3 0 0 1 3-3z"
        fill="#FFFFFF"
        opacity="0.85"
      />
      <ellipse cx="82" cy="122" rx="60" ry="4.5" fill="#0B6B5D" opacity="0.18" />
      <g stroke="#7ED3C3" strokeWidth="2.6" strokeLinecap="round">
        <path d="M6 84h12M2 95h14M8 106h9" />
      </g>

      {/* Delivery box */}
      <path d="M32 80h32v5H32z" fill="#22305F" />
      <rect x="22" y="41" width="40" height="39" rx="5" fill="url(#rsMedTeal)" />
      <path d="M22 50v-4a5 5 0 0 1 5-5h30a5 5 0 0 1 5 5v4z" fill="#007866" />
      <path d={CROSS} transform="translate(42 65) scale(.85)" fill="#FFFFFF" />

      {/* Scooter */}
      <path d="M117 62l10 47" stroke="#22305F" strokeWidth="5" strokeLinecap="round" />
      <path
        d="M31 107c-3-14 5-22 18-22h32c5 0 7 3 8 7l2 9h12l9-39c1-4 10-3 10 2l-2 25c-1 12-5 22-14 22H62c-2-11-20-13-24-2z"
        fill="url(#rsMedTeal)"
      />
      <path d="M38 93c4-3 9-4 14-4h22" stroke="#7FE3D1" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M110 104c2-12 26-14 32 1l-7-2c-7-5-17-4-21 4z" fill="#00806D" />
      <rect x="50" y="79" width="39" height="7" rx="3.5" fill="#22305F" />
      <path d="M118 63l-7-9h-6" stroke="#22305F" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <ellipse cx="122" cy="69" rx="4" ry="5" fill="#FFD25E" />

      {/* Wheels */}
      {[50, 128].map((x) => (
        <g key={x} transform={`translate(${x} 110)`}>
          <circle r="11.5" fill="#1B2547" />
          <circle r="5.8" fill="#DCE6EE" />
          <circle r="2.2" fill="#7F93A8" />
        </g>
      ))}

      {/* Rider */}
      <path d="M72 78l22 2 3 19" stroke="#22305F" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M91 100h11c4 0 6 2 6 5H91z" fill="#FFFFFF" stroke="#B9C8D4" strokeWidth="1" />
      <path d="M63 80c-1-13 1-25 6-32 5-5 16-4 18 3 2 9-1 19-4 29z" fill="#0FAE95" />
      <path d="M65 69l20 2-1 5-20-2z" fill="#E8FBF7" />
      <path d="M78 53l11 12 13-9" stroke="#007866" strokeWidth="8.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="105" cy="54.5" r="4.2" fill="#F3B68C" />
      <path d="M74 39h11v9c-3 3-8 3-11 0z" fill="#E49F74" />
      <path d="M72 29h21v7c0 6-4 9-9 9-7 0-12-5-12-11z" fill="#F7C39C" />
      <circle cx="89" cy="34" r="1.3" fill="#1B2547" />
      <path d="M85 40c2 1 4 1 5-.5" stroke="#B4633C" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <path d="M66 33c-1-12 7-19 16-19 8 0 14 6 14 14H81c-2 0-3 2-3 5v6c-6 1-11-1-12-6z" fill="url(#rsMedTeal)" />
      <path d="M83 27h15a2 2 0 0 1 0 4H83z" fill="#006B5B" />
      <path d="M71 24c2-4 6-6 10-6" stroke="#8FEBDB" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </svg>
  )
}

/** Hospital skyline along the bottom edge. Drawn pale so it stays in the background. */
export function CityscapeIllustration() {
  const tree = (x: number, y: number, s = 1) => (
    <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0v-16" stroke="#79C9B8" strokeWidth="3" strokeLinecap="round" />
      <ellipse cy="-25" rx="11" ry="15" fill="#9ADFCF" />
      <ellipse cx="-3" cy="-28" rx="5" ry="8" fill="#B5EADD" />
    </g>
  )
  const windows = (x: number, y: number, cols: number, rows: number, fill = '#EAFBF7') =>
    Array.from({ length: cols * rows }, (_, i) => (
      <rect
        key={`${x}-${i}`}
        x={x + (i % cols) * 13}
        y={y + Math.floor(i / cols) * 15}
        width="7"
        height="8"
        rx="1.5"
        fill={fill}
      />
    ))
  return (
    <svg
      className="rs-city"
      viewBox="0 0 430 180"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M0 118c60-34 120-30 190-14s150 12 240-18v94H0z" fill="#D3F4EB" />
      {/* Far buildings */}
      <g fill="#C3EDE2">
        <rect x="18" y="78" width="38" height="80" rx="3" />
        <rect x="62" y="56" width="34" height="100" rx="3" />
        <rect x="334" y="52" width="36" height="104" rx="3" />
        <rect x="376" y="76" width="40" height="82" rx="3" />
      </g>
      {windows(26, 88, 2, 4)}
      {windows(69, 66, 2, 5)}
      {windows(342, 62, 2, 5)}
      {windows(385, 86, 2, 4)}

      {/* Hospital */}
      <rect x="112" y="84" width="206" height="76" rx="4" fill="#B2E7DA" />
      <rect x="168" y="42" width="94" height="118" rx="5" fill="#F4FDFB" stroke="#A5E0D2" strokeWidth="1.5" />
      <rect x="162" y="38" width="106" height="8" rx="4" fill="#8AD6C5" />
      <circle cx="215" cy="70" r="17" fill="#DDF8F0" />
      <path d={CROSS} transform="translate(215 70) scale(.85)" fill="#2DB39C" />
      {windows(122, 96, 3, 3, '#F0FCF9')}
      {windows(276, 96, 3, 3, '#F0FCF9')}
      {windows(180, 98, 6, 1, '#A9E3D6')}
      <path d="M201 160v-30a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v30z" fill="#8AD6C5" />
      <path d="M215 128v30" stroke="#F4FDFB" strokeWidth="1.5" />
      <rect x="194" y="119" width="42" height="6" rx="3" fill="#2DB39C" opacity="0.7" />

      {tree(104, 160, 1.1)}
      {tree(142, 163, 0.85)}
      {tree(292, 163, 0.9)}
      {tree(328, 160, 1.15)}
      {tree(34, 158, 0.9)}
      {tree(398, 156, 0.95)}

      <path d="M0 152c70-14 130 8 215 6s140-22 215-8v30H0z" fill="#BDEBDF" />
      <path d="M0 166c80-12 150 6 230 3s140-13 200-5v16H0z" fill="#A6E2D3" />
    </svg>
  )
}
