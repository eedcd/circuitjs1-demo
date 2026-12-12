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

import { CircuitElm } from "./CircuitElm";
import { CircuitXMLSerializer } from "./CircuitXMLSerializer";
import { CircuitXMLDeserializer } from "./CircuitXMLDeserializer";
import { EditInfo } from "./EditInfo";
import { Graphics } from "./Graphics";
import { Locale } from "./Locale";
import { Point } from "./Point";
import { StringTokenizer } from "./StringTokenizer";
import { VAL_R, UNITS_OHMS } from "./ScopeConstants";
import { parseFloatStrict } from "./NumberParse";

// the filament's resistance rises with its temperature; from
// http://www.intusoft.com/nlpdf/nl11.pdf.  the curve goes imaginary near 5390 K and
// negative below about 285 K, so it is only used inside those bounds.
const ROOM_TEMP = 300;
const MAX_TEMP = 5300;
// a lamp driven at its rated voltage settles this far above room temperature: the original
// model gave every lamp a heat capacity of 1.57e-4 times its rated power and shed heat at
// 1/(1.0205 * cooldown) of that per kelvin, which puts the balance at 2600 K either way
const RATED_RISE = 2600;
const RATED_TEMP = ROOM_TEMP + RATED_RISE;

function filamentCurve(temp: number): number {
    const t = (temp > MAX_TEMP) ? MAX_TEMP : (temp < ROOM_TEMP) ? ROOM_TEMP : temp;
    return 1.26104 -
        4.90662 * Math.sqrt(17.1839 / t - 0.00318794) -
        7.8569 / (t - 187.56);
}

// the same curve, 1 at the temperature a lamp runs at on its rated voltage, so that a lamp's
// resistance setting is the resistance it has while it is lit
const CURVE_AT_RATED = filamentCurve(RATED_TEMP);

function filamentFactor(temp: number): number {
    return filamentCurve(temp) / CURVE_AT_RATED;
}

export class LampElm extends CircuitElm {
    resistance: number = 0;
    readonly roomTemp = ROOM_TEMP;
    temp: number;
    nom_r: number;      // the filament's resistance while the lamp is lit
    nom_v: number;      // the voltage the lamp is rated for; it sets the filament's heat capacity
    warmTime: number;
    coolTime: number;
    // the voltage across the lamp the last equilibrium temperature was worked out for
    private eqVsq: number = -1;
    private eqTemp: number = ROOM_TEMP;

    constructor(xx: number, yy: number);
    constructor(xa: number, ya: number, xb: number, yb: number, f: number, st: StringTokenizer);
    constructor(xxOrXa: number, yyOrYa: number, xb?: number, yb?: number, f?: number, st?: StringTokenizer) {
        if (xb === undefined) {
            super(xxOrXa, yyOrYa);
            this.temp     = this.roomTemp;
            this.nom_r    = 10;
            this.nom_v    = 5;
            this.warmTime = 0;
            this.coolTime = 0;
            this.updateResistance();
        } else {
            super(xxOrXa, yyOrYa, xb, yb!, f!);
            // (plain parseFloat: old files can have NaN here, which Java's parseDouble accepted)
            this.temp     = parseFloat(st!.nextToken());
            if (isNaN(this.temp))
                this.temp = this.roomTemp;
            // an older file names the power the lamp is rated for instead of its resistance,
            // which is the same thing: the resistance it has at its rated voltage
            const power   = parseFloatStrict(st!.nextToken());
            this.nom_v    = parseFloatStrict(st!.nextToken());
            this.warmTime = parseFloatStrict(st!.nextToken());
            this.coolTime = parseFloatStrict(st!.nextToken());
            this.nom_r    = (power > 0) ? this.nom_v * this.nom_v / power : 10;
            this.updateResistance();
        }
    }

    dumpXml(doc: Document, elem: Element): void {
        super.dumpXml(doc, elem);
        CircuitXMLSerializer.dumpAttr(elem, "te", this.temp);
        CircuitXMLSerializer.dumpAttr(elem, "nr", this.nom_r);
        CircuitXMLSerializer.dumpAttr(elem, "nv", this.nom_v);
        CircuitXMLSerializer.dumpAttr(elem, "wa", this.warmTime);
        CircuitXMLSerializer.dumpAttr(elem, "co", this.coolTime);
    }

