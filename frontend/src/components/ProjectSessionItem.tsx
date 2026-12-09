import type { ProjectSession } from '../types/project';
import { useClockFormat } from '../hooks/useClockFormat';
import { formatMinutes } from '../utils/format';
import { formatHM } from '../utils/time';

interface Props {
  session: ProjectSession;
  busy?: boolean;
  onComplete: (s: ProjectSession) => void;
  onUncomplete: (s: ProjectSession) => void;
}

const statusStyle: Record<string, string> = {
  Pending: 'bg-slate-100 text-slate-700',
  'In Progress': 'bg-blue-100 text-blue-800',
  Completed: 'bg-emerald-100 text-emerald-800',
  Missed: 'bg-red-100 text-red-800',
  Skipped: 'bg-slate-100 text-slate-500',
};

export function ProjectSessionItem({ session, busy, onComplete, onUncomplete }: Props) {
  const format = useClockFormat();
  const done = session.status === 'Completed';
  return (
    <li className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <input
        type="checkbox"
        className="mt-1 h-5 w-5 cursor-pointer accent-blue-600"
        checked={done}
        disabled={busy || session.status === 'Skipped'}
        aria-label={`Mark ${session.title} complete`}
        onChange={(e) => (e.target.checked ? onComplete(session) : onUncomplete(session))}
      />
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${done ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{session.title}</p>
        <p className="text-sm text-slate-500">
          {formatHM(session.start_time, format)}–{formatHM(session.end_time, format)} · {formatMinutes(session.estimated_minutes)} · {session.type}
        </p>
        <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${statusStyle[session.status]}`}>{session.status}</span>
      </div>
    </li>
  );
}
