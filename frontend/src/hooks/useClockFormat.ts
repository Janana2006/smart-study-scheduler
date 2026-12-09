import { useAuth } from './useAuth';
import type { ClockFormat } from '../utils/time';

/** The signed-in user's 12h/24h preference. Falls back to 24h when there is no signed-in user. */
export function useClockFormat(): ClockFormat {
  try {
    return useAuth().user?.clock_format ?? '24h';
  } catch {
    return '24h';
  }
}