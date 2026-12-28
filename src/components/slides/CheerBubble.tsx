// A funny face with a short comment beside a player (see lib/slides/cheers.ts for when).
import type { CSSProperties } from "react";
import type { Cheer } from "@/lib/slides/cheers";

export function CheerBubble({
  cheer,
  className = "",
  style,
}: {
  cheer: Cheer | null | undefined;
  className?: string;
  style?: CSSProperties | Record<string, string>;
}) {
  if (!cheer) return null;
  return (
    <span
      key={cheer.text}
      className={`game-pop inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-white px-2 py-0.5 text-sm font-bold text-slate-800 shadow ${className}`}
      style={style as CSSProperties}
      data-testid="cheer"
    >
      <span className="text-lg leading-none" aria-hidden>
        {cheer.icon}
      </span>
      {cheer.text}
    </span>
  );
}
