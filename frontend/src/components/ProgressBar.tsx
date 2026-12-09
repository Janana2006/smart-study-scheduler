/** Light-blue track, blue fill; optional marker shows the "expected by today" position. */
export function ProgressBar({ value, expected, label }: { value: number; expected?: number; label: string }) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  return (
    <div className="relative h-3 w-full rounded-full bg-blue-100" role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-3 rounded-full bg-blue-600 transition-all" style={{ width: `${clamp(value)}%` }} />
      {expected !== undefined && (
        <div className="absolute top-[-3px] h-[18px] w-0.5 bg-slate-700" style={{ left: `${clamp(expected)}%` }} title={`Expected by today: ${expected.toFixed(1)}%`} />
      )}
    </div>
  );
}
