import { describe, expect, it } from "vitest";
import { renderPage } from "../server/documents";
import { docPageRpc } from "../shared/rpc";
import { workspaceWithFixtures } from "./helpers";

describe("zoom-aware page rendering", () => {
  it("accepts maxHeight and returns PDF natural dimensions in points", async () => {
    expect(docPageRpc.input.safeParse({ workspaceId: "w", path: "a.pdf", index: 0, maxHeight: 500 }).success).toBe(true);
    const root = workspaceWithFixtures("statement.pdf");
    const page = await renderPage({ root, path: "statement.pdf" }, { index: 0, maxWidth: 9000, maxHeight: 500 });
    if (page.kind !== "pdf") throw new Error("expected pdf");
    expect(page.naturalWidth).toBeCloseTo(595, 0);
    expect(page.naturalHeight).toBeCloseTo(842, 0);
    expect(page.image.width).toBeLessThanOrEqual(3072);
    expect(page.image.height).toBeLessThanOrEqual(500);
    expect(page.image.width / page.image.height).toBeCloseTo(page.naturalWidth / page.naturalHeight, 1);
  }, 30_000);

  it("rerenders PPTX pictures at maxWidth and caps both edges", async () => {
    const root = workspaceWithFixtures("deck.pptx");
    const narrow = await renderPage({ root, path: "deck.pptx" }, { index: 1, maxWidth: 320 });
    if (narrow.kind !== "pptx") throw new Error("expected pptx");
    expect(narrow.images[0]!.width).toBeLessThanOrEqual(320);
    expect(narrow.naturalWidth).toBeGreaterThan(0);
    expect(narrow.naturalHeight).toBeGreaterThan(0);
    const capped = await renderPage({ root, path: "deck.pptx" }, { index: 1, maxWidth: 9000, maxHeight: 200 });
    if (capped.kind !== "pptx") throw new Error("expected pptx");
    expect(capped.images[0]!.width).toBeLessThanOrEqual(3072);
    expect(capped.images[0]!.height).toBeLessThanOrEqual(200);
  }, 30_000);

  it("returns original image dimensions separately from the rendered image", async () => {
    const root = workspaceWithFixtures("photo.png");
    const page = await renderPage({ root, path: "photo.png" }, { index: 0, maxWidth: 100, maxHeight: 100 });
    if (page.kind !== "image-raster" && page.kind !== "image-decoded") throw new Error("expected image");
    expect(page.naturalWidth).toBe(page.sourceWidth);
    expect(page.naturalHeight).toBe(page.sourceHeight);
    expect(page.image.width).toBeLessThanOrEqual(100);
    expect(page.image.height).toBeLessThanOrEqual(100);
  });
});
