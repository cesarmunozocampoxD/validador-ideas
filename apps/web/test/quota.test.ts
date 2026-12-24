import { describe, expect, it } from 'vitest';
import { describeExhausted, describeRemaining, formatSlotTime, isExhausted } from '../src/lib/quota';

// Intl separates the time from "p.m." with a narrow no-break space; the tests don't care which space it is.
const plain = (text: string) => text.replace(/\s/g, ' ');
// Local-time dates, so the tests read the same in any time zone.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute);

describe('formatSlotTime', () => {
  it('names the day relative to now and uses the 12-hour clock', () => {
    const now = at(10, 16);
    expect(plain(formatSlotTime(at(10, 21, 30).toISOString(), now))).toBe('hoy a las 9:30 p.m.');
    expect(plain(formatSlotTime(at(11, 9, 5).toISOString(), now))).toBe('mañana a las 9:05 a.m.');
    expect(plain(formatSlotTime(at(11, 13, 0).toISOString(), now))).toBe('mañana a la 1:00 p.m.');
  });
});

describe('quota texts', () => {
  it('says how many conversations are left', () => {
    expect(describeRemaining({ limit: 2, remaining: 1, nextAvailableAt: null })).toBe('Conversaciones disponibles hoy: 1 de 2');
    expect(describeRemaining({ limit: null, remaining: null, nextAvailableAt: null })).toBeNull();
    expect(describeRemaining(null)).toBeNull();
  });

  it('explains when another conversation can start once the limit is reached', () => {
    const quota = { limit: 2, remaining: 0, nextAvailableAt: at(11, 9, 15).toISOString() };
    expect(isExhausted(quota)).toBe(true);
    expect(plain(describeExhausted(quota, at(10, 16)))).toBe('Ya usaste tus 2 conversaciones de hoy. Podrás iniciar otra mañana a las 9:15 a.m.');
    expect(plain(describeExhausted({ ...quota, limit: 1 }, at(10, 16)))).toContain('Ya usaste tu conversación de hoy.');
    expect(isExhausted({ limit: 2, remaining: 1, nextAvailableAt: null })).toBe(false);
    expect(isExhausted({ limit: null, remaining: null, nextAvailableAt: null })).toBe(false);
  });
});
