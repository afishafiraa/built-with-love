import { authConfigured, clearSessionCookies, createSession, readSession, setSessionCookies, validCsrf, verifyCredentials } from '../server/auth.js';
import { clientIp, isRateLimited, rateLimit, readJson, rejectRateLimit, requireSameOrigin, send, type ApiRequest, type ApiResponse } from '../server/http.js';

const LOGIN_FAIL_LIMIT = 15;
const LOGIN_FAIL_WINDOW_MS = 10 * 60_000;

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === 'GET') {
    const session = readSession(req);
    return send(res, 200, { data: { authenticated: !!session, role: session?.role || null, expiresAt: session?.exp || null } });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'Method not allowed.' });
  }
  if (!requireSameOrigin(req)) return send(res, 403, { error: 'Request origin ditolak.' });

  let body: Record<string, unknown>;
  try { body = readJson(req, 8_000); }
  catch { return send(res, 400, { error: 'Request tidak valid.' }); }

  if (body.action === 'logout') {
    const session = readSession(req);
    if (session && !validCsrf(req, session)) return send(res, 403, { error: 'Token CSRF tidak valid.' });
    clearSessionCookies(req, res);
    return send(res, 200, { data: { authenticated: false, role: null } });
  }
  if (body.action !== 'login') return send(res, 400, { error: 'Action tidak diizinkan.' });
  if (!authConfigured()) return send(res, 503, { error: 'Login server belum dikonfigurasi.' });

  const failKey = `login-fail:${clientIp(req)}`;
  const blocked = isRateLimited(failKey, LOGIN_FAIL_LIMIT);
  if (blocked.limited) return rejectRateLimit(res, blocked.retryAfter);

  const password = typeof body.password === 'string' ? body.password : '';
  const role = password && password.length <= 256 ? verifyCredentials(password) : null;
  if (!role) {
    const failed = rateLimit(failKey, LOGIN_FAIL_LIMIT, LOGIN_FAIL_WINDOW_MS);
    if (!failed.allowed) return rejectRateLimit(res, failed.retryAfter);
    return send(res, 401, { error: 'Password salah.' });
  }

  const { session, token } = createSession(role);
  setSessionCookies(req, res, token, session.csrf);
  return send(res, 200, { data: { authenticated: true, role: session.role, expiresAt: session.exp } });
}
