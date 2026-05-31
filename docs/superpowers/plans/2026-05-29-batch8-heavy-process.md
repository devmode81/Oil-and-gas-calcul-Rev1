# Heavy Process Calc Batch (Batch 8) — Implementation Plan

> REQUIRED SUB-SKILL: subagent-driven-development / executing-plans. TDD per calc.

**Goal:** Add 6 standard-sizing process calcs (the earlier deferrals) in `src/calcs/process/` (dir exists), registered in `CALC_REGISTRY`. These are the highest-trust, standard-cited calcs — all Tier `validated`.

**Conventions:** Same as prior batches. These are US-customary empirical formulas (PSV, Cv) plus one SI formula (orifice). For the US formulas: **convert each input to the field unit named in the formula via `convert()`, then apply the formula with its constants exactly.** Study `src/calcs/properties/gasProperties.ts` and `src/calcs/mechanical/asmeViiThickness.ts`. Run tests: `npm_config_cache=/tmp/npm-cache-albert npx vitest run tests/calcs/<file>.test.ts`.

---

## Calcs (all trustTier "validated")

### 1. `psvVaporSizing` — API 520 Pt I (critical/sonic vapor)
- `A = W / (C·Kd·P1·Kb·Kc) · √(T·Z/M)` (A in², W lb/hr, P1 psia, T °R, M lb/lbmol)
- `C = 520·√( k·(2/(k+1))^((k+1)/(k−1)) )`
- Inputs: `massFlow`(lb/hr), `inletPressure` P1(psia, absolute), `temperature`(°R), `zFactor`(–), `molarMass` M(g/mol≈lb/lbmol), `heatCapacityRatio` k(–). Assumptions: `Kd`(0.975), `Kb`(1.0), `Kc`(1.0). Guards W≥0, P1>0, T>0, M>0, k>1.
- Headline: required orifice area (in²). Reference "API 520 Pt I (critical vapor)".
- Benchmark: W=50000, P1=100, T=600, Z=0.9, M=30, k=1.3, Kd=0.975 → C=346.97, A≈**6.27 in²** (assert `toBeCloseTo(6.27, 1)`).

### 2. `psvLiquidSizing` — API 520 Pt I (liquid)
- `A = Q/(38·Kd·Kw·Kc·Kv) · √(G/ΔP)` (A in², Q gpm, ΔP psi, G = SG)
- Inputs: `flowrate` Q(gpm), `specificGravity` G(–), `differentialPressure` ΔP(psi). Assumptions: `Kd`(0.65), `Kw`(1.0), `Kc`(1.0), `Kv`(1.0). Guards Q≥0, G>0, ΔP>0.
- Headline: required orifice area (in²). Reference "API 520 Pt I (liquid)".
- Benchmark: Q=500, G=0.9, ΔP=200, Kd=0.65 → A=(500/24.7)·√(0.0045)=**1.358 in²** (assert `toBeCloseTo(1.358, 2)`).

### 3. `fireCaseReliefLoad` — API 521
- `Q = 21000·F·A^0.82` (BTU/hr, A = wetted area ft²)
- Inputs: `wettedArea` A(ft²). Assumption: `environmentFactor` F(1.0). Guard A≥0.
- Headline: heat absorption Q (BTU/hr). Reference "API 521 §4.4.13 (fire case)".
- Benchmark: A=500, F=1.0 → 500^0.82=163.39, Q=21000·163.39=**3.4312e6 BTU/hr** (assert `Q/1e6` `toBeCloseTo(3.431, 2)`).

### 4. `controlValveCvLiquid` — IEC 60534 (liquid)
- `Cv = Q·√(G/ΔP)` (Q gpm, ΔP psi, G = SG)
- Inputs: `flowrate` Q(gpm), `specificGravity` G(–), `pressureDrop` ΔP(psi). Guards Q≥0, G>0, ΔP>0.
- Headline: Cv (–). Reference "IEC 60534 / ISA control valve sizing (liquid)".
- Benchmark: Q=100, G=1.0, ΔP=25 → Cv=100·√(1/25)=**20.0** (assert `toBeCloseTo(20.0, 2)`).

### 5. `controlValveCvGas` — IEC 60534 (gas, subcritical)
- `Cv = Q·√( G·T / ((P1+P2)·ΔP) ) / 1360` (Q scfh, T °R, P psia, ΔP=P1−P2)
- Inputs: `flowrate` Q(scfh), `gasSG` G(–), `temperature`(°R), `inletPressure` P1(psia), `outletPressure` P2(psia). Guards Q≥0, G>0, T>0, P1>P2>0.
- Headline: Cv (–). Reference "Fisher/IEC 60534 simplified gas sizing (subcritical)".
- Benchmark: Q=100000, G=0.65, T=520, P1=100, P2=80 → ΔP=20, P1+P2=180; Cv=100000·√(0.65·520/(180·20))/1360=**22.53** (assert `toBeCloseTo(22.53, 1)`).

### 6. `orificeMassFlow` — ISO 5167
- `qm = (C/√(1−β⁴))·ε·(π/4)·d²·√(2·ΔP·ρ1)` (SI); β=d/D
- Inputs: `dischargeCoeff` C(–), `orificeDiameter` d(m), `pipeDiameter` D(m), `deltaP`(Pa), `density` ρ1(kg/m³). Assumption: `expansibility` ε(1.0). Guards 0<d<D, ΔP≥0, ρ>0, 0<C<1.
- Headline: mass flowrate qm (kg/s). Reference "ISO 5167 orifice metering".
- Benchmark: C=0.6, d=0.05, D=0.1, ΔP=5000, ρ=1000, ε=1.0 → β=0.5, 1−β⁴=0.9375, qm=(0.6/0.96825)·(π/4·0.0025)·√(1e7)=**3.847 kg/s** (assert `toBeCloseTo(3.847, 2)`).

---

## Per-calc TDD
Write test (benchmark + guard) → FAIL → implement (convert inputs to the named field/SI units, apply formula) → PASS → commit `feat(calcs): add <name> (process)`. ALL 6 are trustTier "validated" with references. Use ≥2 non-named-unit tests (e.g. P1 in bar, flowrate in m^3/s, area output checked in mm²). All guards throw.

## Final task
Export + register all 6 in src/index.ts (registry → 69). Full suite (npm_config_cache=/tmp/npm-cache-albert npm test) + typecheck + build. Commit `feat(core): export and register heavy-process calcs`.

## Self-review
6 deferred heavy-process calcs covered, all standard-cited validated. US-unit constants preserved exactly (no SI re-derivation of PSV/Cv); orifice in SI. Benchmarks hand-derived. Guards everywhere. No placeholders. This completes the discipline-breadth roadmap (69 calcs total).
