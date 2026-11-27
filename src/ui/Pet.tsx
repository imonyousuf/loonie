export type Mood = "happy" | "okay" | "worried" | "sleepy";

/** Tell the pet something good just happened (a bill paid, a split recorded). */
export const cheer = () => window.dispatchEvent(new Event("envelope:cheer"));

/** Loonie's mascot and namesake: a loon chick, after the bird on the Canadian dollar coin. Its face follows its mood. */
export function Pet({ mood = "okay", cheering = false, size = 88 }: { mood?: Mood; cheering?: boolean; size?: number }) {
  const smiling = cheering || mood === "happy";
  const asleep = !cheering && mood === "sleepy";
  return (
    <svg className={`pet pet-${mood}${cheering ? " pet-cheer" : ""}`} viewBox="0 0 120 120" width={size} height={size} aria-hidden>
      <ellipse className="pet-shadow" cx="60" cy="110" rx="27" ry="5" />
      <g className="pet-all">
        <ellipse cx="47" cy="104" rx="8.500" ry="4.500" fill="#f5b92e" />
        <ellipse cx="73" cy="104" rx="8.500" ry="4.500" fill="#f5b92e" />
        <path className="pet-tuft" d="M58 25c-3-7-1-12 3-15M63 25c0-5 2-9 6-10" />
        <g transform="rotate(12 23 74)"><ellipse className="pet-wing pet-wing-l" cx="23" cy="74" rx="9" ry="17" /></g>
        <g transform="rotate(-12 97 74)"><ellipse className="pet-wing pet-wing-r" cx="97" cy="74" rx="9" ry="17" /></g>
        <path className="pet-body" d="M60 21c23 0 40 18 40 42s-17 41-40 41-40-17-40-41 17-42 40-42z" />
        {/* a loon's checkered back, kept to a few flecks */}
        <g fill="#fff" opacity="0.8">
          <rect x="27" y="62" width="4.500" height="4.500" rx="1.400" /><rect x="31" y="72" width="4" height="4" rx="1.300" /><rect x="26" y="81" width="3.600" height="3.600" rx="1.200" />
          <rect x="88.500" y="62" width="4.500" height="4.500" rx="1.400" /><rect x="85" y="72" width="4" height="4" rx="1.300" /><rect x="90.400" y="81" width="3.600" height="3.600" rx="1.200" />
        </g>
        <ellipse className="pet-belly" cx="60" cy="82" rx="24" ry="20" />
        <path className="pet-collar" d="M52 66v5M60 65v6M68 66v5" />
        <circle cx="37" cy="63" r="5.500" fill="#ff8fb4" opacity="0.6" />
        <circle cx="83" cy="63" r="5.500" fill="#ff8fb4" opacity="0.6" />
        {smiling ? (
          <path className="pet-line" d="M37 52q7.500-9 15 0M68 52q7.500-9 15 0" />
        ) : asleep ? (
          <path className="pet-line" d="M37 50q7.500 6.500 15 0M68 50q7.500 6.500 15 0" />
        ) : (
          <g className="pet-eyes">
            <circle cx="44.500" cy="50" r="8.800" fill="#fff" /><circle cx="75.500" cy="50" r="8.800" fill="#fff" />
            <circle cx={mood === "worried" ? 45.500 : 46} cy={mood === "worried" ? 52 : 51} r={mood === "worried" ? 4.300 : 5.200} fill="#0b1020" />
            <circle cx={mood === "worried" ? 74.500 : 74} cy={mood === "worried" ? 52 : 51} r={mood === "worried" ? 4.300 : 5.200} fill="#0b1020" />
            <circle cx="48" cy="48.500" r="1.900" fill="#fff" /><circle cx="76" cy="48.500" r="1.900" fill="#fff" />
          </g>
        )}
        {mood === "worried" && !cheering && <path className="pet-line" style={{ strokeWidth: 3 }} d="M36 38l13-4M84 38l-13-4" />}
        <path d="M53.500 58.500q6.500-4 13 0l-4.700 7.300q-1.800 2.200-3.600 0z" fill="#f5b92e" />
      </g>
      <g className="pet-extra">
        {asleep && <><text className="pet-z" x="92" y="30">z</text><text className="pet-z" x="101" y="19" style={{ fontSize: 11 }}>z</text></>}
        {mood === "worried" && !cheering && <path className="pet-drop" d="M100 30c3 4.500 4.500 6.800 4.500 9a4.500 4.500 0 0 1-9 0c0-2.200 1.500-4.500 4.500-9z" fill="#7cc4ff" />}
        <path className="pet-heart" d="M14 26c-3.500-2.600-6-5-6-8a3.600 3.600 0 0 1 6-2.600A3.600 3.600 0 0 1 20 18c0 3-2.500 5.400-6 8z" fill="#ff5f9e" />
        <path className="pet-heart" d="M106 22c-2.900-2.200-5-4.200-5-6.700a3 3 0 0 1 5-2.200 3 3 0 0 1 5 2.200c0 2.500-2.100 4.500-5 6.700z" fill="#ff5f9e" />
      </g>
    </svg>
  );
}
