import {connectCloud} from './cloud.mjs';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync, existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const statuses = new Set(['pending', 'approved', 'suspended', 'rejected']);
const now = () => new Date().toISOString();

export class DatabaseError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}

export function publicUser(row) {
  if (!row) return null;
  return { id: row.id, username: row.username, displayName: row.display_name,
    role: row.role, status: row.status, createdAt: row.created_at,
    approvedAt: row.approved_at, lastLoginAt: row.last_login_at };
}

function integer(value, name, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new DatabaseError('INVALID_PROGRESS', `저장할 ${name} 값이 올바르지 않습니다.`, 500);
  return value;
}

function normalizeSummary(summary) {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) throw new DatabaseError('INVALID_PROGRESS', '진행 상태를 저장할 수 없습니다.', 500);
  const data = structuredClone(summary);
  integer(data.memberLevel, '회원 레벨', 1, 10);
  integer(data.currency, '보유금', 0, 1_000_000_000_000);
  integer(data.score, '점수'); integer(data.fieldIndex, '전장', 0, 11);
  integer(data.leaderIndex, '주 기체', 0, 3); integer(data.selectedIndex, '선택 기체', 0, 3);
  if (typeof data.campaignId !== 'string' || !/^stage-\d{2,4}$/.test(data.campaignId)) throw new DatabaseError('INVALID_PROGRESS', '스테이지 번호가 올바르지 않습니다.', 500);
  if (typeof data.status !== 'string' || data.status.length > 30) throw new DatabaseError('INVALID_PROGRESS', '게임 상태가 올바르지 않습니다.', 500);
  if (!Array.isArray(data.completedStages) || data.completedStages.length > 1000 || data.completedStages.some(id => typeof id !== 'string' || !/^stage-\d{2,4}$/.test(id))) throw new DatabaseError('INVALID_PROGRESS', '완료 스테이지가 올바르지 않습니다.', 500);
  data.completedStages = [...new Set(data.completedStages)];
  if (!Array.isArray(data.characters) || data.characters.length !== 4) throw new DatabaseError('INVALID_PROGRESS', '네 기체의 상태가 필요합니다.', 500);
  const indexes = new Set();
  for (const character of data.characters) {
    integer(character.index, '기체 번호', 0, 3); indexes.add(character.index);
    integer(character.rank, '기체 단계', 1, 10);
    for (const key of ['xp', 'hp', 'maxHp', 'energy']) if (!Number.isFinite(character[key]) || character[key] < 0) throw new DatabaseError('INVALID_PROGRESS', '기체 수치가 올바르지 않습니다.', 500);
    if (character.energy > 100 || character.hp > character.maxHp || typeof character.alive !== 'boolean' || typeof character.flightUnlocked !== 'boolean') throw new DatabaseError('INVALID_PROGRESS', '기체 상태가 올바르지 않습니다.', 500);
    character.role = String(character.role ?? character.index);
    if (character.role.length > 40) throw new DatabaseError('INVALID_PROGRESS', '기체 역할이 올바르지 않습니다.', 500);
  }
  if (indexes.size !== 4) throw new DatabaseError('INVALID_PROGRESS', '기체 번호가 중복되었습니다.', 500);
  return data;
}

