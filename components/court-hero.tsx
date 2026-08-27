/**
 * Self-contained hero illustration: a stylised court with a pose-estimation
 * skeleton over a player silhouette. Pure SVG so there is no external asset to
 * load and it scales cleanly on any screen.
 */
export function CourtHero({ className = "" }: { className?: string }) {
  const joints: [number, number][] = [
    [206, 62], // head
    [206, 92], // neck
    [176, 116], // l shoulder
    [236, 112], // r shoulder
    [146, 146], // l elbow
    [272, 84], // r elbow
    [120, 176], // l hand
    [300, 52], // r hand (racquet)
    [200, 168], // hips
    [178, 224], // l knee
    [232, 220], // r knee
    [164, 282], // l foot
    [256, 278], // r foot
  ];
  const bones: [number, number][] = [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 4],
    [3, 5],
    [4, 6],
    [5, 7],
    [1, 8],
    [8, 9],
    [8, 10],
    [9, 11],
    [10, 12],
    [2, 8],
    [3, 8],
  ];

  return (
    <svg
      viewBox="0 0 420 320"
      className={className}
      role="img"
      aria-label="Illustration of a tennis player with an AI pose-estimation skeleton overlaid"
    >
      <defs>
        <linearGradient id="court" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#123024" />
          <stop offset="100%" stopColor="#0a1a12" />
        </linearGradient>
        <linearGradient id="glow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C3FF00" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#00E5FF" stopOpacity="0.05" />
        </linearGradient>
        <radialGradient id="spot" cx="50%" cy="20%" r="70%">
          <stop offset="0%" stopColor="#C3FF00" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#C3FF00" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="420" height="320" rx="16" fill="url(#court)" />
      <rect width="420" height="320" rx="16" fill="url(#spot)" />

      {/* court perspective lines */}
      <g stroke="#2a4a37" strokeWidth="1.5" fill="none">
        <path d="M40 300 L150 150 L270 150 L380 300 Z" />
        <path d="M150 150 L270 150" />
        <path d="M96 224 L324 224" />
        <path d="M210 150 L210 224" />
        <path d="M120 262 L300 262" />
      </g>
      <path d="M40 300 L150 150 L270 150 L380 300 Z" fill="url(#glow)" />

      {/* net */}
      <g stroke="#3a6349" strokeWidth="1" opacity="0.55">
        {Array.from({ length: 14 }, (_, i) => (
          <line key={i} x1={40 + i * 26} y1={300} x2={40 + i * 26} y2={276} />
        ))}
      </g>

      {/* player silhouette */}
      <path
        d="M206 54c8 0 13 6 13 14s-5 15-13 15-13-7-13-15 5-14 13-14zm-32 46c8-8 20-12 32-12s25 5 33 13l30-26 8 9-32 32-4 44 8 62-14 3-14-52-12 52-15-2 9-64-4-38-24 22-8-9z"
        fill="#0f2419"
        stroke="#1d3e2b"
        strokeWidth="1.5"
      />

      {/* pose skeleton */}
      <g>
        {bones.map(([a, b], i) => (
          <line
            key={i}
            x1={joints[a][0]}
            y1={joints[a][1]}
            x2={joints[b][0]}
            y2={joints[b][1]}
            stroke="#00E5FF"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.85"
          />
        ))}
        {joints.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3.6" fill="#C3FF00" />
        ))}
      </g>

      {/* ball + trajectory */}
      <path
        d="M300 52 C 340 40, 372 66, 388 104"
        stroke="#C3FF00"
        strokeWidth="1.5"
        strokeDasharray="4 5"
        fill="none"
        opacity="0.7"
      />
      <circle cx="388" cy="104" r="6" fill="#C3FF00" />

      {/* measurement chip */}
      <g>
        <rect x="248" y="126" width="118" height="26" rx="6" fill="#080f0b" opacity="0.88" />
        <circle cx="262" cy="139" r="3.5" fill="#00E575" />
        <text x="272" y="143" fill="#ffffff" fontSize="11" fontFamily="system-ui, sans-serif">
          Wrist angle 104°
        </text>
      </g>
    </svg>
  );
}
