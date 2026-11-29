export function countDistribution(source, entries, expectedTotal) {
  const isCount = value => Number.isSafeInteger(value) && value >= 0;
  const data = entries.map(([key, name, color]) => ({ key, name, color, value: source?.[key] }));
  if (data.some(({ value }) => !isCount(value))) return null;
  const total = data.reduce((sum, {value}) => sum + value, 0);
  if (!isCount(total) || (expectedTotal !== undefined && (!isCount(expectedTotal) || total !== expectedTotal))) return null;
  return { data, total };
}

export function countPercent(value, total) {
  return Number.isSafeInteger(value) && Number.isSafeInteger(total) && value >= 0 && total > 0 && value <= total
    ? Math.round(value / total * 1000) / 10 : null;
}
