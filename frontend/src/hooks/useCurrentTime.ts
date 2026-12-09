import { useEffect, useState } from 'react';
import { browserTimezone, zonedParts, type ZonedParts } from '../utils/time';

/**
 * One shared source of "now" for every clock in the app (dashboard header, navbar, calendar "now" line).
 * The time is always recalculated from Date.now(), never by counting ticks, so it stays right when the tab
 * was in the background. The timer is cleared on unmount.
 */
export function useCurrentTime(timezone?: string | null): { now: Date; parts: ZonedParts; timezone: string } {
  const zone = timezone || browserTimezone();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  return { now, parts: zonedParts(now, zone), timezone: zone };
}
