import { HttpError } from './http.js';

export function pagination(query) {
  const limit = Number(query.limit ?? 20);
  const offset = Number(query.offset ?? 0);
  if (![20, 50].includes(limit) || !Number.isSafeInteger(offset) || offset < 0) {
    throw new HttpError(400, 'Use a limit of 20 or 50 and a nonnegative offset.');
  }
  return { limit, offset };
}
