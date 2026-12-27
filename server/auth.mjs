import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { publicUser } from './database.mjs';

const scrypt = promisify(scryptCallback);
const PASSWORD_PARAMS = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const DUMMY_HASH = `scrypt$131072$8$1$${Buffer.alloc(16, 63).toString('base64url')}$${Buffer.alloc(64).toString('base64url')}`;
export const SESSION_COOKIE = 'iron_session';
export const SESSION_SECONDS = 12 * 60 * 60;
let passwordJobs = 0;

export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function assertObject(value, allowed, required = allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(value, key))) {
    throw new HttpError(400, 'INVALID_REQUEST', '요청 항목을 확인해 주세요.');
  }
  return value;
}

export function validateIdentity({ username, displayName, password }, { admin = false } = {}) {
  if (typeof username !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/.test(username)) throw new HttpError(400, 'INVALID_USERNAME', '아이디는 영문·숫자로 시작하는 3~32자의 영문·숫자·점·밑줄·하이픈으로 입력해 주세요.');
  username = username.toLowerCase();
  if (!admin && ['admin','administrator','root','system'].includes(username)) throw new HttpError(400, 'RESERVED_USERNAME', '다른 아이디를 사용해 주세요.');
  if (typeof displayName !== 'string') throw new HttpError(400, 'INVALID_DISPLAY_NAME', '표시 이름을 입력해 주세요.');
  displayName = displayName.normalize('NFKC').trim();
  if (displayName.length < 2 || displayName.length > 40 || /[\u0000-\u001f\u007f]/.test(displayName)) throw new HttpError(400, 'INVALID_DISPLAY_NAME', '표시 이름은 2~40자로 입력해 주세요.');
  validatePassword(password);
  return { username, displayName, password };
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128 || Buffer.byteLength(password) > 512) throw new HttpError(400, 'INVALID_PASSWORD', '비밀번호는 12~128자로 입력해 주세요.');
}

async function derive(password, salt, options = PASSWORD_PARAMS) {
  if (passwordJobs >= 2) throw new HttpError(429, 'AUTH_BUSY', '로그인 처리가 많습니다. 잠시 후 다시 시도해 주세요.');
  passwordJobs++;
  try { return await scrypt(password, salt, 64, options); }
  finally { passwordJobs--; }
}

export async function hashPassword(password) {
  validatePassword(password);
  const salt = randomBytes(16), derived = await derive(password, salt);
  return `scrypt$${PASSWORD_PARAMS.N}$${PASSWORD_PARAMS.r}$${PASSWORD_PARAMS.p}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function verifyPassword(password, stored = DUMMY_HASH) {
  if (typeof password !== 'string' || password.length > 128 || Buffer.byteLength(password) > 512) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt' || parts[1] !== '131072' || parts[2] !== '8' || parts[3] !== '1') return false;
  const salt = Buffer.from(parts[4], 'base64url'), expected = Buffer.from(parts[5], 'base64url');
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected);
}

export const tokenHash = token => createHash('sha256').update(token).digest('hex');
export function cookieToken(req) {
  const cookies = String(req.headers.cookie ?? '').split(';');
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=');
    if (separator === -1 || cookie.slice(0, separator).trim() !== SESSION_COOKIE) continue;
    const value = cookie.slice(separator + 1).trim();
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
  }
  return null;
}
export function sessionCookie(token, secure = false) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}${secure ? '; Secure' : ''}`;
}
export function clearSessionCookie(secure = false) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;
}

