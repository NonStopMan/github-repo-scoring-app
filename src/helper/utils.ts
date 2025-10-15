export function normalize(values: number[]) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return values.map((v) => (max === min ? 0.5 : (v - min) / (max - min)));
}

export function zscore(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const std = Math.sqrt(
    values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
  );
  return values.map((v) => (std === 0 ? 0 : (v - mean) / std));
}

export function daysSince(dateString: string): number {
  const updated = new Date(dateString);
  const now = new Date();
  return Math.floor(
    (now.getTime() - updated.getTime()) / (1000 * 60 * 60 * 24),
  );
}

export function log10(value: number): number {
  return Math.log10(value + 1);
}
