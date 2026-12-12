// The floating parts dial: a tap is the select tool, a press-and-hold spins the beginner
// parts out around the finger, and letting go over one of them arms that part.
import { test, expect } from "./fixtures";

test.use({ viewport: { width: 1400, height: 900 } });

const puck = ".partPuck";

async function puckBox(page: any) {
    const r = await page.locator(puck).boundingBox();
    if (r == null) throw new Error("the puck is not on screen");
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height };
}

// presses the puck, holds long enough for the dial, then releases at an offset from the
// centre.  Playwright's mouse has no long-press helper, so the hold is explicit.
async function holdAndRelease(page: any, cx: number, cy: number, dx: number, dy: number) {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.move(cx + dx, cy + dy, { steps: 6 });
    await page.mouse.up();
}

test.describe("the floating parts dial", () => {
    test("floats over the canvas and stays inside it", async ({ sim, page }) => {
        const b = await puckBox(page);
        // small enough to leave the circuit visible, big enough to hit
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.width).toBeLessThanOrEqual(52);
        expect(b.height).toBe(b.width);

        const inside = await page.evaluate(() => {
            const p = document.querySelector(".partPuck")!.getBoundingClientRect();
            const c = document.querySelector(".canvasWrapper")!.getBoundingClientRect();
            return { left: p.left >= c.left, right: p.right <= c.right,
                     top: p.top >= c.top, bottom: p.bottom <= c.bottom };
        });
        expect(inside).toEqual({ left: true, right: true, top: true, bottom: true });

        // the dial itself is hidden until it is opened
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
        expect(await page.locator(".partPuckItem").count()).toBe(8);
    });

    test("a tap puts the editor in select mode", async ({ sim, page }) => {
        await page.keyboard.press("r");            // arm something else first
        await page.waitForTimeout(150);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).not.toBe("Select");

        const b = await puckBox(page);
        await page.mouse.click(b.x, b.y);
        await page.waitForTimeout(150);

        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe("Select");
        expect(await page.evaluate(() => (window as any).__app.ui.mouse.mouseMode)).toBe(6);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
    });

    test("a hold opens the dial and releasing on a wedge arms that part", async ({ sim, page }) => {
        const b = await puckBox(page);
        await page.mouse.move(b.x, b.y);
        await page.mouse.down();
        await page.waitForTimeout(700);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);

        // the first wedge sits straight up, so a short move north hovers the source
        await page.mouse.move(b.x, b.y - 90, { steps: 6 });
        await expect(page.locator(".partPuckItem.is-hover")).toHaveCount(1);
        // the chip repeats the menu label, so it reads the same as the mode line afterwards
        expect(await page.locator(".partPuckCaption").innerText()).toBe("Add Voltage Source (2-terminal)");

        await page.mouse.up();
        await page.waitForTimeout(150);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe("DCVoltageElm");
        expect(await page.evaluate(() => (window as any).__app.ui.mouse.mouseMode)).toBe(0);
    });

    test("releasing without leaving the puck closes the dial and changes nothing", async ({ sim, page }) => {
        await page.keyboard.press("s");            // select, so a stray mode change would show
        await page.waitForTimeout(150);
        const before = await page.evaluate(() => (window as any).__app.ui.mouseModeStr);

        const b = await puckBox(page);
        await page.mouse.move(b.x, b.y);
        await page.mouse.down();
        await page.waitForTimeout(700);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);
        await page.mouse.up();
        await page.waitForTimeout(150);

        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe(before);
    });

    test("dragging the puck moves it and the spot is remembered", async ({ sim, page }) => {
        const b = await puckBox(page);
        await page.mouse.move(b.x, b.y);
        await page.mouse.down();
        await page.waitForTimeout(80);
        await page.mouse.move(b.x + 120, b.y - 160, { steps: 10 });
        await page.mouse.up();
        await page.waitForTimeout(150);

        const after = await puckBox(page);
        expect(Math.round(after.x - b.x)).toBeGreaterThan(80);
        expect(Math.round(after.y - b.y)).toBeLessThan(-100);
        // the dial never opened: a drag is a move, not a hold
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);

        await page.reload();
        await page.waitForFunction(() => (window as any).__app?.mouse != null);
        const reloaded = await puckBox(page);
        expect(Math.abs(reloaded.x - after.x)).toBeLessThan(2);
        expect(Math.abs(reloaded.y - after.y)).toBeLessThan(2);
    });

    test("a part armed from the dial can be dragged onto the circuit", async ({ sim, page }) => {
        const b = await puckBox(page);
        await holdAndRelease(page, b.x, b.y, 0, -90);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe("DCVoltageElm");

        await sim.drag(200, 200, 200, 320);
        const elms = await sim.elements();
        expect(elms.map(e => e.type)).toContain("DCVoltageElm");
    });

    test("the dial is not offered while the circuit is read-only", async ({ sim, page }) => {
        await page.evaluate(() => (window as any).__app.ui.menus.noEditCheckItem.setState(true));
        const b = await puckBox(page);
        await page.mouse.move(b.x, b.y);
        await page.mouse.down();
        await page.waitForTimeout(700);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
        await page.mouse.up();
    });

    test("the hover caption stays inside the panel from the far corner", async ({ sim, page }) => {
        const b = await puckBox(page);
        await page.mouse.move(b.x, b.y);
        await page.mouse.down();
        await page.waitForTimeout(80);
        await page.mouse.move(1390, 890, { steps: 10 });
        await page.mouse.up();
        await page.waitForTimeout(150);

        const c = await puckBox(page);
        // the puck is free to sit right against the edge: no clamp pushes it back in
        expect(c.x).toBeGreaterThan(1400 - 120);

        await page.mouse.move(c.x, c.y);
        await page.mouse.down();
        await page.waitForTimeout(700);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);

        const outside: string[] = [];
        for (let i = 0; i < 8; i++) {
            const a = (-90 + i * 45) * Math.PI / 180;
            await page.mouse.move(c.x + Math.cos(a) * 100, c.y + Math.sin(a) * 100, { steps: 4 });
            await page.waitForTimeout(60);
            const bad = await page.evaluate(() => {
                const chip = document.querySelector(".partPuckCaption")!.getBoundingClientRect();
                const panel = document.querySelector(".layoutPanel")!.getBoundingClientRect();
                const fits = chip.left >= panel.left - 1 && chip.right <= panel.right + 1 &&
                    chip.top >= panel.top - 1 && chip.bottom <= panel.bottom + 1 &&
                    chip.left >= -1 && chip.right <= window.innerWidth + 1 &&
                    chip.top >= -1 && chip.bottom <= window.innerHeight + 1;
                return fits ? "" : (document.querySelector(".partPuckCaption") as HTMLElement).innerText +
                    " " + [chip.left, chip.right, chip.top, chip.bottom].map(Math.round).join(",");
            });
            if (bad) outside.push(bad);
        }
        await page.mouse.up();

        expect(outside).toEqual([]);
    });

    test("a short hold is enough to open the dial", async ({ sim, page }) => {
        const b = await puckBox(page);
        await page.mouse.move(b.x, b.y);
        await page.mouse.down();
        // the old delay was 420ms; the dial is small and still, so 300ms must be plenty
        await page.waitForTimeout(300);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);
        await page.mouse.up();
    });

    test("the puck can be parked anywhere, past the panel edge", async ({ sim, page }) => {
        const b = await puckBox(page);
        await page.mouse.move(b.x, b.y);
        await page.mouse.down();
        await page.waitForTimeout(80);
        // drag it into the bottom-right corner, right against the edge
        await page.mouse.move(1392, 892, { steps: 12 });
        await page.mouse.up();
        await page.waitForTimeout(150);

        const after = await puckBox(page);
        // no edge limit pushes it back: it sits at the corner it was dropped in
        expect(after.x).toBeGreaterThan(1400 - 60);
        expect(after.y).toBeGreaterThan(900 - 60);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
    });

    test("a right click opens the dial so it can also be used without a hold", async ({ sim, page }) => {
        const b = await puckBox(page);
        await page.mouse.click(b.x, b.y, { button: "right" });
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);

        // pinned: clicking a wedge picks it, and the dial closes behind it
        await page.locator(".partPuckItem").nth(3).click();
        await page.waitForTimeout(150);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe("LampElm");
    });
});

