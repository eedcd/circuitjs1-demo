# Copyright and notices

CircuitJS1 is Copyright (C) Paul Falstad and Iain Sharp, and is distributed under the
GNU General Public License, version 2 or (at your option) any later version.  See
[COPYING.txt](COPYING.txt) for the full license text.

This repository is a modified version of CircuitJS1.  The modifications are
Copyright (C) eedcd and are released under the same license, GPL-2.0-or-later.

## What this version changes

- The TypeScript sources are ported to a Vite build (no Java, GWT or Eclipse).
- Complete Simplified Chinese localization, plus the locale plumbing behind it.
- A dark theme with flat, square-cornered controls.
- A layout that fits phones and tablets: a viewport module, a drawer sidebar, a
  full-width menu, a scrolling icon strip, and popups that stay on screen.
- Touch editing on a phone: long-press context menus, double-tap delete, a deferred
  property editor so the double tap reaches the part, and a floating parts dial.
- Menu fixes: submenus are placed inside the window instead of being clipped by the
  panel that holds them.
- Lamp model scaled from its rated resistance; Dropbox chooser loaded on demand.

## Third-party code

- LZString (c) 2013 pieroxy.
- canvas2svg, Copyright (c) 2014 Gliffy Inc.
- Icon font and webfonts: see the list linked from the About box
  (circuitjs/font/webfontlicense.html).
- Portions Copyright (c) 1985-1991 The Regents of the University of California.

## Upstream

- Paul Falstad: <https://github.com/pfalstad/circuitjs1>
- Iain Sharp: <https://github.com/sharpie7/circuitjs1>

## This version

- <https://github.com/eedcd/circuitjs1-demo>