/** The file is private server data. Never place it under public/. */
export function createDatabase({ filePath = resolve('data/private/iron-squad.sqlite') } = {}) {
  const inMemory = filePath === ':memory:';
  if (!inMemory) {
    filePath = resolve(filePath);
    mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
    try { chmodSync(dirname(filePath), 0o700); } catch { /* Windows ACLs are managed by the operator. */ }
  }
  const connection = new DatabaseSync(filePath, { enableForeignKeyConstraints: true });
  connection.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;`);
  if (!inMemory) connection.exec('PRAGMA journal_mode=WAL;');
  connection.exec(readFileSync(new URL('./migrations/001-initial.sql',import.meta.url),'utf8'));  if (!inMemory && existsSync(filePath)) { try { chmodSync(filePath, 0o600); } catch {} }
  const transaction = operation => {
    connection.exec('BEGIN IMMEDIATE');
    try { const result = operation(); connection.exec('COMMIT'); return result; }
    catch (error) { connection.exec('ROLLBACK'); throw error; }
  };
  const getUserById = id => connection.prepare('SELECT * FROM users WHERE id=?').get(id) ?? null;
  const getUserByUsername = username => connection.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username) ?? null;
  const addAudit = ({ actorId = null, targetUserId = null, action, details = {} }) => {
    connection.prepare('INSERT INTO audit_log(actor_id,target_user_id,action,details_json,created_at) VALUES(?,?,?,?,?)').run(actorId, targetUserId, action, JSON.stringify(details), now());
  };
  const loadProgress = userId => {
    const row = connection.prepare('SELECT * FROM user_progress WHERE user_id=?').get(userId);
    return row ? { checkpoint: JSON.parse(row.checkpoint_json), summary: JSON.parse(row.summary_json), revision: row.revision, updatedAt: row.updated_at } : null;
  };
  const summaryFor = userId => {
    const row = connection.prepare('SELECT summary_json,revision,updated_at FROM user_progress WHERE user_id=?').get(userId);
    return row ? { ...JSON.parse(row.summary_json), revision: row.revision, updatedAt: row.updated_at } : null;
  };
  return {
    filePath, connection, getUserById, getUserByUsername, loadProgress, summaryFor,
    createUser({ username, displayName, passwordHash, role = 'user', status = 'pending' }) {
      if (!['user','admin'].includes(role) || !statuses.has(status)) throw new DatabaseError('INVALID_USER', '회원 상태가 올바르지 않습니다.');
      const id = randomUUID(), date = now();
      return transaction(() => {
        if (getUserByUsername(username)) throw new DatabaseError('USERNAME_TAKEN', '이미 사용 중인 아이디입니다.', 409);
        connection.prepare('INSERT INTO users(id,username,display_name,password_hash,role,status,created_at,updated_at,approved_at) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(id, username, displayName, passwordHash, role, status, date, date, status === 'approved' ? date : null);
        addAudit({ actorId: role === 'admin' ? id : null, targetUserId: id, action: role === 'admin' ? 'admin.created' : 'member.registered', details: { status } });
        return publicUser(getUserById(id));
      });
    },
    listUsers() {
      return connection.prepare('SELECT * FROM users ORDER BY created_at DESC,id').all().map(row => ({ ...publicUser(row), progress: summaryFor(row.id) }));
    },
    setUserStatus(userId, status, actorId) {
      if (!statuses.has(status)) throw new DatabaseError('INVALID_STATUS', '회원 상태가 올바르지 않습니다.');
      return transaction(() => {
        const actor = getUserById(actorId), user = getUserById(userId);
        if (actor?.role !== 'admin' || actor.status !== 'approved') throw new DatabaseError('ADMIN_REQUIRED', '관리자 권한이 필요합니다.', 403);
        if (!user) throw new DatabaseError('USER_NOT_FOUND', '회원을 찾을 수 없습니다.', 404);
        if (user.status === status) return publicUser(user);
        if (userId === actorId && status !== 'approved') throw new DatabaseError('SELF_SUSPENSION', '현재 관리자 본인의 승인을 취소할 수 없습니다.', 400);
        if (user.role === 'admin' && status !== 'approved') {
          const { count } = connection.prepare("SELECT COUNT(*) count FROM users WHERE role='admin' AND status='approved'").get();
          if (count <= 1) throw new DatabaseError('LAST_ADMIN', '마지막 관리자의 승인을 취소할 수 없습니다.', 400);
        }
        const date = now();
        connection.prepare('UPDATE users SET status=?,updated_at=?,approved_at=?,approved_by=? WHERE id=?')
          .run(status, date, status === 'approved' ? date : user.approved_at, status === 'approved' ? actorId : user.approved_by, userId);
        connection.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
        addAudit({ actorId, targetUserId: userId, action: 'member.status_changed', details: { previous: user.status, status } });
        return publicUser(getUserById(userId));
      });
    },
    updateLastLogin(userId) { connection.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(now(), userId); },
    createSession({ tokenHash, userId, csrfToken, expiresAt }) {
      const date = now(); connection.prepare('DELETE FROM sessions WHERE expires_at<=?').run(date);
      // A fresh login replaces older browser sessions. It also prevents competing game writers.
      connection.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
      connection.prepare('INSERT INTO sessions(token_hash,user_id,csrf_token,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?)')
        .run(tokenHash, userId, csrfToken, date, expiresAt, date);
    },
    getSession(tokenHash) {
      const row = connection.prepare('SELECT * FROM sessions WHERE token_hash=? AND expires_at>?').get(tokenHash, now());
      return row ? { userId: row.user_id, csrfToken: row.csrf_token, expiresAt: row.expires_at } : null;
    },
    deleteSession(tokenHash) { connection.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash); },
    deleteUserSessions(userId) { connection.prepare('DELETE FROM sessions WHERE user_id=?').run(userId); },
    saveProgress(userId, { checkpoint, summary, reason = 'autosave', expectedRevision } = {}) {
      const safe = normalizeSummary(summary), checkpointJson = JSON.stringify(checkpoint), summaryJson = JSON.stringify(safe);
      if (!checkpointJson || Buffer.byteLength(checkpointJson) > 8 * 1024 * 1024 || Buffer.byteLength(summaryJson) > 65536) throw new DatabaseError('INVALID_PROGRESS', '진행 데이터의 크기가 올바르지 않습니다.', 500);
      if (typeof reason !== 'string' || !reason || reason.length > 100) throw new DatabaseError('INVALID_PROGRESS', '저장 사유가 올바르지 않습니다.', 500);
      return transaction(() => {
        if (!getUserById(userId)) throw new DatabaseError('USER_NOT_FOUND', '회원을 찾을 수 없습니다.', 404);
        const previous = connection.prepare('SELECT revision,currency FROM user_progress WHERE user_id=?').get(userId);
        if (expectedRevision !== undefined && expectedRevision !== (previous?.revision ?? 0)) throw new DatabaseError('SAVE_CONFLICT', '더 최근의 저장 상태가 있습니다.', 409);
        const revision = (previous?.revision ?? 0) + 1, date = now();
        connection.prepare(`INSERT INTO user_progress(user_id,revision,checkpoint_json,summary_json,member_level,currency,score,campaign_id,field_index,game_status,completed_stages_json,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,checkpoint_json=excluded.checkpoint_json,
          summary_json=excluded.summary_json,member_level=excluded.member_level,currency=excluded.currency,score=excluded.score,
          campaign_id=excluded.campaign_id,field_index=excluded.field_index,game_status=excluded.game_status,
          completed_stages_json=excluded.completed_stages_json,updated_at=excluded.updated_at`)
          .run(userId, revision, checkpointJson, summaryJson, safe.memberLevel, safe.currency, safe.score, safe.campaignId, safe.fieldIndex, safe.status, JSON.stringify(safe.completedStages), date);
        for (const character of safe.characters) connection.prepare(`INSERT INTO characters(user_id,character_index,role,rank,xp,hp,max_hp,energy,alive,flight_unlocked) VALUES(?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(user_id,character_index) DO UPDATE SET role=excluded.role,rank=excluded.rank,xp=excluded.xp,hp=excluded.hp,max_hp=excluded.max_hp,energy=excluded.energy,alive=excluded.alive,flight_unlocked=excluded.flight_unlocked`)
          .run(userId, character.index, character.role, character.rank, character.xp, character.hp, character.maxHp, character.energy, Number(character.alive), Number(character.flightUnlocked));
        const amount = safe.currency - (previous?.currency ?? 0);
        if (!previous || amount !== 0) connection.prepare('INSERT INTO wallet_ledger(user_id,revision,amount,balance,reason,created_at) VALUES(?,?,?,?,?,?)')
          .run(userId, revision, amount, safe.currency, reason, date);
        return { revision, updatedAt: date };
      });
    },
    listWalletLedger(userId, limit = 100) {
      return connection.prepare('SELECT id,revision,amount,balance,reason,created_at createdAt FROM wallet_ledger WHERE user_id=? ORDER BY id DESC LIMIT ?')
        .all(userId, Math.max(1, Math.min(500, Number(limit) || 100)));
    },
    addAudit,
    listAudit(userId, limit = 100) {
      return connection.prepare(`SELECT a.id,a.action,a.details_json,a.created_at createdAt,u.display_name actorName
        FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.target_user_id=? ORDER BY a.id DESC LIMIT ?`)
        .all(userId, Math.max(1, Math.min(500, Number(limit) || 100))).map(({ details_json, ...row }) => ({ ...row, details: JSON.parse(details_json) }));
    },
    connectCloud: (key,request)=>connectCloud(connection,key,request),
    close() { if (!inMemory) connection.exec('PRAGMA wal_checkpoint(TRUNCATE)'); connection.close(); }
  };
}
