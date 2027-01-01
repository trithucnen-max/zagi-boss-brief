'use strict';
const { getLocalClock, shouldFireSlot, summarizeTasks, formatBriefText, createWriteQueue } = require('./helpers');

const writeQueue = createWriteQueue();
let timer = null;

const DEFAULT_CONFIG = {
  enabled: false,
  morningTime: '08:00',
  eveningTime: '21:00',
  staleHours: 2,
  targetAccountId: '',
  targetThreadId: '',
  zagiApiUrl: 'http://127.0.0.1:9900',
  zagiApiKey: '',
};

async function readStorage(ctx, key, fallback) {
  if (!ctx || !ctx.zagi || !ctx.zagi.storage) return fallback;
  const v = await ctx.zagi.storage.get(key);
  return v === undefined || v === null ? fallback : v;
}

async function writeStorage(ctx, key, value) {
  if (!ctx || !ctx.zagi || !ctx.zagi.storage) return;
  await ctx.zagi.storage.set(key, value);
}

async function getConfig(ctx) {
  const saved = await readStorage(ctx, 'config', {});
  return { ...DEFAULT_CONFIG, ...(saved || {}) };
}

async function fetchOptionalJson(url, apiKey) {
  if (!apiKey) return null;
  try {
    const res = await globalThis.fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function buildBrief(slot, ctx) {
  const cfg = await getConfig(ctx);
  const now = Date.now();
  const { displayDate } = getLocalClock(now);
  const staleMs = Math.max(1, Number(cfg.staleHours) || 2) * 3_600_000;

  let unreadTotal = 0;
  const unreplied = [];
  if (ctx && ctx.zagi && typeof ctx.zagi.call === 'function') {
    const accRes = await ctx.zagi.call('listAccounts', {}).catch(() => []);
    const accounts = Array.isArray(accRes) ? accRes : (accRes && accRes.data) || [];
    for (const acc of accounts) {
      const accountId = String(acc.zalo_id || acc.id || '');
      unreadTotal += Number(acc.unread_count || acc.unreadCount) || 0;
      if (!accountId) continue;
      const convRes = await ctx.zagi.call('listConversations', { accountId, limit: 60 }).catch(() => []);
      const convs = Array.isArray(convRes) ? convRes : (convRes && convRes.data) || [];
      for (const c of convs) {
        if (!c || c.type === 'group') continue;
        const lastAt = Number(c.last_message_time || c.updated_at || 0);
        if (!lastAt || now - lastAt < staleMs) continue;
        if (c.last_from_me === true || c.is_last_self === true) continue;
        unreplied.push({
          name: String(c.alias || c.display_name || c.thread_id || 'Khách'),
          hours: Math.round((now - lastAt) / 3_600_000),
          lastMessage: String(c.last_message_preview || c.last_message || ''),
        });
      }
    }
    unreplied.sort((a, b) => b.hours - a.hours);
  }

  let tasks = [];
  if (ctx && ctx.zagi && typeof ctx.zagi.call === 'function') {
    const tRes = await ctx.zagi.call('listErpTasks', { archived: false }).catch(() => []);
    tasks = Array.isArray(tRes) ? tRes : (tRes && (tRes.tasks || tRes.data)) || [];
  }
  const taskSummary = summarizeTasks(tasks, now);

  // Optional cross-plugin enrichment (never fails if plugins aren't installed)
  const extras = {};
  const baseUrl = String(cfg.zagiApiUrl || 'http://127.0.0.1:9900').replace(/\/+$/, '');
  if (cfg.zagiApiKey) {
    const [callsData, radarData, guardData] = await Promise.all([
      fetchOptionalJson(`${baseUrl}/api/v1/plugins/io.github.trithucnen-max.call-transcriber/recordings`, cfg.zagiApiKey),
      fetchOptionalJson(`${baseUrl}/api/v1/plugins/io.github.trithucnen-max.followup-radar/stale?minHours=24`, cfg.zagiApiKey),
      fetchOptionalJson(`${baseUrl}/api/v1/plugins/io.github.trithucnen-max.group-guard/violations`, cfg.zagiApiKey),
    ]);
    if (callsData && Array.isArray(callsData.recordings)) extras.calls = callsData.recordings.filter(r => r && r.transcript).length;
    if (radarData && Array.isArray(radarData.items)) extras.staleHigh = radarData.items.filter(i => i.level === 'high').length;
    if (guardData && Array.isArray(guardData.items)) extras.violations = guardData.items.length;
  }

  const text = formatBriefText({ slot, displayDate, unreplied, unreadTotal, taskSummary, extras });
  return {
    slot,
    text,
    unrepliedCount: unreplied.length,
    overdueTasks: taskSummary.overdue.length,
    dueTodayTasks: taskSummary.dueToday.length,
    doingTasks: taskSummary.doing.length,
  };
}

async function sendBrief(params = {}, ctx) {
  const cfg = await getConfig(ctx);
  const slot = params.slot === 'evening' ? 'evening' : 'morning';
  const accountId = String(params.accountId || cfg.targetAccountId || '').trim();
  const threadId = String(params.threadId || cfg.targetThreadId || '').trim();
  if (!accountId || !threadId) throw new Error('Chưa cấu hình tài khoản hoặc hội thoại/nhóm nhận bản tin.');
  const brief = await buildBrief(slot, ctx);
  await ctx.zagi.call('sendMessage', { accountId, threadId, text: brief.text });
  const sentAt = Date.now();
  await writeQueue(async () => {
    const hist = await readStorage(ctx, 'history', []);
    hist.unshift({ slot, sentAt, targetThreadId: threadId, text: brief.text });
    await writeStorage(ctx, 'history', hist.slice(0, 20));
  });
  return { ok: true, sentAt, targetThreadId: threadId, text: brief.text };
}

async function checkSchedule(ctx) {
  const cfg = await getConfig(ctx);
  if (!cfg.enabled || !cfg.targetAccountId || !cfg.targetThreadId) return;
  const lastKey = await readStorage(ctx, 'lastSentSlotKey', '');
  const fire = shouldFireSlot(cfg, lastKey, Date.now());
  if (!fire) return;
  await writeStorage(ctx, 'lastSentSlotKey', fire.key);
  await sendBrief({ slot: fire.slot }, ctx).catch(() => {});
}

const commands = {
  async status(_p, ctx) {
    const cfg = await getConfig(ctx);
    const hist = await readStorage(ctx, 'history', []);
    return {
      ok: true,
      enabled: !!cfg.enabled,
      morningTime: cfg.morningTime,
      eveningTime: cfg.eveningTime,
      historyCount: hist.length,
    };
  },
  getConfig: (_p, ctx) => getConfig(ctx),
  async saveConfig(params = {}, ctx) {
    const cur = await getConfig(ctx);
    const next = {
      ...cur,
      enabled: params.enabled !== undefined ? !!params.enabled : cur.enabled,
      morningTime: params.morningTime !== undefined ? String(params.morningTime).trim() : cur.morningTime,
      eveningTime: params.eveningTime !== undefined ? String(params.eveningTime).trim() : cur.eveningTime,
      staleHours: Math.max(1, Number(params.staleHours) || cur.staleHours),
      targetAccountId: params.targetAccountId !== undefined ? String(params.targetAccountId).trim() : cur.targetAccountId,
      targetThreadId: params.targetThreadId !== undefined ? String(params.targetThreadId).trim() : cur.targetThreadId,
      zagiApiUrl: params.zagiApiUrl !== undefined ? String(params.zagiApiUrl).trim() : cur.zagiApiUrl,
      zagiApiKey: params.zagiApiKey !== undefined ? String(params.zagiApiKey).trim() : cur.zagiApiKey,
    };
    await writeStorage(ctx, 'config', next);
    return next;
  },
  generateNow: (params = {}, ctx) => buildBrief(params.slot === 'evening' ? 'evening' : 'morning', ctx),
  sendNow: (params = {}, ctx) => sendBrief(params, ctx),
  async getHistory(_p, ctx) {
    return { items: await readStorage(ctx, 'history', []) };
  },
};

const nodes = {
  'boss-brief.generate': async (cfg, _run, ctx) => buildBrief((cfg && cfg.slot) === 'evening' ? 'evening' : 'morning', ctx),
  'boss-brief.send': async (cfg, _run, ctx) => sendBrief(cfg || {}, ctx),
};

const routes = {
  'GET /status': async (_req, ctx) => commands.status({}, ctx),
  'POST /generate': async (req, ctx) => buildBrief((req && req.body && req.body.slot) === 'evening' ? 'evening' : 'morning', ctx),
  'POST /send': async (req, ctx) => sendBrief((req && req.body) || {}, ctx),
};

module.exports = {
  async activate(ctx) {
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      checkSchedule(ctx).catch(() => {});
    }, 60_000);
    if (timer.unref) timer.unref();
  },
  async deactivate() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  },
  commands,
  nodes,
  routes,
};
