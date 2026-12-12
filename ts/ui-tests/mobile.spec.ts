// The phone arrangement: the sidebar hides behind a tab, the toolbar holds only the editing
// actions, menus take the full width, and every popup has to stay inside the screen.
import { test, expect } from "./fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// Opening a circuit through a startCircuit parameter turns the toolbar off (it is meant
// for embedded viewers), so switch it back on for the layout tests.
test.beforeEach(async ({ sim, page }) => {
    await page.evaluate(() => {
        const app = (window as any).__app;
        app.ui.menus.toolbarCheckItem.setState(true);
        app.ui.setToolbar();
    });
});

// every box we place must be inside the visible area, not just the window
async function boxes(page: any) {
    return page.evaluate(() => {
        const box = (el: Element | null) => {
            if (el == null) return null;
            const r = el.getBoundingClientRect();
            if (r.width === 0 && r.height === 0) return null;
            return { left: Math.round(r.left), top: Math.round(r.top),
                     right: Math.round(r.right), bottom: Math.round(r.bottom),
                     width: Math.round(r.width), height: Math.round(r.height) };
        };
        const ui = (window as any).__app.ui;
        return {
            width: window.innerWidth, height: window.innerHeight,
            toolbar: box(document.querySelector(".mainToolbar")),
            sidebar: box(document.getElementById("painel")),
            canvas: box(document.querySelector(".canvasWrapper")),
            sideTab: box(document.querySelector(".triggerLabel")),
            menuButton: box(document.querySelector(".toptriggerlabel")),
            icon: box(document.querySelector(".tbIcon")),
            canvasWidth: ui.canvasWidth, canvasHeight: ui.canvasHeight,
        };
    });
}

test("the sidebar is a drawer that starts below the toolbar", async ({ sim, page }) => {
    const b = await boxes(page);
    // the drawer is closed: no room taken from the canvas
    expect(b.sidebar!.width).toBe(0);
    expect(b.canvas!.width).toBe(b.width);
    expect(b.canvas!.top).toBe(b.toolbar!.bottom);
    expect(b.canvasWidth).toBe(b.width);
    // both tabs are reachable and big enough for a finger
    expect(b.menuButton!.width).toBeGreaterThanOrEqual(30);
    expect(b.sideTab!.height).toBeGreaterThanOrEqual(44);
    expect(b.icon!.width).toBeGreaterThanOrEqual(44);

    await page.locator(".triggerLabel").tap();
    await page.waitForTimeout(1200);   // the drawer slides open over a second
    const open = await boxes(page);
    expect(open.sidebar!.width).toBeGreaterThanOrEqual(128);
    // it slides over the canvas, below the menu bar and the toolbar
    expect(open.sidebar!.top).toBe(open.toolbar!.bottom);
    expect(open.sidebar!.bottom).toBeLessThanOrEqual(open.height);
    // and the canvas keeps its full width while it is open
    expect(open.canvasWidth).toBe(open.width);
});

test("touching the canvas closes the drawer and the menu", async ({ sim, page }) => {
    await page.locator(".triggerLabel").tap();
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => (document.getElementById("trigger") as HTMLInputElement).checked)).toBe(true);

    const box = (await sim.canvas.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    expect(await page.evaluate(() => (document.getElementById("trigger") as HTMLInputElement).checked)).toBe(false);
});

test("the toolbar fits the screen instead of scrolling sideways", async ({ sim, page }) => {
    const strip = await page.evaluate(() => {
        const tb = document.querySelector(".mainToolbar")!;
        const icons = [...tb.querySelectorAll(".tbIcon")].filter((e) => getComputedStyle(e).display !== "none");
        return { scrollWidth: tb.scrollWidth, clientWidth: tb.clientWidth, overflowX: getComputedStyle(tb).overflowX,
                 count: icons.length,
                 clipped: icons.filter((e) => e.getBoundingClientRect().right > innerWidth).length };
    });
    // the phone strip no longer has anything to scroll to, so nothing is cut off either
    expect(strip.count).toBe(7);
    expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth);
    expect(strip.clipped).toBe(0);
    // it still pans if a narrower screen ever overflows it
    expect(strip.overflowX).toBe("auto");
    // and the parts are still within reach, from the dial over the canvas
    expect(await page.locator(".partPuck").count()).toBe(1);
});

