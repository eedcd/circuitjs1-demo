import { test, expect } from "./fixtures";

test("Edit > Undo from the menu bar", async ({ sim }) => {
    await sim.draw("r", 96, 96, 192, 96);
    await sim.menu("Edit", "Undo");
    expect(await sim.elements()).toHaveLength(0);
});

test.describe("with a circuit loaded", () => {
    test.use({ circuit: "$ 1 5.0E-6 10 50 5.0\nr 256 176 256 304 0 100.0\nw 256 304 256 336 1\n" });

    test("starts with the circuit's elements", async ({ sim }) => {
        expect((await sim.elements()).map(e => e.type)).toEqual(["ResistorElm", "WireElm"]);
    });

    test("right-click opens the element's context menu", async ({ sim, page }) => {
        await sim.click(256, 240, { button: "right" });
        await expect(page.getByText("Edit...", { exact: false }).first()).toBeVisible();
    });
});

const paletteShowing = (page: import("@playwright/test").Page) =>
    page.evaluate(() => !!(window as any).__app.constructor.commandPalette?.isShowing());

test("double-tapping Shift opens the command palette", async ({ sim, page }) => {
    await page.keyboard.press("Shift");
    await page.keyboard.press("Shift");
    expect(await paletteShowing(page)).toBe(true);
});

test("a Shift shortcut followed quickly by Shift isn't a double tap", async ({ sim, page }) => {
    await page.keyboard.press("Shift+W");
    await page.keyboard.press("Shift");
    expect(await paletteShowing(page)).toBe(false);
});

test("two Shift shortcuts in quick succession aren't a double tap", async ({ sim, page }) => {
    await page.keyboard.press("Shift+W");
    await page.keyboard.press("Shift+V");
    expect(await paletteShowing(page)).toBe(false);
});

test("a shift-drag followed quickly by Shift isn't a double tap", async ({ sim, page }) => {
    await page.keyboard.down("Shift");
    await sim.drag(96, 96, 192, 96);
    await page.keyboard.up("Shift");
    await page.keyboard.press("Shift");
    expect(await paletteShowing(page)).toBe(false);
});

test("a click between two Shift taps means they aren't a double tap", async ({ sim, page }) => {
    await page.keyboard.press("Shift");
    await sim.click(96, 96);
    await page.keyboard.press("Shift");
    expect(await paletteShowing(page)).toBe(false);
});

// The Circuits menu is the deep one: category, then family, then the circuits themselves.
// A third level used to be laid out inside the panel that holds it, which clips its content
// (a long submenu caps its height and scrolls) -- so it came out blank, and made the panel
// scroll sideways.
test.describe("a three-level menu", () => {
    async function openThirdLevel(page: any) {
        await page.locator('xpath=//td[contains(@class,"gwt-MenuItem")][normalize-space(text())="Circuits"]').click();
        await page.waitForTimeout(150);
        await page.locator("td.gwt-MenuItem.open > .menuDropdown > li.hasSubmenu")
            .filter({ hasText: "Logic Families" }).first().click();
        await page.waitForTimeout(150);
        await page.locator("li.hasSubmenu.open > .menuDropdown > li.hasSubmenu")
            .filter({ hasText: "TTL" }).first().click();
        await page.waitForTimeout(200);
    }

    test("is visible and clickable, not clipped by the panel it sits in", async ({ sim, page }) => {
        await openThirdLevel(page);
        const probe = await page.evaluate(() => {
            const open = Array.from(document.querySelectorAll("li.hasSubmenu.open"));
            const sub = open[open.length - 1].querySelector(":scope > .menuDropdown") as HTMLElement;
            const first = sub.querySelector("li.menuItem") as HTMLElement;
            const r = first.getBoundingClientRect();
            const hit = document.elementFromPoint(Math.round(r.left + r.width / 2),
                Math.round(r.top + r.height / 2));
            return {
                levels: open.length,
                labels: Array.from(sub.children).map((c) => (c as HTMLElement).innerText.trim()),
                hittable: hit != null && sub.contains(hit),
                onScreen: r.left >= 0 && r.top >= 0 &&
                    r.right <= window.innerWidth && r.bottom <= window.innerHeight,
            };
        });
        expect(probe.levels).toBe(2);
        expect(probe.labels).toEqual(["TTL Inverter", "TTL NAND", "TTL NOR", "Fan-Out"]);
        // the whole point: the rows are reachable, not covered by the canvas
        expect(probe.hittable).toBe(true);
        expect(probe.onScreen).toBe(true);
    });

    // the sim fixture is what navigates to the app; without it there is no menu to click
    test("opens leftwards when it would run off the right edge", async ({ sim, page }) => {
        // a window this narrow leaves no room for a 210px column to the right of the menu
        // bar, so the first submenu has to flip and open towards the left instead of running
        // off the edge (or dragging a horizontal scrollbar onto the page)
        await page.setViewportSize({ width: 700, height: 800 });
        await page.locator('xpath=//td[contains(@class,"gwt-MenuItem")][normalize-space(text())="Circuits"]').click();
        await page.waitForTimeout(150);
        await page.locator("td.gwt-MenuItem.open > .menuDropdown > li.hasSubmenu")
            .filter({ hasText: "Logic Families" }).first().click();
        await page.waitForTimeout(200);
        const probe = await page.evaluate(() => {
            const parent = document.querySelector("li.hasSubmenu.open") as HTMLElement;
            const sub = parent.querySelector(":scope > .menuDropdown") as HTMLElement;
            const pr = parent.getBoundingClientRect();
            const sr = sub.getBoundingClientRect();
            return { parentLeft: Math.round(pr.left), subRight: Math.round(sr.right),
                     subLeft: Math.round(sr.left), subWidth: Math.round(sr.width),
                     vw: window.innerWidth, scrollsSideways: document.documentElement.scrollWidth > window.innerWidth };
        });
        expect(probe.subWidth).toBeGreaterThan(100);
        // flipped: the submenu ends before its parent's right edge, and starts left of it
        expect(probe.subRight).toBeLessThanOrEqual(probe.parentLeft);
        expect(probe.subLeft).toBeGreaterThanOrEqual(0);
        expect(probe.scrollsSideways).toBe(false);
    });

    test("a circuit can be picked from the third level", async ({ sim, page }) => {
        await openThirdLevel(page);
        // :not(.hasSubmenu) -- the row that owns the submenu is a .menuItem too, and it
        // contains the text of every circuit below it
        await page.locator("li.hasSubmenu.open > .menuDropdown > li.menuItem:not(.hasSubmenu)")
            .filter({ hasText: "TTL Inverter" }).first().click();
        await page.waitForTimeout(2000);
        expect((await sim.elements()).length).toBeGreaterThan(0);
        expect(await page.title()).toContain("TTL Inverter");
    });
});
