/** A folded paper plane drawn around (0, 0), nose to the right: the same one that lands on the footer's letters. */
export function Plane({ tone = "paper", size = 40 }: { tone?: "paper" | "brass" | "stopped"; size?: number }) {
  const [paper, fold] =
    tone === "brass" ? ["#F2B847", "#C98A1E"] : tone === "stopped" ? ["hsl(8 82% 88%)", "hsl(8 60% 74%)"] : ["#FFFDF8", "#E6DAC4"];
  return (
    <g transform={`scale(${size / 40})`} stroke="#1B1714" strokeWidth="2.6" strokeLinejoin="round">
      <path d="M24 0 L-18 17 L-8 2 Z" fill={fold} />
      <path d="M24 0 L-20 -15 L-11 1 L-8 2 Z" fill={paper} />
      <path d="M24 0 L-11 1" strokeWidth="1.5" />
    </g>
  );
}
