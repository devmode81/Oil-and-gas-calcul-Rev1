import { describe, it, expect } from "vitest";
import { controlValveCvGas } from "../../src/calcs/process/controlValveCvGas";

describe("controlValveCvGas", () => {
  // Benchmark: Q=100000 scfh, G=0.65, T=520°R, P1=100 psia, P2=80 psia
  // ΔP=20, P1+P2=180; Cv=100000·√(0.65·520/(180·20))/1360≈22.53
  it("benchmark: Q=100000 scfh, G=0.65, T=520°R, P1=100, P2=80 → Cv≈22.53", () => {
    const res = controlValveCvGas.run({
      inputs: {
        flowrate: { value: 100000, unit: "scfh" },
        gasSG: { value: 0.65, unit: "" },
        temperature: { value: 520, unit: "rankine" },
        inletPressure: { value: 100, unit: "psi" },
        outletPressure: { value: 80, unit: "psi" },
      },
    });
    expect(res.result.unit).toBe("");
    expect(res.result.value).toBeCloseTo(22.53, 1);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("IEC 60534");
  });

  it("non-SI: temperature in K, pressures in bar", () => {
    // T=520°R = 288.89 K; P1=100 psia=6.8948 bar; P2=80 psia=5.5158 bar
    const res = controlValveCvGas.run({
      inputs: {
        flowrate: { value: 100000, unit: "scfh" },
        gasSG: { value: 0.65, unit: "" },
        temperature: { value: 288.89, unit: "K" },
        inletPressure: { value: 6.8948, unit: "bar" },
        outletPressure: { value: 5.5158, unit: "bar" },
      },
    });
    expect(res.result.value).toBeCloseTo(22.53, 1);
  });

  it("non-SI: temperature in degC, pressures in kPa", () => {
    // T=520°R=288.89K=15.74°C; P1=689.48 kPa; P2=551.58 kPa
    const res = controlValveCvGas.run({
      inputs: {
        flowrate: { value: 100000, unit: "scfh" },
        gasSG: { value: 0.65, unit: "" },
        temperature: { value: 15.74, unit: "degC" },
        inletPressure: { value: 689.48, unit: "kPa" },
        outletPressure: { value: 551.58, unit: "kPa" },
      },
    });
    expect(res.result.value).toBeCloseTo(22.53, 1);
  });

  it("adds an info flag when flowrate is given in a non-scfh unit", () => {
    const res = controlValveCvGas.run({
      inputs: {
        flowrate: { value: 100000, unit: "m^3/h" },
        gasSG: { value: 0.65, unit: "" },
        temperature: { value: 520, unit: "rankine" },
        inletPressure: { value: 100, unit: "psi" },
        outletPressure: { value: 80, unit: "psi" },
      },
    });
    const flag = res.flags.find((f) => f.severity === "info" && /scfh/i.test(f.message));
    expect(flag).toBeDefined();
  });

  it("does not flag when flowrate is given in scfh (or unitless)", () => {
    const scfh = controlValveCvGas.run({
      inputs: {
        flowrate: { value: 100000, unit: "scfh" },
        gasSG: { value: 0.65, unit: "" },
        temperature: { value: 520, unit: "rankine" },
        inletPressure: { value: 100, unit: "psi" },
        outletPressure: { value: 80, unit: "psi" },
      },
    });
    expect(scfh.flags.length).toBe(0);
  });

  it("throws on negative flowrate", () => {
    expect(() =>
      controlValveCvGas.run({
        inputs: {
          flowrate: { value: -1, unit: "scfh" },
          gasSG: { value: 0.65, unit: "" },
          temperature: { value: 520, unit: "rankine" },
          inletPressure: { value: 100, unit: "psi" },
          outletPressure: { value: 80, unit: "psi" },
        },
      }),
    ).toThrow();
  });

  it("throws on P2 >= P1", () => {
    expect(() =>
      controlValveCvGas.run({
        inputs: {
          flowrate: { value: 100000, unit: "scfh" },
          gasSG: { value: 0.65, unit: "" },
          temperature: { value: 520, unit: "rankine" },
          inletPressure: { value: 80, unit: "psi" },
          outletPressure: { value: 100, unit: "psi" },
        },
      }),
    ).toThrow();
  });

  it("throws on non-positive gasSG", () => {
    expect(() =>
      controlValveCvGas.run({
        inputs: {
          flowrate: { value: 100000, unit: "scfh" },
          gasSG: { value: 0, unit: "" },
          temperature: { value: 520, unit: "rankine" },
          inletPressure: { value: 100, unit: "psi" },
          outletPressure: { value: 80, unit: "psi" },
        },
      }),
    ).toThrow();
  });
});
