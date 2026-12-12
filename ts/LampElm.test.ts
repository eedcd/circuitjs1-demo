import { describe, it, expect } from "vitest";
import { CircuitElm } from "./CircuitElm";
import { SimulationManager } from "./SimulationManager";
import { LampElm } from "./LampElm";
import { DCVoltageElm } from "./DCVoltageElm";
import { GroundElm } from "./GroundElm";
import { WireElm } from "./WireElm";

const off = { getState: () => false };

function makeApp(elmList: any[]): any {
    return {
        elmList, postDrawList: [], badConnectionList: [],
        showResistanceInVoltageSources: true, dumpMatrix: false, stopMessage: null,
        dcAnalysisFlag: false, simRunning: true, minFrameRate: 10,
        menus: { showValuesCheckItem: off, powerCheckItem: off, euroResistorCheckItem: off,
                 showOhmCheckItem: off, smallGridCheckItem: off },
        ui: { elmList, steps: 0, lastFrameTime: 0 },
        scopeManager: { canDelayWireProcessing: () => false },
        setStopElm: () => {}, getIterCount: () => 1, isPrintable: () => false,
        onTimeStep: () => {}, stop: (s: string) => { throw new Error(s); },
    };
}

function place(e: any, x1: number, y1: number, x2: number, y2: number) {
    e.x = x1; e.y = y1; e.x2 = x2; e.y2 = y2; e.setPoints(); return e;
}

// stamp, run one sub-iteration, factor, solve and hand the node voltages back, as runCircuit does
function solve(elms: any[], sim: any) {
    sim.stampCircuit();
    for (const m of sim.matrices!) {
        for (let i = 0; i < m.size; i++) m.rightSide[i] = m.origRightSide[i];
        if (m.nonLinear)
            for (let i = 0; i < m.size; i++)
                for (let j = 0; j < m.size; j++) m.matrix[i][j] = m.origMatrix[i][j];
    }
    (sim as any).converged = true;
    for (const e of elms) e.doStep();
    for (const m of sim.matrices!) {
        if (!(SimulationManager as any).lu_factor(m.matrix, m.size, m.permute, m))
            throw new Error("singular matrix");
        (SimulationManager as any).lu_solve(m.matrix, m.size, m.permute, m.rightSide, m);
        sim.applySolvedRightSide(m);
    }
}

// a 5V source across a lamp, run for a few steps
function runLamp(lamp: any, volts: number) {
    const src: any = place(new DCVoltageElm(0, 0), 0, 64, 0, 0);
    src.maxVoltage = volts;
    place(lamp, 0, 0, 64, 0);
    const elms: any[] = [src, lamp,
        place(new WireElm(0, 0), 64, 0, 64, 64),
        place(new WireElm(0, 0), 64, 64, 0, 64),
        place(new GroundElm(0, 0), 0, 64, 0, 96)];
    const app = makeApp(elms);
    (CircuitElm as any).app = app;
    const sim = new SimulationManager(app as any);
    (CircuitElm as any).sim = sim;
    sim.analyzeCircuit();
    sim.preStampCircuit(false);
    solve(elms, sim);
    for (let i = 0; i < 20; i++) {
        for (const e of elms) e.startIteration();
        solve(elms, sim);
    }
    return lamp;
}

describe("LampElm", () => {
    it("lights at once when it has no warmup or cooldown time", () => {
        const lamp: any = new LampElm(0, 0);
        expect(lamp.warmTime).toBe(0);
        expect(lamp.coolTime).toBe(0);
        runLamp(lamp, 5);
        // it settles where its heat balances: 2600 K over room temperature at its rated voltage
        expect(lamp.temp).toBeGreaterThan(2800);
        expect(lamp.temp).toBeLessThan(3000);
        expect(lamp.getPower()).toBeCloseTo(2.5, 1);
        expect(lamp.getTempColor()).toBe("#ffffff");
    });

    it("stays dark with no voltage across it", () => {
        const lamp: any = new LampElm(0, 0);
        runLamp(lamp, 0);
        expect(lamp.temp).toBeCloseTo(300, 0);
        expect(lamp.getTempColor()).toBe("rgb(0,0,0)");
    });

    it("runs cooler at half its rated voltage", () => {
        const lamp: any = new LampElm(0, 0);
        runLamp(lamp, 2.5);
        expect(lamp.temp).toBeGreaterThan(300);
        expect(lamp.temp).toBeLessThan(2800);
    });
});
