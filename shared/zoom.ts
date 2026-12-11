export type ZoomMode = "fit-width" | "fit-page" | "fit-height" | "manual";
export interface ZoomState {
  mode: ZoomMode;
  // Only manual uses this value. It is relative to the viewport width, from 0.25 to 3.
  scale: number;
}

export type ZoomSteps = readonly number[];

export const PAGE_ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3] as const;
export const DOCX_ZOOM_STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 2] as const;
export const SHEET_ZOOM_STEPS = [0.75, 1, 1.25, 1.5, 2] as const;

export function clampManualScale(value: number, steps: ZoomSteps): number {
  if (!Number.isFinite(value)) return steps.find((step) => step >= 1) ?? 1;
  const min = steps[0]!;
  const max = steps[steps.length - 1]!;
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100));
}

export function manualZoom(value: number, steps: ZoomSteps): ZoomState {
  return { mode: "manual", scale: clampManualScale(value, steps) };
}

export function stepZoom(state: ZoomState, direction: 1 | -1, steps: ZoomSteps): ZoomState {
  if (state.mode !== "manual") {
    const start = steps.findIndex((step) => step >= 1);
    return manualZoom(steps[Math.min(steps.length - 1, (start < 0 ? steps.length - 1 : start) + direction)]!, steps);
  }
  const next = direction > 0
    ? steps.find((step) => step > state.scale + 1e-9) ?? steps[steps.length - 1]!
    : [...steps].reverse().find((step) => step < state.scale - 1e-9) ?? steps[0]!;
  return manualZoom(next, steps);
}

export function zoomText(state: ZoomState): string {
  return `${Math.round(state.scale * 100)}%`;
}
