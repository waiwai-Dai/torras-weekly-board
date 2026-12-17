function app({ x, days, requested, offline, shared }) {
  const $ = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[<>&"']/g, t => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;'
  }[t]));
  const money = n => n == null ? '—' : '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt = (n, key) => n == null
    ? '—'
    : key === 'roi'
      ? n.toFixed(2)
      : key === 'refund1h'
        ? n.toFixed(2) + '%'
        : key.toLowerCase().includes('orders')
          ? String(n)
          : money(n);
  const sum = (ps, k) => ps.every(p => Number.isFinite(p[k]))
    ? Math.round(ps.reduce((n, p) => n + p[k] * 100, 0)) / 100
    : null;
  const dateLabel = d => d + '  周' + '日一二三四五六'[new Date(d + 'T00:00:00Z').getUTCDay()];
  const yesterday = new Date(Date.now() + 8 * 36e5 - 864e5).toISOString().slice(0, 10);
  const options = offline ? [x.date] : days;

  $('#date').innerHTML = options.length
    ? options.map(d => '<option value="' + d + '" ' + (x?.date === d ? 'selected' : '') + '>' + dateLabel(d) + '</option>').join('')
    : '<option>暂无统计日期</option>';
  $('#date').disabled = options.length < 2 && !!x;
  $('#date').onchange = e => location.assign('?day=' + encodeURIComponent(e.target.value));

  if (!x) {
    $('#overview').classList.add('empty-card');
    $('#overview').innerHTML = '<h2 id="overview-title">暂无已核实日报</h2><p class="scope">' + esc(requested || '所选日期') + '无日报。请切换到其他日期或稍后刷新。</p>';
    $('#readout').hidden = true;
    $('#advice').hidden = true;
    $('#export').disabled = true;
    $('#content').hidden = true;
    $('#sidebar-filters').hidden = true;
    $('#sidebar-status').innerHTML = '<div class="status-pill pending">暂无日报</div><small>' + esc(requested || '所选日期') + '</small>';
    return;
  }

  document.title = x.date + ' · 歪歪的千川日报';
  const latest = x.channels.map(c => c.checkedAt).sort().at(-1);
  const spendOrder = (a, b) => b.spend - a.spend;
  const refundOf = p => p.gmv != null && p.net1h != null && p.gmv >= p.net1h
    ? Math.round((p.gmv - p.net1h) * 100) / 100
    : null;

  const stats = c => ({
    channel: c.channel,
    status: c.status,
    spend: sum(c.plans, 'spend'),
    gmv: sum(c.plans, 'gmv'),
    orders: sum(c.plans, 'orders'),
    net1h: sum(c.plans, 'net1h'),
    netOrders1h: sum(c.plans, 'netOrders1h'),
    refundAmount: c.plans.every(p => refundOf(p) != null)
      ? Math.round(c.plans.reduce((k, p) => k + refundOf(p) * 100, 0)) / 100
      : null,
    plans: c.plans.length,
    videos: c.plans.reduce((n, p) => n + p.videos.length, 0)
  });

  const channels = x.channels.map(stats);
  const complete = channels.every(c => c.status === 'complete');
  const totals = complete
    ? Object.fromEntries(['spend', 'gmv', 'orders', 'net1h', 'refundAmount', 'plans', 'videos'].map(k => [k, sum(channels, k)]))
    : null;
  const roiOf = t => t.spend > 0 && t.gmv != null ? t.gmv / t.spend : null;
  const ratioOf = t => t.gmv > 0 && t.refundAmount != null ? t.refundAmount * 100 / t.gmv : null;

  const dateKind = offline ? '离线快照' : x.date === yesterday ? '昨日数据' : '所选日期';
  const updateTime = latest ? latest.slice(5) + ' 更新（北京时间）' : '更新时间待核';

  // Topbar & Sidebar status
  $('#page-heading').textContent = x.date + ' 投放复盘';
  const topbarSub = $('#topbar-sub');
  topbarSub.className = 'topbar-sub' + (complete ? '' : ' pending');
  topbarSub.innerHTML = '<b>' + (complete ? '双渠道已核实' : '待补齐') + '</b><span>·</span><span>' + dateKind + '</span><span>·</span><span>' + esc(updateTime) + '</span>';

  $('#sidebar-status').innerHTML =
    '<div class="status-pill' + (complete ? '' : ' pending') + '">' + (complete ? '双渠道已核实' : '数据待补齐') + '</div>' +
    '<div>' + dateKind + ' · ' + esc(x.date) + '</div>' +
    '<small>' + esc(updateTime) + '</small>';

  // Section 1: Overview KPI Bento
  const cfStat = channels.find(c => c.channel === '乘方') || channels[0];
  const qyStat = channels.find(c => c.channel === '全域') || channels[1];

  if (complete) {
    const totalRoi = roiOf(totals);
    const totalRefundRatio = ratioOf(totals);
    const refundTone = totalRefundRatio != null && totalRefundRatio >= 15 ? 'risk' : totalRefundRatio != null && totalRefundRatio >= 8 ? 'warn' : 'good';
    const refundTag = totalRefundRatio == null ? '未核' : totalRefundRatio >= 15 ? '偏高' : totalRefundRatio >= 8 ? '关注' : '平稳';

    $('#overview').innerHTML =
      '<div class="sec-head" style="margin-bottom:-2px"><h2 id="overview-title">两渠道合计</h2><p>乘方 + 全域已核实达标计划汇总</p></div>' +
      '<div class="kpi-grid">' +
        '<div class="kpi-card kpi-hero">' +
          '<div class="kpi-top"><span class="kpi-label">成交 GMV</span><span class="kpi-pill">整体产出</span></div>' +
          '<b class="kpi-val">' + money(totals.gmv) + '</b>' +
          '<div class="kpi-foot"><span>1h 净成交</span><b>' + money(totals.net1h) + '</b></div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">投放消耗</span><span class="kpi-pill">达标 ' + totals.plans + ' 计划</span></div>' +
          '<b class="kpi-val">' + money(totals.spend) + '</b>' +
          '<div class="kpi-foot"><span>有消耗视频明细</span><b>' + totals.videos + ' 条</b></div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">支付 ROI</span><span class="kpi-pill">合计口径</span></div>' +
          '<b class="kpi-val">' + fmt(totalRoi, 'roi') + '</b>' +
          '<div class="kpi-foot"><span class="cf-txt">乘方 ' + fmt(roiOf(cfStat), 'roi') + '</span><span class="qy-txt">全域 ' + fmt(roiOf(qyStat), 'roi') + '</span></div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">成交订单</span><span class="kpi-pill">整体单量</span></div>' +
          '<b class="kpi-val">' + fmt(totals.orders, 'orders') + '</b>' +
          '<div class="kpi-foot"><span>乘方 ' + fmt(cfStat.orders, 'orders') + '</span><span>全域 ' + fmt(qyStat.orders, 'orders') + '</span></div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">1h 退款率</span><span class="kpi-pill ' + refundTone + '">' + refundTag + '</span></div>' +
          '<b class="kpi-val">' + fmt(totalRefundRatio, 'refund1h') + '</b>' +
          '<div class="kpi-foot"><span>1h 退款金额</span><b>' + money(totals.refundAmount) + '</b></div>' +
        '</div>' +
      '</div>';
  } else {
    $('#overview').innerHTML =
      '<div class="card" style="padding:18px 20px">' +
        '<div class="sec-head"><h2 id="overview-title">两渠道合计</h2><p>只统计当日消耗满 ¥20 的计划</p></div>' +
        '<p class="overview-note" style="margin-top:12px">至少有一个渠道未完整核实，暂不出合计。下方保留已获取的明细。</p>' +
      '</div>';
  }

  // Section 2 Left: Channel Duel (Spotlights + Mix Bars + Comparison Table)
  const chClass = (c, i) => c.channel === '全域' ? 'qy' : c.channel === '乘方' ? 'cf' : (i ? 'qy' : 'cf');
  const spotlights = '<div class="ch-spotlights">' + channels.map((s, i) => {
    const cls = chClass(s, i);
    const unavailable = s.status === 'unverified' || (s.status === 'partial' && !s.plans);
    return '<div class="ch-spot ' + cls + '">' +
      '<div class="ch-spot-head"><span class="channel-label ' + cls + '">' + esc(s.channel) + '</span><span style="font-size:11.5px;color:var(--ink-2)">' +
        (s.status === 'complete' ? s.plans + ' 计划 · ' + s.videos + ' 视频' : (s.status === 'partial' ? '部分核实' : '未核实')) +
      '</span></div>' +
      '<div class="ch-spot-roi"><span>支付 ROI</span><b>' + (unavailable ? '—' : fmt(roiOf(s), 'roi')) + '</b></div>' +
      '<div class="ch-spot-meta"><span>GMV <strong>' + (unavailable ? '—' : money(s.gmv)) + '</strong></span><span>消耗 <strong>' + (unavailable ? '—' : money(s.spend)) + '</strong></span></div>' +
    '</div>';
  }).join('') + '</div>';

  const mix = (key, name) => {
    if (!totals || !(totals[key] > 0)) return '';
    const p = channels[0][key] * 100 / totals[key];
    return '<div class="mix-row"><strong>' + name + '</strong>' +
      '<span class="segmented" aria-hidden="true"><i style="width:' + p + '%"></i><i style="width:' + (100 - p) + '%"></i></span>' +
      '<span class="mix-caption"><i class="cf">' + esc(channels[0].channel) + ' ' + p.toFixed(1) + '%</i><i class="qy">' + esc(channels[1].channel) + ' ' + (100 - p).toFixed(1) + '%</i></span>' +
    '</div>';
  };
  const mixRows = mix('spend', '消耗占比') + mix('gmv', 'GMV 占比') + mix('net1h', '1h 净成交');

  const col = (s, i) => s.status === 'unverified'
    ? '<span class="missing">未核实</span>'
    : '<span class="channel-label ' + chClass(s, i) + '">' + esc(s.channel) + '</span>';
  const tr = (label, val) => '<tr><th scope="row">' + label + '</th>' +
    channels.map(s => '<td>' + ((s.status === 'unverified' || (s.status === 'partial' && !s.plans)) ? '—' : val(s)) + '</td>').join('') +
    '</tr>';
  const compare = '<table class="compare"><thead><tr><th scope="col">指标对照</th>' +
    channels.map((s, i) => '<th scope="col">' + (s.status === 'unverified' ? '<span class="channel-label ' + chClass(s, i) + '">' + esc(s.channel) + '</span>' : col(s, i)) + '</th>').join('') +
    '</tr></thead><tbody>' +
    tr('消耗', s => money(s.spend)) +
    tr('成交 GMV', s => money(s.gmv)) +
    tr('支付 ROI', s => fmt(roiOf(s), 'roi')) +
    tr('订单 / 1h 净单', s => fmt(s.orders, 'orders') + ' / ' + fmt(s.plans ? s.netOrders1h : null, 'orders')) +
    tr('1h 退款率', s => fmt(ratioOf(s), 'refund1h')) +
    tr('1h 净成交', s => money(s.net1h)) +
    tr('计划 / 视频', s => s.plans + ' / ' + s.videos) +
    '</tbody></table>';

  $('#cards').innerHTML = spotlights +
    (mixRows ? '<div class="mix" aria-label="渠道占比">' + mixRows + '</div>' : '') +
    compare +
    x.channels.filter(c => c.status !== 'complete').map(c =>
      '<div class="compare-detail">' + esc(c.channel) + (c.status === 'partial' ? '部分核实：' : '未核实：') + esc(c.note || '等待数据补齐。') + '</div>'
    ).join('');

  $('#source').innerHTML = x.channels.filter(c => c.note).map(c =>
    '<p>' + esc(c.channel) + '：' + esc(c.note) + (c.titleBasis ? ' ' + esc(c.titleBasis) : '') + '</p>'
  ).join('');

  // Flatten plans & compute 80% major videos
  let plans = x.channels.flatMap((c, j) => c.plans.map((p, i) => {
    let acc = 0;
    const videos = p.videos.map(v => {
      const major = acc * 5 < Math.round(p.spend * 100) * 4;
      acc += Math.round(v.spend * 100);
      return { ...v, major };
    });
    return { ...p, channel: c.channel, videos, key: j + '-' + i };
  }));

  const mostSpend = plans.slice().sort(spendOrder)[0];
  const noSale = plans.filter(p => p.gmv === 0);
  const positiveRefund = plans.filter(p => refundOf(p) > 0).sort((a, b) => refundOf(b) - refundOf(a));
  const refundableComplete = plans.every(p => refundOf(p) != null);
  const knownGMV = plans.filter(p => p.gmv != null).length;
  const ref = positiveRefund[0];

  // Update sidebar counts
  $('#nav-plan-count').textContent = plans.length;
  $('#q-all').textContent = plans.length;
  $('#q-cf').textContent = plans.filter(p => p.channel === '乘方').length;
  $('#q-qy').textContent = plans.filter(p => p.channel === '全域').length;
  $('#q-zero').textContent = noSale.length;
  $('#q-refund').textContent = positiveRefund.length;

  // Section 2 Right: Today's Triage Signals + Spend Health Meter
  const chevron = '<svg class="sig-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  const iconWarn = '<span class="sig-icon warn" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg></span>';
  const iconSpend = '<span class="sig-icon ink" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 20V10M18 20V4M6 20v-4"/></svg></span>';
  const iconRefund = '<span class="sig-icon risk" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg></span>';

  const signal = (icon, title, desc, number, note, type, val) =>
    '<button type="button" class="signal" ' + (type ? 'data-signal-type="' + type + '" data-signal-val="' + esc(val) + '"' : 'disabled') + '>' +
      icon +
      '<span class="sig-body"><strong>' + esc(title) + '</strong><span class="info">' + esc(desc) + '</span></span>' +
      '<span class="side"><b>' + esc(number) + '</b><span class="info">' + esc(note) + '</span></span>' +
      (type ? chevron : '<span></span>') +
    '</button>';

  const sigs = (knownGMV
    ? signal(iconWarn, '有消耗、无成交', noSale.length + ' 个计划 · 整体成交金额为 ¥0', money(sum(noSale, 'spend')), knownGMV === plans.length ? '合计消耗' : '已知 GMV 的计划', noSale.length ? 'zero' : '', '')
    : signal(iconWarn, '有消耗、无成交', '没有可用成交金额', '—', '待核实', '', '')) +
    (mostSpend ? signal(iconSpend, '消耗最高的单条计划', mostSpend.channel + ' · ' + (mostSpend.creator || mostSpend.name), money(mostSpend.spend), 'GMV ' + money(mostSpend.gmv) + ' · ROI ' + fmt(mostSpend.roi, 'roi'), 'plan', mostSpend.key) : '') +
    (ref
      ? signal(iconRefund, '1h 退款金额最高', ref.channel + ' · ' + (ref.creator || ref.name), money(refundOf(ref)), (refundableComplete ? '' : '已知口径内 · ') + (ref.refund1h == null ? '金额已核实' : '退款率 ' + fmt(ref.refund1h, 'refund1h')), 'plan', ref.key)
      : (plans.length ? signal(iconRefund, '1h 退款金额', '当日计划中' + (refundableComplete ? '无已记录退款' : '有部分退款数据缺失'), refundableComplete ? '¥0.00' : '—', refundableComplete ? '已核实金额' : '未作推断', '', '') : ''));

  $('#signals').innerHTML = plans.length
    ? (complete ? '' : '<p class="signals-empty">只查看已获取的计划，不视为全量。</p>') + sigs
    : '<p class="signals-empty">当前暂无已核实的达标计划，数据齐备后可从这里直接进入优先复盘的明细。</p>';

  if (complete && totals.spend > 0) {
    const noSaleSpend = sum(noSale, 'spend') || 0;
    const convSpend = Math.max(0, Math.round((totals.spend - noSaleSpend) * 100) / 100);
    const noSaleShare = noSaleSpend * 100 / totals.spend;
    const convShare = 100 - noSaleShare;
    const hb = $('#health-box');
    hb.hidden = false;
    hb.innerHTML =
      '<div class="health-panel">' +
        '<div class="health-head"><strong>消耗转化结构</strong><span>' + (plans.length - noSale.length) + ' 个有成交 / ' + noSale.length + ' 个无成交</span></div>' +
        '<div class="health-bar" aria-hidden="true"><i class="ok" style="width:' + convShare + '%"></i><i class="zero" style="width:' + noSaleShare + '%"></i></div>' +
        '<div class="health-legend">' +
          '<span><i class="nav-dot cf"></i>有成交消耗 <em>' + money(convSpend) + '</em> (' + convShare.toFixed(1) + '%)</span>' +
          '<span><i class="nav-dot qy"></i>无成交消耗 <em>' + money(noSaleSpend) + '</em> (' + noSaleShare.toFixed(1) + '%)</span>' +
        '</div>' +
        (noSale.length ? '<p class="review-note">无成交计划占总消耗 <b>' + noSaleShare.toFixed(1) + '%</b>。这里的「无成交」只指统计日后台整体成交金额为 ¥0。</p>' : '') +
      '</div>';
  }

  // Section 3: Evidence-based review advice (exact same rules & copy)
  const advice = $('#advice');
  const adviceItems = $('#advice-items');
  if (advice && adviceItems) {
    let safe = channels.filter(t => t.status === 'complete' && t.plans > 0);
    if (safe.length) {
      advice.hidden = false;
      $('#nav-advice').hidden = false;
      $('#m-nav-advice').hidden = false;
      const inside = t => plans.filter(p => p.channel === t.channel);
      const split = t => inside(t).filter(p => p.gmv === 0);
      const largestZero = t => split(t).slice().sort(spendOrder)[0];
      const byEvidence = (a, b) => {
        const ga = a.net1h ?? a.gmv, gb = b.net1h ?? b.gmv;
        return gb - ga || b.orders - a.orders || b.spend - a.spend;
      };
      const replay = t => inside(t).filter(p => p.orders > 0 && p.gmv > 0 && p.roi != null && roiOf(t) != null && p.roi > roiOf(t)).sort(byEvidence)[0];
      const refunds = t => inside(t).filter(p => refundOf(p) > 0).sort((a, b) => refundOf(b) - refundOf(a));

      const button = (p, title, body) =>
        '<button type="button" class="advice-link" data-signal-type="plan" data-signal-val="' + esc(p.key) + '">' +
          '<span><strong><span class="tag ' + (p.channel === '全域' ? 'qy' : 'cf') + '">' + esc(p.channel) + '</span>' + esc(title) + '</strong><small>' + esc(body) + '</small></span>' +
          chevron +
        '</button>';

      const lead = (tagText, tagCls, title, desc, arr) =>
        '<article class="advice-lane">' +
          '<div class="lane-head"><h3>' + title + '</h3><span class="lane-tag ' + tagCls + '">' + tagText + '</span></div>' +
          '<p>' + desc + '</p>' +
          (arr.length ? '<ul>' + arr.map(t => '<li>' + t + '</li>').join('') + '</ul>' : '<p class="small">目前没有符合本项的已核实计划。</p>') +
        '</article>';

      const zeros = safe.flatMap(t => {
        const p = largestZero(t), n = split(t).length;
        if (!p) return [];
        return [button(p, p.creator || p.name, n + ' 个零成交计划共 ' + money(sum(split(t), 'spend')) + '；先查这条 ' + money(p.spend))];
      });
      const candidates = safe.flatMap(t => {
        const p = replay(t);
        if (!p) return [];
        return [button(p, p.creator || p.name, '支付 ROI ' + fmt(p.roi, 'roi') + ' vs 渠道 ' + fmt(roiOf(t), 'roi') + '；' + p.orders + ' 单；1h 净成交 ' + money(p.net1h))];
      });
      const refundFocus = safe.flatMap(t => {
        const r = refunds(t), p = r[0];
        if (!p) return [];
        const net = t.net1h == null || !(t.spend > 0) ? null : t.net1h / t.spend;
        const sharePct = t.refundAmount > 0 ? Math.round(1000 * refundOf(p) / t.refundAmount) / 10 : null;
        const extra = p.orders == null ? '' : '；计划总成交 ' + fmt(p.orders, 'orders') + ' 单';
        const note = '1h 退款 ' + money(refundOf(p)) + (sharePct == null ? '' : '（该渠道 ' + sharePct.toFixed(1) + '%）') + extra;
        return [button(p, p.creator || p.name, note + '；渠道支付 ROI ' + fmt(roiOf(t), 'roi') + '，1h 净成交÷消耗 ' + fmt(net, 'roi'))];
      });

      const totalAdviceBtns = zeros.length + candidates.length + refundFocus.length;
      $('#nav-advice-count').textContent = totalAdviceBtns;

      adviceItems.innerHTML = '<div class="advice-list">' +
        lead('排查消耗', 'warn', '先排查无成交消耗', '先看各渠道消耗最高的零成交计划，对照素材的曝光、点击和商品页承接。缺点击数据时，不判断问题归因。', zeros) +
        lead('复看素材', 'good', '复看当天转化素材', '从当天 ROI 高于本渠道整体、且已成交的计划里，先复看净成交较高的一条。关注是哪条素材在带单，而不是马上加预算。', candidates) +
        lead('复核退款', 'risk', '把退款单独复核', '先核对退款金额最高的计划和退款原因，不把计划退款归到某条视频。1h 净成交÷消耗不等于支付 ROI；总成交单量用于判断样本大小。', refundFocus) +
        '</div>';
    }
  }

  // Section 4: Plan Ledger & Video Drill-down
  const fields = [
    ['spend', '消耗'],
    ['gmv', '成交 GMV'],
    ['roi', '支付 ROI'],
    ['orders', '订单'],
    ['refund1h', '1h 退款率'],
    ['net1h', '1h 净成交']
  ];
  const hdr = type => '<div class="grid thead"><div>' + type + '</div>' + fields.map(([, n]) => '<div>' + n + '</div>').join('') + '</div>';
  const arrow = '<span class="chev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>';
  const share = (a, b) => (a * 100 / b).toFixed(1) + '%';

  const renderMetricVal = (row, k, n, maxSpend, chCls, isPlan) => {
    const raw = row[k];
    const formatted = fmt(raw, k);
    if (k === 'spend') {
      const pct = maxSpend > 0 && raw != null ? Math.max(4, Math.min(100, raw * 100 / maxSpend)) : 0;
      return '<div class="val em"><label>' + n + '</label><span>' + formatted + '</span>' +
        (maxSpend > 0 ? '<span class="spend-bar ' + chCls + '" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' : '') +
      '</div>';
    }
    if (k === 'roi') {
      if (raw == null) return '<div class="val missing"><label>' + n + '</label>—</div>';
      const cls = raw >= 3.5 ? 'roi-high' : raw > 0 ? 'roi-mid' : (isPlan ? 'roi-zero-plan' : 'roi-zero');
      return '<div class="val"><label>' + n + '</label><span class="badge ' + cls + '">' + formatted + '</span></div>';
    }
    if (k === 'refund1h') {
      if (raw == null) return '<div class="val missing"><label>' + n + '</label>—</div>';
      const cls = raw >= 15 ? 'ref-high' : raw > 0 ? 'ref-mid' : 'ref-zero';
      return '<div class="val"><label>' + n + '</label><span class="badge ' + cls + '">' + formatted + '</span></div>';
    }
    const zeroClass = raw === 0 ? ' muted-zero' : '';
    return '<div class="val' + (raw == null ? ' missing' : zeroClass) + '"><label>' + n + '</label><span>' + formatted + '</span></div>';
  };

  const values = (row, maxSpend, chCls, isPlan = false) => fields.map(([k, n]) => renderMetricVal(row, k, n, maxSpend, chCls, isPlan)).join('');

  function videoRows(p) {
    let vs = p.videos;
    if (!vs.length) {
      return '<p class="message">' + esc(p.note || '暂未核实到有消耗的视频，未将计划指标分摊到视频。') + '</p>';
    }
    let vsSpend = sum(vs, 'spend');
    let vsGMV = sum(vs, 'gmv');
    let vsOrders = sum(vs, 'orders');
    let gross = vs.filter(v => v.major);
    let sumMain = sum(gross, 'spend');
    const diff = Math.round((p.spend - vsSpend) * 100) / 100;
    const conflict = (vsGMV != null && p.gmv != null && Math.abs(vsGMV - p.gmv) > .009) || (vsOrders != null && p.orders != null && vsOrders !== p.orders);
    let note = p.note || '';
    if (Math.abs(diff) >= .01 && !note.includes('¥' + Math.abs(diff).toFixed(2))) {
      note += ' 视频消耗合计 ' + money(vsSpend) + '，与计划相差 ' + money(Math.abs(diff)) + '。';
    }
    if (conflict && !p.note) {
      note += ' 视频合计 GMV ' + money(vsGMV) + '，订单 ' + fmt(vsOrders, 'orders') + '，与计划不一致，不做分摊。';
    }
    const chCls = p.channel === '全域' ? 'qy' : 'cf';
    return '<div class="videohead"><h3>视频明细 · ' + vs.length + ' 条</h3><span class="small">' + gross.length + ' 条主力消耗 ' + money(sumMain) + '，占计划 ' + share(sumMain, p.spend) + '</span></div>' +
      '<div class="vtable">' + hdr('视频 / 达人') + vs.map(v =>
        '<div class="video grid ' + chCls + '"><div>' +
          '<strong>' + (v.major ? '<span class="primary">主力</span>' : '') + esc(v.title) + '</strong>' +
          '<div class="smeta">' +
            (v.materialTail ? '<span>素材尾号 ' + esc(v.materialTail) + '</span>' : '') +
            (v.creator && v.creator !== p.creator ? '<span>' + esc(v.creator) + '</span>' : '') +
            '<span>占计划 ' + share(v.spend, p.spend) + '</span>' +
            (v.url ? '<a class="video-link" target="_blank" rel="noopener noreferrer" href="' + esc(v.url) + '">原视频 ↗</a>' : '') +
            (v.netOrders1h != null ? '<span>1h 净单 ' + v.netOrders1h + '</span>' : '') +
            (v.impressions != null ? '<span>曝光 ' + v.impressions.toLocaleString('zh-CN') + '</span>' : '') +
            (v.clicks != null ? '<span>点击 ' + v.clicks + '</span>' : '') +
          '</div>' +
          '<div class="track"><b style="width:' + Math.min(100, v.spend * 100 / p.spend) + '%"></b></div>' +
          (v.note ? '<p class="small-note">' + esc(v.note) + '</p>' : '') +
        '</div>' + values(v, 0, chCls) + '</div>'
      ).join('') + '</div>' + (note ? '<p class="message">' + esc(note) + '</p>' : '');
  }

  let filter = '全部';
  let statusFilter = 'all';
  let signalType = '';
  let signalVal = '';
  let shown = [];
  let opened = new Set();

  const updateSignal = () => {
    $('.active-signal').hidden = !signalType;
    $('#active-signal-text').textContent = signalType === 'zero'
      ? '已筛选：有消耗、无成交'
      : '已定位：' + (plans.find(p => p.key === signalVal)?.name || '单条计划');
  };

  function syncQuickSidebar() {
    let activeKey = '';
    if (signalType === 'zero' || (statusFilter === 'zero' && filter === '全部' && !signalType)) activeKey = 'zero';
    else if (statusFilter === 'refund' && filter === '全部' && !signalType) activeKey = 'refund';
    else if (!signalType && statusFilter === 'all') {
      activeKey = filter === '乘方' ? 'cf' : filter === '全域' ? 'qy' : 'all';
    }
    all('[data-quick]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.quick === activeKey)));
  }

  function chooseChannel(key) {
    filter = key;
    all('[data-key]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
  }

  function chooseStatus(key) {
    statusFilter = key;
    all('[data-status]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.status === key)));
  }

  function focusLedger() {
    $('#plan-title').focus({ preventScroll: true });
    $('#content').scrollIntoView({ block: 'start' });
  }

  all('[data-signal-type]').forEach(b => b.onclick = () => {
    signalType = b.dataset.signalType;
    signalVal = b.dataset.signalVal;
    chooseChannel('全部');
    chooseStatus(signalType === 'zero' ? 'zero' : 'all');
    $('#search').value = '';
    if (signalType === 'plan') opened.add(signalVal);
    updateSignal();
    draw();
    focusLedger();
  });

  $('#clear-signal').onclick = () => {
    signalType = '';
    signalVal = '';
    chooseStatus('all');
    updateSignal();
    draw();
    $('#search').focus();
  };

  all('[data-quick]').forEach(b => b.onclick = () => {
    const q = b.dataset.quick;
    signalType = '';
    signalVal = '';
    $('#search').value = '';
    if (q === 'all') { chooseChannel('全部'); chooseStatus('all'); }
    else if (q === 'cf') { chooseChannel('乘方'); chooseStatus('all'); }
    else if (q === 'qy') { chooseChannel('全域'); chooseStatus('all'); }
    else if (q === 'zero') { chooseChannel('全部'); chooseStatus('zero'); signalType = 'zero'; }
    else if (q === 'refund') { chooseChannel('全部'); chooseStatus('refund'); }
    updateSignal();
    draw();
    focusLedger();
  });

  function draw() {
    const kw = $('#search').value.toLowerCase().trim();
    const sort = $('#sort').value;
    const key = sort === 'roiAsc' ? 'roi' : sort;

    shown = plans.filter(p => {
      if (filter !== '全部' && filter !== p.channel) return false;
      if (signalType) {
        if (signalType === 'zero' ? p.gmv !== 0 : p.key !== signalVal) return false;
      } else if (statusFilter !== 'all') {
        if (statusFilter === 'converted' && !(p.gmv > 0)) return false;
        if (statusFilter === 'zero' && p.gmv !== 0) return false;
        if (statusFilter === 'refund' && !(refundOf(p) > 0)) return false;
      }
      if (kw && ![p.creator, p.name, ...p.videos.flatMap(v => [v.title, v.creator, v.materialTail])].join(' ').toLowerCase().includes(kw)) {
        return false;
      }
      return true;
    }).sort((a, b) =>
      a[key] == null && b[key] == null
        ? b.spend - a.spend
        : a[key] == null
          ? 1
          : b[key] == null
            ? -1
            : (sort === 'roiAsc' ? 1 : -1) * (a[key] - b[key]) || b.spend - a.spend
    );

    const maxSpend = shown.reduce((m, p) => Math.max(m, p.spend || 0), 0);
    $('#amount').textContent = shown.length + ' 个计划' + (shown.length ? ' · ' + money(sum(shown, 'spend')) : '');
    $('#expand').disabled = !shown.length;
    $('#export').disabled = !shown.length;

    $('#list').innerHTML = !shown.length
      ? '<p class="empty">' + (plans.length || kw ? '当前筛选没有匹配计划。' : '暂无达到门槛且已核实的计划。') + '</p>'
      : hdr('渠道 / 计划') + shown.map(p => {
          const chCls = p.channel === '全域' ? 'qy' : 'cf';
          return '<details class="plan" data-id="' + p.key + '" ' + (opened.has(p.key) || kw ? 'open' : '') + '>' +
            '<summary class="grid"><div>' +
              '<div class="smeta">' +
                '<span class="tag ' + chCls + '">' + esc(p.channel) + '</span>' +
                (p.creator ? '<span>' + esc(p.creator) + '</span>' : '') +
                '<span class="meta-sep">·</span>' +
                '<span>' + (p.videos.length ? p.videos.length + ' 条视频' : '视频待核') + '</span>' +
                (p.netOrders1h != null ? '<span class="meta-sep">·</span><span>1h 净单 ' + p.netOrders1h + '</span>' : '') +
              '</div>' +
              '<strong class="pname">' + esc(p.name) + '</strong>' +
            '</div>' + values(p, maxSpend, chCls, true) + arrow + '</summary>' +
            '<div class="videos">' + videoRows(p) + '</div>' +
          '</details>';
        }).join('');

    for (const d of all('.plan')) {
      d.ontoggle = () => {
        if (!d.isConnected) return;
        if (!kw) d.open ? opened.add(d.dataset.id) : opened.delete(d.dataset.id);
        sync();
      };
    }
    sync();
    syncQuickSidebar();
  }

  const expanded = () => shown.length && all('.plan[open]').length === shown.length;
  function sync() { $('#expand').textContent = expanded() ? '全部收起' : '全部展开'; }
  $('#expand').onclick = () => {
    let on = !expanded();
    all('.plan').forEach(d => d.open = on);
    sync();
  };

  for (const btn of all('[data-key]')) {
    btn.onclick = () => {
      signalType = '';
      signalVal = '';
      chooseChannel(btn.dataset.key);
      updateSignal();
      draw();
    };
  }

  for (const btn of all('[data-status]')) {
    btn.onclick = () => {
      signalType = '';
      signalVal = '';
      chooseStatus(btn.dataset.status);
      updateSignal();
      draw();
    };
  }

  $('#search').oninput = draw;
  $('#sort').onchange = draw;

  // Sidebar & Mobile scroll spy for clean active section indicator
  const navLinks = all('[data-nav]');
  const mobileLinks = all('.mobile-nav a[href^="#"]');
  const setActiveSection = id => {
    navLinks.forEach(n => n.classList.toggle('active', n.dataset.nav === id));
    mobileLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
  };
  navLinks.forEach(a => a.addEventListener('click', () => setActiveSection(a.dataset.nav)));
  if ('IntersectionObserver' in window) {
    const sections = ['overview', 'advice', 'content', 'methodology'].map(id => document.getElementById(id)).filter(Boolean);
    const io = new IntersectionObserver(entries => {
      const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length) setActiveSection(visible[0].target.id);
    }, { rootMargin: '-12% 0px -65% 0px', threshold: 0 });
    sections.forEach(s => io.observe(s));
  }

  // CSV export (exact same schema, escaping & filename logic)
  $('#export').onclick = () => {
    const rows = [['日期', '媒介', '渠道', '数据层级', '计划', '达人', '视频标题', '主力', '消耗占计划比例', '消耗(元)', '整体成交金额(元)', '支付ROI', '整体成交订单数', '1小时内退款率', '1小时净成交金额(元)', '1小时净单', '原视频', '说明', '素材尾号', '曝光', '点击']];
    if (shared) rows[0].splice(18, 1);
    const detail = r => [r.spend, r.gmv, r.roi, r.orders, r.refund1h == null ? '' : r.refund1h.toFixed(2) + '%', r.net1h, r.netOrders1h];
    for (const p of shown) {
      const base = [x.date, '歪歪', p.channel];
      rows.push([...base, '计划', p.name, p.creator, '', '', '', ...detail(p), '', p.note, '', '', '']);
      for (const v of p.videos) {
        rows.push([...base, '视频', p.name, v.creator || p.creator, v.title, v.major ? '是' : '否', share(v.spend, p.spend), ...detail(v), v.url, v.note, v.materialTail, v.impressions, v.clicks]);
      }
    }
    if (shared) for (const row of rows.slice(1)) row.splice(18, 1);
    const field = t => {
      let s = String(t ?? '');
      if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    let csv = '\ufeff' + rows.map(row => row.map(field).join(',')).join('\r\n');
    const loc = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    const suffix = signalType === 'zero' || statusFilter === 'zero'
      ? '无成交'
      : signalType === 'plan'
        ? '单条计划'
        : statusFilter === 'converted'
          ? '有成交'
          : statusFilter === 'refund'
            ? '有退款'
            : filter;
    a.href = loc;
    a.download = x.date + '-歪歪千川明细-' + suffix + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(loc), 10000);
  };

  draw();
}

;(function () {
  const current = new URL(location.href);
  const valid = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
  const scope = new URL('./', current.href);

  async function get(rel) {
    const u = new URL(rel, scope);
    if (u.origin !== location.origin) throw Error('Cross-origin data blocked');
    const r = await fetch(u, { cache: 'no-store', credentials: 'omit' });
    if (!r.ok || !r.headers.get('Content-Type')?.includes('application/json')) throw Error('Missing published data');
    return await r.json();
  }

  let load = async () => {
    const index = await get('dates.json');
    if (!Array.isArray(index) || !index.every(valid)) throw Error('Invalid date list');
    const days = [...new Set(index)].sort().reverse();
    const requested = current.searchParams.get('day') || days[0];
    const x = days.includes(requested) ? await get('reports/' + requested + '.json') : null;
    if (x && x.date !== requested) throw Error('Invalid date data');
    if (x) {
      document.querySelector('#readout').hidden = false;
      document.querySelector('#content').hidden = false;
      document.querySelector('#export').disabled = false;
    }
    app({ x, days, requested: valid(requested) ? requested : '', offline: false, shared: true });
  };

  load().catch(() => {
    document.querySelector('#overview').innerHTML = '<div class="card" style="padding:24px;text-align:center"><h2>日报暂时未加载</h2><p style="margin-top:6px;color:var(--muted)">请稍后刷新页面。</p></div>';
    document.querySelector('#export').disabled = true;
  });
})();
