/** Artwork for the partner role-selection screen. Decorative: hidden from screen readers. */

/** A plus sign centred on 0,0, 24 units across. */
const CROSS = 'M-4 -12h8v8h8v8h-8v8h-8v-8h-8v-8h8z'

/** Heart with a heartbeat line, plus signs and soft shapes behind the brand row. */
export function HeaderDecoration() {
  return (
    <svg className="prs-decor" viewBox="0 0 150 130" aria-hidden="true" focusable="false">
      <circle cx="122" cy="26" r="62" fill="#DDF8F0" />
      <circle cx="136" cy="14" r="40" fill="#CDF3E8" />
      <g fill="none" stroke="#5CC7B5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M106 92C88 78 76 67 76 53c0-10 7-17 16-17 6 0 11 3 14 8 3-5 8-8 14-8 9 0 16 7 16 17 0 14-12 25-30 39z" />
        <path d="M64 62h26l5-10 8 22 7-17 4 5h30" stroke="#E8FBF7" strokeWidth="7" />
        <path d="M64 62h26l5-10 8 22 7-17 4 5h30" />
      </g>
      <g fill="#8AD9CA">
        <path d={CROSS} transform="translate(60 30) scale(.5)" />
        <path d={CROSS} transform="translate(138 104) scale(.4)" />
        <path d={CROSS} transform="translate(88 14) scale(.32)" />
      </g>
    </svg>
  )
}

export function MedicineIllustration() {
  return (
    <svg className="prs-art" viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="prsMedBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E8FBF7" />
          <stop offset="1" stopColor="#C4EFE4" />
        </linearGradient>
        <linearGradient id="prsBottle" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#19B49C" />
          <stop offset=".35" stopColor="#3CCBB5" />
          <stop offset="1" stopColor="#008A76" />
        </linearGradient>
        <linearGradient id="prsCap" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#CFE3E8" />
        </linearGradient>
        <linearGradient id="prsFoil" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F6FAFC" />
          <stop offset="1" stopColor="#C6D7E1" />
        </linearGradient>
      </defs>
      <circle cx="80" cy="80" r="76" fill="url(#prsMedBg)" />
      <ellipse cx="80" cy="132" rx="56" ry="7" fill="#8FD5C6" opacity=".55" />

      {/* Blister pack */}
      <g transform="rotate(14 112 92)">
        <rect x="90" y="56" width="44" height="72" rx="6" fill="url(#prsFoil)" stroke="#B3C8D4" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <g key={i} transform={`translate(${102 + (i % 2) * 20} ${69 + Math.floor(i / 2) * 22})`}>
            <circle r="8" fill="#FFFFFF" stroke="#B3C8D4" />
            <circle r="5.6" fill={i % 3 === 1 ? '#FF9F5A' : '#2FC0A9'} />
            <path d="M-3 -2.4a4 4 0 0 1 3.4-1.6" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          </g>
        ))}
      </g>

      {/* Bottle */}
      <rect x="36" y="50" width="56" height="82" rx="11" fill="url(#prsBottle)" />
      <rect x="44" y="43" width="40" height="11" rx="3" fill="#007F6D" />
      <rect x="38" y="26" width="52" height="20" rx="5" fill="url(#prsCap)" stroke="#C3D8DF" />
      <path d="M47 31v10M55.5 31v10M64 31v10M72.5 31v10M81 31v10" stroke="#B9CFD8" strokeWidth="1.6" strokeLinecap="round" />
      <rect x="36" y="67" width="56" height="44" fill="#FFFFFF" />
      <path d={CROSS} transform="translate(64 86) scale(1.05)" fill="#009F87" />
      <path d="M50 105h28" stroke="#BFE7DE" strokeWidth="3" strokeLinecap="round" />
      <path d="M42.5 58v66" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".35" />

      {/* Capsules and tablets */}
      <g transform="translate(94 127) rotate(-24)">
        <path d="M0 -8h-9a8 8 0 0 0 0 16h9z" fill="#FF7A59" />
        <path d="M0 -8h9a8 8 0 0 1 0 16h-9z" fill="#FFFFFF" />
        <path d="M-9 -4.500h16" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".6" />
      </g>
      <g transform="translate(30 128) rotate(22)">
        <path d="M0 -6.500h-7a6.5 6.5 0 0 0 0 13h7z" fill="#2455D6" />
        <path d="M0 -6.500h7a6.5 6.5 0 0 1 0 13h-7z" fill="#DCE7FF" />
      </g>
      <g>
        <ellipse cx="121" cy="134" rx="9.5" ry="6" fill="#C9DCE4" />
        <ellipse cx="121" cy="131.5" rx="9.5" ry="6" fill="#FFFFFF" />
        <path d="M115.5 133.500l11-4" stroke="#C9DCE4" strokeWidth="1.5" strokeLinecap="round" />
        <ellipse cx="60" cy="138" rx="8.5" ry="5.3" fill="#E9B23F" />
        <ellipse cx="60" cy="135.8" rx="8.5" ry="5.3" fill="#FFD36B" />
      </g>
    </svg>
  )
}