    undumpXml(xml: CircuitXMLDeserializer): void {
        super.undumpXml(xml);
        this.temp     = xml.parseDoubleAttr("te", this.temp);
        this.nom_r    = xml.parseDoubleAttr("nr", this.nom_r);
        this.nom_v    = xml.parseDoubleAttr("nv", this.nom_v);
        // an older file names the power the lamp is rated for instead of its resistance,
        // which is the resistance it has at its rated voltage
        const power   = xml.parseDoubleAttr("np", 0);
        if (power > 0)
            this.nom_r = this.nom_v * this.nom_v / power;
        this.warmTime = xml.parseDoubleAttr("wa", this.warmTime);
        this.coolTime = xml.parseDoubleAttr("co", this.coolTime);
    }

    getDumpType(): number { return 181; }

    bulbLead!: Point[];
    filament!: Point[];
    bulb!: Point;
    bulbR: number = 0;

    reset(): void {
        super.reset();
        this.temp = this.roomTemp;
        this.startIteration(); // set resistance
    }

    readonly filament_len = 24;

    setPoints(): void {
        super.setPoints();
        const llen = 16;
        this.calcLeads(llen);
        this.bulbLead = this.newPointArray(2);
        this.filament = this.newPointArray(2);
        this.bulbR = 20;
        this.filament[0] = this.interpPoint(this.lead1!, this.lead2!, 0, this.filament_len);
        this.filament[1] = this.interpPoint(this.lead1!, this.lead2!, 1, this.filament_len);
        const br = this.filament_len - Math.sqrt(this.bulbR * this.bulbR - llen * llen);
        this.bulbLead[0] = this.interpPoint(this.lead1!, this.lead2!, 0, br);
        this.bulbLead[1] = this.interpPoint(this.lead1!, this.lead2!, 1, br);
        this.bulb = this.interpPoint(this.filament[0], this.filament[1], .5);
    }

    getTempColor(): string {
        const t = this.temp;
        if (t < 1200) {
            let x = Math.floor(255 * (t - 800) / 400);
            if (x < 0) x = 0;
            return `rgb(${x},0,0)`;
        }
        if (t < 1700) {
            let x = Math.floor(255 * (t - 1200) / 500);
            if (x < 0) x = 0;
            return `rgb(255,${x},0)`;
        }
        if (t < 2400) {
            let x = Math.floor(255 * (t - 1700) / 700);
            if (x < 0) x = 0;
            return `rgb(255,255,${x})`;
        }
        return "#ffffff";
    }

    draw(g: Graphics): void {
        const v1 = this.nodes[0].v;
        const v2 = this.nodes[1].v;
        this.setBbox(this.point1, this.point2, 4);
        this.adjustBbox(this.bulb.x - this.bulbR, this.bulb.y - this.bulbR,
                        this.bulb.x + this.bulbR, this.bulb.y + this.bulbR);
        this.draw2Leads(g);
        this.setPowerColor(g, true);
        g.setColor(this.getTempColor());
        g.fillOval(this.bulb.x - this.bulbR, this.bulb.y - this.bulbR, this.bulbR * 2, this.bulbR * 2);
        g.setColor(CircuitElm.whiteColor);
        CircuitElm.drawThickCircle(g, this.bulb.x, this.bulb.y, this.bulbR);
        this.setVoltageColor(g, v1);
        CircuitElm.drawThickLine(g, this.lead1!, this.filament[0]);
        this.setVoltageColor(g, v2);
        CircuitElm.drawThickLine(g, this.lead2!, this.filament[1]);
        this.setVoltageColor(g, (v1 + v2) * .5);
        CircuitElm.drawThickLine(g, this.filament[0], this.filament[1]);
        this.updateDotCount();
        if (!this.isCreating()) {
            this.drawDots(g, this.point1, this.lead1!, this.curcount);
            let cc = this.addCurCount(this.curcount, (this.dn - 16) / 2);
            this.drawDots(g, this.lead1!, this.filament[0], cc);
            cc = this.addCurCount(cc, this.filament_len);
            this.drawDots(g, this.filament[0], this.filament[1], cc);
            cc = this.addCurCount(cc, 16);
            this.drawDots(g, this.filament[1], this.lead2!, cc);
            cc = this.addCurCount(cc, this.filament_len);
            this.drawDots(g, this.lead2!, this.point2, this.curcount);
        }
        this.drawPosts(g);
    }

    calculateCurrent(): void {
        this.current = (this.nodes[0].v - this.nodes[1].v) / this.resistance;
        if (this.resistance === 0)
            this.current = 0;
    }

    stamp(): void {
        CircuitElm.sim.stampNonLinear(this.nodes[0]);
        CircuitElm.sim.stampNonLinear(this.nodes[1]);
    }

    nonLinear(): boolean { return true; }

