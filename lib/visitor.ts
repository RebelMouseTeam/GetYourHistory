import 'server-only';
import { cookies } from 'next/headers';
import { newId, validId } from './store';

export const VISITOR_COOKIE = 'gyh_vid';
const COOKIE = VISITOR_COOKIE;

/** Anonymous visitor id kept in an httpOnly cookie for one year. */
export async function visitorId(): Promise<string> {
  const jar = await cookies();
  const cur = jar.get(COOKIE)?.value;
  if (validId(cur)) return cur;
  const id = newId(12);
  jar.set(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 });
  return id;
}

/** Point this browser at another visitor id (signing in / out). */
export async function setVisitor(id: string) {
  const jar = await cookies();
  jar.set(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 });
}
