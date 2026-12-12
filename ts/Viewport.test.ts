import { describe, it, expect, vi, afterEach } from "vitest";
import {
    COMPACT_MAX_WIDTH, clampToVisible, isCoarsePointer, isCompactLayout, layoutViewport,
    sidebarWidthFor, toolbarHeightFor, visibleViewport,
} from "./Viewport";

function stubWindow(innerWidth: number, innerHeight: number,
                    opts: { visualViewport?: any; coarse?: boolean } = {}) {
    vi.stubGlobal("window", {
        innerWidth,
        innerHeight,
        visualViewport: opts.visualViewport,
        matchMedia: (q: string) => ({ matches: q.includes("coarse") ? !!opts.coarse : false }),
    });
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("layoutViewport / visibleViewport", () => {
    it("reports the window size when there is no visual viewport", () => {
        stubWindow(390, 844);
        expect(layoutViewport()).toEqual({ left: 0, top: 0, width: 390, height: 844 });
        expect(visibleViewport()).toEqual({ left: 0, top: 0, width: 390, height: 844 });
    });

    it("follows the visual viewport when a keyboard or URL bar shrinks it", () => {
        stubWindow(390, 844, { visualViewport: { width: 390, height: 500, offsetLeft: 0, offsetTop: 0, scale: 1 } });
        expect(layoutViewport().height).toBe(844);
        expect(visibleViewport()).toEqual({ left: 0, top: 0, width: 390, height: 500 });
    });

    it("ignores a zoomed visual viewport so popups are not squeezed by a page zoom", () => {
        stubWindow(390, 844, { visualViewport: { width: 195, height: 422, offsetLeft: 0, offsetTop: 0, scale: 2 } });
        expect(visibleViewport()).toEqual({ left: 0, top: 0, width: 390, height: 844 });
    });
});

describe("clampToVisible", () => {
    it("pulls a popup back inside a narrow screen", () => {
        stubWindow(360, 640);
        // a 520 px wide palette anchored at the left edge of a 360 px screen
        expect(clampToVisible(0, 100, 520, 200)).toEqual({ left: 8, top: 100 });
    });

    it("keeps a popup that already fits where it is", () => {
        stubWindow(1400, 900);
        expect(clampToVisible(300, 200, 210, 180)).toEqual({ left: 300, top: 200 });
    });

    it("moves a popup up off the bottom edge", () => {
        stubWindow(360, 640);
        expect(clampToVisible(10, 600, 200, 200)).toEqual({ left: 10, top: 432 });
    });

    it("honours the visual viewport origin", () => {
        stubWindow(390, 844, { visualViewport: { width: 390, height: 400, offsetLeft: 0, offsetTop: 120, scale: 1 } });
        expect(clampToVisible(10, 600, 200, 100)).toEqual({ left: 10, top: 412 });
    });
});

describe("pointer and breakpoint helpers", () => {
    it("detects a coarse pointer", () => {
        stubWindow(390, 844, { coarse: true });
        expect(isCoarsePointer()).toBe(true);
        stubWindow(1400, 900, { coarse: false });
        expect(isCoarsePointer()).toBe(false);
    });

    it("switches to the compact layout at the CSS breakpoint", () => {
        stubWindow(COMPACT_MAX_WIDTH, 800);
        expect(isCompactLayout()).toBe(true);
        stubWindow(COMPACT_MAX_WIDTH + 1, 800);
        expect(isCompactLayout()).toBe(false);
    });

    it("gives a taller toolbar to a finger", () => {
        expect(toolbarHeightFor(false)).toBe(40);
        expect(toolbarHeightFor(true)).toBe(48);
    });
});

describe("sidebarWidthFor", () => {
    it("takes a fifth of the window within the allowed range", () => {
        expect(sidebarWidthFor(1400)).toBe(166);
        expect(sidebarWidthFor(800)).toBe(160);
        expect(sidebarWidthFor(390)).toBe(128);
    });

    it("never shrinks below the usable minimum", () => {
        expect(sidebarWidthFor(200)).toBe(128);
    });

    it("grows back when the window widens again", () => {
        // the width was frozen at startup before; a rotate must be able to change it
        expect(sidebarWidthFor(390)).toBeLessThan(sidebarWidthFor(844));
    });
});
