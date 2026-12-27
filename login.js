(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tabs = [$('loginTab'), $('registerTab')];
  let busy = false;
  function message(text, kind = 'info') {
    const box = $('authMessage'); box.textContent = text; box.dataset.kind = kind; box.hidden = !text;
  }
  function showTab(index, focus = false) {
    tabs.forEach((button, i) => { button.setAttribute('aria-selected', String(i === index)); button.tabIndex = i === index ? 0 : -1; });
    $('loginPanel').hidden = index !== 0; $('registerPanel').hidden = index !== 1;
    if (focus) tabs[index].focus();
  }
  tabs.forEach((button, i) => {
    button.addEventListener('click', () => { if (!busy) { showTab(i); message(''); } });
    button.addEventListener('keydown', event => {
      if (!busy && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault(); showTab(event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - i, true); message('');
      }
    });
  });
  for (const button of document.querySelectorAll('[data-reveal]')) button.addEventListener('click', () => {
    const input = $(button.dataset.reveal), visible = input.type === 'password';
    input.type = visible ? 'text' : 'password'; button.textContent = visible ? '숨기기' : '보기';
    button.setAttribute('aria-pressed', String(visible)); button.setAttribute('aria-label', visible ? '비밀번호 숨기기' : '비밀번호 표시');
  });
  function setBusy(value) {
    busy = value;
    for (const button of document.querySelectorAll('form button[type="submit"], .auth-tabs button, #signedOut')) button.disabled = value;
    $('loginSubmit').textContent = value && !$('loginPanel').hidden ? '로그인 확인 중…' : '로그인';
    $('registerSubmit').textContent = value && !$('registerPanel').hidden ? '가입 신청 중…' : '가입 신청';
  }
  function showSession(user) {
    $('sessionCard').hidden = !user; $('authForms').hidden = !!user;
    if (user) { $('signedInName').textContent = user.displayName + '님'; $('signedInAdmin').hidden = user.role !== 'admin'; }
  }
  $('loginForm').addEventListener('submit', async event => {
    event.preventDefault(); if (busy || !$('loginForm').reportValidity()) return;
    message(''); setBusy(true);
    try {
      const data = await IronAPI.post('/api/auth/login', { username: $('loginUsername').value.trim(), password: $('loginPassword').value }, { csrf: false });
      $('loginPassword').value = '';
      if(data.user.role==='admin'){showSession(data.user); await listMembers()}else location.assign('./game.html');
    } catch (error) { message(error.message, 'error'); }
    finally { setBusy(false); }
  });
  $('confirmPassword').addEventListener('input', () => $('confirmPassword').setCustomValidity(''));
  $('registerPassword').addEventListener('input', () => $('confirmPassword').setCustomValidity(''));
  $('registerForm').addEventListener('submit', async event => {
    event.preventDefault(); if (busy) return;
    $('confirmPassword').setCustomValidity($('registerPassword').value === $('confirmPassword').value ? '' : '비밀번호가 일치하지 않습니다.');
    if (!$('registerForm').reportValidity()) return;
    message(''); setBusy(true);
    try {
      const username = $('registerUsername').value.trim();
      await IronAPI.post('/api/auth/register', { username, displayName: $('displayName').value.trim(), password: $('registerPassword').value }, { csrf: false });
      $('registerForm').reset(); $('loginUsername').value = username; showTab(0);
      message('가입 신청이 완료되었습니다. 현재 승인 대기 중이며, 관리자 승인이 완료되면 로그인할 수 있습니다.', 'success');
    } catch (error) { message(error.message, 'error'); }
    finally { setBusy(false); }
  });
  $('signedOut').addEventListener('click', async () => {
    if (busy) return; setBusy(true);
    try { await IronAPI.post('/api/auth/logout'); showSession(null); message('로그아웃했습니다.'); }
    catch (error) { message(error.message, 'error'); }
    finally { setBusy(false); }
  });
  if (!['http:', 'https:'].includes(location.protocol)) {
    message('이 버전은 서버를 통해 실행합니다. 서버 실행 파일을 먼저 시작한 뒤 http://127.0.0.1:3000 으로 접속해 주세요.', 'error');
    setBusy(true); return;
  }
  async function listMembers(){
    const box=$('members');box.hidden=false;
    try{
      const {users}=await T27('members');
      box.replaceChildren();
      const pending=users.filter(u=>u.status==='pending');
      box.textContent='승인 대기 '+pending.length+'명';
      for(const u of pending){
        const row=document.createElement('p'),btn=document.createElement('button');
        row.textContent=u.displayName+' ('+u.username+') ';
        btn.type='button';btn.className='button secondary';btn.textContent='승인';
        btn.onclick=async()=>{btn.disabled=true;try{await T27('approve',{id:u.id});await listMembers()}catch(e){message(e.message,'error');btn.disabled=false}};
        row.append(btn);box.append(row);
      }
    }catch(e){message(e.message,'error')}
  }
  $('signedInAdmin').onclick=e=>{e.preventDefault();listMembers()};
  IronAPI.session().then(data => {showSession(data.user);if(data.user?.role==='admin')listMembers()}).catch(error => message(error.message, 'error'));
})();