export function NurseIllustration() {
  return (
    <svg className="prs-art" viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="prsNurseBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E8FBF7" />
          <stop offset="1" stopColor="#C4EFE4" />
        </linearGradient>
        <linearGradient id="prsScrubs" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2CC0A9" />
          <stop offset="1" stopColor="#008F7A" />
        </linearGradient>
        <linearGradient id="prsHair" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5A3A31" />
          <stop offset="1" stopColor="#33201D" />
        </linearGradient>
        <clipPath id="prsNurseDisc">
          <circle cx="80" cy="80" r="76" />
        </clipPath>
      </defs>
      <circle cx="80" cy="80" r="76" fill="url(#prsNurseBg)" />
      <path d={CROSS} transform="translate(30 50) scale(.55)" fill="#8FDACB" />
      <path d={CROSS} transform="translate(132 42) scale(.42)" fill="#8FDACB" />

      <g clipPath="url(#prsNurseDisc)">
        {/* Bun and back hair */}
        <circle cx="80" cy="17" r="11" fill="url(#prsHair)" />
        <path d="M53 52c0-20 11-31 27-31s27 11 27 31c0 10-3 18-8 22H61c-5-4-8-12-8-22z" fill="url(#prsHair)" />

        {/* Uniform */}
        <path d="M24 164c0-34 8-53 30-60l17-6h18l17 6c22 7 30 26 30 60z" fill="url(#prsScrubs)" />
        {/* Neck and neckline */}
        <path d="M70 76h20v21c0 5-4 12-10 17-6-5-10-12-10-17z" fill="#EDB391" />
        <path d="M70 86c6 5 14 5 20 0v5c-6 5-14 5-20 0z" fill="#D9976F" opacity=".55" />
        <path d="M68.5 96L80 116l11.5-20 6 3L80 126 62.5 99z" fill="#DDF8F0" />
        <path d="M45 126c-3 10-4 22-4 34M115 126c3 10 4 22 4 34" stroke="#007765" strokeWidth="1.8" fill="none" strokeLinecap="round" opacity=".6" />

        {/* Head */}
        <ellipse cx="57.5" cy="56" rx="4" ry="5.5" fill="#EDB391" />
        <ellipse cx="102.5" cy="56" rx="4" ry="5.5" fill="#EDB391" />
        <path d="M58 48c0-13 9-20 22-20s22 7 22 20v8c0 15-11 27-22 27S58 71 58 56z" fill="#F8C9A8" />
        {/* Side-swept fringe */}
        <path d="M56 54c-2-19 8-31 25-31 16 0 25 12 23 31-2-8-6-13-12-16-9 4-21 5-29 3-4 3-6 7-7 13z" fill="url(#prsHair)" />
        {/* Face */}
        <path d="M67 50.500c2-1.6 5-1.6 7 0M86 50.500c2-1.6 5-1.6 7 0" stroke="#4A2F28" strokeWidth="1.7" fill="none" strokeLinecap="round" />
        <ellipse cx="70.5" cy="56.5" rx="2.3" ry="2.9" fill="#33201D" />
        <ellipse cx="89.5" cy="56.5" rx="2.3" ry="2.9" fill="#33201D" />
        <circle cx="71.3" cy="55.5" r=".8" fill="#fff" />
        <circle cx="90.3" cy="55.5" r=".8" fill="#fff" />
        <path d="M80 59.500c-1 2.6-1.2 3.6.8 4" stroke="#D9976F" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <path d="M72.5 68.500c4.5 2 10.5 2 15 0-1 5-4 7.2-7.5 7.200s-6.5-2.2-7.5-7.200z" fill="#fff" stroke="#C85F5B" strokeWidth="1.3" strokeLinejoin="round" />
        <circle cx="65" cy="65" r="3.6" fill="#F59E8B" opacity=".4" />
        <circle cx="95" cy="65" r="3.6" fill="#F59E8B" opacity=".4" />

        {/* ID card on its lanyard */}
        <path d="M65 101l-8 25" stroke="#101B4C" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <rect x="47" y="125" width="18" height="22" rx="2.5" fill="#fff" stroke="#C3D8DF" strokeWidth=".8" />
        <rect x="47" y="125" width="18" height="5" rx="2" fill="#2455D6" />
        <circle cx="56" cy="135.5" r="3" fill="#F2BE9C" />
        <path d="M51.5 142.500h9" stroke="#9FB4C4" strokeWidth="1.6" strokeLinecap="round" />

        {/* Clipboard and the hand holding it */}
        <g transform="rotate(8 103 130)">
          <rect x="83" y="107" width="38" height="48" rx="4" fill="#B9774A" />
          <rect x="87" y="112" width="30" height="40" rx="2" fill="#fff" />
          <rect x="94" y="103.5" width="16" height="8" rx="2.5" fill="#8FA6B8" />
          <path d={CROSS} transform="translate(94 121) scale(.34)" fill="#009F87" />
          <path d="M101 121h11M91 129h21M91 135h21M91 141h13" stroke="#C5D5DF" strokeWidth="2" strokeLinecap="round" />
        </g>
        <path d="M137 160c1-12-2-21-9-25-5-2-13 0-17 3-3 2-1 5 2 5l5 0c-4 1-7 3-7 5s3 3 6 2c4 4 6 7 8 12z" fill="#F8C9A8" />
        <path d="M122 164l7-19 12 2 3 17z" fill="#00836F" />
      </g>
    </svg>
  )
}

