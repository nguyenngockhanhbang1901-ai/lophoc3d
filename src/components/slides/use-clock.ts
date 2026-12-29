// A countdown: seconds left, a chime at the end, pause and more time.
import { useEffect, useRef, useState } from "react";

export function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.3, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.3);
    });
    window.setTimeout(() => void ctx.close(), 1500);
  } catch {
    // no sound on this machine: the clock still turns red
  }
}

export function useClock() {
  const [on, setOn] = useState(false);
  /** running: when it ends; null: paused */
  const [end, setEnd] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const rang = useRef(false);
  useEffect(() => {
    if (end === null) return;
    const tick = () => {
      const s = (end - Date.now()) / 1000;
      setLeft(Math.max(0, s));
      if (s <= 0 && !rang.current) {
        rang.current = true;
        chime();
      }
    };
    tick();
    const t = window.setInterval(tick, 200);
    return () => window.clearInterval(t);
  }, [end]);
  const start = (seconds: number) => {
    rang.current = false;
    setOn(true);
    setLeft(seconds);
    setEnd(Date.now() + seconds * 1000);
  };
  const over = on && left <= 0;
  return {
    on,
    left,
    over,
    paused: on && end === null,
    start,
    stop: () => {
      setOn(false);
      setEnd(null);
    },
    pause: () => setEnd(end === null ? Date.now() + left * 1000 : null),
    more: (seconds: number) => {
      if (over) start(seconds);
      else if (end === null) setLeft(left + seconds);
      else setEnd(end + seconds * 1000);
    },
  };
}
