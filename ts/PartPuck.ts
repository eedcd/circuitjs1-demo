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

import { CirSim } from "./CirSim";
import { Locale } from "./Locale";
import { MouseManager } from "./MouseManager";
import { UIManager } from "./UIManager";
import { isCoarsePointer } from "./Viewport";

// A thumb-sized dial that floats over the circuit.  A tap puts the editor back into
// select mode; a press-and-hold spins the beginner parts out around the finger and
// releasing over one of them arms that part's placement mode.  Dragging the puck itself
// moves it, and the position is remembered between sessions.
//
// The puck is a plain DOM button inside the layout panel rather than a canvas overlay, so
// it gets a real focus ring, a real hit target and the safe-area box for free.  Every
// gesture is handled with pointer events: they cover mouse, touch and pen with one code
// path, and the pointer is captured during a press so the wheel keeps tracking the finger
// even when it strays over the canvas.

interface PartEntry {
    cls: string;
    // menu label used when classToLabelMap has no entry for the class
    key: string;
    icon: string;
}

const SVG_OPEN = "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'>";

function glyph(body: string): string {
    return SVG_OPEN + body + "</svg>";
}

// the battery the voltage source draws on the canvas: a long plate, a short one, two leads
const ICON_SOURCE = glyph("<path d='M3.5 12h6.5'/><path d='M10 6.8v10.4'/><path d='M14 9.2v5.6'/>" +
    "<path d='M14 12h6.5'/>" +
    "<circle cx='3.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>" +
    "<circle cx='20.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>");

const ICON_WIRE = glyph("<path d='M4 12h16'/><circle cx='4' cy='12' r='1.6' fill='currentColor' stroke='none'/>" +
    "<circle cx='20' cy='12' r='1.6' fill='currentColor' stroke='none'/>");

const ICON_SWITCH = glyph("<path d='M3.5 12h5'/><path d='M15.5 12h5'/><path d='M8.5 12 15.5 8.4'/>" +
    "<circle cx='3.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>" +
    "<circle cx='20.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>");

const ICON_LAMP = glyph("<circle cx='12' cy='12' r='4.6'/><path d='M8.8 8.8 15.2 15.2'/><path d='M15.2 8.8 8.8 15.2'/>" +
    "<path d='M3.5 12h3.9'/><path d='M16.6 12h3.9'/>" +
    "<circle cx='3.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>" +
    "<circle cx='20.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>");

const ICON_RESISTOR = glyph("<path d='M3.5 12h3'/><path d='M17.5 12h3'/>" +
    "<path d='M6.5 12 8 9l2 6 2-6 2 6 2-6 1.5 3'/>" +
    "<circle cx='3.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>" +
    "<circle cx='20.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>");

const ICON_VOLTMETER = glyph("<circle cx='12' cy='12' r='5.2'/><path d='M9.9 9.9 12 14.3 14.1 9.9'/>" +
    "<path d='M3.5 12h3.3'/><path d='M17.2 12h3.3'/>" +
    "<circle cx='3.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>" +
    "<circle cx='20.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>");

const ICON_AMMETER = glyph("<circle cx='12' cy='12' r='5.2'/><path d='M9.8 14.3 12 9.7l2.2 4.6'/><path d='M10.6 12.9h2.8'/>" +
    "<path d='M3.5 12h3.3'/><path d='M17.2 12h3.3'/>" +
    "<circle cx='3.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>" +
    "<circle cx='20.5' cy='12' r='1.6' fill='currentColor' stroke='none'/>");

const ICON_POT = glyph("<path d='M3.5 15h3'/><path d='M17.5 15h3'/>" +
    "<path d='M6.5 15 8 12l2 6 2-6 2 6 2-6 1.5 3'/>" +
    "<path d='M12 4.6v4.2'/><path d='M9.9 6.7 12 9.4l2.1-2.7z' fill='currentColor'/>");

// the closed puck reads as a rotary knob: a ring, a pointer tick and a hub
const ICON_PUCK = glyph("<circle cx='12' cy='12' r='8.2'/><path d='M12 12V6.2'/>" +
    "<circle cx='12' cy='12' r='1.5' fill='currentColor' stroke='none'/>");

