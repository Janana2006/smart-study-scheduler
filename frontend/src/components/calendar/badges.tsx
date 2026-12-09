export function FixedEventBadge() {
  return (
    <span data-testid="fixed-badge" className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-white">
      <span aria-hidden>🔒</span> Fixed
    </span>
  );
}

export function FlexibleEventBadge() {
  return (
    <span data-testid="flexible-badge" className="inline-flex items-center rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
      Flexible
    </span>
  );
}
