import type { Calc, CalcInput, CalcResult, Assumption } from "../../core/types";
import { convert } from "../../units/convert";
import { mergeAssumptions } from "../../core/assumptions";

const MW_CO2 = 44.01; // g/mol

const BASE: Assumption[] = [
  { key: "carbonAtoms", label: "Carbon atoms in fuel formula (n)", value: { value: 1, unit: "" }, source: "Methane (CH₄) assumption" },
  { key: "hydrogenAtoms", label: "Hydrogen atoms in fuel formula (m)", value: { value: 4, unit: "" }, source: "Methane (CH₄) assumption" },
  { key: "molarMassFuel", label: "Fuel molar mass", value: { value: 16.04, unit: "g/mol" }, source: "Methane (CH₄)" },
];

export const combustionCo2Emissions: Calc = {
  id: "combustionCo2Emissions",
  name: "Combustion CO₂ emissions",
  requiredInputs: [
    { name: "fuelMassFlowrate", exampleUnit: "kg/s" },
  ],
  run(input: CalcInput): CalcResult {
    const assumptions = mergeAssumptions(BASE, input.assumptionOverrides);
    const n = assumptions.find((a) => a.key === "carbonAtoms")!.value.value;
    const MW_fuel = assumptions.find((a) => a.key === "molarMassFuel")!.value.value;

    const mdot = convert(input.inputs.fuelMassFlowrate.value, input.inputs.fuelMassFlowrate.unit, "kg/s");

    if (!(mdot >= 0)) throw new Error("fuelMassFlowrate must be >= 0");

    // Stoichiometry: CₙHₘ + O₂ → n·CO₂ + (m/2)·H₂O
    // CO₂ mass ratio = n·MW_CO2 / MW_fuel
    const co2Ratio = n * MW_CO2 / MW_fuel;
    const co2Rate = co2Ratio * mdot;

    return {
      result: { value: co2Rate, unit: "kg/s" },
      formula: "ṁ_CO₂ = (n·MW_CO₂/MW_fuel)·ṁ_fuel",
      inputs: input.inputs,
      assumptions,
      steps: [
        { label: "Fuel flowrate", expression: `ṁ_fuel = ${mdot} kg/s` },
        { label: "CO₂ mass ratio", expression: `ratio = ${n}·${MW_CO2}/${MW_fuel}`, result: { value: co2Ratio, unit: "" } },
        { label: "CO₂ flowrate", expression: `ṁ_CO₂ = ${co2Ratio.toFixed(4)}·${mdot}`, result: { value: co2Rate, unit: "kg/s" } },
      ],
      method: "Stoichiometric combustion CO₂ mass balance",
      trustTier: "computed",
      flags: [],
    };
  },
};
