import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSession, validateQuestionnaire } from '../src/core/index.js';
import { createStorageManager } from '../src/platform/storage.js';
import { SAMPLE_DECISION } from '../src/samples/index.js';

function createMemoryStorage(maxKeys = Infinity) {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (!map.has(k) && map.size >= maxKeys) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => map.clear(),
    get length() {
      return map.size;
    },
    key: (i) => Array.from(map.keys())[i] ?? null,
  };
}

describe('storage manager', () => {
  it('saves, indexes, resumes drafts by hash, and deletes sessions', async () => {
    const mem = createMemoryStorage();
    const mgr = createStorageManager({ storage: mem });
    const q = validateQuestionnaire(SAMPLE_DECISION).questionnaire;
    const session = createSession(q, 'sha256:abc123', 'sess_1');
    session.answers.q1.selectedOptionIds = ['strong'];

    mgr.saveSessionNow(session, q);
    const list = mgr.listSessions();
    assert.equal(list.length, 1);
    assert.equal(list[0].answeredCount, 1);

    const draft = await mgr.findLatestDraftByHash('sha256:abc123');
    assert.equal(draft?.session.sessionId, 'sess_1');
    assert.deepEqual(draft?.session.answers.q1.selectedOptionIds, ['strong']);

    await mgr.deleteSession('sess_1');
    assert.equal(mgr.listSessions().length, 0);
    mgr.destroy();
  });

  it('evicts oldest completed session when localStorage quota is exceeded', () => {
    const mem = createMemoryStorage(3); // index + 1 completed + 1 active
    const mgr = createStorageManager({ storage: mem });
    const q = validateQuestionnaire(SAMPLE_DECISION).questionnaire;

    const oldCompleted = createSession(q, 'sha256:1', 'sess_old');
    oldCompleted.status = 'completed';
    mgr.saveSessionNow(oldCompleted, q);

    const active = createSession(q, 'sha256:2', 'sess_active');
    mgr.saveSessionNow(active, q);

    assert.ok(mem.getItem('interview:session:sess_active'));
    mgr.destroy();
  });
});
