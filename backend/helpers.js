'use strict';

function getLocalClock(ts = Date.now(), timeZone = 'Asia/Ho_Chi_Minh') {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ts));
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const hh = map.hour === '24' ? '00' : map.hour;
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    displayDate: `${map.day}/${map.month}/${map.year}`,
    hhmm: `${hh}:${map.minute}`,
  };
}

function shouldFireSlot(config, lastSentSlotKey, now = Date.now()) {
  if (!config || !config.enabled) return null;
  const { dateKey, hhmm } = getLocalClock(now, config.timeZone || 'Asia/Ho_Chi_Minh');
  if (config.morningTime && hhmm === config.morningTime) {
    const key = `${dateKey}:morning`;
    return lastSentSlotKey === key ? null : { slot: 'morning', key };
  }
  if (config.eveningTime && hhmm === config.eveningTime) {
    const key = `${dateKey}:evening`;
    return lastSentSlotKey === key ? null : { slot: 'evening', key };
  }
  return null;
}

function summarizeTasks(tasks, now = Date.now()) {
  const list = Array.isArray(tasks) ? tasks : [];
  const d = new Date(now);
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const endOfDay = startOfDay + 86_400_000 - 1;

  const overdue = [];
  const dueToday = [];
  const doing = [];
  const doneToday = [];

  for (const t of list) {
    if (!t || t.archived) continue;
    const due = Number(t.due_date) || 0;
    const completed = Number(t.completed_at) || 0;
    if (t.status === 'done') {
      if (completed >= startOfDay && completed <= endOfDay) doneToday.push(t);
      continue;
    }
    if (t.status === 'cancelled') continue;
    if (t.status === 'doing' || t.status === 'review') doing.push(t);
    if (due && due < now) overdue.push(t);
    else if (due && due >= startOfDay && due <= endOfDay) dueToday.push(t);
  }
  return { overdue, dueToday, doing, doneToday };
}

function formatBriefText({
  slot = 'morning',
  displayDate = '',
  unreplied = [],
  unreadTotal = 0,
  taskSummary = { overdue: [], dueToday: [], doing: [], doneToday: [] },
  extras = {},
}) {
  const isMorning = slot !== 'evening';
  const overdueCount = taskSummary.overdue.length;
  const dueTodayCount = taskSummary.dueToday.length;
  const doingCount = taskSummary.doing.length;
  const doneCount = taskSummary.doneToday.length;
  const isQuiet = !unreplied.length && !overdueCount && !dueTodayCount && !doingCount && !doneCount && !extras.violations && !extras.calls && !extras.staleHigh;

  const header = isMorning
    ? `☀️ Bản tin sáng ${displayDate} (08:00)`
    : `🌙 Tổng kết ngày ${displayDate} (21:00)`;

  if (isQuiet) {
    return `${header}\n✅ Mọi thứ đang ổn — không có task quá hạn hay khách chờ phản hồi.`;
  }

  const lines = [header];

  if (isMorning) {
    lines.push('', `📋 Ưu tiên hôm nay: ${overdueCount} quá hạn · ${dueTodayCount} đến hạn · ${doingCount} đang làm`);
    for (const t of taskSummary.overdue.slice(0, 3)) {
      lines.push(`  • [Quá hạn] ${String(t.title || '(Task)').slice(0, 70)}`);
    }
    for (const t of taskSummary.dueToday.slice(0, 3)) {
      lines.push(`  • [Hôm nay] ${String(t.title || '(Task)').slice(0, 70)}`);
    }
  } else {
    lines.push('', `✅ Tiến độ ngày: ${doneCount} việc xong · ${doingCount} đang làm · ${overdueCount} quá hạn`);
  }

  lines.push('', `💬 Khách chờ phản hồi: ${unreplied.length} hội thoại (${unreadTotal} tin chưa đọc)`);
  for (const c of unreplied.slice(0, 3)) {
    const snippet = c.lastMessage ? ` — "${String(c.lastMessage).slice(0, 50)}"` : '';
    lines.push(`  • ${c.name} (${c.hours}h)${snippet}`);
  }

  const extraLines = [];
  if (extras.calls !== undefined) extraLines.push(`📞 Cuộc gọi đã chép lời: ${extras.calls}`);
  if (extras.staleHigh !== undefined) extraLines.push(`🎯 Khách im lặng nóng (Radar): ${extras.staleHigh}`);
  if (extras.violations !== undefined) extraLines.push(`🛡️ Cảnh báo trực ban nhóm: ${extras.violations}`);
  if (extraLines.length) lines.push('', ...extraLines);

  return lines.join('\n');
}

function createWriteQueue() {
  let chain = Promise.resolve();
  return fn => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => {});
    return next;
  };
}

module.exports = { getLocalClock, shouldFireSlot, summarizeTasks, formatBriefText, createWriteQueue };
