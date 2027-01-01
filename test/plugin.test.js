'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const backend = require('../backend/index.js');
const { shouldFireSlot, summarizeTasks, formatBriefText } = require('../backend/helpers.js');

const ROOT = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'zagi-plugin.json'), 'utf8'));

test('manifest prefix, nodes and routes match backend', () => {
  const shortId = manifest.id.split('.').pop();
  assert.equal(manifest.apiVersion, 1);
  assert.ok(manifest.permissions.includes('workflow:nodes'));
  for (const n of manifest.contributes.workflowNodes) {
    assert.ok(n.type.startsWith(`${shortId}.`), `bad prefix ${n.type}`);
    assert.equal(typeof backend.nodes[n.type], 'function');
  }
  for (const r of manifest.contributes.routes) {
    assert.equal(typeof backend.routes[`${r.method} ${r.path}`], 'function');
  }
});

test('UI has no inline scripts or blocked confirm/alert', () => {
  for (const file of ['ui/page.html', 'ui/page.js']) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(!/<script(?![^>]*src=)/i.test(src), `inline script in ${file}`);
    assert.ok(!/\bwindow\.(confirm|alert|prompt)\s*\(/.test(src), `blocked modal in ${file}`);
  }
});

test('shouldFireSlot respects morning/evening times and deduplicates', () => {
  const morningUtc = Date.UTC(2027, 0, 1, 1, 0, 0); // 08:00 Asia/Ho_Chi_Minh
  const cfg = { enabled: true, morningTime: '08:00', eveningTime: '21:00', timeZone: 'Asia/Ho_Chi_Minh' };
  const fire = shouldFireSlot(cfg, '', morningUtc);
  assert.equal(fire.slot, 'morning');
  assert.equal(shouldFireSlot(cfg, fire.key, morningUtc), null);
});

test('summarizeTasks and formatBriefText render quiet heartbeat and active briefs', () => {
  const quiet = formatBriefText({ slot: 'morning', displayDate: '01/01/2027' });
  assert.ok(quiet.includes('Mọi thứ đang ổn'));

  const now = Date.now();
  const sum = summarizeTasks([
    { title: 'Gọi khách A', status: 'todo', due_date: now - 3600_000 },
    { title: 'Chốt báo giá', status: 'doing', due_date: now + 3600_000 },
    { title: 'Đã xong', status: 'done', completed_at: now },
  ], now);
  assert.equal(sum.overdue.length, 1);
  assert.equal(sum.doing.length, 1);
  assert.equal(sum.doneToday.length, 1);

  const morning = formatBriefText({
    slot: 'morning',
    displayDate: '01/01/2027',
    taskSummary: sum,
    unreplied: [{ name: 'Chị Lan', hours: 5, lastMessage: 'báo giá gói mới' }],
    unreadTotal: 4,
    extras: { calls: 2, violations: 1 },
  });
  assert.ok(morning.includes('08:00'));
  assert.ok(morning.includes('Chị Lan (5h)'));
  assert.ok(morning.includes('Cuộc gọi đã chép lời: 2'));
});