// order matters: the dial starts at the top and runs clockwise, so the list reads the way
// a beginner builds a circuit -- the supply, the lead off it, a switch, a lamp, a resistor,
// then the meters and the variable resistor
const PARTS: PartEntry[] = [
    { cls: "DCVoltageElm",  key: "Add Voltage Source (2-terminal)",  icon: ICON_SOURCE },
    { cls: "WireElm",       key: "Add Wire",                         icon: ICON_WIRE },
    { cls: "SwitchElm",     key: "Add Switch",                       icon: ICON_SWITCH },
    { cls: "LampElm",       key: "Add Lamp",                         icon: ICON_LAMP },
    { cls: "ResistorElm",   key: "Add Resistor",                     icon: ICON_RESISTOR },
    { cls: "ProbeElm",      key: "Add Voltmeter/Scope Probe",        icon: ICON_VOLTMETER },
    { cls: "AmmeterElm",    key: "Add Ammeter",                      icon: ICON_AMMETER },
    { cls: "PotElm",        key: "Add Potentiometer",                icon: ICON_POT },
];

// The puck is sized to the screen instead of being fixed: a wide desktop has room for a
// bigger knob than a phone does, and on a phone the old fixed 64px knob covered a good part
// of the circuit.  applySizes() picks the actual value from the panel, and the floor is the
// 44px a finger needs to hit.  The wedges keep the same ratio to the knob the dial had when
// both were fixed (52/96 with a mouse, 58/106 with a finger), so the layout does not change.
const PUCK_MAX_MOUSE = 48;
const PUCK_MAX_COARSE = 58;
const PUCK_MIN = 44;
const RING_FACTOR = 1.85;
// A shorter hold now that the knob is small and easy to keep still: 420ms read as ignored.
const LONG_PRESS_MS = 260;
const DRAG_THRESHOLD = 6;
const EDGE_MARGIN = 12;
const STORAGE_KEY = "partPuck.position";

function clamp(v: number, lo: number, hi: number): number {
    return v < lo ? lo : (v > hi ? hi : v);
}

export class PartPuck {
    readonly element: HTMLButtonElement;

    private readonly wheel: HTMLDivElement;
    private readonly ring: HTMLDivElement;
    private readonly needle: HTMLDivElement;
    private readonly caption: HTMLDivElement;
    private readonly items: HTMLButtonElement[] = [];

    private host: HTMLElement | null = null;

    private open = false;
    private pinned = false;
    private hoverIndex = -1;

    private pointerId: number | null = null;
    private pressX = 0;
    private pressY = 0;
    // when the press began: a cancelled touch that had already been held past the long-press
    // delay still opens the dial, so the gesture survives the browser taking the touch away
    private pressStart = 0;
    private pressMoved = false;
    private longPressTimer: number | null = null;
    private puckDragging = false;
    private grabX = 0;
    private grabY = 0;

    private x = EDGE_MARGIN;
    private y = EDGE_MARGIN;
    // where the dial is drawn, in client coordinates: the knob's centre, slid in from a window
    // edge when the knob has been parked against one
    private dialX = 0;
    private dialY = 0;
    private puckSize = PUCK_MAX_MOUSE;
    private itemSize = Math.round(PUCK_MAX_MOUSE * 0.92);
    private ringRadius = Math.round(Math.round(PUCK_MAX_MOUSE * 0.92) * RING_FACTOR);
    // true until the first layout pass has a real panel size to place the puck against
    private needsDefaultCorner = true;
    // true once applySizes() has written the sizes into the DOM at least once
    private sized = false;