export function HospitalIllustration() {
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
      className="prs-city"
      viewBox="0 0 430 180"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M0 118c60-34 120-30 190-14s150 12 240-18v94H0z" fill="#D9F6EE" />
      <g fill="#fff" opacity=".9">
        <path d="M70 40a9 9 0 0 1 17-4 8 8 0 0 1 12 8H64a5 5 0 0 1 6-4z" />
        <path d="M318 30a9 9 0 0 1 17-4 8 8 0 0 1 12 8h-35a5 5 0 0 1 6-4z" />
      </g>
      {/* City */}
      <g fill="#C8EFE5">
        <rect x="14" y="84" width="38" height="76" rx="3" />
        <rect x="58" y="62" width="34" height="96" rx="3" />
        <rect x="338" y="58" width="34" height="98" rx="3" />
        <rect x="378" y="82" width="40" height="76" rx="3" />
      </g>
      {windows(22, 94, 2, 4)}
      {windows(65, 72, 2, 5)}
      {windows(345, 68, 2, 5)}
      {windows(388, 92, 2, 4)}

      {/* Hospital */}
      <rect x="108" y="86" width="214" height="76" rx="4" fill="#B7E9DD" />
      <rect x="104" y="82" width="222" height="7" rx="3.5" fill="#97DCCC" />
      <rect x="168" y="44" width="94" height="118" rx="5" fill="#F6FDFB" stroke="#A5E0D2" strokeWidth="1.5" />
      <rect x="162" y="40" width="106" height="8" rx="4" fill="#8AD6C5" />
      <circle cx="215" cy="72" r="17" fill="#DDF8F0" />
      <path d={CROSS} transform="translate(215 72) scale(.85)" fill="#2DB39C" />
      {windows(119, 98, 3, 3, '#F0FCF9')}
      {windows(279, 98, 3, 3, '#F0FCF9')}
      {windows(179, 99, 6, 1, '#A9E3D6')}
      <path d="M201 162v-32a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v32z" fill="#8AD6C5" />
      <path d="M215 128v32" stroke="#F4FDFB" strokeWidth="1.5" />
      <rect x="194" y="119" width="42" height="6" rx="3" fill="#2DB39C" opacity=".7" />

      {tree(100, 161, 1.1)}
      {tree(140, 164, 0.85)}
      {tree(292, 164, 0.9)}
      {tree(330, 161, 1.15)}
      {tree(34, 158, 0.9)}
      {tree(398, 156, 0.95)}

      {/* Waves */}
      <path d="M0 152c70-14 130 8 215 6s140-22 215-8v30H0z" fill="#C3EDE2" />
      <path d="M0 166c80-12 150 6 230 3s140-13 200-5v16H0z" fill="#ADE4D6" />
    </svg>
  )
}
