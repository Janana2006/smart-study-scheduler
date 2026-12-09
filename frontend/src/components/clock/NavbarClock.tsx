import { useCurrentTime } from '../../hooks/useCurrentTime';
import type { User } from '../../types';
import { formatCompact } from '../../utils/time';

/** Compact clock for the top navbar ("14:32 • Sat 5 Dec"). Shares useCurrentTime with the dashboard header. */
export function NavbarClock({ user }: { user?: Pick<User, 'timezone' | 'clock_format'> | null }) {
  const { parts, timezone } = useCurrentTime(user?.timezone);
  return (
    <time data-testid="navbar-clock" title={timezone} dateTime={`${parts.date}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`}
      className="whitespace-nowrap rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 sm:text-sm">
      {formatCompact(parts, user?.clock_format ?? '24h')}
    </time>
  );
}
