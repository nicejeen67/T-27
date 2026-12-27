(() => {
  'use strict';
  let currentUser = null;
  let csrfToken = '';
  let sessionRequest = null;
  class APIError extends Error {
    constructor(message, status = 0, code = 'NETWORK_ERROR') {
      super(message); this.name = 'APIError'; this.status = status; this.code = code;
    }
  }
  function remember(data) {
    if (data && Object.prototype.hasOwnProperty.call(data, 'user')) currentUser = data.user;
    if (typeof data?.csrfToken === 'string') csrfToken = data.csrfToken;
    if (data?.user === null || data?.loggedOut) { currentUser = null; csrfToken = ''; }
    return data;
  }
  async function request(path, options = {}) {
    if (typeof path !== 'string' || !path.startsWith('/api/') || path.startsWith('//')) {
      throw new APIError('올바르지 않은 요청 주소입니다.', 0, 'INVALID_REQUEST');
    }
    const method = (options.method || 'GET').toUpperCase();
    const mutation = !['GET', 'HEAD'].includes(method);
    if (mutation && options.csrf !== false && !csrfToken) {
      const account = await session();
      if (!account.user) throw new APIError('다시 로그인해 주세요.', 401, 'UNAUTHORIZED');
    }
    const headers = { Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (mutation && options.csrf !== false) headers['X-CSRF-Token'] = csrfToken;
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (options.signal?.aborted) abort();
    else options.signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, options.timeout || 20000);
    try {
      const response = await fetch(path, {
        method, headers, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        signal: controller.signal, keepalive: !!options.keepalive,
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
      });
      const envelope = await response.json().catch(() => null);
      if (!response.ok || !envelope || envelope.ok !== true) {
        const error = new APIError(envelope?.error?.message || '요청을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.', response.status, envelope?.error?.code || 'REQUEST_FAILED');
        if (response.status === 401) {
          currentUser = null; csrfToken = '';
          window.dispatchEvent(new CustomEvent('iron:auth-required', { detail: error }));
        }
        throw error;
      }
      return path.startsWith('/api/auth/') ? remember(envelope.data) : envelope.data;
    } catch (error) {
      if (error instanceof APIError) throw error;
      if (error.name === 'AbortError') throw new APIError('서버 응답을 기다리는 시간이 초과되었습니다. 연결을 확인해 주세요.', 0, 'TIMEOUT');
      throw new APIError('서버에 연결하지 못했습니다. 실행 창이 열려 있는지 확인해 주세요.', 0, 'NETWORK_ERROR');
    } finally {
      clearTimeout(timeout); options.signal?.removeEventListener('abort', abort);
    }
  }
  function session({ force = false } = {}) {
    if (sessionRequest && !force) return sessionRequest;
    const pending = request('/api/auth/session').then(remember);
    sessionRequest = pending;
    pending.finally(() => { if (sessionRequest === pending) sessionRequest = null; }).catch(() => {});
    return pending;
  }
  window.IronAPI = Object.freeze({
    request, session, APIError,
    get: (path, options = {}) => request(path, { ...options, method: 'GET' }),
    post: (path, body = {}, options = {}) => request(path, { ...options, method: 'POST', body }),
    get user() { return currentUser; },
    get csrfToken() { return csrfToken; }
  });
})();
