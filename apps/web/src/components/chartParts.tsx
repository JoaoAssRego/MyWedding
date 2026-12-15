// The pieces every chart of the app shares, so two charts never drift apart.

/** 1250000 -> "12,5 mil": axis ticks are read at a glance, the exact value is in the tooltip. */
export function compactCents(cents: number): string {
  const reais = cents / 100;
  const abs = Math.abs(reais);
  if (abs >= 1_000_000) return `${(reais / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (abs >= 1_000) return `${(reais / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return reais.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

/** One entry of a legend: the series' mark beside its name. */
export function SeriesKey({ color, line, dashed, children }: { color: string; line?: boolean; dashed?: boolean; children: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className={line || dashed ? "h-0.5 w-4 rounded-full" : "size-2.5 rounded-[3px]"}
        style={dashed ? { backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)` } : { background: color }}
      />
      {children}
    </span>
  );
}
