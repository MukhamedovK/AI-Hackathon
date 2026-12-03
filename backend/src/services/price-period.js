import { HttpError } from '../http.js';

export const marketTimezone = 'Asia/Tashkent';

export function pricePeriod(value) {
  const days = value === 'all' ? null : Number(value ?? 30);
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 90)) {
    throw new HttpError(400, 'Use 1 to 90 days or all.');
  }
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: marketTimezone });
  const start = new Date(today + 'T00:00:00+05:00');
  if (days !== null) start.setUTCDate(start.getUTCDate() - days + 1);
  return { days, observedAt: { ...(days !== null && { $gte: start }), $lte: now } };
}
