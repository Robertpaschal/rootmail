import type { CSSProperties } from "react";

/**
 * Light that moves by itself: soft blobs of colour drifting behind a section
 * on slow, unequal clocks (`.aurora` in tokens.css). Each colour is an HSL
 * triple or a token, e.g. `"var(--brass)"` or `"150 50% 50%"`. Decoration, so
 * it is hidden from assistive tech. The parent needs `position: relative`
 * and `isolation: isolate`.
 */
export function Aurora({
  colors,
  alpha = 0.5,
  size = "60%",
  className = "",
}: {
  colors: [string, string, string];
  alpha?: number;
  size?: string;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={`aurora ${className}`}>
      {colors.map((c, i) => (
        <i key={i} style={{ "--c": c, "--a": alpha, "--w": size } as CSSProperties} />
      ))}
    </div>
  );
}
