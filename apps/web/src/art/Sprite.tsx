import { useEffect, useRef } from 'react';
import type { Ctx } from './draw';

/** The real layout is 520 logical units wide; on a 360px phone that is this scale. */
export const PHONE_K = 360 / 520;

interface Props {
  /** Logical size of the box and the logical point that becomes its centre-top origin. */
  w: number;
  h: number;
  /** Logical coordinates of the origin inside the box. */
  ox: number;
  oy: number;
  scale: number;
  draw: (c: Ctx, time: number) => void;
  id?: string;
  bg?: string;
  animate?: boolean;
}

/** Draws at css size (w*scale, h*scale) with a backing store matched to the device pixel ratio, so it stays sharp. */
export function Sprite({ w, h, ox, oy, scale, draw, id, bg = '#12766d', animate = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    const cv = ref.current!;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * scale * dpr);
    cv.height = Math.round(h * scale * dpr);
    const c = cv.getContext('2d')!;
    let raf = 0;
    const paint = (t: number) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);
      c.setTransform(scale * dpr, 0, 0, scale * dpr, ox * scale * dpr, oy * scale * dpr);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      drawRef.current(c, t / 1000);
      if (animate) raf = requestAnimationFrame(paint);
    };
    paint(0);
    if (animate) raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [w, h, ox, oy, scale, animate]);
  return <canvas ref={ref} id={id} style={{ width: w * scale, height: h * scale, background: bg, borderRadius: 10, display: 'block' }} />;
}
