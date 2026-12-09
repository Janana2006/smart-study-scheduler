<?php

namespace App\Support;

/** Minutes-since-midnight helpers (0..1440). */
final class TimeUtil
{
    public static function toMinutes(string $time): int
    {
        $parts = explode(':', $time);

        return ((int) $parts[0]) * 60 + (int) ($parts[1] ?? 0);
    }

    /** End of a same-day item: a stored end of 00:00 after a later start means midnight (1440). */
    public static function endMinutes(string $end, int $startMinutes): int
    {
        $e = self::toMinutes($end);

        return ($e === 0 && $startMinutes > 0) ? 1440 : $e;
    }

    /** "HH:MM"; 1440 becomes "24:00". */
    public static function fromMinutes(int $minutes): string
    {
        return sprintf('%02d:%02d', intdiv($minutes, 60), $minutes % 60);
    }

    /** "HH:MM:SS" for time columns; 1440 becomes "23:59:59"-free "00:00:00" is never used for ends because sessions stay in one day. */
    public static function toTimeColumn(int $minutes): string
    {
        return sprintf('%02d:%02d:00', intdiv($minutes, 60) % 24, $minutes % 60);
    }

    /** @param array<int, array{0:int,1:int}> $intervals */
    public static function merge(array $intervals): array
    {
        usort($intervals, fn ($a, $b) => $a[0] <=> $b[0]);
        $out = [];
        foreach ($intervals as [$s, $e]) {
            if ($e <= $s) {
                continue;
            }
            if ($out && $s <= $out[count($out) - 1][1]) {
                $out[count($out) - 1][1] = max($out[count($out) - 1][1], $e);
            } else {
                $out[] = [$s, $e];
            }
        }

        return $out;
    }

    /** Total minutes covered by the union of intervals. */
    public static function unionMinutes(array $intervals): int
    {
        return array_sum(array_map(fn ($i) => $i[1] - $i[0], self::merge($intervals)));
    }

    /** Free windows inside [from, to] after removing the (merged) busy intervals. */
    public static function subtract(int $from, int $to, array $busy): array
    {
        $free = [];
        $cursor = $from;
        foreach (self::merge($busy) as [$s, $e]) {
            if ($e <= $cursor) {
                continue;
            }
            if ($s >= $to) {
                break;
            }
            if ($s > $cursor) {
                $free[] = [$cursor, min($s, $to)];
            }
            $cursor = max($cursor, $e);
        }
        if ($cursor < $to) {
            $free[] = [$cursor, $to];
        }

        return $free;
    }
}