test("a menu dropdown fills the screen and scrolls", async ({ sim, page }) => {
    await page.locator(".toptriggerlabel").tap();
    await page.locator('xpath=//td[contains(@class,"gwt-MenuItem")][normalize-space(text())="File"]').tap();
    const dd = await page.evaluate(() => {
        const el = document.querySelector(".menuDropdown")!;
        const r = el.getBoundingClientRect();
        const item = el.querySelector(".menuItem");
        return { left: Math.round(r.left), width: Math.round(r.width), top: Math.round(r.top),
                 maxHeight: r.height, scrollable: el.scrollHeight > el.clientHeight,
                 itemHeight: item ? Math.round(item.getBoundingClientRect().height) : 0,
                 vw: innerWidth };
    });
    expect(dd.width).toBe(dd.vw);
    expect(dd.itemHeight).toBeGreaterThanOrEqual(40);
    expect(dd.maxHeight).toBeLessThanOrEqual(dd.vw + 400);
});

test("the element editor dialog fits the screen and does not zoom on focus", async ({ sim, page }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await page.keyboard.press("Escape");
    await sim.dblclick(144, 96);
    await expect(sim.dialog).toBeVisible();

    const box = await page.evaluate(() => {
        const d = document.querySelector("dialog.circuitDialog[open]")!;
        const r = d.getBoundingClientRect();
        const input = d.querySelector("input")!;
        return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top),
                 bottom: Math.round(r.bottom), width: Math.round(r.width),
                 inputFont: getComputedStyle(input).fontSize, vw: innerWidth, vh: innerHeight };
    });
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(box.vw);
    // 16px or more, otherwise iOS zooms the page when the field gets focus
    expect(parseFloat(box.inputFont)).toBeGreaterThanOrEqual(16);
    // a touch target, not a 13px row
    const ok = await sim.dialog.getByRole("button", { name: "OK" }).boundingBox();
    expect(ok!.height).toBeGreaterThanOrEqual(40);
});

test("the command palette fits the screen", async ({ sim, page }) => {
    // '/' opens the palette (see UIManager.onKeyPress)
    await page.keyboard.press("/");
    await expect(page.locator(".command-palette")).toBeVisible();
    const box = await page.evaluate(() => {
        const p = document.querySelector(".command-palette") as HTMLElement;
        const r = p.getBoundingClientRect();
        return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top),
                 width: Math.round(r.width), vw: innerWidth, vh: innerHeight };
    });
    expect(box.width).toBeLessThanOrEqual(box.vw - 8);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(box.vw);
});

test("a long press on the canvas opens the element menu inside the screen", async ({ sim, page }) => {
    const box = (await sim.canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart", touchPoints: [{ x: box.x + box.width - 20, y: box.y + box.height - 20 }] });
    await page.waitForTimeout(700);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    const menu = await page.evaluate(() => {
        const el = document.querySelector(".elmContextMenu");
        if (el == null) return null;
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left), right: Math.round(r.right),
                 top: Math.round(r.top), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight };
    });
    expect(menu).not.toBeNull();
    expect(menu!.left).toBeGreaterThanOrEqual(0);
    expect(menu!.right).toBeLessThanOrEqual(menu!.vw);
    expect(menu!.top).toBeGreaterThanOrEqual(0);
    expect(menu!.bottom).toBeLessThanOrEqual(menu!.vh);
});

// A finger has no right-click, so a plain tap has to reach the properties editor the way
// a mouse click does, and the gestures that mean something else must not also open it.
test("a tap on an element opens its editor and a second tap closes it", async ({ sim, page }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await page.keyboard.press("Escape");
    const box = (await sim.canvas.boundingBox())!;
    const tap = async (x: number, y: number) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(400);
    };
    const open = () => page.evaluate(() => document.querySelector("dialog.circuitDialog[open]") != null);
    await tap(box.x + 144, box.y + 96);
    expect(await open()).toBe(true);
    await tap(box.x + 144, box.y + 96);
    expect(await open()).toBe(false);
});

// A finger cannot drag an element out to its size, so a tap on the canvas has to drop the
// element at its default length instead of throwing it away as a zero-length creation.
test("a tap on the canvas places the selected element at its default size", async ({ sim, page }) => {
    await page.evaluate(() => {
        const app = (window as any).__app;
        app.ui.setMouseMode(0);
        app.ui.mouseModeStr = "ResistorElm";
        app.mouse.tempMouseMode = 0;
    });
    const box = (await sim.canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + 120, y: box.y + 300 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
    const made = await page.evaluate(() => {
        const elm = (window as any).__app.elmList[0];
        return elm == null ? null : { cls: elm.constructor.name, length: Math.hypot(elm.x2 - elm.x, elm.y2 - elm.y) };
    });
    expect(made).not.toBeNull();
    expect(made!.cls).toBe("ResistorElm");
    expect(made!.length).toBeGreaterThanOrEqual(32);
});

test("a long press opens the context menu, not the editor", async ({ sim, page }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await page.keyboard.press("Escape");
    const box = (await sim.canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + 144, y: box.y + 96 }] });
    await page.waitForTimeout(800);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
    const state = await page.evaluate(() => ({
        menu: document.querySelector(".elmContextMenu") != null,
        editor: document.querySelector("dialog.circuitDialog[open]") != null,
    }));
    expect(state.menu).toBe(true);
    expect(state.editor).toBe(false);
});

