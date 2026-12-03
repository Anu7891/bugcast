/** Hand-drawn-ish leaf shapes so the demo shop has products without stock photos. */
export function PlantArt({ leaf, tone }: { leaf: string; tone: string }) {
  const pot = (
    <path d="M38 78h24l-3 18H41z" fill="#b5764e" stroke="#8a5536" strokeWidth="1" />
  );
  const stem = <path d="M50 78V52" stroke={tone} strokeWidth="2" />;

  const leaves: Record<string, React.ReactNode> = {
    split: (
      <>
        {stem}
        <path d="M50 54c-22-2-30-20-22-34 8 4 18 6 22 18 4-12 14-14 22-18 8 14 0 32-22 34z" fill={tone} />
        <path d="M50 54V24M42 34l8 8M58 34l-8 8M38 44l12 4M62 44l-12 4" stroke="#f7f4ee" strokeWidth="1.6" strokeLinecap="round" />
      </>
    ),
    heart: (
      <>
        <path d="M50 78c0-10-6-18-14-22M50 78c0-14 8-22 16-26" stroke={tone} strokeWidth="2" fill="none" />
        <path d="M36 56c-10-2-12-14-4-16 4-1 6 2 6 2s1-4 5-3c7 2 4 14-7 17z" fill={tone} />
        <path d="M66 52c10-4 10-16 2-17-4 0-5 3-5 3s-2-4-6-2c-6 3-1 14 9 16z" fill={tone} opacity=".85" />
        <path d="M50 64c-4-8-2-20 4-22 4-1 5 3 5 3s3-3 6 0c4 6-5 16-15 19z" fill={tone} opacity=".7" />
      </>
    ),
    pearls: (
      <>
        <path d="M44 78c-6 4-10 12-10 18M56 78c6 4 12 10 12 18M50 78v16" stroke={tone} strokeWidth="1.2" fill="none" />
        {[
          [34, 84], [32, 90], [36, 95], [62, 84], [66, 89], [68, 95], [50, 86], [50, 92], [44, 72], [52, 70], [58, 73], [48, 66],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3" fill={tone} />
        ))}
      </>
    ),
    blade: (
      <>
        <path d="M44 78c-6-20-4-40 2-56 4 18 4 38 2 56z" fill={tone} />
        <path d="M50 78c0-24 2-44 6-60 4 20 2 42-2 60z" fill={tone} opacity=".85" />
        <path d="M56 78c4-16 10-30 16-38-2 16-6 30-12 38z" fill={tone} opacity=".7" />
        <path d="M46 70c0-10 0-24 1-36" stroke="#d6cf8a" strokeWidth="1" opacity=".6" />
      </>
    ),
    round: (
      <>
        {stem}
        <ellipse cx="50" cy="38" rx="20" ry="18" fill={tone} />
        <path d="M50 22v32M36 30l14 8M64 30l-14 8M34 42l16 2M66 42l-16 2" stroke="#c9d6b8" strokeWidth="1.4" />
      </>
    ),
    fern: (
      <>
        {[-30, -12, 8, 26].map((angle, i) => (
          <g key={i} transform={`rotate(${angle} 50 78)`}>
            <path d="M50 78V24" stroke={tone} strokeWidth="1.5" />
            {Array.from({ length: 9 }, (_, j) => {
              const y = 30 + j * 5.5;
              const w = 4 + j * 0.9;
              return <path key={j} d={`M50 ${y}l-${w} -3M50 ${y}l${w} -3`} stroke={tone} strokeWidth="2" strokeLinecap="round" />;
            })}
          </g>
        ))}
      </>
    ),
  };

  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden>
      {leaves[leaf] ?? stem}
      {pot}
    </svg>
  );
}
