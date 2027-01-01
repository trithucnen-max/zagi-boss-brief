'use strict';
(function () {
  const { copySafe } = window.BriefUI;
  const $ = id => document.getElementById(id);
  const call = (cmd, p) => window.zagi.backend.call(cmd, p || {});
  let currentSlot = 'morning';

  async function refresh() {
    const [st, cfg] = await Promise.all([call('status'), call('getConfig')]);
    $('status').textContent = `${cfg.enabled ? 'Đang bật lịch' : 'Đang tạm tắt'} · Sáng ${cfg.morningTime} / Tối ${cfg.eveningTime} · Đã gửi ${st.historyCount} bản.`;
    $('chkEnabled').checked = !!cfg.enabled;
    $('inpMorning').value = cfg.morningTime || '08:00';
    $('inpEvening').value = cfg.eveningTime || '21:00';
    $('inpStale').value = cfg.staleHours || 2;
    $('inpAcc').value = cfg.targetAccountId || '';
    $('inpThread').value = cfg.targetThreadId || '';
    $('inpKey').value = cfg.zagiApiKey || '';
  }

  async function preview(slot) {
    currentSlot = slot;
    $('preview').textContent = 'Đang tổng hợp dữ liệu…';
    const res = await call('generateNow', { slot });
    $('preview').textContent = res.text || '';
  }

  window.zagi.ready(() => {
    $('btnRefresh').onclick = refresh;
    $('btnSave').onclick = async () => {
      await call('saveConfig', {
        enabled: $('chkEnabled').checked,
        morningTime: $('inpMorning').value.trim() || '08:00',
        eveningTime: $('inpEvening').value.trim() || '21:00',
        staleHours: Number($('inpStale').value) || 2,
        targetAccountId: $('inpAcc').value.trim(),
        targetThreadId: $('inpThread').value.trim(),
        zagiApiKey: $('inpKey').value.trim(),
      });
      $('saveMsg').textContent = 'Đã lưu cấu hình!';
      refresh();
    };
    $('btnGenMorning').onclick = () => preview('morning');
    $('btnGenEvening').onclick = () => preview('evening');
    $('btnCopy').onclick = () => copySafe($('preview').textContent);
    $('btnSend').onclick = async () => {
      try {
        const res = await call('sendNow', { slot: currentSlot });
        $('preview').textContent = res.text || '';
        $('saveMsg').textContent = 'Đã gửi bản tin!';
        refresh();
      } catch (e) {
        $('saveMsg').textContent = e.message || String(e);
      }
    };
    refresh();
  });
})();
