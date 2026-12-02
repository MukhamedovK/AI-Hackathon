import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import mongoose from 'mongoose';
import { HttpError } from './http.js';

const ACCESS_SECONDS = 24 * 60 * 60;
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = 'marketwatch_refresh';
const ISSUER = 'marketwatch-api';
const AUDIENCE = 'marketwatch-web';

export function digest(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function createSessions({ config, User, RefreshSession }) {
  const cookieOptions = {
    httpOnly: true,
    secure: config.secureCookies,
    sameSite: 'strict',
    path: '/api/auth',
  };

  function refreshHash(req) {
    const token = req.cookies[COOKIE_NAME];
    return typeof token === 'string' && /^[\w-]{43}$/.test(token) ? digest(token) : null;
  }

  async function send(res, user, session, refreshToken, status, serializeUser) {
    const token = await new SignJWT({ sid: String(session._id) })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject(String(user._id))
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_SECONDS}s`)
      .sign(config.accessSecret);

    res.cookie(COOKIE_NAME, refreshToken, {
      ...cookieOptions,
      maxAge: Math.max(0, session.expiresAt.getTime() - Date.now()),
    });
    return res.status(status).json({ token, expiresIn: ACCESS_SECONDS, user: serializeUser(user) });
  }

  async function issue(res, user, status, serializeUser) {
    const refreshToken = randomBytes(32).toString('base64url');
    const session = await RefreshSession.create({
      userId: user._id,
      tokenHash: digest(refreshToken),
      expiresAt: new Date(Date.now() + SESSION_MS),
    });
    return send(res, user, session, refreshToken, status, serializeUser);
  }

  async function refresh(req, res, serializeUser) {
    const tokenHash = refreshHash(req);
    if (!tokenHash) throw new HttpError(401, 'Refresh session is invalid or expired.');

    const nextToken = randomBytes(32).toString('base64url');
    const session = await RefreshSession.findOneAndUpdate(
      { tokenHash, expiresAt: { $gt: new Date() } },
      { $set: { tokenHash: digest(nextToken) } },
      { returnDocument: 'after' },
    );
    if (!session) throw new HttpError(401, 'Refresh session is invalid or expired.');

    const user = await User.findById(session.userId);
    if (!user) throw new HttpError(401, 'Refresh session is invalid or expired.');
    return send(res, user, session, nextToken, 200, serializeUser);
  }

  async function logout(req, res) {
    const tokenHash = refreshHash(req);
    if (tokenHash) await RefreshSession.deleteOne({ tokenHash });
    res.clearCookie(COOKIE_NAME, cookieOptions).status(204).end();
  }

  async function authenticate(req, res, next) {
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new HttpError(401, 'A valid access token is required.');

    let claims;
    try {
      ({ payload: claims } = await jwtVerify(token, config.accessSecret, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        requiredClaims: ['exp', 'sub', 'sid'],
      }));
    } catch {
      throw new HttpError(401, 'A valid access token is required.');
    }

    if (!mongoose.isObjectIdOrHexString(claims.sub) || !mongoose.isObjectIdOrHexString(claims.sid)) {
      throw new HttpError(401, 'A valid access token is required.');
    }

    const session = await RefreshSession.exists({
      _id: claims.sid,
      userId: claims.sub,
      expiresAt: { $gt: new Date() },
    });
    if (!session) throw new HttpError(401, 'Session is invalid or expired.');

    const user = await User.findById(claims.sub);
    if (!user) throw new HttpError(401, 'Session is invalid or expired.');
    req.user = user;
    next();
  }

  return { issue, refresh, logout, authenticate };
}