    updateResistance(): void {
        this.resistance = this.nom_r * filamentFactor(this.temp);
    }

    // the filament's heat capacity, from the power it draws at its rated voltage
    getHeatCapacity(): number { return 1.57e-4 * this.nom_v * this.nom_v / this.nom_r; }

    // the temperature where the heat the filament makes matches the heat it sheds
    equilibriumTemp(): number {
        const dv = this.nodes[0].v - this.nodes[1].v;
        const vsq = (dv > 0 ? dv : -dv) * (dv > 0 ? dv : -dv);
        if (!isFinite(vsq))
            return this.roomTemp;
        if (vsq === this.eqVsq)
            return this.eqTemp;
        // the power is vsq times the conductance it has at its rated temperature, over the curve
        const k = vsq / this.nom_r;
        // the cooling the two-time model gives with a .4 s cooldown: cap / .4082 watts per kelvin
        const shed = this.getHeatCapacity() / .4082;
        let temp = MAX_TEMP;
        if (k / filamentFactor(MAX_TEMP) - (MAX_TEMP - this.roomTemp) * shed < 0) {
            // the excess falls as the filament heats, so bisect for the temperature where it goes
            let lo = this.roomTemp, hi = MAX_TEMP;
            for (let i = 0; i < 20; i++) {
                const mid = (lo + hi) / 2;
                if (k / filamentFactor(mid) - (mid - this.roomTemp) * shed > 0)
                    lo = mid;
                else
                    hi = mid;
            }
            temp = (lo + hi) / 2;
        }
        this.eqVsq = vsq;
        this.eqTemp = temp;
        return temp;
    }

    startIteration(): void {
        this.updateResistance();
        // with neither a warmup nor a cooldown time the filament heats and cools at once, so
        // it sits at the temperature where the heat it makes matches the heat it sheds: the
        // lamp lights up with no delay, it does not stop being a lamp
        if (this.warmTime <= 0 && this.coolTime <= 0) {
            this.temp = this.equilibriumTemp();
            this.updateResistance();
            return;
        }
        // a single 0 time means the filament changes temperature at once, so it takes the
        // other time as its heat capacity
        const warm = (this.warmTime > 0) ? this.warmTime : this.coolTime;
        const cool = (this.coolTime > 0) ? this.coolTime : this.warmTime;
        const ts   = CircuitElm.sim.timeStep;
        const cap  = this.getHeatCapacity();
        const capw = cap * warm / .4;
        // the cooling time constant is the same for every lamp: cap * cool/.4 * 2600/cap
        const capc = 1.0205 * cool;
        this.temp += this.getPower() * ts / capw;
        this.temp -= ts * (this.temp - this.roomTemp) / capc;
    }

    doStep(): void {
        CircuitElm.sim.stampResistor(this.nodes[0], this.nodes[1], this.resistance);
    }

    getInfo(arr: string[]): void {
        arr[0] = "lamp";
        this.getBasicInfo(arr);
        arr[3] = "R = " + CircuitElm.getUnitText(this.resistance, Locale.ohmString);
        arr[4] = "P = " + CircuitElm.getUnitText(this.getPower(), "W");
        arr[5] = "T = " + Math.trunc(this.temp) + " K";
    }

    getEditInfo(n: number): EditInfo | null {
        if (n === 0) return new EditInfo("Resistance (ohms)",   this.nom_r,    0, 0);
        if (n === 1) return new EditInfo("Nominal Voltage",      this.nom_v,    0, 0).setPositive().setUnitStep();
        if (n === 2) return new EditInfo("Warmup Time (s)",      this.warmTime, 0, 0).setNonNegative();
        if (n === 3) return new EditInfo("Cooldown Time (s)",    this.coolTime, 0, 0).setNonNegative();
        return null;
    }

    setEditValue(n: number, ei: EditInfo): void {
        if (n === 0) this.nom_r    = (ei.value <= 0) ? 1e-9 : ei.value;
        if (n === 1 && ei.value > 0) this.nom_v    = ei.value;
        if (n === 2) this.warmTime = (ei.value < 0) ? 0 : ei.value;
        if (n === 3) this.coolTime = (ei.value < 0) ? 0 : ei.value;
    }

    getScopeValue(x: number): number {
        return (x === VAL_R) ? this.resistance : super.getScopeValue(x);
    }

    getScopeUnits(x: number): number {
        return (x === VAL_R) ? UNITS_OHMS : super.getScopeUnits(x);
    }

    canShowValueInScope(x: number): boolean {
        return x === VAL_R;
    }

}
