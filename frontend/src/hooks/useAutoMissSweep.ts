import { useEffect } from 'react';
import { notifyScheduleChanged } from '../services/calendarApi';
import { AUTO_MISSED_EVENT, describeAutoMiss, scheduleApi } from '../services/scheduleApi';
import { useToast } from './useToast';

const FIRST_SWEEP_MS = 5_000;
const SWEEP_EVERY_MS = 60_000;

/**
 * While the app is open, asks the server every minute to handle work that was not completed in time
 * (missed 10 minutes after it ended, then moved to a free slot). The server does the work; this only tells the
 * Calendar, Timetable and dashboard header to reload when something changed.
 */
export function useAutoMissSweep(enabled = true) {
  const toast = useToast();

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;

    const sweep = async () => {
      try {
        const result = await scheduleApi.autoMiss();
        if (stopped || result.items.length === 0) return;
        toast.success(describeAutoMiss(result));
        notifyScheduleChanged();
        window.dispatchEvent(new Event(AUTO_MISSED_EVENT));
      } catch {
        // offline or signed out: the next sweep simply tries again
      }
    };

    const first = setTimeout(sweep, FIRST_SWEEP_MS);
    const timer = setInterval(sweep, SWEEP_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [enabled, toast]);
}
