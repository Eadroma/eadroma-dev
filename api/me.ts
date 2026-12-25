import { json, requireOwner } from './_lib/session.js';

/** The signed-in owner, for the header. Every answer is `Cache-Control: private, no-store`. */
interface Me {
  owner: true;
  name: string;
  avatar: string | null;
}

export async function GET(request: Request): Promise<Response> {
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  const me: Me = { owner: true, name: session.name, avatar: session.avatar };
  return json(me);
}
