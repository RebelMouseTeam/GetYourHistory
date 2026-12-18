import 'server-only';
import { cookies } from 'next/headers';
import { newId, validId } from './store';

const COOKIE = 'gyh_vid';

/** Anonymous visitor id kept in an httpOnly cookie for one year. */
export async function visitorId(): Promise<string> {
  const jar = await cookies();
  const cur = jar.get(COOKIE)?.value;
  if (validId(cur)) return cur;
  const id = newId(12);
  jar.set(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 });
  return id;
}
