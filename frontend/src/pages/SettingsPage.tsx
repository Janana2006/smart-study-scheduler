import { useState } from 'react';
import { ClockFormatToggle } from '../components/clock/ClockFormatToggle';
import { inputClass, Field } from '../components/Field';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { calendarApi } from '../services';
import type { ApiError } from '../types';
import { browserTimezone, type ClockFormat } from '../utils/time';

function timezones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  return typeof intl.supportedValuesOf === 'function' ? intl.supportedValuesOf('timeZone') : [];
}

/** Clock format, timezone, sleep window and the maximum amount of planned work per day. */
export default function SettingsPage() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [clock, setClock] = useState<ClockFormat>(user?.clock_format ?? '24h');
  const [timezone, setTimezone] = useState(user?.timezone ?? browserTimezone());
  const [sleepStart, setSleepStart] = useState(user?.sleep_start ?? '00:00');
  const [sleepEnd, setSleepEnd] = useState(user?.sleep_end ?? '04:00');
  const [daily, setDaily] = useState(String(user?.daily_max_work_hours ?? 8));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);

  async function changeClock(next: ClockFormat) {
    setClock(next);
    try {
      updateUser(await calendarApi.saveSettings({ clock_format: next }));
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      updateUser(await calendarApi.saveSettings({ timezone, sleep_start: sleepStart, sleep_end: sleepEnd, daily_max_work_hours: Number(daily) }));
      toast.success('Settings saved.');
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors ?? {});
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Settings</h1>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-2 font-semibold text-slate-800">Clock</h2>
        <ClockFormatToggle value={clock} onChange={changeClock} />
      </section>

      <form onSubmit={save} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-800">Scheduling</h2>
        <Field label="Timezone" error={errors.timezone?.[0]}>
          <input className={inputClass} value={timezone} onChange={(e) => setTimezone(e.target.value)} list="tz-list" />
        </Field>
        <datalist id="tz-list">
          {timezones().map((z) => <option key={z} value={z} />)}
        </datalist>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sleep starts" error={errors.sleep_start?.[0]}>
            <input type="time" className={inputClass} value={sleepStart} onChange={(e) => setSleepStart(e.target.value)} />
          </Field>
          <Field label="Sleep ends" error={errors.sleep_end?.[0]}>
            <input type="time" className={inputClass} value={sleepEnd} onChange={(e) => setSleepEnd(e.target.value)} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">Nothing is ever scheduled during sleep time (default 00:00–04:00).</p>
        <Field label="Maximum planned work per day (hours)" error={errors.daily_max_work_hours?.[0]}>
          <input type="number" min={1} max={16} step={0.5} className={inputClass} value={daily} onChange={(e) => setDaily(e.target.value)} />
        </Field>
        <button disabled={saving} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </form>
    </div>
  );
}
