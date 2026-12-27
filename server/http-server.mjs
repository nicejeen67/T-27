import { createServer as nodeCreateServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { createAuth, HttpError, assertObject, clearSessionCookie } from './auth.mjs';
import { publicUser } from './database.mjs';

const loopback = new Set(['127.0.0.1','localhost','::1']);
const mime = { '.mp4':'video/mp4', '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.woff2':'font/woff2' };

export function validateConfig(input = {}) {
  const config = { host:'127.0.0.1', port:3000, secureCookies:false, allowRemote:false, ...input };
  if (typeof config.secureCookies !== 'boolean' || typeof config.allowRemote !== 'boolean') throw new Error('COOKIE_SECURE와 ALLOW_REMOTE 설정은 참/거짓 값이어야 합니다.');
  if (typeof config.host !== 'string' || !config.host || !Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('HOST와 PORT 설정을 확인하세요.');
  config.publicOrigin ??= `http://${config.host === '::1' ? '[::1]' : config.host}:${config.port}`;
  const origin = new URL(config.publicOrigin);
  if (!['http:','https:'].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash || !['','/'].includes(origin.pathname)) throw new Error('PUBLIC_ORIGIN에는 http(s) 원점 주소만 입력하세요.');
  config.publicOrigin = origin.origin;
  if (!loopback.has(config.host) && (!config.allowRemote || origin.protocol !== 'https:' || !config.secureCookies)) throw new Error('외부 접속은 ALLOW_REMOTE=true, HTTPS PUBLIC_ORIGIN, COOKIE_SECURE=true 설정이 모두 필요합니다.');
  if (origin.protocol === 'https:' && !config.secureCookies) throw new Error('HTTPS 주소를 사용할 때 COOKIE_SECURE=true가 필요합니다.');
  if (config.secureCookies && origin.protocol !== 'https:') throw new Error('보안 쿠키를 사용할 때 PUBLIC_ORIGIN은 https:// 주소여야 합니다.');
  if (!loopback.has(origin.hostname.replace(/^\[|\]$/g, '')) && origin.protocol !== 'https:') throw new Error('공개 호스트의 PUBLIC_ORIGIN은 HTTPS를 사용해야 합니다.');
  return config;
}

function json(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', ...headers });
  res.end(JSON.stringify({ ok:true, data }));
}

function securityHeaders(res, config) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if (config.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}

async function readJson(req, limit = 16 * 1024) {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json' || req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') throw new HttpError(415, 'JSON_REQUIRED', 'JSON 형식의 요청이 필요합니다.');
  const declared = Number(req.headers['content-length'] ?? 0);
  if (!Number.isFinite(declared) || declared > limit) throw new HttpError(413, 'REQUEST_TOO_LARGE', '요청 크기가 너무 큽니다.');
  let bytes = 0; const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > limit) throw new HttpError(413, 'REQUEST_TOO_LARGE', '요청 크기가 너무 큽니다.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('object required');
    return body;
  } catch { throw new HttpError(400, 'INVALID_JSON', '요청 형식을 확인해 주세요.'); }
}

