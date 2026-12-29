import { useTheme } from '@mui/material/styles';
import { useEffect, useRef } from 'react';
import { Snowfall } from '../snow/Snowfall';

/**
 * What the snow cannot fall through, found on the page as it is now: the pictures in
 * page text and the ground (the footer's band) hide the flakes behind them, and the
 * silhouette of Uppsala (`data-snow="sticky"`) also catches every flake that reaches it.
 */
function surfaces() {
  const found: Parameters<Snowfall['setSurfaces']>[0] = [];
  document.querySelectorAll<HTMLElement>('.markdown img').forEach((element) => {
    found.push({ element, ground: false, landing: 0, layer: null });
  });
  document.querySelectorAll<HTMLElement>('[data-snow="sticky"]').forEach((element) => {
    // The canvas over the silhouette, where the snow lying on it is drawn (react/Footer.tsx).
    const layer = element.parentElement?.querySelector<HTMLCanvasElement>(
      'canvas[data-snow="layer"]',
    );
    found.push({ element, ground: false, landing: 1, layer: layer ?? null });
  });
  document.querySelectorAll<HTMLElement>('[data-snow="ground"]').forEach((element) => {
    found.push({ element, ground: true, landing: 0, layer: null });
  });
  return found;
}

/**
 * Snow falling over the home page, turned on with the setting "Visa snöfall" under
 * Admin. It lies over the page below the header, and lets clicks through. It
 * does not show through pictures or the footer, and lands on them (see
 * `snow/Snowfall.ts`). For visitors who have asked their device for less motion
 * the snow stands still.
 */
export function Snow() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();

  useEffect(() => {
    const element = canvas.current;
    if (!element || !sky.current) return;
    const snow = new Snowfall(element, sky.current, theme.palette.text.primary);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Snow that stands still is drawn again when the page moves under it; a frame of
    // no time moves no flakes.
    const redraw = () => {
      if (still) snow.frame(0);
    };
    const fit = () => {
      snow.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
      redraw();
    };
    // Pages change without the snow knowing, so it looks for the surfaces now and then.
    const find = () => {
      snow.setSurfaces(surfaces());
      redraw();
    };
    find();
    fit();
    const finding = window.setInterval(find, 500);
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', redraw, { passive: true });

    let request = 0;
    let last = performance.now();
    const tick = (now: number) => {
      snow.frame((now - last) / 1000);
      last = now;
      request = requestAnimationFrame(tick);
    };
    if (!still) request = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', redraw);
      window.clearInterval(finding);
      cancelAnimationFrame(request);
      snow.clearLayers();
    };
  }, [theme]);

  const layer = {
    position: 'fixed',
    inset: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  } as const;
  return (
    <>
      {/* The sky with the comets, behind the page's content (which App lifts above it). */}
      <canvas ref={sky} aria-hidden style={{ ...layer, zIndex: 0 }} />
      {/* The snow: below the header (appBar), so no snow falls over it, and below menus
          and dialogs. The footer lies between the two, in front of the falling snow. */}
      <canvas ref={canvas} aria-hidden style={{ ...layer, zIndex: theme.zIndex.appBar - 2 }} />
    </>
  );
}
