/**
 * The designed part of the letter in "try a send": what each business put in
 * its email. It takes whatever height the letter has, so the letter reads as a
 * whole email however long the log beside it grows. An email looks the same in
 * both themes, so its colours are its own.
 */
const INK = "hsl(30 12% 12%)";

const CLASSES = [
  ["Mon", "6:30pm", "Spin"],
  ["Wed", "7:00pm", "Boxing"],
  ["Fri", "6:00pm", "Yoga"],
] as const;

function Villas() {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 480 300" preserveAspectRatio="xMaxYMax slice" className="absolute inset-0 h-full w-full">
        <circle cx="246" cy="226" r="34" fill="hsl(38 92% 62%)" />
        <path d="M0 232 C70 196 140 206 214 228 C300 190 400 198 480 224 V300 H0 Z" fill="hsl(14 62% 66%)" />
        <path d="M0 262 C120 236 220 262 300 252 C370 244 430 248 480 258 V300 H0 Z" fill="hsl(14 46% 44%)" />
        <g transform="translate(214 44) scale(0.86)" stroke={INK} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M84 268 V222 L118 196 L152 222 V268 Z" fill="hsl(40 60% 95%)" />
          <path d="M152 268 V236 H206 V268 Z" fill="hsl(40 60% 95%)" />
          <path d="M76 226 L118 192 L160 226" fill="none" strokeLinecap="round" />
          <path d="M108 268 V244 H128 V268" fill="hsl(40 92% 56%)" />
          <path d="M168 246 H190 V256 H168 Z" fill="hsl(40 92% 56%)" />
          <path d="M232 268 V226 M232 226 C222 214 212 214 206 220 M232 226 C242 212 254 214 258 222 M232 226 C228 210 234 202 242 200" fill="none" strokeLinecap="round" />
        </g>
      </svg>
      <p className="absolute left-4 top-4 flex items-center gap-2 text-sm font-semibold">
        <span className="rounded-full bg-white px-3 py-1.5">14 March</span>
        <span aria-hidden="true" className="w-6 border-t-2 border-dashed border-[hsl(30_12%_12%/0.45)]" />
        <span className="rounded-full bg-white px-3 py-1.5">17 March</span>
      </p>
    </>
  );
}

export function MailPicture({ kind, className }: { kind: "booking" | "newsletter" | "reset"; className?: string }) {
  const ground = {
    booking: "linear-gradient(180deg, hsl(42 88% 84%), hsl(20 82% 80%))",
    newsletter: "hsl(262 72% 89%)",
    reset: "linear-gradient(160deg, hsl(190 62% 88%), hsl(212 70% 88%))",
  }[kind];
  return (
    <div className={`relative overflow-hidden rounded-xl ${className ?? ""}`} style={{ background: ground, color: INK }}>
      {kind === "booking" ? (
        <Villas />
      ) : kind === "newsletter" ? (
        <ul className="absolute inset-0 flex flex-col justify-evenly px-5 py-2">
          {CLASSES.map(([day, at, name]) => (
            <li key={day} className="flex items-baseline gap-4 text-sm">
              <span className="w-9 font-semibold">{day}</span>
              <span className="display-num text-2xl leading-none">{name}</span>
              <span className="ml-auto font-mono text-xs">{at}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className="absolute inset-0 grid place-items-center">
          <span className="rounded-full bg-[hsl(30_12%_12%)] px-5 py-2.5 text-sm font-semibold text-white">Choose a new password</span>
        </span>
      )}
    </div>
  );
}
