/**
 * Page indexes (0-based) to show in a numbered pager: the first, the last and
 * `radius` either side of the current page. `null` marks an ellipsis. A gap of
 * exactly one page shows that page instead, since "…" would hide nothing.
 */
export function pageNumbers(current: number, count: number, radius = 3): (number | null)[] {
  const keep = new Set<number>();
  if (count > 0) keep.add(0).add(count - 1);
  for (let p = current - radius; p <= current + radius; p += 1) {
    if (p >= 0 && p < count) keep.add(p);
  }
  const out: (number | null)[] = [];
  let prev = -1;
  for (const p of [...keep].sort((a, b) => a - b)) {
    if (p - prev === 2) out.push(prev + 1);
    else if (p - prev > 2) out.push(null);
    out.push(p);
    prev = p;
  }
  return out;
}
