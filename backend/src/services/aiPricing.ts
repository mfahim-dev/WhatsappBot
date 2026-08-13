const rates: Record<string, { input: number; output: number }> = {
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
};

export function getClaudeRates(model: string) {
  return rates[model] || null;
}

export function estimateClaudeCost(model: string, inputTokens: number, outputTokens: number): number | null {
  const rate = getClaudeRates(model);
  if (!rate) return null;
  return Number((((inputTokens * rate.input) + (outputTokens * rate.output)) / 1_000_000).toFixed(6));
}
