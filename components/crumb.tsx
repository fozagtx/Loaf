export type Mood = "wait" | "think" | "happy";

const INK = "#111110";
const LIMB = { fill: "none", stroke: INK, strokeWidth: 14, strokeLinecap: "round" } as const;

/** The guide: a slice of bread. */
export function Crumb({ mood, className }: { mood: Mood; className?: string }) {
  return (
    <svg viewBox="0 0 200 220" className={`crumb crumb-${mood} ${className ?? ""}`} aria-hidden="true">
      <g className="crumb-arms">
        {mood === "happy" && <path d="M38 112C20 100 12 82 16 62M162 112C180 100 188 82 184 62" {...LIMB} />}
        {mood === "wait" && <path d="M36 122C20 134 16 148 20 162M164 122C180 134 184 148 180 162" {...LIMB} />}
        {mood === "think" && <path d="M36 122C20 134 16 148 20 162" {...LIMB} />}
      </g>
      <path d="M80 168V204M120 168V204" {...LIMB} />
      <ellipse cx="74" cy="207" rx="20" ry="10" fill="#F4F3EF" stroke={INK} strokeWidth="4" />
      <ellipse cx="126" cy="207" rx="20" ry="10" fill="#F4F3EF" stroke={INK} strokeWidth="4" />
      <path d="M43.8 163.4L43.8 100.3C30.4 90.4 26.0 75.4 26.0 58.8C26.0 30.6 46.7 14.0 70.4 14.0L129.6 14.0C153.3 14.0 174.0 30.6 174.0 58.8C174.0 75.4 169.6 90.4 156.2 100.3L156.2 163.4C156.2 173.4 150.3 180.0 141.4 180.0L58.6 180.0C49.7 180.0 43.8 173.4 43.8 163.4Z" fill={INK} />
      <path d="M52.9 153.8L52.9 99.8C41.7 91.3 38.0 78.5 38.0 64.3C38.0 40.2 55.4 26.0 75.2 26.0L124.8 26.0C144.6 26.0 162.0 40.2 162.0 64.3C162.0 78.5 158.3 91.3 147.1 99.8L147.1 153.8C147.1 162.3 142.2 168.0 134.7 168.0L65.3 168.0C57.8 168.0 52.9 162.3 52.9 153.8Z" fill="#FFC81E" />
      {mood === "happy" ? (
        <>
          <path d="M66 80Q76 66 86 80M114 80Q124 66 134 80" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <path d="M82 100H118C118 122 110 130 100 130C90 130 82 122 82 100Z" fill="#E8685F" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        </>
      ) : (
        <>
          {[76, 124].map((x) => (
            <g key={x}>
              <circle cx={x} cy="78" r="13" fill="#FFFFFF" stroke={INK} strokeWidth="4" />
              <circle cx={mood === "think" ? x + 4 : x} cy={mood === "think" ? 75 : 79} r="5.5" fill={INK} />
            </g>
          ))}
          {mood === "think" ? (
            <>
              <path d="M64 56L84 52M116 50L136 56M88 112Q100 105 112 112" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
              <path className="crumb-hand" d="M164 126C178 142 160 156 130 134" {...LIMB} />
            </>
          ) : (
            <path d="M84 106Q100 120 116 106" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          )}
        </>
      )}
    </svg>
  );
}