/** Bounded process-local buckets. These are not a substitute for an edge rate limit. */
export function createRateLimiter() {
  const buckets = new Map();
  let checks = 0;
  return {
    take(key, limit, windowMs) {
      const at = Date.now();
      if (++checks % 100 === 0) for (const [id, value] of buckets) if (value.until <= at) buckets.delete(id);
      let bucket = buckets.get(key);
      if (!bucket || bucket.until <= at) {
        if (buckets.size > 20000) throw new HttpError(429, 'RATE_LIMITED', '요청이 많습니다. 잠시 후 다시 시도해 주세요.');
        bucket = { count: 0, until: at + windowMs }; buckets.set(key, bucket);
      }
      if (++bucket.count > limit) {
        const error = new HttpError(429, 'RATE_LIMITED', '요청이 많습니다. 잠시 후 다시 시도해 주세요.');
        error.retryAfter = Math.ceil((bucket.until - at) / 1000); throw error;
      }
    },
    clear(key) { buckets.delete(key); }
  };
}

export function createAuth({ db, secureCookies = false }) {
  const limiter = createRateLimiter();
  return {
    limiter,
    async register(body, ip) {
      limiter.take(`register:${ip}`, 6, 15 * 60_000);
      assertObject(body, ['username','displayName','password']);
      const input = validateIdentity(body);
      const passwordHash = await hashPassword(input.password);
      const user = db.createUser({ username: input.username, displayName: input.displayName, passwordHash, role: 'user', status: 'pending' });
      return { user, message: '회원가입이 완료되었습니다. 관리자가 승인한 뒤 로그인할 수 있습니다.' };
    },
    async login(body, ip) {
      limiter.take(`login-ip:${ip}`, 20, 15 * 60_000);
      assertObject(body, ['username','password']);
      const username = typeof body.username === 'string' ? body.username.toLowerCase() : '';
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/.test(username) || typeof body.password !== 'string' || body.password.length > 128) throw new HttpError(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호를 확인해 주세요.');
      limiter.take(`login-user:${username}`, 8, 15 * 60_000);
      const row = db.getUserByUsername(username);
      if (!(await verifyPassword(body.password, row?.password_hash ?? DUMMY_HASH)) || !row) throw new HttpError(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호를 확인해 주세요.');
      if (row.status !== 'approved') {
        const messages = { pending: '관리자 승인 대기 중입니다. 승인 후 로그인할 수 있습니다.', suspended: '이 계정은 이용이 정지되었습니다. 관리자에게 문의해 주세요.', rejected: '가입 승인이 거절되었습니다. 관리자에게 문의해 주세요.' };
        throw new HttpError(403, 'ACCOUNT_NOT_APPROVED', messages[row.status] ?? '관리자 승인이 필요합니다.');
      }
      limiter.clear(`login-user:${username}`);
      const token = randomBytes(32).toString('base64url'), csrfToken = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
      db.createSession({ tokenHash: tokenHash(token), userId: row.id, csrfToken, expiresAt });
      db.updateLastLogin(row.id);
      db.addAudit({ actorId: row.id, targetUserId: row.id, action: 'auth.login', details: {} });
      return { user: publicUser(db.getUserById(row.id)), csrfToken, cookie: sessionCookie(token, secureCookies) };
    },
    session(req, required = false) {
      const token = cookieToken(req), session = token ? db.getSession(tokenHash(token)) : null;
      const row = session ? db.getUserById(session.userId) : null;
      if (!session || !row || row.status !== 'approved') {
        if (token && session) db.deleteSession(tokenHash(token));
        if (required) throw new HttpError(401, 'LOGIN_REQUIRED', '승인된 계정으로 로그인해 주세요.');
        return null;
      }
      return { user: publicUser(row), csrfToken: session.csrfToken, tokenHash: tokenHash(token) };
    },
    csrf(req, session) {
      const supplied = req.headers['x-csrf-token'];
      if (typeof supplied !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(supplied) || supplied.length !== session.csrfToken.length || !timingSafeEqual(Buffer.from(supplied), Buffer.from(session.csrfToken))) throw new HttpError(403, 'CSRF_INVALID', '요청 확인 정보가 만료되었습니다. 새로고침 후 다시 시도해 주세요.');
    },
    logout(session) {
      db.deleteSession(session.tokenHash);
      db.addAudit({ actorId: session.user.id, targetUserId: session.user.id, action: 'auth.logout', details: {} });
      return clearSessionCookie(secureCookies);
    }
  };
}
