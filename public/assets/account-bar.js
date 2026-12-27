(() => {
  'use strict';
  const node = (tag, text, className) => { const el = document.createElement(tag); if (text) el.textContent = text; if (className) el.className = className; return el; };
  let bar = document.getElementById('accountBar');
  if (!bar) { bar = node('section'); bar.id = 'accountBar'; const header = document.querySelector('header'); if (header) header.after(bar); else document.body.prepend(bar); }
  bar.classList.add('iron-accountbar'); bar.setAttribute('aria-label', '내 계정과 저장 상태');
  const name = node('span', '계정 확인 중', 'account-identity');
  const status = node('span', '저장 기록을 확인하고 있습니다.', 'account-save-state'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const controls = node('div', '', 'account-controls');
  const admin = node('a', '회원 관리', 'account-control'); admin.href = '/admin.html'; admin.hidden = true;
  const save = node('button', '지금 저장', 'account-control'); save.type = 'button'; save.disabled = true;
  const logout = node('button', '저장 후 로그아웃', 'account-control leave'); logout.type = 'button'; logout.disabled = true;
  controls.append(admin, save, logout); bar.replaceChildren(name, status, controls);
  let busy = false, authorized = false;
  function saved(detail = {}) {
    const at = new Date(detail.updatedAt || Date.now());
    const text = Number.isFinite(at.getTime()) ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(at) : '';
    status.textContent = '저장 완료' + (text ? ' · ' + text : ''); status.dataset.kind = 'success';
  }
  function setBusy(value) { busy = value; save.disabled = value || !authorized; logout.disabled = value || !authorized; }
  async function persist(leave) {
    if (busy || !authorized) return;
    setBusy(true); status.textContent = '진행 기록을 저장하고 있습니다…'; status.dataset.kind = 'info';
    try {
      if (leave && typeof window.Game?.pause === 'function') await window.Game.pause();
      const result = await IronAPI.post('/api/game/save', {}); saved(result);
      if (leave) { await IronAPI.post('/api/auth/logout', {}); authorized = false; location.assign('/'); }
    } catch (error) { status.textContent = error.message; status.dataset.kind = 'error'; }
    finally { setBusy(false); }
  }
  save.addEventListener('click', () => persist(false)); logout.addEventListener('click', () => persist(true));
  admin.addEventListener('click', async event => {
    if (!authorized || busy) { event.preventDefault(); return; }
    event.preventDefault(); setBusy(true);
    try { if (typeof window.Game?.pause === 'function') await window.Game.pause(); await IronAPI.post('/api/game/save', {}); location.assign('/admin.html'); }
    catch (error) { status.textContent = error.message; status.dataset.kind = 'error'; setBusy(false); }
  });
  window.addEventListener('iron-save', event => saved(event.detail));
  window.addEventListener('iron:save', event => saved(event.detail));
  window.addEventListener('iron:auth-required', () => {
    authorized = false; setBusy(false); status.textContent = '접속이 종료되었습니다. 다시 로그인해 주세요.'; status.dataset.kind = 'error';
    location.replace('/');
  });
  window.addEventListener('iron:connection', event => {
    if (event.detail?.connected === false) { status.textContent = '서버 연결이 끊겼습니다. 연결을 확인해 주세요.'; status.dataset.kind = 'error'; }
  });
  IronAPI.session().then(data => {
    if (!data.user) { location.replace('/'); return; }
    authorized = true; name.textContent = data.user.displayName + '님'; admin.hidden = data.user.role !== 'admin';
    status.textContent = '계정별 자동 저장 사용 중'; status.dataset.kind = 'info'; setBusy(false);
  }).catch(error => { status.textContent = error.message; status.dataset.kind = 'error'; setBusy(false); });
})();
