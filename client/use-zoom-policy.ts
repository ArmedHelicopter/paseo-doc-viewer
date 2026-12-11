import { useEffect, useState } from "react";
import { PixelRatio, type LayoutChangeEvent } from "react-native";
import { MAX_RENDER_EDGE_PX } from "../shared/limits";
import type { ZoomState } from "../shared/zoom";
import { renderWidthFor } from "./paging";

const RESIZE_SETTLE_MS = 250;

export interface ZoomPolicyInput {
  viewport: { width: number; height: number };
  natural?: { width: number; height: number };
  zoom: ZoomState;
  pixelRatio?: number;
  allowUpscale?: boolean;
  verticalInset?: number;
}

export function zoomPolicy({ viewport, natural, zoom, pixelRatio = 1, allowUpscale = true, verticalInset = 0 }: ZoomPolicyInput): {
  requestWidth: number | null; requestHeight: number | null; scale: number;
} {
  if (!(viewport.width > 0) || !(viewport.height > 0)) return { requestWidth: null, requestHeight: null, scale: zoom.mode === "manual" ? zoom.scale : 0 };
  const heightViewport = Math.max(0, viewport.height - verticalInset);
  let scale = zoom.mode === "manual" ? zoom.scale : 1;
  let maxHeight: number | null = null;
  if (natural && natural.width > 0 && natural.height > 0) {
    if (zoom.mode === "fit-width") scale = viewport.width / natural.width;
    if (zoom.mode === "fit-page") scale = Math.min(viewport.width / natural.width, heightViewport / natural.height);
    if (zoom.mode === "fit-height") {
      scale = heightViewport / natural.height;
      maxHeight = Math.min(MAX_RENDER_EDGE_PX, Math.ceil(heightViewport * pixelRatio));
    }
    if (!allowUpscale && zoom.mode !== "manual") scale = Math.min(scale, 1);
  }
  const width = natural ? natural.width * scale : viewport.width * scale;
  const height = natural ? natural.height * scale : undefined;
  return {
    requestWidth: renderWidthFor(width, pixelRatio),
    requestHeight: maxHeight ?? (height === undefined ? null : Math.min(MAX_RENDER_EDGE_PX, Math.max(1, Math.ceil(height * pixelRatio)))),
    scale,
  };
}

// Resizes settle before changing the render key, so dragging a splitter reuses the cached page.
export function useZoomPolicy(input: Omit<ZoomPolicyInput, "viewport" | "pixelRatio"> & { inset?: number }) {
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [settled, setSettled] = useState({ width: 0, height: 0 });
  const { inset = 0 } = input;
  useEffect(() => {
    if (viewport.width === settled.width && viewport.height === settled.height) return;
    const timer = setTimeout(() => setSettled(viewport), settled.width === 0 ? 0 : RESIZE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [viewport, settled]);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setViewport({ width: Math.max(0, Math.floor(width - inset)), height: Math.max(0, Math.floor(height - inset)) });
  };
  return { ...zoomPolicy({ ...input, viewport: settled, pixelRatio: PixelRatio.get() }), contentWidth: viewport.width, contentHeight: viewport.height, onLayout };
}
