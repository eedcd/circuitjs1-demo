/*
    Copyright (C) Paul Falstad and Iain Sharp
    Copyright (C) eedcd (this file was written for the TypeScript port)

    This file is part of CircuitJS1.

    CircuitJS1 is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 2 of the License, or
    (at your option) any later version.

    CircuitJS1 is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with CircuitJS1.  If not, see <http://www.gnu.org/licenses/>.
*/

// Everything that depends on how much screen the app actually has: the size of the layout
// viewport, the part of it the user can see (which shrinks when a phone's URL bar or
// on-screen keyboard appears), where a popup may be placed, and how big a hit target has to
// be for the pointer in use.  Keeping it in one module means the canvas, the sidebar, the
// popups and the CSS all agree on the same numbers instead of each measuring the window its
// own way.

export interface ViewportRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

// Width at which the layout switches to the phone arrangement.  Must match the
// `@media only screen and (max-width: 600px)` blocks in style.css.
export const COMPACT_MAX_WIDTH = 600;

// Fallback for the rare case where window.innerWidth is missing (e.g. a headless stub).
function documentSize(): { width: number; height: number } {
    const de: any = (typeof document !== "undefined") ? document.documentElement : null;
    return { width: de?.clientWidth ?? 0, height: de?.clientHeight ?? 0 };
}

let insetProbe: HTMLElement | null = null;

// Safe-area insets: the notch, the rounded corners and the home indicator of a phone.  They
// are read through a hidden probe element so that the numbers the canvas is sized with are
// exactly the env() values style.css pads the layout with -- there is no other way to read
// them from script.
export function safeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
    if (typeof document === "undefined" || document.body == null)
        return { top: 0, right: 0, bottom: 0, left: 0 };
    if (insetProbe == null || insetProbe.parentNode == null) {
        insetProbe = document.createElement("div");
        insetProbe.style.cssText =
            "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
            "padding:env(safe-area-inset-top) env(safe-area-inset-right) " +
            "env(safe-area-inset-bottom) env(safe-area-inset-left);";
        document.body.appendChild(insetProbe);
    }
    const cs = getComputedStyle(insetProbe);
    const px = (v: string) => Math.max(0, Math.round(parseFloat(v) || 0));
    return {
        top: px(cs.paddingTop), right: px(cs.paddingRight),
        bottom: px(cs.paddingBottom), left: px(cs.paddingLeft),
    };
}

// The layout viewport: the window size with the safe-area insets taken out, because style.css
// pads the layout by the same amount and the canvas has to fit inside that padded box.  The
// canvas is sized from this, so it deliberately ignores the visual viewport -- otherwise the
// circuit would be re-sized and re-centered whenever the on-screen keyboard opened.
export function layoutViewport(): ViewportRect {
    const doc = documentSize();
    const inset = safeAreaInsets();
    const rawWidth  = (typeof window !== "undefined" ? window.innerWidth  : 0) || doc.width;
    const rawHeight = (typeof window !== "undefined" ? window.innerHeight : 0) || doc.height;
    return {
        left: inset.left,
        top: inset.top,
        width:  Math.max(0, rawWidth  - inset.left - inset.right),
        height: Math.max(0, rawHeight - inset.top  - inset.bottom),
    };
}

// The part of the page the user can actually see right now.  Popups, context menus and
// dialogs are clamped to this: on a phone it shrinks when the URL bar or the on-screen
// keyboard is showing, and its origin moves when the page is scrolled.
export function visibleViewport(): ViewportRect {
    const layout = layoutViewport();
    const vv: any = (typeof window !== "undefined") ? (window as any).visualViewport : null;
    // A page zoom (pinch on the page itself, not the circuit's own pinch-zoom gesture)
    // reports a smaller visual viewport; clamping to it would then squeeze every popup.
    if (vv == null || vv.scale > 1.01)
        return layout;
    return {
        left: Math.round(vv.offsetLeft),
        top: Math.round(vv.offsetTop),
        width: Math.min(layout.width, Math.round(vv.width)),
        height: Math.min(layout.height, Math.round(vv.height)),
    };
}

// Place a width x height box at (x, y), moved just enough to stay inside the visible
// viewport.  Used for every popup that is positioned from a pointer or an anchor element,
// which would otherwise hang off the right edge of a phone screen.
export function clampToVisible(x: number, y: number, width: number, height: number,
                               margin: number = 8): { left: number; top: number } {
    const vp = visibleViewport();
    const minLeft = vp.left + margin;
    const minTop  = vp.top + margin;
    // when the box is wider than the viewport the two limits cross; keep the near edge
    const maxLeft = Math.max(minLeft, vp.left + vp.width  - width  - margin);
    const maxTop  = Math.max(minTop,  vp.top  + vp.height - height - margin);
    return {
        left: Math.round(Math.min(Math.max(x, minLeft), maxLeft)),
        top:  Math.round(Math.min(Math.max(y, minTop),  maxTop)),
    };
}

// True for a finger or a stylus, where a hit target has to be roughly 44 CSS px and a
// hover state never fires.  Drives the `@media (pointer: coarse)` rules in style.css as
// well as the touch-specific behaviour in the UI code.
export function isCoarsePointer(): boolean {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function")
        return false;
    return window.matchMedia("(pointer: coarse)").matches;
}

// True when the window is narrow enough for the phone arrangement (sidebar behind the
// hamburger tab, full-width menus).  Mirrors the CSS breakpoint so script and stylesheet
// switch together.
export function isCompactLayout(): boolean {
    return layoutViewport().width <= COMPACT_MAX_WIDTH;
}

// The element-picker sidebar takes a fifth of the window, between 128 and 166 px.  It is
// recomputed whenever the window changes size, so rotating a phone gives the sidebar the
// width that suits the new orientation instead of the one it had at startup.
export function sidebarWidthFor(windowWidth: number): number {
    return Math.min(166, Math.max(128, Math.floor(windowWidth / 5)));
}

// Height of the icon toolbar.  A finger needs bigger buttons than a mouse, so touch
// devices get a taller bar (the buttons themselves are sized in style.css).
export function toolbarHeightFor(coarse: boolean): number {
    return coarse ? 48 : 40;
}
