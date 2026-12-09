import type { ClockFormat } from '../../utils/time';

export function ClockFormatToggle({ value, onChange }: { value: ClockFormat; onChange: (f: ClockFormat) => void }) {
  return (
    <div role="group" aria-label="Clock format" className="inline-flex overflow-hidden rounded-lg border border-slate-300">
      {(['24h', '12h'] as ClockFormat[]).map((f) => (
        <button key={f} type="button" aria-pressed={value === f} onClick={() => onChange(f)}
          className={`px-4 py-1.5 text-sm font-medium ${value === f ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
          {f === '24h' ? '24-hour' : '12-hour'}
        </button>
      ))}
    </div>
  );
}
