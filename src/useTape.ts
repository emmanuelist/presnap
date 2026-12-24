import { useCallback, useEffect, useRef, useState } from "react";

/** A playhead in round seconds that advances in real time × speed and stops at `stopAt`. */
export function useTape(onStop: (t: number) => void, initial = 0) {
  const [t, setT] = useState(initial);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const stopAt = useRef(Infinity);
  const tRef = useRef(initial);
  const speedRef = useRef(speed);
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;
  speedRef.current = speed;

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let next = tRef.current + dt * speedRef.current;
      if (next >= stopAt.current) {
        next = stopAt.current;
        tRef.current = next;
        setT(next);
        setPlaying(false);
        onStopRef.current(next);
        return;
      }
      tRef.current = next;
      setT(next);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const seek = useCallback((v: number) => {
    tRef.current = v;
    setT(v);
  }, []);

  const play = useCallback((until: number, from?: number) => {
    stopAt.current = until;
    if (from != null) seek(from);
    if (tRef.current >= until) return;
    setPlaying(true);
  }, [seek]);

  const pause = useCallback(() => setPlaying(false), []);

  return { t, playing, speed, setSpeed, play, pause, seek, stopAt };
}
