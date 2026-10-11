export interface Viewport {
  /** Size in CSS pixels; the context is already scaled for devicePixelRatio. */
  width: number;
  height: number;
}

export interface Surface {
  ctx: CanvasRenderingContext2D;
  viewport: Viewport;
}

/** Sizes the canvas backing store to its CSS size and keeps it in sync on resize. */
export function createSurface(canvas: HTMLCanvasElement): Surface {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not supported');

  const viewport: Viewport = { width: 0, height: 0 };
  const resize = (): void => {
    const dpr = window.devicePixelRatio || 1;
    viewport.width = canvas.clientWidth;
    viewport.height = canvas.clientHeight;
    canvas.width = Math.round(viewport.width * dpr);
    canvas.height = Math.round(viewport.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  new ResizeObserver(resize).observe(canvas);
  resize();
  return { ctx, viewport };
}
