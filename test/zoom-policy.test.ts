import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ PixelRatio: { get: () => 1 } }));
import { zoomPolicy } from "../client/use-zoom-policy";
import { clampManualScale, stepZoom, type ZoomState } from "../shared/zoom";
import { PAGE_ZOOM_STEPS, SHEET_ZOOM_STEPS } from "../shared/zoom";

const natural = { width: 600, height: 800 };
const viewport = { width: 300, height: 500 };
const fitWidth: ZoomState = { mode: "fit-width", scale: 1 };
const fitPage: ZoomState = { mode: "fit-page", scale: 1 };
const fitHeight: ZoomState = { mode: "fit-height", scale: 1 };
const manual: ZoomState = { mode: "manual", scale: 2 };

describe("zoom policy", () => {
  it("fits width and page independently of viewport height", () => {
    expect(zoomPolicy({ viewport, natural, zoom: fitWidth, pixelRatio: 2 })).toMatchObject({ scale: 0.5, requestWidth: 768 });
    expect(zoomPolicy({ viewport, natural, zoom: fitPage, pixelRatio: 2 })).toMatchObject({ scale: 0.5, requestWidth: 768, requestHeight: 800 });
  });

  it("fits height while allowing horizontal scrolling", () => {
    expect(zoomPolicy({ viewport: { width: 300, height: 900 }, natural, zoom: fitHeight, pixelRatio: 1 }))
      .toMatchObject({ scale: 900 / 800, requestWidth: 768, requestHeight: 900 });
  });

  it("manual scale is relative to viewport width and clamps render edges", () => {
    expect(zoomPolicy({ viewport, natural, zoom: manual, pixelRatio: 1 })).toMatchObject({ scale: 2, requestWidth: 1280, requestHeight: 1600 });
    expect(zoomPolicy({ viewport, natural, zoom: { mode: "manual", scale: 3 }, pixelRatio: 3 })).toMatchObject({ requestWidth: 3072, requestHeight: 3072 });
  });

  it("does not upscale small images in fit modes", () => {
    expect(zoomPolicy({ viewport, natural: { width: 100, height: 50 }, zoom: fitWidth, allowUpscale: false }).scale).toBe(1);
    expect(zoomPolicy({ viewport, natural: { width: 100, height: 50 }, zoom: manual, allowUpscale: false }).scale).toBe(2);
  });

  it("steps to the adjacent manual value at exact and continuous scales", () => {
    const at = (scale: number) => ({ mode: "manual" as const, scale });
    expect(stepZoom(at(3), -1, PAGE_ZOOM_STEPS).scale).toBe(2);
    expect(stepZoom(at(1.2), -1, PAGE_ZOOM_STEPS).scale).toBe(1);
    expect(stepZoom(at(0.25), -1, PAGE_ZOOM_STEPS).scale).toBe(0.25);
    expect(stepZoom(at(1.2), 1, PAGE_ZOOM_STEPS).scale).toBe(1.5);
    expect(stepZoom(at(3), 1, PAGE_ZOOM_STEPS).scale).toBe(3);
  });

  it("steps manual zoom and switches from fit at 100 percent", () => {
    expect(stepZoom(fitWidth, 1, PAGE_ZOOM_STEPS)).toEqual({ mode: "manual", scale: 1.5 });
    expect(stepZoom({ mode: "manual", scale: 1 }, -1, PAGE_ZOOM_STEPS)).toEqual({ mode: "manual", scale: 0.75 });
    expect(clampManualScale(0.01, SHEET_ZOOM_STEPS)).toBe(0.75);
    expect(clampManualScale(9, SHEET_ZOOM_STEPS)).toBe(2);
    expect(clampManualScale(1.234, PAGE_ZOOM_STEPS)).toBe(1.23);
  });
});