// A phone has neither a Delete key nor a right-click menu, so a second tap on the same
// control removes it -- and, being an edit, it can be undone.
test("a double tap on an element deletes it", async ({ sim, page }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await page.keyboard.press("Escape");
    const box = (await sim.canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const tap = async () => {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + 144, y: box.y + 96 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const count = () => page.evaluate(() => (window as any).__app.elmList.length);
    const editorOpen = () => page.evaluate(() => document.querySelector("dialog.circuitDialog[open]") != null);

    expect(await count()).toBe(1);
    await tap();
    await page.waitForTimeout(120);
    await tap();
    await page.waitForTimeout(300);

    expect(await count()).toBe(0);
    expect(await editorOpen()).toBe(false);

    await page.evaluate(() => (window as any).__app.commands.menuPerformed("key", "undo"));
    await page.waitForTimeout(250);
    expect(await count()).toBe(1);
});

test("taps on two different spots in quick succession do not delete anything", async ({ sim, page }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await page.keyboard.press("Escape");
    const box = (await sim.canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const tap = async (x: number, y: number) => {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const count = () => page.evaluate(() => (window as any).__app.elmList.length);

    await tap(box.x + 144, box.y + 96);
    await page.waitForTimeout(120);
    await tap(box.x + 144, box.y + 260);
    await page.waitForTimeout(300);
    expect(await count()).toBe(1);
});

// The editor covers the part it describes on a phone, so opening it on the first tap meant
// the second tap of a double tap landed on the dialog instead of the element.  It waits out
// the double-tap window now, and the double tap reaches the part again.
test("the editor waits, so a quick double tap still deletes", async ({ sim, page }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await page.keyboard.press("Escape");
    const box = (await sim.canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const tap = async () => {
        await cdp.send("Input.dispatchTouchEvent",
            { type: "touchStart", touchPoints: [{ x: box.x + 144, y: box.y + 96 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const open = () => page.evaluate(() => document.querySelector("dialog.circuitDialog[open]") != null);
    const count = () => page.evaluate(() => (window as any).__app.elmList.length);

    await tap();
    // the first tap alone must not have covered the element yet
    await page.waitForTimeout(80);
    expect(await open()).toBe(false);
    await tap();
    await page.waitForTimeout(600);
    expect(await count()).toBe(0);
    expect(await open()).toBe(false);
});

test("a lone tap still opens the editor, just after the double-tap window", async ({ sim, page }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await page.keyboard.press("Escape");
    const box = (await sim.canvas.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent",
        { type: "touchStart", touchPoints: [{ x: box.x + 144, y: box.y + 96 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => document.querySelector("dialog.circuitDialog[open]") != null)).toBe(true);
});

// The whole strip is a desktop shortcut bar: the zoom buttons (a phone pinches), the part
// icons (they are in the Draw menu, the component search and the parts dial) and the
// advanced parts at the right end.  A phone strip that carried them was a long sideways
// scroll for a handful of parts, so what is left is the editing actions alone.
test("the phone toolbar holds only the editing actions", async ({ sim, page }) => {
    const shown = await page.evaluate(() => {
        const bar = document.querySelector(".mainToolbar") as HTMLElement;
        return Array.from(bar.children)
            .filter((c) => getComputedStyle(c).display !== "none")
            .map((c) => (c as HTMLElement).title || "");
    });
    expect(shown).toEqual(["Undo", "Redo", "Cut", "Copy", "Paste", "Duplicate", "Find Component/Command..."]);
    for (const gone of ["Zoom In", "Zoom Out", "Zoom 100%",
                        "Add Wire", "Add Resistor", "Add Ground", "Add Capacitor", "Add Inductor",
                        "Add Diode", "Add Voltage Source (2-terminal)", "Add Voltage Source (1-terminal)",
                        "Add Switch", "Add Op Amp (ideal, - on top)", "Add Transistor (bipolar, NPN)",
                        "Add MOSFET (N-Channel)", "Add Inverter", "Add AND Gate"])
        expect(shown).not.toContain(gone);
    // no leftover divider, and no clipped mode label at the right edge
    const leftovers = await page.evaluate(() => {
        const visible = (sel: string) => [...document.querySelectorAll(sel)]
            .filter((e) => getComputedStyle(e).display !== "none").length;
        return { separators: visible(".mainToolbar .tbSeparator"), modeLabels: visible(".tbModeLabel") };
    });
    expect(leftovers).toEqual({ separators: 0, modeLabels: 0 });
});

// The variant palettes (capacitor, voltage source, switch, gates) are desktop-only now, but a
// narrow window still has them, and a palette opened near the right edge used to hang off it.
test.describe("on a narrow desktop window", () => {
    test.use({ viewport: { width: 620, height: 800 }, hasTouch: false, isMobile: false });

    test("the rightmost variant palette stays on screen", async ({ sim, page }) => {
        await page.evaluate(() => { document.querySelector(".mainToolbar")!.scrollLeft = 99999; });
        const last = await page.evaluate(() => {
            const icons = [...document.querySelectorAll(".mainToolbar .tbIcon")]
                .filter((e) => getComputedStyle(e).display !== "none");
            const r = icons[icons.length - 1].getBoundingClientRect();
            return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2),
                     title: (icons[icons.length - 1] as HTMLElement).title };
        });
        expect(last.title).toBe("Add AND Gate");
        await page.mouse.move(last.x, last.y);
        await page.waitForTimeout(400);
        const palette = await page.evaluate(() => {
            const pc = [...document.querySelectorAll(".palette-container")]
                .find(e => (e as HTMLElement).style.display !== "none");
            if (pc == null) return null;
            const r = pc.getBoundingClientRect();
            return { left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom),
                     vw: innerWidth, vh: innerHeight };
        });
        expect(palette).not.toBeNull();
        expect(palette!.left).toBeGreaterThanOrEqual(0);
        expect(palette!.right).toBeLessThanOrEqual(palette!.vw);
        expect(palette!.bottom).toBeLessThanOrEqual(palette!.vh);
    });
});

// A phone has no keyboard, so the shortcut hints only squeezed the labels of a narrow panel.
test("the phone menu does not show keyboard shortcuts", async ({ sim, page }) => {
    await page.locator(".toptriggerlabel").tap();
    await page.waitForTimeout(200);
    await page.locator('xpath=//td[contains(@class,"gwt-MenuItem")][normalize-space(text())="File"]').tap();
    await page.waitForTimeout(200);
    const hints = await page.evaluate(() => {
        const all = Array.from(document.querySelectorAll("td.gwt-MenuItem.open .shortcutHint"));
        return { total: all.length,
                 visible: all.filter((h) => getComputedStyle(h).display !== "none").length,
                 labels: Array.from(document.querySelectorAll("td.gwt-MenuItem.open > .menuDropdown > li.menuItem"))
                     .slice(0, 3).map((l) => (l as HTMLElement).innerText.trim()) };
    });
    // the hints are still in the DOM (the desktop layout uses them), just not shown
    expect(hints.total).toBeGreaterThan(0);
    expect(hints.visible).toBe(0);
    expect(hints.labels[0]).toBe("New Blank Circuit");
});

// A third level expands inline, below the row that was tapped, inside a panel that only shows
// a few rows -- so it used to open past the bottom edge and look like nothing had happened.
test("a third-level submenu is scrolled into view on a phone", async ({ sim, page }) => {
    await page.locator(".toptriggerlabel").tap();
    await page.waitForTimeout(200);
    await page.locator('xpath=//td[contains(@class,"gwt-MenuItem")][normalize-space(text())="Circuits"]').tap();
    await page.waitForTimeout(200);
    await page.locator("td.gwt-MenuItem.open > .menuDropdown > li.hasSubmenu")
        .filter({ hasText: "Logic Families" }).first().tap();
    await page.waitForTimeout(300);
    await page.locator("li.hasSubmenu.open > .menuDropdown > li.hasSubmenu")
        .filter({ hasText: "TTL" }).first().tap();
    await page.waitForTimeout(500);

    const probe = await page.evaluate(() => {
        const open = Array.from(document.querySelectorAll("li.hasSubmenu.open"));
        const sub = open[open.length - 1].querySelector(":scope > .menuDropdown") as HTMLElement;
        const panel = document.querySelector("td.gwt-MenuItem.open > .menuDropdown") as HTMLElement;
        const sr = sub.getBoundingClientRect(), pr = panel.getBoundingClientRect();
        const first = sub.querySelector("li.menuItem") as HTMLElement;
        const fr = first.getBoundingClientRect();
        const hit = document.elementFromPoint(Math.round(fr.left + fr.width / 2),
            Math.round(fr.top + fr.height / 2));
        return { labels: Array.from(sub.children).map((c) => (c as HTMLElement).innerText.trim()),
                 inView: sr.top >= pr.top && sr.bottom <= pr.bottom,
                 hittable: hit != null && sub.contains(hit),
                 scrollsSideways: panel.scrollWidth > panel.clientWidth + 1 };
    });
    expect(probe.labels).toEqual(["TTL Inverter", "TTL NAND", "TTL NOR", "Fan-Out"]);
    expect(probe.inView).toBe(true);
    expect(probe.hittable).toBe(true);
    expect(probe.scrollsSideways).toBe(false);
});