export async function createHttpServer({ db, runtime, publicDir, mapProvider, config: inputConfig = {} }) {
  const config = validateConfig(inputConfig), root = await realpath(resolve(publicDir));
  const auth = createAuth({ db, secureCookies:config.secureCookies });
  const publicUrl = new URL(config.publicOrigin), allowedHosts = new Set([publicUrl.host]);
  const allowedOrigins = new Set([config.publicOrigin]);
  if (loopback.has(config.host) && publicUrl.protocol === 'http:') {
    for (const host of ['127.0.0.1','localhost','[::1]']) {
      const origin = new URL(`http://${host}:${config.port}`);
      allowedHosts.add(origin.host); allowedOrigins.add(origin.origin);
    }
  }
  const requireOrigin = req => {
    if (!allowedOrigins.has(req.headers.origin) || req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'ORIGIN_REJECTED', '허용된 게임 주소에서 다시 접속해 주세요.');
  };
  const requireAdmin = session => { if (session.user.role !== 'admin') throw new HttpError(403, 'ADMIN_REQUIRED', '관리자 권한이 필요합니다.'); };
  const redirect = (res, location) => { res.writeHead(303, { Location:location, 'Cache-Control':'no-store' }); res.end(); };
  const server = nodeCreateServer(async (req, res) => {
    securityHeaders(res, config);
    try {
      if (!allowedHosts.has(req.headers.host)) throw new HttpError(421, 'HOST_REJECTED', '서버 접속 주소를 확인해 주세요.');
      const url = new URL(req.url, config.publicOrigin), pathname = url.pathname;
      const ip = req.socket.remoteAddress ?? 'unknown'; // X-Forwarded-For is intentionally not trusted.
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청 방식입니다.');
      if (pathname.startsWith('/api/')) {
        if (req.method === 'HEAD') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청 방식입니다.');
        if (req.method === 'POST') requireOrigin(req);
        if (req.method === 'GET' && pathname === '/api/auth/session') {
          auth.limiter.take(`session:${ip}`, 240, 60_000);
          const session = auth.session(req);
          return json(res, 200, session ? { user:session.user, csrfToken:session.csrfToken } : { user:null, csrfToken:null });
        }
        if (req.method === 'POST' && pathname === '/api/auth/register') return json(res, 201, await auth.register(await readJson(req), ip));
        if (req.method === 'POST' && pathname === '/api/auth/login') {
          const result = await auth.login(await readJson(req), ip);
          await runtime.disconnectUser(result.user.id);
          return json(res, 200, { user:result.user, csrfToken:result.csrfToken }, { 'Set-Cookie':result.cookie });
        }
        const session = auth.session(req, true), userId = session.user.id;
        if (req.method === 'POST') auth.csrf(req, session);
        if (req.method === 'POST' && pathname === '/api/auth/logout') {
          assertObject(await readJson(req), []);
          await runtime.disconnectUser(userId);
          return json(res, 200, { loggedOut:true }, { 'Set-Cookie':auth.logout(session) });
        }
        if (req.method === 'GET' && pathname === '/api/maps') {
          auth.limiter.take(`maps:${userId}`, 60, 60_000);
          return json(res, 200, await mapProvider(userId));
        }
        if (pathname.startsWith('/api/game/')) {
          if (req.method === 'GET' && pathname === '/api/game/frame') {
            auth.limiter.take(`frame:${userId}`, 1800, 60_000);
            return json(res, 200, await runtime.getFrame(userId));
          }
          if (req.method === 'POST' && pathname === '/api/game/connect') {
            auth.limiter.take(`connect:${userId}`, 30, 60_000);
            assertObject(await readJson(req), []); return json(res, 200, await runtime.connectUser(userId));
          }
          if (req.method === 'POST' && pathname === '/api/game/action') {
            auth.limiter.take(`action:${userId}`, 1800, 60_000);
            const action = await readJson(req, 4096);
            return json(res, 200, await runtime.dispatch(userId, action));
          }
          if (req.method === 'POST' && pathname === '/api/game/save') {
            auth.limiter.take(`save:${userId}`, 60, 60_000);
            assertObject(await readJson(req), []); return json(res, 200, await runtime.save(userId));
          }
        }
        if (pathname.startsWith('/api/admin/')) {
          requireAdmin(session);
          auth.limiter.take(`admin:${userId}`, 240, 60_000);
          if (req.method === 'GET' && pathname === '/api/admin/users') return json(res, 200, { users:db.listUsers() });
          const match = /^\/api\/admin\/users\/([0-9a-f-]{36})(\/status)?$/.exec(pathname);
          if (match) {
            const targetId = match[1], target = db.getUserById(targetId);
            if (!target) throw new HttpError(404, 'USER_NOT_FOUND', '회원을 찾을 수 없습니다.');
            if (req.method === 'GET' && !match[2]) {
              const progress = await runtime.adminDetail(targetId);
              return json(res, 200, { user:publicUser(target), progress:progress ? { ...progress.summary, revision:progress.revision, updatedAt:progress.updatedAt } : null,
                ledger:db.listWalletLedger(targetId), audit:db.listAudit(targetId) });
            }
            if (req.method === 'POST' && match[2]) {
              const body = assertObject(await readJson(req), ['status']);
              const user = db.setUserStatus(targetId, body.status, userId);
              await runtime.disconnectUser(targetId);
              return json(res, 200, { user });
            }
          }
        }
        throw new HttpError(404, 'NOT_FOUND', '요청한 항목을 찾을 수 없습니다.');
      }
      if (req.method === 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청 방식입니다.');
      let relative;
      try { relative = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'INVALID_PATH', '주소를 확인해 주세요.'); }
      if (relative.includes('\0') || relative.includes('\\') || relative.split('/').some(part => part === '..' || part.startsWith('.'))) throw new HttpError(404, 'NOT_FOUND', '파일을 찾을 수 없습니다.');
      const session = auth.session(req);
      if (relative === '/') return redirect(res, session ? '/game.html' : '/index.html');
      if (relative === '/login.html') relative = '/index.html';
      const gameFile = relative === '/game.html' || ['/assets/game/','/assets/characters/','/assets/images/'].some(prefix => relative.startsWith(prefix));
      if (gameFile && !session) {
        if (relative.endsWith('.html')) return redirect(res, '/index.html');
        throw new HttpError(401, 'LOGIN_REQUIRED', '승인된 계정으로 로그인해 주세요.');
      }
      if (relative === '/admin.html') {
        if (!session) return redirect(res, '/index.html');
        requireAdmin(session);
      }
      const file = resolve(root, '.' + relative), extension = extname(file).toLowerCase();
      if (!file.startsWith(root + sep) || !mime[extension]) throw new HttpError(404, 'NOT_FOUND', '파일을 찾을 수 없습니다.');
      let actual, info;
      try { actual = await realpath(file); info = await stat(actual); }
      catch { throw new HttpError(404, 'NOT_FOUND', '파일을 찾을 수 없습니다.'); }
      if (!actual.startsWith(root + sep) || !info.isFile()) throw new HttpError(404, 'NOT_FOUND', '파일을 찾을 수 없습니다.');
      if (extension === '.mp4') {
        res.setHeader('Accept-Ranges', 'bytes');
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
        if (range && req.method === 'GET') {
          const start = Number(range[1]);
          const end = Math.min(info.size - 1, range[2] ? Number(range[2]) : info.size - 1);
          if (start > end) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + info.size });
            return res.end();
          }
          res.writeHead(206, { 'Content-Type': mime[extension], 'Cache-Control': 'no-store',
            'Content-Length': end - start + 1, 'Content-Range': 'bytes ' + start + '-' + end + '/' + info.size });
          return createReadStream(actual, { start, end }).on('error', () => res.destroy()).pipe(res);
        }
      }
      res.writeHead(200, { 'Content-Type':mime[extension], 'Content-Length':info.size, 'Cache-Control':'no-store' });
      if (req.method === 'HEAD') return res.end();
      createReadStream(actual).on('error', () => res.destroy()).pipe(res);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      const safe = Number.isInteger(error.status) && error.status >= 400 && error.status < 600;
      const status = safe ? error.status : 500;
      if (!safe) console.error('[server]', error?.stack ?? error);
      const headers = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' };
      if (error.retryAfter) headers['Retry-After'] = String(error.retryAfter);
      if (status === 401) headers['Set-Cookie'] = clearSessionCookie(config.secureCookies);
      res.writeHead(status, headers);
      res.end(JSON.stringify({ ok:false, error:{ code:safe ? error.code ?? 'REQUEST_FAILED' : 'INTERNAL_ERROR', message:safe ? error.message : '서버에서 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' } }));
    }
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5000;
  server.maxRequestsPerSocket = 1000;
  return server;
}
