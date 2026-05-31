/**
 * Explicit allowlist of mathjs symbols (constants + functions) permitted in
 * Tier-4 formulas and deterministic-parser bare-math expressions.
 *
 * This intentionally excludes evaluate(), parse(), import(), createUnit() and
 * any other meta-level mathjs functions that could escape the sandbox.
 */
export const SAFE_MATH_SYMBOLS = new Set([
  // Constants
  "pi", "e", "tau", "phi", "Infinity", "NaN", "i",
  "LN2", "LN10", "LOG2E", "LOG10E", "SQRT2", "SQRT1_2", "E",
  // Arithmetic / rounding
  "sqrt", "cbrt", "abs", "ceil", "floor", "round", "sign",
  // Logarithm / exponential
  "log", "log2", "log10", "exp",
  // Power / roots
  "pow", "nthRoot", "hypot",
  // Trigonometry
  "sin", "cos", "tan", "asin", "acos", "atan", "atan2",
  "sinh", "cosh", "tanh",
  // Number theory / combinatorics
  "max", "min", "mod", "gcd", "lcm", "factorial",
]);
