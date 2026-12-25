import type { CSSProperties } from 'react';

/**
 * Text whose size follows its length: `--len` lets the style sheet pick the largest font at which
 * this many characters still fit the box (see `[data-fit]` in HudV4.module.css). Nothing is ever
 * cut or squeezed out of its tile, whatever the language or the numbers.
 */
export function Fit({
  text,
  className,
  testId,
}: {
  text: string;
  className?: string | undefined;
  testId?: string;
}) {
  return (
    <span
      className={className}
      data-fit
      data-testid={testId}
      style={{ '--len': Math.max(1, text.length) } as CSSProperties}
    >
      {text}
    </span>
  );
}
