import { formatDecimal } from '../format.js';

/** Dollars of the costs of the AI: `0.0435` → `$0,0435` (small sums keep their cents of cents). */
export const dollars = (value: number): string => `$${formatDecimal(value, 4)}`;
