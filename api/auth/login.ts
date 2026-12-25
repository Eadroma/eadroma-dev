import {
  callbackUrl,
  cookie,
  LOGIN_FAILED,
  ownerId,
  redirect,
  STATE_COOKIE,
  STATE_SECONDS,
} from '../_lib/session.js';

// Starts the owner sign-in: Discord's code grant, so the access token only ever exists on the server.
export function GET(request: Request): Response {
  const clientId = process.env.DISCORD_CLIENT_ID;
  if (
    !clientId ||
    !process.env.DISCORD_CLIENT_SECRET ||
    !process.env.SESSION_SECRET ||
    !ownerId()
  ) {
    console.error('auth/login: sign-in is not configured');
    return redirect(LOGIN_FAILED);
  }

  // Checked by the callback, then cleared, so a login started on another site can't land a
  // session here and a state can't be replayed.
  const state = crypto.randomUUID();
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: 'identify',
    redirect_uri: callbackUrl(request),
    state,
    prompt: 'none',
  });
  return redirect(`https://discord.com/oauth2/authorize?${params.toString()}`, [
    cookie(STATE_COOKIE, state, STATE_SECONDS),
  ]);
}