    constructor() {
        this.wheel = document.createElement("div");
        this.wheel.className = "partPuckWheel";
        this.wheel.setAttribute("role", "group");
        this.wheel.setAttribute("aria-label", Locale.LS("Draw"));

        this.ring = document.createElement("div");
        this.ring.className = "partPuckRing";
        this.wheel.appendChild(this.ring);

        this.needle = document.createElement("div");
        this.needle.className = "partPuckNeedle";
        this.wheel.appendChild(this.needle);

        for (let i = 0; i < PARTS.length; i++)
            this.wheel.appendChild(this.createItem(i));

        this.caption = document.createElement("div");
        this.caption.className = "partPuckCaption";
        this.wheel.appendChild(this.caption);

        this.element = document.createElement("button");
        this.element.type = "button";
        this.element.className = "partPuck";
        this.element.innerHTML = ICON_PUCK;
        this.element.setAttribute("aria-haspopup", "true");
        this.element.setAttribute("aria-expanded", "false");
        const hint = Locale.LS("Draw") + " / " + Locale.LS("Select");
        this.element.setAttribute("aria-label", hint);
        this.element.title = hint;

        // A finger that rests on the knob for the long-press delay is exactly the gesture a
        // browser reads as "select this thing": Android fires a context menu, iOS cancels the
        // touch to show its callout.  Both land after the dial has opened, and both used to shut
        // it again with the finger still down.  Refusing the default on touchstart keeps the
        // gesture ours -- the pointer handlers below do all of the work anyway.
        this.element.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
        this.element.addEventListener("pointerdown", (e) => this.onPointerDown(e));
        this.element.addEventListener("pointermove", (e) => this.onPointerMove(e));
        this.element.addEventListener("pointerup", (e) => this.onPointerUp(e));
        this.element.addEventListener("pointercancel", (e) => this.onPointerCancel(e));
        // The context menu is a long-press artifact on a touch screen, so it can only ever open
        // the dial.  Letting it close one would shut the dial under the finger that is still
        // holding it down, which is the bug this guards against.  Escape, a press outside or
        // picking a part are the ways out.
        this.element.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            if (!this.open && this.pointerId == null)
                this.openWheel(true);
        });
        this.element.addEventListener("keydown", (e) => this.onPuckKeyDown(e));
    }

    // --- mounting ---------------------------------------------------------

    // The knob lives in the layout panel, but the dial does not: the panel clips its content
    // (overflow:hidden), so a dial anchored inside it would be cut off whenever the knob is
    // parked near an edge -- which is now allowed.  The wheel is fixed-positioned on the body
    // instead and placed from the knob's on-screen centre, so the wedges can extend past the
    // panel and over the sidebar and still be hit.
    mount(host: HTMLElement): void {
        this.host = host;
        document.body.appendChild(this.wheel);
        host.appendChild(this.element);
        this.restorePosition();
        this.updatePosition();
    }

    // Called from the layout pass: re-fits the puck to the available space and re-places the
    // dial whenever the window (or the sidebar, or the toolbar) changes size.  The puck is
    // deliberately NOT clamped to the panel edges: it can be dragged anywhere, including
    // partly over the sidebar or the toolbar, so the user can park it out of the way.
    updatePosition(): void {
        if (this.host == null)
            return;
        const w = this.host.clientWidth || this.host.offsetWidth;
        const h = this.host.clientHeight || this.host.offsetHeight;
        this.applySizes(w, h);

        // the first layout pass is the first time the panel has a real size, so the default
        // corner is worked out here rather than in the constructor (where it would be 0x0)
        if (this.needsDefaultCorner && w > 0 && h > 0) {
            this.needsDefaultCorner = false;
            // the starting corner leaves room for the open dial, so the very first hold works
            // without the user having to drag the knob anywhere first.  Only the *start* is
            // placed like this: after that the knob goes wherever it is dragged.
            const need = this.ringExtent(this.ringRadius) - this.puckSize / 2;
            this.x = need;
            this.y = h - this.puckSize - need;
        }

        // No edge clamp: the puck goes wherever it is dragged, including half off the panel or
        // over the sidebar.  The one guard is against losing it completely -- a knob dragged
        // fully outside (or a remembered spot from a window that was a different size) comes
        // back to the default corner instead of becoming unreachable.
        if (!this.puckDragging && w > 0 && h > 0 &&
            (this.x > w || this.y > h || this.x + this.puckSize < 0 || this.y + this.puckSize < 0)) {
            this.x = EDGE_MARGIN;
            this.y = h - this.puckSize - EDGE_MARGIN;
            this.savePosition();
        }

        this.element.style.left = this.x + "px";
        this.element.style.top = this.y + "px";
        this.fitRing();
        this.positionWheel();
    }

    // The knob goes wherever it is dragged, so it can end up hard against a window edge.  The
    // old answer was to push the knob back in, which is the edge limit that is gone now.  The
    // dial instead keeps its full size and slides its centre in from the edge, so every wedge
    // stays on screen and can still be hit.  The knob is not moved at all.
    private fitRing(): void {
        const want = Math.round(this.itemSize * RING_FACTOR);
        const c = this.centerClient();
        const vw = window.innerWidth || c.x * 2;
        const vh = window.innerHeight || c.y * 2;
        this.ringRadius = want;
        const half = want + this.itemSize / 2 + 4;
        this.dialX = clamp(c.x, half, Math.max(half, vw - half));
        this.dialY = clamp(c.y, half, Math.max(half, vh - half));
    }

    // Size the knob and its wedges from the panel, so a phone gets a small puck that leaves
    // the circuit visible and a desktop gets one that is comfortable to hit.  The knob is
    // 5.5% of the shorter panel side, kept between the 44px a finger needs and a cap that
    // stops it growing into a cartoon on a big screen.
    private applySizes(w: number, h: number): void {
        const coarse = isCoarsePointer();
        const span = Math.min(w, h);
        const cap = coarse ? PUCK_MAX_COARSE : PUCK_MAX_MOUSE;
        const puck = span > 0 ? clamp(Math.round(span * 0.055), PUCK_MIN, cap) : cap;
        if (puck === this.puckSize && this.sized)
            return;
        this.sized = true;
        this.puckSize = puck;
        this.itemSize = Math.max(40, Math.round(puck * 0.92));
        this.ringRadius = Math.round(this.itemSize * RING_FACTOR);

        this.element.style.width = puck + "px";
        this.element.style.height = puck + "px";
        this.element.style.setProperty("--puck-icon", Math.round(puck * 0.46) + "px");
        this.wheel.style.setProperty("--puck-item", this.itemSize + "px");
        this.wheel.style.setProperty("--puck-item-icon", Math.round(this.itemSize * 0.46) + "px");
    }

    // The dial is fixed-positioned on the body, so its coordinates are on-screen ones: the
    // panel's own offset (safe-area insets) plus the knob's panel-local centre.
    private centerClient(): { x: number, y: number } {
        const r = this.host?.getBoundingClientRect();
        return {
            x: (r?.left ?? 0) + this.centerX(),
            y: (r?.top ?? 0) + this.centerY(),
        };
    }

    private size(): number {
        return this.element.offsetWidth || this.puckSize;
    }

    private centerX(): number {
        return this.x + this.size() / 2;
    }

    private centerY(): number {
        return this.y + this.size() / 2;
    }

    private positionWheel(): void {
        this.wheel.style.left = this.dialX + "px";
        this.wheel.style.top = this.dialY + "px";
    }

    private toLocal(clientX: number, clientY: number): { x: number, y: number } {
        if (this.host == null)
            return { x: clientX, y: clientY };
        const r = this.host.getBoundingClientRect();
        return { x: clientX - r.left, y: clientY - r.top };
    }

    // --- the dial ---------------------------------------------------------

    private createItem(index: number): HTMLButtonElement {
        const part = PARTS[index];
        const item = document.createElement("button");
        item.type = "button";
        item.className = "partPuckItem";
        item.innerHTML = part.icon;
        item.setAttribute("role", "menuitem");
        item.setAttribute("aria-selected", "false");
        const label = this.labelFor(part);
        item.setAttribute("aria-label", label);
        item.title = label;

        item.addEventListener("pointerenter", () => {
            if (this.open && this.pinned)
                this.setHover(index);
        });
        item.addEventListener("click", (e) => {
            e.preventDefault();
            // activate() closes the dial first, so the click a touch also delivers after the
            // release that already picked this wedge finds it shut and does nothing
            if (this.open)
                this.activate(index);
        });
        item.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                this.closeWheel();
                this.element.focus();
                e.preventDefault();
            } else if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                this.activate(index);
            }
        });

        this.items.push(item);
        return item;
    }

    private labelFor(part: PartEntry): string {
        const app = CirSim.theApp as any;
        const mapped = app?.getLabelTextForClass?.(part.cls);
        return Locale.LS(mapped ?? part.key);
    }

    // half the room the open dial needs around the puck centre: the ring, half a wedge and the
    // margin that keeps the outermost wedge off the panel edge
    private ringExtent(radius: number): number {
        return radius + this.itemSize / 2 + EDGE_MARGIN;
    }

    private layoutItems(): void {
        const step = 360 / PARTS.length;
        for (let i = 0; i < this.items.length; i++) {
            const a = (-90 + i * step) * Math.PI / 180;
            this.items[i].style.left = Math.round(Math.cos(a) * this.ringRadius) + "px";
            this.items[i].style.top  = Math.round(Math.sin(a) * this.ringRadius) + "px";
        }
        const d = this.ringRadius * 2;
        this.ring.style.width = d + "px";
        this.ring.style.height = d + "px";
    }

    private openWheel(pinned: boolean): void {
        const ui = UIManager.theUI;
        if (ui == null || this.open)
            return;
        // a part cannot be added while the circuit is read-only (or inside a subcircuit
        // definition), so the dial stays shut instead of offering dead choices
        if (ui.isReadOnly() || CirSim.dialogShowing != null)
            return;

        this.open = true;
        this.pinned = pinned;
        this.hoverIndex = -1;
        this.layoutItems();
        this.positionWheel();
        this.wheel.classList.add("is-open");
        this.element.classList.add("is-open");
        this.element.setAttribute("aria-expanded", "true");
        this.caption.style.opacity = "0";
        this.needle.style.opacity = "0";

        if (pinned) {
            this.pinWheel();
            window.setTimeout(() => this.items[0]?.focus(), 0);
        }
    }

    // Hand the open dial over to tap picking: a press outside puts it away, a tap on a wedge
    // arms that part.  Used when the dial was opened by a hold and the press that opened it ends
    // without a release to hit-test -- the browser cancelling the touch, or a right click.
    private pinWheel(): void {
        if (this.pinned)
            return;
        this.pinned = true;
        document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
        document.addEventListener("keydown", this.onDocumentKeyDown, true);
    }

    private closeWheel(): void {
        if (!this.open)
            return;
        this.open = false;
        this.pinned = false;
        this.setHover(-1);
        this.wheel.classList.remove("is-open");
        this.element.classList.remove("is-open");
        this.element.setAttribute("aria-expanded", "false");
        this.caption.style.opacity = "0";
        this.needle.style.opacity = "0";
        document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
        document.removeEventListener("keydown", this.onDocumentKeyDown, true);
    }

    private setHover(index: number): void {
        if (index === this.hoverIndex) {
            if (index >= 0)
                this.placeCaption(index);
            return;
        }
        for (let i = 0; i < this.items.length; i++) {
            const on = i === index;
            this.items[i].classList.toggle("is-hover", on);
            this.items[i].setAttribute("aria-selected", on ? "true" : "false");
        }
        this.hoverIndex = index;
        this.placeCaption(index);
    }

    // the caption sits just outside the hovered wedge, so the label never lands under the
    // finger that is doing the choosing
    private placeCaption(index: number): void {
        if (index < 0) {
            this.caption.style.opacity = "0";
            return;
        }
        const step = 360 / PARTS.length;
        const a = (-90 + index * step) * Math.PI / 180;
        const r = this.ringRadius + this.itemSize * 0.66;
        this.caption.textContent = this.labelFor(PARTS[index]);
        // keep the chip on screen: it is placed from the puck centre, so it would otherwise
        // hang off the edge next to a puck that sits near one.  The dial is on the body now,
        // so the limit is the window, not the panel.  The room it needs is half its own size,
        // since it is centred on that point.
        const c = { x: this.dialX, y: this.dialY };
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const halfW = this.caption.offsetWidth / 2 + 4;
        const halfH = this.caption.offsetHeight / 2 + 4;
        // clamp in screen coordinates, then write the result into the wheel's own frame: the
        // wheel is already anchored at the puck centre, so a screen coordinate written straight
        // into caption.style would be shifted by that anchor a second time
        const px = clamp(c.x + Math.cos(a) * r, halfW, Math.max(halfW, vw - halfW));
        const py = clamp(c.y + Math.sin(a) * r, halfH, Math.max(halfH, vh - halfH));
        this.caption.style.left = Math.round(px - c.x) + "px";
        this.caption.style.top  = Math.round(py - c.y) + "px";
        this.caption.style.opacity = "1";
    }

    private updateNeedle(clientX: number, clientY: number): void {
        const dx = clientX - this.dialX;
        const dy = clientY - this.dialY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        this.needle.style.width = Math.round(dist) + "px";
        this.needle.style.transform = "rotate(" + (Math.atan2(dy, dx) * 180 / Math.PI) + "deg)";
        this.needle.style.opacity = dist > this.size() * 0.55 ? "0.85" : "0";
    }

    // which wedge is under the pointer: angle picks the sector, distance rejects a release
    // that stayed on the puck (that one just closes the dial again)
    private hitTest(clientX: number, clientY: number): number {
        // measured from the dial's own centre: it can be slid in from a window edge while the
        // knob stays where the user put it, so the wedges are not around the knob any more
        const dx = clientX - this.dialX;
        const dy = clientY - this.dialY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < this.size() * 0.78)
            return -1;
        if (dist > this.ringRadius + this.itemSize * 1.05)
            return -1;
        const step = 360 / PARTS.length;
        let deg = Math.atan2(dy, dx) * 180 / Math.PI + 90;
        deg = ((deg % 360) + 360) % 360;
        return Math.round(deg / step) % PARTS.length;
    }

    // --- gestures ---------------------------------------------------------

    private onPointerDown(e: PointerEvent): void {
        if (e.pointerType === "mouse" && e.button !== 0)
            return;
        if (this.open) {
            if (this.pinned)
                this.closeWheel();
            return;
        }
        if (this.pointerId != null)
            return;
        e.preventDefault();

        this.pointerId = e.pointerId;
        try {
            this.element.setPointerCapture(e.pointerId);
        } catch {
            // capture is a nicety; the gesture still works without it
        }

        this.pressX = e.clientX;
        this.pressY = e.clientY;
        this.pressStart = performance.now();
        this.pressMoved = false;
        this.puckDragging = false;
        const p = this.toLocal(e.clientX, e.clientY);
        this.grabX = p.x - this.x;
        this.grabY = p.y - this.y;

        this.clearLongPress();
        this.longPressTimer = window.setTimeout(() => {
            this.longPressTimer = null;
            this.openWheel(false);
            this.setHover(this.hitTest(this.pressX, this.pressY));
        }, LONG_PRESS_MS);
    }

    private onPointerMove(e: PointerEvent): void {
        if (this.pointerId !== e.pointerId)
            return;
        const dx = e.clientX - this.pressX;
        const dy = e.clientY - this.pressY;
        if (!this.pressMoved && dx * dx + dy * dy > DRAG_THRESHOLD * DRAG_THRESHOLD) {
            this.pressMoved = true;
            this.clearLongPress();
            if (!this.open) {
                this.puckDragging = true;
                this.element.classList.add("is-dragging");
            }
        }
        if (this.open) {
            this.setHover(this.hitTest(e.clientX, e.clientY));
            this.updateNeedle(e.clientX, e.clientY);
            return;
        }
        if (this.puckDragging) {
            const p = this.toLocal(e.clientX, e.clientY);
            this.x = p.x - this.grabX;
            this.y = p.y - this.grabY;
            this.updatePosition();
        }
    }

    private onPointerUp(e: PointerEvent): void {
        if (this.pointerId !== e.pointerId)
            return;
        this.pointerId = null;
        this.clearLongPress();
        this.releasePointer(e.pointerId);

        if (this.open) {
            // a hold that ends on a wedge arms that part; ending anywhere else (including
            // back on the puck) just puts the dial away
            const index = this.pinned ? -1 : this.hitTest(e.clientX, e.clientY);
            this.puckDragging = false;
            this.element.classList.remove("is-dragging");
            if (index >= 0)
                this.activate(index);
            else
                this.closeWheel();
            return;
        }

        const wasDrag = this.puckDragging;
        this.puckDragging = false;
        this.element.classList.remove("is-dragging");
        if (wasDrag) {
            this.savePosition();
            return;
        }
        if (!this.pressMoved)
            this.selectMode();
    }

    private onPointerCancel(e: PointerEvent): void {
        if (this.pointerId !== e.pointerId)
            return;
        this.pointerId = null;
        this.clearLongPress();
        this.releasePointer(e.pointerId);
        this.puckDragging = false;
        this.element.classList.remove("is-dragging");
        // a cancel is the browser taking the touch away (a callout, a system gesture), not the
        // finger leaving.  The finger is still on the knob, so the dial must not go away: an open
        // one stays up and becomes tappable, and a hold that was already long enough still opens
        // it, since the timer that would have done so has just been cleared.
        if (this.open) {
            this.pinWheel();
            return;
        }
        if (!this.pressMoved && performance.now() - this.pressStart >= LONG_PRESS_MS)
            this.openWheel(true);
    }

    private releasePointer(pointerId: number): void {
        try {
            if (this.element.hasPointerCapture(pointerId))
                this.element.releasePointerCapture(pointerId);
        } catch {
            // already gone
        }
    }

    private clearLongPress(): void {
        if (this.longPressTimer != null) {
            window.clearTimeout(this.longPressTimer);
            this.longPressTimer = null;
        }
    }

    private onPuckKeyDown(e: KeyboardEvent): void {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (e.shiftKey) {
                if (this.open)
                    this.closeWheel();
                else
                    this.openWheel(true);
            } else {
                this.selectMode();
            }
        } else if (e.key === "Escape" && this.open) {
            this.closeWheel();
            e.preventDefault();
        } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !this.open) {
            // a keyboard user can still move the puck out of the way
            e.preventDefault();
            this.y += (e.key === "ArrowUp" ? -24 : 24);
            this.updatePosition();
            this.savePosition();
        }
    }

    private readonly onDocumentPointerDown = (e: PointerEvent): void => {
        const t = e.target as Node | null;
        if (t != null && (this.wheel.contains(t) || this.element.contains(t)))
            return;
        this.closeWheel();
    };

    private readonly onDocumentKeyDown = (e: KeyboardEvent): void => {
        if (e.key === "Escape") {
            this.closeWheel();
            this.element.focus();
        }
    };

    // --- mode switching ---------------------------------------------------

    private selectMode(): void {
        const ui = UIManager.theUI;
        if (ui == null)
            return;
        ui.setMouseMode(MouseManager.MODE_SELECT);
        ui.mouseModeStr = "Select";
        ui.updateToolbar();
        ui.mouse.tempMouseMode = ui.mouse.mouseMode;
    }

    private activate(index: number): void {
        const ui = UIManager.theUI;
        if (ui == null)
            return;
        const cls = PARTS[index].cls;
        this.closeWheel();
        if (ui.isReadOnly() || CirSim.dialogShowing != null)
            return;
        // same sequence the Draw menu uses: load the class, set the mode string so the
        // toolbar label and the highlighted button stay in sync, then arm the canvas
        ui.setMouseMode(MouseManager.MODE_ADD_ELM);
        ui.mouseModeStr = cls;
        CirSim.preloadClass(cls);
        ui.updateToolbar();
        ui.mouse.tempMouseMode = ui.mouse.mouseMode;
    }

    // --- position memory --------------------------------------------------

    private savePosition(): void {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ x: this.x, y: this.y }));
        } catch {
            // private mode / storage disabled: the puck just starts at the default corner
        }
    }

    private restorePosition(): void {
        let saved: { x: number, y: number } | null = null;
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (raw != null) {
                const p = JSON.parse(raw);
                if (typeof p?.x === "number" && typeof p?.y === "number")
                    saved = { x: p.x, y: p.y };
            }
        } catch {
            saved = null;
        }
        if (saved != null) {
            this.x = saved.x;
            this.y = saved.y;
            this.needsDefaultCorner = false;
            return;
        }
        // no memory yet: the default corner (bottom left -- the right edge belongs to the part
        // sidebar on a desktop, and the thumb reaches the left corner on a phone) is applied
        // by the first updatePosition(), once the panel actually has a size
        this.needsDefaultCorner = true;
    }
}
