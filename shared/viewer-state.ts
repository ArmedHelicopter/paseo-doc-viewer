import { z } from "zod";
import { PIN_LABEL_MAX_CHARS, PINS_MAX_PER_FILE } from "./limits";
import { clampManualScale, PAGE_ZOOM_STEPS, type ZoomState } from "./zoom";

const index = z.number().int().min(0).max(10_000_000);
const zoomMode = z.enum(["fit-width", "fit-page", "fit-height", "manual"]);
const zoomState = z.object({
  mode: zoomMode,
  scale: z.number().transform((value) => clampManualScale(value, PAGE_ZOOM_STEPS)),
});
// Zoom is kept per layout class: 1.5x on a wide window would crop the page on a phone.
const zooms = z.object({ compact: zoomState.optional(), wide: zoomState.optional() });
const legacyZoom = z.number().min(0.25).max(3);
const legacyZooms = z.object({ compact: legacyZoom.optional(), wide: legacyZoom.optional() });

// Both versions parse into the same shape. Legacy 1 meant Fit to width; every other value was manual.
const pagePosition = z.object({ type: z.literal("page"), index, zoomMode, zoom: zoomState, text: z.boolean(), zooms: zooms.optional() });
const legacyPage = z.object({
  type: z.literal("page"), index, zoom: legacyZoom, text: z.boolean(),
  zooms: legacyZooms.optional(),
}).transform(({ zoom, zooms: saved, ...position }) => {
  const state = (value: number): ZoomState => value === 1 ? { mode: "fit-width", scale: 1 } : { mode: "manual", scale: value };
  return { ...position, zoomMode: state(zoom).mode, zoom: state(zoom), zooms: saved ? {
    compact: saved.compact === undefined ? undefined : state(saved.compact),
    wide: saved.wide === undefined ? undefined : state(saved.wide),
  } : undefined };
});

export const viewerPosition = z.union([
  pagePosition,
  legacyPage,
  z.object({ type: z.literal("grid"), sheet: index, rowOffset: index, columnOffset: index,
    zoomMode: z.literal("manual").default("manual"), zoom: zoomState.default({ mode: "manual", scale: 1 }) }),
]);
export type ViewerPosition = z.infer<typeof viewerPosition>;
type PagePosition = Extract<ViewerPosition, { type: "page" }>;
export type LayoutClass = keyof z.infer<typeof zooms>;

export const layoutClass = (compact: boolean): LayoutClass => (compact ? "compact" : "wide");

// Positions saved before layouts were tracked came almost always from wide windows.
const savedZooms = (position: PagePosition) => position.zooms ?? { wide: position.zoom };

export function zoomFor(position: PagePosition, layout: LayoutClass): ZoomState {
  return savedZooms(position)[layout] ?? (layout === "compact" ? { mode: "fit-width", scale: 1 } : position.zoom);
}

// A write carries the writer's layout zoom only; the other layout's zoom is kept from the saved position.
export function mergeZooms(saved: ViewerPosition | undefined, next: ViewerPosition): ViewerPosition {
  if (next.type !== "page" || !next.zooms || saved?.type !== "page") return next;
  return { ...next, zooms: { ...savedZooms(saved), ...next.zooms } };
}

export const documentRevision = z.string().min(1).max(64);
export const pinLabel = z.string().max(PIN_LABEL_MAX_CHARS);
export const pagePin = z.object({ index, label: pinLabel.optional(), revision: documentRevision });
export type PagePin = z.infer<typeof pagePin>;
export const pagePins = z.array(pagePin).max(PINS_MAX_PER_FILE);
export const reviewMark = z.object({ revision: documentRevision, at: z.number() });
export type ReviewMark = z.infer<typeof reviewMark>;
