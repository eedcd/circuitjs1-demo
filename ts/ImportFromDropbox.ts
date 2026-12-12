/*
    Copyright (C) Paul Falstad and Iain Sharp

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

// the chooser's sdk.  it used to be a <script> in the page, which made every visitor request
// dropbox.com whether or not they ever opened the chooser, so it is fetched on first use
const SDK_URL = "https://www.dropbox.com/static/api/2/dropins.js";
const SDK_ID = "dropboxjs";
const SDK_APP_KEY = "ckfvh1twq97lcgc";

export class ImportFromDropbox {
    static sim: CirSim;
    private static sdkLoad: Promise<void> | null = null;

    constructor(asim: CirSim) {
        ImportFromDropbox.sim = asim;
        this.doDropboxImport();
    }

    static isLoaded(): boolean {
        return !!(window as any).Dropbox;
    }

    // fetch the sdk, once: every caller waits on the same request
    static ensureLoaded(): Promise<void> {
        if (ImportFromDropbox.isLoaded())
            return Promise.resolve();
        if (ImportFromDropbox.sdkLoad)
            return ImportFromDropbox.sdkLoad;
        const load = new Promise<void>((resolve, reject) => {
            const script = document.createElement("script");
            script.type = "text/javascript";
            script.src = SDK_URL;
            script.id = SDK_ID;
            script.setAttribute("data-app-key", SDK_APP_KEY);
            script.addEventListener("load", () => {
                if (ImportFromDropbox.isLoaded())
                    resolve();
                else
                    reject(new Error("dropins.js ran but left no Dropbox object"));
            });
            script.addEventListener("error", () => reject(new Error("couldn't fetch " + SDK_URL)));
            document.body.appendChild(script);
        });
        // a failed load leaves nothing behind, so a later click tries again
        load.catch(() => { ImportFromDropbox.sdkLoad = null; });
        ImportFromDropbox.sdkLoad = load;
        return load;
    }

    // whether the chooser can work here at all.  the sdk is the only thing that really knows,
    // and it is not fetched until the chooser is asked for, so until then this goes by the
    // browser alone
    static isSupported(): boolean {
        try {
            // Bug in firefox prevents Dropbox dialog working properly in this application
            // even though Dropbox chooser supports firefox
            // See https://github.com/gwtproject/gwt/issues/7923
            if (/Firefox[\/\s](\d+\.\d+)/.test(navigator.userAgent))
                return false;
            if (!ImportFromDropbox.isLoaded())
                return true;
            return !!(window as any).Dropbox?.isBrowserSupported?.();
        }
        catch (err) {
            return false;
        }
    }

    static async doLoadCallback(s: string): Promise<void> {
        ImportFromDropbox.sim.undoManager?.pushUndo();
        await ImportFromDropbox.sim.readCircuit(s);
        ImportFromDropbox.sim.unsavedChanges = false;
        ImportFromDropbox.sim.savedFlag = true;
    }

    doDropboxImport(): void {
        const options = {
            // Required. Called when a user selects an item in the Chooser.
            success: function(files: any[]) {
                try {
                    const xhr = new XMLHttpRequest();
                    xhr.addEventListener("load", function reqListener() {
                        const text = xhr.responseText;
                        ImportFromDropbox.doLoadCallback(text);
                    });
                    xhr.open("GET", files[0].link, false);
                    xhr.send();
                }
                catch (err) {
                }
            },

            // Optional. Called when the user closes the dialog without selecting a file
            // and does not include any parameters.
            // cancel: function() {

            //},

            // Optional. "preview" (default) is a preview link to the document for sharing,
            // "direct" is an expiring link to download the contents of the file. For more
            // information about link types, see Link types below.
            linkType: "direct", // "preview" or "direct"

            // Optional. A value of false (default) limits selection to a single file, while
            // true enables multiple file selection.
            multiselect: false, // or true

            // Optional. This is a list of file extensions. If specified, the user will
            // only be able to select files with these extensions. You may also specify
            // file types, such as "video" or "images" in the list. For more information,
            // see File types below. By default, all extensions are allowed.
            // extensions: ['.pdf', '.doc', '.docx'],
        };
        const dropbox = (window as any).Dropbox;
        if (!dropbox)
            return;     // the sdk is not here; ensureLoaded() never resolved
        dropbox.choose(options);
    }
}
