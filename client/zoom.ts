export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;
export const BUTTON_STEP = 0.25;

export function clampZoom(value: number) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 100) / 100));
}
