(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const statusNames = { pending: '승인 대기', approved: '승인 완료', suspended: '이용 정지', rejected: '가입 거절' };
  const statusDescriptions = {
    pending: '승인 대기 중입니다. 승인하면 이 계정으로 게임에 로그인할 수 있습니다.',
    approved: '게임 접속이 허용된 회원입니다.',
    suspended: '게임 접속이 중지된 회원입니다. 다시 승인하면 접속할 수 있습니다.',
    rejected: '가입이 거절된 회원입니다. 재검토 후 승인할 수 있습니다.'
  };
  const roleNames = ['돌격형', '속사형', '방어형', '지원형'];
  const seasons = ['봄', '여름', '가을', '겨울'];
  const number = value => Number.isFinite(Number(value)) ? new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(Number(value)) : '—';
  const timestamp = value => {
    if (!value) return '—';
    const d = new Date(value); if (!Number.isFinite(d.getTime())) return '—';
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d);
  };
  const node = (tag, text, className) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = String(text); if (className) el.className = className; return el; };
  let members = [], selectedId = null, currentAdmin = null, loading = false, changing = false, detailSequence = 0;
  function message(text, kind = 'info') { const box = $('adminMessage'); box.textContent = text; box.dataset.kind = kind; box.hidden = !text; }
  function badge(status) { const el = node('span', statusNames[status] || '확인 필요', 'status-badge'); el.dataset.status = status; return el; }
  function showRows() {
    const query = $('memberSearch').value.trim().toLocaleLowerCase('ko-KR');
    const status = $('memberFilter').value;
    const visible = members.filter(u => (status === 'all' || u.status === status) && (!query || (u.username + ' ' + u.displayName).toLocaleLowerCase('ko-KR').includes(query)));
    const fragment = document.createDocumentFragment();
    for (const user of visible) {
      const row = node('tr'); if (String(user.id) === String(selectedId)) row.classList.add('is-selected');
      const who = node('td'); who.append(node('strong', user.displayName), node('small', user.username + (user.role === 'admin' ? ' · 관리자' : '')));
      const statusCell = node('td'); statusCell.append(badge(user.status));
      const level = node('td', user.progress ? number(user.progress.memberLevel) + '단계' : '미접속', 'numeric');
      const money = node('td', user.progress ? number(user.progress.currency) + '원' : '—', 'numeric');
      const saved = node('td', timestamp(user.progress?.updatedAt));
      const action = node('td'), button = node('button', '상세 보기', 'button secondary compact');
      button.type = 'button'; button.dataset.memberId = String(user.id); button.setAttribute('aria-label', user.displayName + ' 회원 상세 보기'); action.append(button);
      row.append(who, statusCell, level, money, saved, action); fragment.append(row);
    }
    $('memberRows').replaceChildren(fragment); $('membersEmpty').hidden = visible.length > 0;
    $('totalMembers').textContent = number(members.length);
    $('pendingMembers').textContent = number(members.filter(u => u.status === 'pending').length);
    $('approvedMembers').textContent = number(members.filter(u => u.status === 'approved').length);
    $('inactiveMembers').textContent = number(members.filter(u => u.status === 'suspended' || u.status === 'rejected').length);
  }
  async function refresh({ quiet = false } = {}) {
    if (loading) return; loading = true; $('refreshMembers').disabled = true;
    try {
      const data = await IronAPI.get('/api/admin/users'); members = Array.isArray(data.users) ? data.users : [];
      showRows(); if (!quiet) message('회원 목록을 새로 불러왔습니다.');
      if (selectedId !== null && members.some(u => String(u.id) === String(selectedId))) await loadDetail(selectedId, false);
      else if (selectedId !== null) { selectedId = null; $('memberDetail').hidden = true; }
      return true;
    } catch (error) { message(error.message, 'error'); if (error.status === 401) location.replace('/'); return false; }
    finally { loading = false; $('refreshMembers').disabled = false; }
  }
  function renderDetail(data) {
    const user = data.user, p = data.progress;
    $('detailName').textContent = user.displayName;
    $('detailAccount').textContent = user.username + (user.role === 'admin' ? ' · 관리자' : ' · 일반 회원');
    $('detailStatus').textContent = statusNames[user.status] || '확인 필요'; $('detailStatus').dataset.status = user.status;
    $('statusExplanation').textContent = statusDescriptions[user.status] || '';
    $('detailJoined').textContent = '가입 신청 ' + timestamp(user.createdAt) + ' · 마지막 로그인 ' + timestamp(user.lastLoginAt);
    $('approveMember').disabled = changing || user.status === 'approved';
    $('suspendMember').disabled = changing || user.status === 'suspended' || String(user.id) === String(currentAdmin.id);
    $('rejectMember').disabled = changing || user.status === 'rejected' || String(user.id) === String(currentAdmin.id);
    $('detailLevel').textContent = p ? number(p.memberLevel) + '단계' : '—';
    $('detailMoney').textContent = p ? number(p.currency) + '원' : '—';
    $('detailScore').textContent = p ? number(p.score) + '점' : '—';
    if (p) {
      const field = Math.max(0, Math.min(11, Math.trunc(Number(p.fieldIndex) || 0)));
      const completed = Array.isArray(p.completedStages) && p.completedStages.includes(p.campaignId);
      $('detailField').textContent = seasons[Math.floor(field / 3)] + ' ' + (field % 3 + 1) + '/3';
      $('detailCampaign').textContent = (p.campaignId === 'stage-01' ? '스테이지 1' : p.campaignId) + ' · 전장 ' + (field + 1) + '/12';
      $('progressNotice').textContent = completed ? '스테이지 1 완료 · 다음 스테이지 준비 중입니다. 완료 기록과 보유금이 저장되어 있습니다.' : '회원 레벨은 주 기체의 성장 단계입니다. 보조 기체는 각자의 성장 점수에 따라 저장됩니다.';
      $('detailSaved').textContent = '마지막 저장: ' + timestamp(p.updatedAt) + (Number.isInteger(p.revision) ? ' · 저장 번호 ' + p.revision : '') + ' (한국 시간)';
    } else {
      $('detailField').textContent = '미접속'; $('detailCampaign').textContent = '첫 게임 접속 전';
      $('progressNotice').textContent = '아직 게임 저장 기록이 없습니다. 승인 후 첫 게임 접속부터 기록됩니다.'; $('detailSaved').textContent = '';
    }
    const characters = document.createDocumentFragment();
    if (p?.characters?.length) {
      for (const character of p.characters) {
        const row = node('tr'), label = typeof character.role === 'string' ? character.role : roleNames[character.index] || '기체';
        const role = node('td', label + (character.index === p.leaderIndex ? ' · 주 기체' : ''));
        const rank = node('td', number(character.rank) + ' / 10', 'numeric');
        const xp = node('td', number(character.xp) + '점', 'numeric');
        const health = node('td', number(character.hp) + ' / ' + number(character.maxHp), 'numeric');
        const energy = node('td', number(character.energy) + ' / 100', 'numeric');
        const state = node('td', (character.alive === false ? '격파' : '생존') + (character.flightUnlocked ? ' · 비행 가능' : ''));
        row.append(role, rank, xp, health, energy, state); characters.append(row);
      }
    } else { const row = node('tr'), cell = node('td', '저장된 기체 정보가 없습니다.'); cell.colSpan = 6; row.append(cell); characters.append(row); }
    $('characterRows').replaceChildren(characters);
    const ledger = document.createDocumentFragment();
    for (const item of data.ledger || []) {
      const el = node('li'), amount = Number(item.amount) || 0;
      el.append(node('strong', (amount >= 0 ? '+' : '') + number(amount) + '원', amount >= 0 ? 'positive' : 'negative'));
      el.append(node('p', String(item.reason || '재화 변동')));
      el.append(node('small', '변동 후 보유금 ' + number(item.balance) + '원'));
      const at = node('time', timestamp(item.createdAt)); if (item.createdAt) at.dateTime = item.createdAt; el.append(at); ledger.append(el);
    }
    $('ledgerRows').replaceChildren(ledger); $('ledgerEmpty').hidden = !!data.ledger?.length;
    const audit = document.createDocumentFragment();
    const auditNames = { register: '회원가입 신청', 'member.registered': '회원가입 신청', approve: '회원 승인', approved: '회원 승인', 'member.approved': '회원 승인', suspend: '이용 정지', suspended: '이용 정지', 'member.suspended': '이용 정지', reject: '가입 거절', rejected: '가입 거절', 'member.rejected': '가입 거절', 'status_change': '회원 상태 변경', 'member.status': '회원 상태 변경', 'member.status_changed': '회원 상태 변경', 'admin_created': '관리자 생성', 'admin.created': '관리자 생성' };
    for (const item of data.audit || []) {
      const el = node('li'); el.append(node('strong', auditNames[item.action] || item.action || '관리 기록'));
      let description = typeof item.details === 'string' ? item.details : '';
      if (item.details && typeof item.details === 'object') {
        const before = item.details.from || item.details.previousStatus || item.details.previous, after = item.details.to || item.details.status;
        if (before && after) description = (statusNames[before] || before) + ' → ' + (statusNames[after] || after);
        else if (after) description = statusNames[after] || after;
      }
      if (description) el.append(node('p', description));
      el.append(node('small', '처리자: ' + (item.actorName || '시스템')));
      const at = node('time', timestamp(item.createdAt)); if (item.createdAt) at.dateTime = item.createdAt; el.append(at); audit.append(el);
    }
    $('auditRows').replaceChildren(audit); $('auditEmpty').hidden = !!data.audit?.length;
    $('memberDetail').hidden = false;
  }
  async function loadDetail(id, scroll = true) {
    const sequence = ++detailSequence; selectedId = id; showRows();
    try {
      const data = await IronAPI.get('/api/admin/users/' + encodeURIComponent(id));
      if (sequence !== detailSequence) return;
      renderDetail(data);
      if (scroll) $('memberDetail').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    } catch (error) { if (sequence === detailSequence) message(error.message, 'error'); }
  }
  async function changeStatus(status) {
    if (changing || selectedId === null) return;
    const id = selectedId; changing = true;
    for (const button of document.querySelectorAll('.status-buttons button')) button.disabled = true;
    try {
      await IronAPI.post('/api/admin/users/' + encodeURIComponent(id) + '/status', { status });
      await refresh({ quiet: true }); message('회원 상태를 ' + statusNames[status] + '(으)로 변경했습니다.', 'success');
    } catch (error) { message(error.message, 'error'); }
    finally { changing = false; if (selectedId === id) await loadDetail(id, false); }
  }
  $('memberRows').addEventListener('click', event => { const button = event.target.closest('[data-member-id]'); if (button) loadDetail(button.dataset.memberId); });
  $('memberSearch').addEventListener('input', showRows); $('memberFilter').addEventListener('change', showRows);
  $('refreshMembers').addEventListener('click', () => refresh());
  $('approveMember').addEventListener('click', () => changeStatus('approved'));
  $('suspendMember').addEventListener('click', () => changeStatus('suspended'));
  $('rejectMember').addEventListener('click', () => changeStatus('rejected'));
  $('adminLogout').addEventListener('click', async () => {
    $('adminLogout').disabled = true;
    try { await IronAPI.post('/api/auth/logout'); location.assign('/'); }
    catch (error) { message(error.message, 'error'); $('adminLogout').disabled = false; }
  });
  (async () => {
    try {
      const account = await IronAPI.session(); currentAdmin = account.user;
      if (!currentAdmin) { location.replace('/'); return; }
      if (currentAdmin.role !== 'admin') { message('관리자 계정만 이 화면에 접근할 수 있습니다.', 'error'); return; }
      $('adminName').textContent = currentAdmin.displayName + ' · 관리자'; $('adminContent').hidden = false;
      if (await refresh({ quiet: true })) message('');
    } catch (error) { message(error.message, 'error'); }
  })();
})();
