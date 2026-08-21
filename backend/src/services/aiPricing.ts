const rates: Record<string, { input: number; output: number }> = {
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
  'claude-3-5-haiku-20241022': { input: 0.8, output: 4 },
  'claude-3-haiku-20240307': { input: 0.25, output: 1.25 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-sonnet-4-20250514': { input: 3, output: 15 },
  'claude-3-5-sonnet-20241022': { input: 3, output: 15 },
  'claude-3-5-sonnet-20240620': { input: 3, output: 15 },
  'claude-3-opus-20240229': { input: 15, output: 75 },
};

export function getClaudeRates(model: string) {
  if (!model) return null;
  if (rates[model]) return rates[model];
  const lower = model.toLowerCase();
  if (lower.includes('haiku')) return { input: 1, output: 5 };
  if (lower.includes('sonnet')) return { input: 3, output: 15 };
  if (lower.includes('opus')) return { input: 15, output: 75 };
  return null;
}

export function estimateClaudeCost(model: string, inputTokens: number, outputTokens: number): number | null {
  const rate = getClaudeRates(model);
  if (!rate) return null;
  return Number((((inputTokens * rate.input) + (outputTokens * rate.output)) / 1_000_000).toFixed(6));
}
