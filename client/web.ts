import { createElement, useEffect, type ReactNode, type ReactElement } from "react";
import { Platform, View } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare const Blob: new (parts: readonly Uint8Array[], options: { type: string }) => object;
declare const URL: { createObjectURL(blob: object): string; revokeObjectURL(url: string): void };

export const canPlayMedia = Platform.OS === "web";

declare const window: { addEventListener(type: "focus", listener: () => void): void; removeEventListener(type: "focus", listener: () => void): void;
  addEventListener(type: "keydown", listener: (event: { key: string; ctrlKey: boolean; metaKey: boolean; preventDefault(): void; stopPropagation(): void }) => void): void;
  removeEventListener(type: "keydown", listener: (event: { key: string; ctrlKey: boolean; metaKey: boolean; preventDefault(): void; stopPropagation(): void }) => void): void };

// The host gives panels no focus event; on the web the window has one. Native apps report through AppState.
export function onWindowFocus(listener: () => void): () => void {
  if (Platform.OS !== "web") return () => {};
  window.addEventListener("focus", listener);
  return () => window.removeEventListener("focus", listener);
}

export function createMediaUrl(parts: readonly Uint8Array[], mimeType: string): string | null {
  if (Platform.OS !== "web") return null;
  return URL.createObjectURL(new Blob(parts, { type: mimeType }));
}

export function revokeMediaUrl(url: string): void {
  if (Platform.OS !== "web") return;
  URL.revokeObjectURL(url);
}

export interface MediaElementProps {
  uri: string;
  label: string;
  background: string;
  colorScheme?: "light" | "dark";
  kind?: "video" | "audio";
  onError?: () => void;
  onAspectRatio?: (ratio: number) => void;
}

export function MediaElement({ uri, label, background, colorScheme, kind = "video", onError, onAspectRatio }: MediaElementProps): ReactElement | null {
  if (Platform.OS !== "web") return null;
  return createElement(kind, {
    src: uri,
    controls: true,
    onError,
    onLoadedMetadata: onAspectRatio ? (event: { currentTarget: { videoWidth?: number; videoHeight?: number } }) => {
      const { videoWidth = 0, videoHeight = 0 } = event.currentTarget;
      if (videoWidth > 0 && videoHeight > 0) onAspectRatio(videoWidth / videoHeight);
    } : undefined,
    preload: "metadata",
    playsInline: true,
    "aria-label": label,
    style: { width: "100%", height: kind === "audio" ? 54 : "100%", objectFit: "contain", backgroundColor: background, display: "block", colorScheme },
  });
}

export const canDownloadOriginal = Platform.OS === "web" && typeof Blob !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function";
// A plain link, so the browser saves the prepared file on a real user click; styled like the toolbar buttons.
export function DownloadLink({ uri, name, style, children }: { uri: string; name: string; style: object; children: ReactNode }): ReactElement | null {
  if (!canDownloadOriginal) return null;
  return createElement("a", {
    href: uri,
    download: name,
    "aria-label": "Save original file",
    style: { display: "flex", boxSizing: "border-box", textDecoration: "none", cursor: "pointer", ...style },
  }, children);
}

interface ScopeElement {
  parentElement: ScopeElement | null;
  scrollHeight: number; clientHeight: number; scrollWidth: number; clientWidth: number;
  tabIndex: number;
  hasAttribute(name: string): boolean;
  closest(selector: string): unknown;
  focus(options: { preventScroll: boolean }): void;
}
declare const getComputedStyle: (element: ScopeElement) => { overflowX: string; overflowY: string };
declare const document: { querySelectorAll(selector: string): ArrayLike<ScopeElement & { offsetParent: unknown }> };

const scrolls = (element: ScopeElement) => {
  const style = getComputedStyle(element);
  return (/auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight)
    || (/auto|scroll/.test(style.overflowX) && element.scrollWidth > element.clientWidth);
};

// Keyboard handling is scoped to this viewer, so other tabs retain their shortcuts.
// A click focuses the scroll area under the pointer, not the wrapper, so the
// keyboard keeps scrolling the content and the wrapper adds no tab stop.
export function FindScope({ children, onFind, enabled = true, onZoomIn, onZoomOut, onZoomReset, onZoomWheel }: {
  children: ReactNode; onFind(): void; enabled?: boolean;
  onZoomIn?(): void; onZoomOut?(): void; onZoomReset?(): void; onZoomWheel?(factor: number): void;
}): ReactElement {
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const listener = (event: { key: string; ctrlKey: boolean; metaKey: boolean; target?: unknown; preventDefault(): void; stopPropagation(): void }) => {
      const target = event.target as ScopeElement | null;
      const scope = target?.closest?.("[data-find-scope]") as (ScopeElement & { offsetParent: unknown }) | null
        ?? Array.from(document.querySelectorAll("[data-find-scope]")).find((element) => element.offsetParent !== null) ?? null;
      // Only the visible reader handles shortcuts; Documents keeps a hidden reader mounted.
      if (!scope || scope.offsetParent === null) return;
      if (enabled && event.key.toLowerCase() === "f" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.stopPropagation(); onFind(); }
      if ((event.ctrlKey || event.metaKey) && ["=", "+", "-", "0"].includes(event.key)) {
        if (event.key === "0") onZoomReset?.();
        else if (event.key === "-") onZoomOut?.();
        else onZoomIn?.();
        event.preventDefault(); event.stopPropagation();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [enabled, onFind, onZoomIn, onZoomOut, onZoomReset]);
  if (Platform.OS !== "web") return createElement(View, { style: { flex: 1 } }, children);
  return createElement("div", {
    "data-find-scope": "true",
    style: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 },
    onWheel: (event: { ctrlKey: boolean; metaKey: boolean; deltaY: number; preventDefault(): void; stopPropagation(): void; target: ScopeElement }) => {
      if (!(event.ctrlKey || event.metaKey) || !onZoomWheel || event.target.closest("input,textarea")) return;
      onZoomWheel(Math.exp(-event.deltaY * 0.002));
      event.preventDefault(); event.stopPropagation();
    },
    onMouseDown: (event: { target: ScopeElement; currentTarget: ScopeElement }) => {
      if (event.target.closest("input,textarea,button,a,audio,video,[role=button],[tabindex]")) return;
      let element: ScopeElement | null = event.target;
      while (element && element !== event.currentTarget && !scrolls(element)) element = element.parentElement;
      if (!element || element === event.currentTarget) return;
      if (!element.hasAttribute("tabindex")) element.tabIndex = -1;
      element.focus({ preventScroll: true });
    },
  }, children);
}
