import type { Point } from '../render/layout';

export interface PointerHandlers {
  onTap(point: Point): void;
  /** Mouse position over the canvas, or null once it leaves. Never fired for touch. */
  onHover(point: Point | null): void;
}

/** Mouse and touch through Pointer Events, in canvas CSS pixels. */
export function attachPointer(canvas: HTMLCanvasElement, handlers: PointerHandlers): void {
  const toPoint = (event: PointerEvent): Point => {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handlers.onTap(toPoint(event));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') handlers.onHover(toPoint(event));
  });
  canvas.addEventListener('pointerleave', () => handlers.onHover(null));
}