// A finger cannot hover, so the dial is driven by the press itself: hold, slide out to a
// wedge, let go.  This is the whole reason the gesture is pointer-based.
test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("the puck is thumb-sized and a hold opens the dial", async ({ sim, page }) => {
        const b = await puckBox(page);
        expect(b.width).toBeGreaterThanOrEqual(44);

        // a real touch sequence: press, hold past the long-press delay, slide to a wedge
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x: Math.round(b.x), y: Math.round(b.y) }],
        });
        await page.waitForTimeout(700);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);

        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: Math.round(b.x), y: Math.round(b.y - 100) }],
        });
        await page.waitForTimeout(100);
        await expect(page.locator(".partPuckItem.is-hover")).toHaveCount(1);

        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(150);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe("DCVoltageElm");
    });

    test("a tap on the puck is select mode, not a scroll or a zoom", async ({ sim, page }) => {
        const b = await puckBox(page);
        await page.touchscreen.tap(b.x, b.y);
        await page.waitForTimeout(150);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe("Select");
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
    });

    test("the dial stays open for as long as the finger stays down", async ({ sim, page }) => {
        const b = await puckBox(page);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x: Math.round(b.x), y: Math.round(b.y) }],
        });
        // the long press fires on its own timer; after that a still finger must not be read as
        // a long press by the browser -- no callout, no context menu, nothing that shuts the
        // dial it just opened
        await page.waitForTimeout(400);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);
        for (let i = 0; i < 10; i++) {
            await page.waitForTimeout(200);
            expect(await page.locator(".partPuckWheel.is-open").count()).toBe(1);
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(150);
        // released on the knob itself: nothing is armed, the dial just goes away
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
    });

    test("a native context menu during the hold does not shut the dial", async ({ sim, page }) => {
        const b = await puckBox(page);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x: Math.round(b.x), y: Math.round(b.y) }],
        });
        await page.waitForTimeout(400);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);

        // what Android sends when its own long-press timer wins the race
        await page.evaluate(() => document.querySelector(".partPuck")!.dispatchEvent(
            new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
        await page.waitForTimeout(150);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(1);

        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(150);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
    });

    test("a cancelled touch leaves the dial up so it can still be tapped", async ({ sim, page }) => {
        const b = await puckBox(page);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x: Math.round(b.x), y: Math.round(b.y) }],
        });
        await page.waitForTimeout(400);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);

        // the browser takes the touch away (a system gesture, a callout): the dial stays, since
        // the finger is still there and the wedges have to stay reachable
        await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
        await page.waitForTimeout(200);
        await expect(page.locator(".partPuckWheel.is-open")).toHaveCount(1);

        await page.locator(".partPuckItem").nth(3).click();
        await page.waitForTimeout(150);
        expect(await page.locator(".partPuckWheel.is-open").count()).toBe(0);
        expect(await page.evaluate(() => (window as any).__app.ui.mouseModeStr)).toBe("LampElm");
    });
});

