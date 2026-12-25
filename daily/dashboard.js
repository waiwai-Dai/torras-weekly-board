function app({ x, days, requested, offline, shared, week, range }) {
  const $ = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[<>&"']/g, t => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;'
  }[t]));
  const money = n => n == null ? '—' : '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fixed=(n,d=2)=>n.toLocaleString('en-US',{useGrouping:false,minimumFractionDigits:d,maximumFractionDigits:d});
  const fmt = (n, key) => n == null
    ? '—'
    : key === 'roi'
      ? fixed(n)
      : key === 'refund1h'
        ? fixed(n) + '%'
        : key.toLowerCase().includes('orders')
          ? String(n)
          : money(n);
  const M=DailyMetrics;
  const {sum,refundOf,roiOf,ratioOf}=M;
  const dateLabel = d => d + '  周' + '日一二三四五六'[new Date(d + 'T00:00:00Z').getUTCDay()];
  const yesterday = new Date(Date.now() + 8 * 36e5 - 864e5).toISOString().slice(0, 10);
  const options = offline ? [x.date] : days;

  const dayLink=d=>'?day='+encodeURIComponent(d)+'#overview';
  const dateQuery=(a,b)=>'?from='+encodeURIComponent(a)+'&to='+encodeURIComponent(b)+'#overview';
  const spanLabel=range?range.from+' 至 '+range.to:'';
  const fallback=days.includes(requested)?requested:days[0];
  const single=$('#singleMode'), multi=$('#rangeMode');
  single.disabled=multi.disabled=!days.length;
  single.setAttribute('aria-pressed',String(!range));
  multi.setAttribute('aria-pressed',String(!!range));
  single.onclick=()=>{if(range) location.assign(dayLink(days.includes(range.to)?range.to:fallback));};
  multi.onclick=()=>{
    if(range) {$('#rangeFrom').focus(); return;}
    const monday=M.calendar(fallback).reverse().find(d=>new Date(d+'T00:00:00Z').getUTCDay()===1);
    location.assign(dateQuery(monday<days.at(-1)?days.at(-1):monday,fallback));
  };
  if(range){
    document.body.classList.add('range-mode');
    $('#date').closest('.input-wrap').hidden=true;
    $('#rangeForm').hidden=false;
    const start=$('#rangeFrom'),end=$('#rangeTo'),hint=$('#rangeHint');
    for(const input of [start,end]){
      input.min=days.at(-1)||'';input.max=days[0]||'';
      input.value=input===start?range.from:range.to;
      input.setAttribute('aria-describedby','rangeHint');
    }
    const fieldCheck=()=>{
      const error=rangeError(start.value,end.value,days);
      hint.textContent=error||(start.value===range.from&&end.value===range.to
        ? '北京时间，含首尾两天' : '日期已改，点「查看合计」更新下方数据');
      hint.classList.toggle('error',!!error);
      const dirty=!!error || start.value!==range.from || end.value!==range.to;
      document.body.classList.toggle('range-dirty',dirty);
      $('#copy-report').disabled=$('#export').disabled=dirty||!range.days.length||range.days.some(d=>!d.row);
      for(const field of [start,end]) field.setAttribute('aria-invalid',String(!!error));
      return !error;
    };
    start.oninput=end.oninput=fieldCheck;
    window.addEventListener('pageshow',e=>{ if(e.persisted) fieldCheck(); });
    $('#rangeForm').onsubmit=e=>{
      e.preventDefault();
      if(fieldCheck()) location.assign(dateQuery(start.value,end.value));
      else (start.validity.valid?end:start).focus();
    };
    $('#sidebar-filters').hidden=$('#nav-content').hidden=$('.mobile-nav [href="#content"]').hidden=true;
    $('#copy-report').lastChild.textContent='复制区间摘要';
    $('#export').lastChild.textContent='导出区间汇总';
    if(range.error){
      fieldCheck();
      document.body.classList.remove('range-dirty');
      $('#rangeHint').textContent=range.error;
      $('#page-heading').textContent='区间汇总';
      $('#overview').innerHTML='<div class="card" style="padding:18px"><h2 id="overview-title">请选择有效的日期区间</h2><p class="scope-lead">'+esc(range.error)+'</p></div>';
      $('#sidebar-status').textContent='所选区间无效';
      return;
    }
  }

  $('#export').title=range?'导出全计划区间汇总、分渠道和逐日数据':'仅导出当前筛选到的日消耗满 ¥20 的计划及视频';
  $('#date').innerHTML = (!x && options.length ? '<option value="" disabled selected>请选择已核实日期</option>' : '') + (options.length
    ? options.map(d => '<option value="' + d + '" ' + (x?.date === d ? 'selected' : '') + '>' + dateLabel(d) + '</option>').join('')
    : '<option>暂无统计日期</option>');
  $('#date').disabled = !options.length || (options.length < 2 && !!x);
  $('#date').onchange = e => location.assign('?day=' + encodeURIComponent(e.target.value));

  if (!x && !range) {
    $('#copy-report').disabled=true;
    const listed=days.includes(requested);
    $('#overview').classList.add('empty-card');
    $('#overview').innerHTML = '<h2 id="overview-title">暂无已核实日报</h2><p class="scope">' + esc(requested || '所选日期') + (listed?' 暂时读取失败，请重试。':' 无日报。请切换到其他日期或稍后刷新。')+'</p>';
    $('#readout').hidden = true;
    $('#advice').hidden = true;
    $('#export').disabled = true;
    $('#content').hidden = true;
    $('#sidebar-filters').hidden = true;
    $('#sidebar-status').innerHTML = '<div class="status-pill pending">暂无日报</div><small>' + esc(requested || '所选日期') + '</small>';
    return;
  }

  if (typeof ProductSales !== 'undefined') {
    const scopes=(range ? range.days : [{day:x.date,report:x}]).map(slot=>({
      day:slot.day,archive:Object.fromEntries((slot.report?.channels||[]).map(c=>[
        c.channel==='乘方'?'cf':'qy', M.overall(c)
      ]))
    }));
    // A missing optional product archive must never block plan KPIs.
    ProductSales.mount(scopes).catch(()=>{
      const el=document.querySelector('#ps-results');
      if(el) el.textContent='商品明细读取失败，请刷新重试。原日报指标不受影响。';
    });
  }

  const latest = range ? null : x.channels.map(c => c.checkedAt).sort().at(-1);
  const spendOrder = (a,b) => b.spend-a.spend;
  const totals=range ? M.interval(range.days.map(d=>d.report)) : M.snapshot(x);
  const channels = totals?.channels || ['乘方','全域'].map((name,i)=>
    (!range && M.overall(x.channels[i])) || {channel:name,status:'unverified'});
  const complete=!!totals;
  const history=week.map(M.snapshot);
  const previous=history[5];
  const verified=range?.days.filter(d=>d.row).length;
  const coverage=range ? '已核实 '+verified+' / '+range.days.length+' 天':'';
  const kind=range?'区间汇总':'投放复盘';
  document.title = (spanLabel||x.date)+' · 歪歪的千川'+kind;
  if(range){
    $('#page-heading').textContent=spanLabel;
    $('#topbar-sub').className='topbar-sub'+(complete?'':' pending');
    $('#topbar-sub').innerHTML='<b>'+coverage+'</b><span>·</span><span>区间汇总 · 媒介歪歪</span>';
    $('#sidebar-status').innerHTML='<div class="status-pill'+(complete?'':' pending')+'">'+coverage+'</div><div>区间汇总</div><small>'+spanLabel+'</small>';
  } else {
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

  }

  // Section 1: Overview KPI Bento
  const cfStat = channels.find(c => c.channel === '乘方') || channels[0];
  const qyStat = channels.find(c => c.channel === '全域') || channels[1];

  if (complete) {
    const totalRoi = roiOf(totals);
    const totalRefundRatio = ratioOf(totals);
    const refundTone = totalRefundRatio == null ? '' : totalRefundRatio >= 15 ? 'risk' : totalRefundRatio != null && totalRefundRatio >= 8 ? 'warn' : 'good';
    const refundTag = totalRefundRatio == null ? (totals.gmv===0?'无成交':'待核实') : totalRefundRatio >= 15 ? '偏高' : totalRefundRatio >= 8 ? '关注' : '平稳';

    $('#overview').innerHTML =
      '<div class="sec-head" style="margin-bottom:-2px"><h2 id="overview-title">两渠道合计</h2><p>乘方 + 全域 · 含消耗不足 ¥20 的计划</p></div>' +
      '<div class="kpi-grid">' +
        '<div class="kpi-card kpi-hero">' +
          '<div class="kpi-top"><span class="kpi-label">成交 GMV</span><span class="kpi-pill">整体产出</span></div>' +
          '<b class="kpi-val">' + money(totals.gmv) + '</b>' +
          '<div class="kpi-foot"><span>1h 净成交</span><b>' + money(totals.net1h) + '</b></div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-top"><span class="kpi-label">投放消耗</span><span class="kpi-pill">全计划</span></div>' +
          '<b class="kpi-val">' + money(totals.spend) + '</b>' +
          '<div class="kpi-foot"><span>'+(range?'计划日（不去重）':'后台计划')+'</span><b>'+(totals.plans??'—')+'</b></div>' +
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
        '<div class="sec-head"><h2 id="overview-title">两渠道合计</h2><p>后台全部计划</p></div>' +
        '<p class="overview-note" style="margin-top:12px">'+(range?'日期有缺口或全计划数据未核实，暂不合计；已核实的日期请看下方逐日数据。':'后台全计划数据尚未核齐，暂不合计。下方明细仅含日消耗满 ¥20 的计划。')+'</p>' +
      '</div>';
  }

  if(complete && totals.net1h==null){
    const missing=channels.filter(c=>c.net1h==null).map(c=>c.channel).join('、');
    $('#overview').insertAdjacentHTML('beforeend','<p class="scope-lead">'+esc(missing)+'的全计划 1h 净成交尚未核齐，合计退款额与退款率暂留空。</p>');
  }

  // Section 2 Left: Channel Duel (Spotlights + Mix Bars + Comparison Table)
  const chClass = (c, i) => c.channel === '全域' ? 'qy' : c.channel === '乘方' ? 'cf' : (i ? 'qy' : 'cf');
  const spotlights = '<div class="ch-spotlights">' + channels.map((s, i) => {
    const cls = chClass(s, i);
    const unavailable = s.status === 'unverified' || (s.status === 'partial' && !s.plans);
    return '<div class="ch-spot ' + cls + '">' +
      '<div class="ch-spot-head"><span class="channel-label ' + cls + '">' + esc(s.channel) + '</span><span style="font-size:11.5px;color:var(--ink-2)">' +
        (s.status === 'complete' ? (s.plans==null?'全计划':s.plans+(range?' 计划日':' 个计划')) : (s.status === 'partial' ? '部分核实' : '未核实')) +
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
    tr('订单 / 1h 净单', s => fmt(s.orders, 'orders') + ' / ' + fmt(s.netOrders1h, 'orders')) +
    tr('1h 退款率', s => fmt(ratioOf(s), 'refund1h')) +
    tr('1h 净成交', s => money(s.net1h)) +
    tr(range?'计划日（不去重）':'后台计划', s => s.plans ?? '—') +
    '</tbody></table>';

  $('#cards').innerHTML = spotlights +
    (mixRows ? '<div class="mix" aria-label="渠道占比">' + mixRows + '</div>' : '') +
    compare +
    (range?[]:x.channels).filter(c => c.status !== 'complete').map(c =>
      '<div class="compare-detail">' + esc(c.channel) + (c.status === 'partial' ? '部分核实：' : '未核实：') + esc(c.note || '等待数据补齐。') + '</div>'
    ).join('');

  bindNav();
  function describe(r){
    return '消耗 '+money(r.spend)+'｜GMV '+money(r.gmv)+'｜支付 ROI '+fmt(roiOf(r),'roi')+'｜成交 '+fmt(r.orders,'orders')+' 单｜1h 退款率 '+fmt(ratioOf(r),'refund1h');
  }
  if(range) {
    $('#readout').hidden=false;
    $('#review-title').textContent='逐日数据';
    $('#review .sec-head p').textContent='全部计划 · 点击查看单日详情';
    $('#signals').className='range-days';
    $('#signals').innerHTML=range.days.map(({day,row,reason})=>{
      const metric=(label,k)=>'<div><dt>'+label+'</dt><dd>'+fmt(row[k],k)+'</dd></div>';
      return '<article class="range-day'+(row?'':' unknown')+'"><header><strong>'+dateLabel(day)+'</strong>'+
        (row?'<a href="'+dayLink(day)+'" aria-label="查看 '+day+' 日报">查看日报 ↗</a>':'<small>'+reason+'</small>')+
        '</header>'+(row?'<dl>'+metric('成交 GMV','gmv')+metric('消耗','spend')+metric('支付 ROI','roi')+metric('订单','orders')+metric('1h 退款率','refund1h')+'</dl>':'')+'</article>';
    }).join('');
    $('#health-box').hidden=false;
    $('#health-box').innerHTML='<p class="scope-lead"><strong>区间口径</strong> · 包含首尾两天的全部计划。ROI 按总 GMV ÷ 总消耗计算，退款率按退款总额 ÷ 总 GMV 计算。日消耗满 ¥20 的计划、视频和复盘建议请进入单日日报查看。</p>';
    if(complete){
      bindCopy(()=>[spanLabel+' 千川区间汇总 · 媒介歪歪（全计划）',coverage,'两渠道合计：'+describe(totals),...channels.map(c=>c.channel+'：'+describe(c))].join('\n'),spanLabel+' 区间摘要');
      $('#export').disabled=false;
      $('#export').onclick=()=>{
        const rows=[['起始日期','结束日期','媒介','范围（全部计划）','消耗(元)','整体成交金额(元)','支付ROI','成交订单','1h退款金额(元)','1h退款率','1h净成交(元)','1h净单','计划日(不去重)']];
        const include=(a,b,stats)=>{
          for(const row of [stats,...stats.channels])
            rows.push([a,b,'歪歪',row.channel||'双渠道合计',row.spend,row.gmv,row.roi==null?'':fixed(row.roi),row.orders,row.refundAmount,row.refund1h==null?'':fmt(row.refund1h,'refund1h'),row.net1h,row.netOrders1h,row.plans]);
        };
        include(range.from,range.to,totals);
        if(range.days.length>1) for(const {day,row} of range.days) include(day,day,row);
        download(rows,range.from+'至'+range.to+'-歪歪千川全计划汇总.csv');
      };
    }
    return;
  }
  $('#source').innerHTML = x.channels.filter(c => c.note).map(c =>
    '<p>' + esc(c.channel) + '：' + esc(c.note) + (c.titleBasis ? ' ' + esc(c.titleBasis) : '') + '</p>'
  ).join('');

  // Flatten plans & compute 80% major videos
  let plans = x.channels.flatMap((c, j) => c.plans.map((p, i) => {
    const q={...p,channel:c.channel,key:j+'-'+i,videos:M.majorVideos(p)};
    return {...q,category:M.category(q),burn:M.streak(q,week)};
  }));

  const detailChannels=x.channels.map(c=>({channel:c.channel,status:c.status,...M.aggregate(c.plans)}));
  const detailTotal=M.aggregate(plans);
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

  if (detailChannels.every(c=>c.status==='complete') && detailTotal.spend > 0 && knownGMV === plans.length) {
    const noSaleSpend = sum(noSale, 'spend') || 0;
    const convSpend = Math.max(0, Math.round((detailTotal.spend - noSaleSpend) * 100) / 100);
    const noSaleShare = noSaleSpend * 100 / detailTotal.spend;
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
        (noSale.length ? '<p class="review-note">无成交计划占达标计划消耗 <b>' + noSaleShare.toFixed(1) + '%</b>。这里的「无成交」只指统计日后台整体成交金额为 ¥0。</p>' : '') +
      '</div>';
  }

  // Section 3: Evidence-based review advice (exact same rules & copy)
  const reviewPicks={zero:[],replay:[],refund:[]};
  const advice = $('#advice');
  const adviceItems = $('#advice-items');
  if (advice && adviceItems) {
    let safe = detailChannels.filter(t => t.status === 'complete' && t.plans > 0);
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
        reviewPicks.zero.push(p);
        return [button(p, p.creator || p.name, n + ' 个零成交计划共 ' + money(sum(split(t), 'spend')) + '；先查这条 ' + money(p.spend))];
      });
      const candidates = safe.flatMap(t => {
        const p = replay(t);
        if (!p) return [];
        reviewPicks.replay.push(p);
        return [button(p, p.creator || p.name, '支付 ROI ' + fmt(p.roi, 'roi') + ' vs 渠道达标计划 ' + fmt(roiOf(t), 'roi') + '；' + p.orders + ' 单；1h 净成交 ' + money(p.net1h))];
      });
      const refundFocus = safe.flatMap(t => {
        const r = refunds(t), p = r[0];
        if (!p) return [];
        reviewPicks.refund.push(p);
        const net = t.net1h == null || !(t.spend > 0) ? null : t.net1h / t.spend;
        const sharePct = t.refundAmount > 0 ? Math.round(1000 * refundOf(p) / t.refundAmount) / 10 : null;
        const extra = p.orders == null ? '' : '；计划总成交 ' + fmt(p.orders, 'orders') + ' 单';
        const note = '1h 退款 ' + money(refundOf(p)) + (sharePct == null ? '' : '（该渠道达标计划 ' + sharePct.toFixed(1) + '%）') + extra;
        return [button(p, p.creator || p.name, note + '；渠道达标计划 ROI ' + fmt(roiOf(t), 'roi') + '，1h 净成交÷消耗 ' + fmt(net, 'roi'))];
      });

      const totalAdviceBtns = zeros.length + candidates.length + refundFocus.length;
      $('#nav-advice-count').textContent = totalAdviceBtns;

      adviceItems.innerHTML = '<div class="advice-list">' +
        lead('排查消耗', 'warn', '先排查无成交消耗', '先看各渠道消耗最高的零成交计划，对照素材的曝光、点击和商品页承接。缺点击数据时，不判断问题归因。', zeros) +
        lead('复看素材', 'good', '复看当天转化素材', '从当天 ROI 高于本渠道达标计划整体、且已成交的计划里，先复看净成交较高的一条。关注是哪条素材在带单，而不是马上加预算。', candidates) +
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
  // Match by Beijing calendar date. Missing reports never become artificial zeroes.
  const calendar=M.calendar(x.date);
  const dayPart=day=>day.slice(5).replace('-','/');
  const deltaText=k=>{
    const d=M.change(totals,previous,k);
    if(d==null) return totals?.[k]!=null && previous && previous[k]===0 && !['roi','refund1h'].includes(k)
      ? '前日基数为 0' : '—';
    const places=['roi','refund1h'].includes(k)?2:1;
    const value=fixed(Math.abs(d),places);
    const sign=Number(value)===0?'':(d>0?'+':'−');
    return sign+value+(k==='roi'?'':k==='refund1h'?' 个百分点':'%');
  };
  all('.kpi-card .kpi-val').forEach((el,i)=>{
    const k=['gmv','spend','roi','orders','refund1h'][i];
    const d=M.change(totals,previous,k);
    const direction=k==='refund1h' ? -d : d;
    const tone=d==null || k==='spend' || !/^[+−]/.test(deltaText(k)) ? '' : direction>0?'up':'down';
    el.insertAdjacentHTML('afterend','<div class="kpi-delta" title="对比 '+calendar[5]+'">较前日 <b class="'+tone+'">'+deltaText(k)+'</b></div>');
  });
  const point=(index,channel,key)=>history[index]?.channels[channel]?.[key]??null;
  const graph=(key,label)=>{
    const series=[0,1].map(j=>calendar.map((_,i)=>point(i,j,key)));
    const peak=Math.max(0,...series.flat().filter(Number.isFinite));
    const top=peak>0?Math.ceil(peak*1.10*10)/10:1;
    const xAt=i=>60+i*60, yAt=v=>110-95*v/top;
    const names=['乘方','全域'];
    let svg='';
    for(const k of [0,.5,1]) {
      const y=yAt(top*k);
      const number=(top*k).toLocaleString('zh-CN',{maximumFractionDigits:2});
      svg+='<line x1="52" x2="432" y1="'+y+'" y2="'+y+'" stroke="var(--line)"/>'+
           '<text x="44" y="'+(y+4)+'" text-anchor="end">'+number+'</text>';
    }
    calendar.forEach((day,i)=>{
      svg+='<text x="'+xAt(i)+'" y="134" text-anchor="middle">'+dayPart(day)+'</text>';
    });
    let legend='';
    series.forEach((row,j)=>{
      const cls=j?'qy':'cf';
      legend+='<span class="'+cls+'-value">'+(j?'◆ ':'● ')+names[j]+' '+fmt(row[6],key)+'</span>';
      const color='var(--'+cls+')';
      let path='';
      row.forEach((v,i)=>{
        if(v!=null) path+=(row[i-1]==null?'M':'L')+xAt(i)+' '+yAt(v)+' ';
      });
      if(path) svg+='<path d="'+path+'" stroke="'+color+'" stroke-width="2.4" fill="none" '+(j?'stroke-dasharray="6 4"':'')+'/>';
      row.forEach((v,i)=>{
        if(v==null) return;
        const tip='<title>'+calendar[i]+' · '+names[j]+' '+label+' '+fmt(v,key)+'</title>';
        const cx=xAt(i),cy=yAt(v);
        svg+=j?'<rect x="'+(cx-3.5)+'" y="'+(cy-3.5)+'" width="7" height="7" transform="rotate(45 '+cx+' '+cy+')" fill="'+color+'">'+tip+'</rect>':
          '<circle cx="'+cx+'" cy="'+cy+'" r="5" stroke="'+color+'" fill="white" stroke-width="2">'+tip+'</circle>';
      });
    });
    return '<figure class="trend-graph"><figcaption><strong>'+label+'</strong>'+legend+'</figcaption>'+
      '<svg viewBox="-42 0 492 146" role="img" aria-label="'+label+'：乘方为实线圆点，全域为虚线菱形；每日数值见下方表格。">'+svg+'</svg></figure>';
  };
  const n=history.filter(Boolean).length;
  const histories=calendar.map((day,i)=>'<tr><th scope="row">'+dayPart(day)+'</th>'+
    ['spend','roi'].flatMap(k=>[0,1].map(j=>'<td>'+fmt(point(i,j,k),k)+'</td>')).join('')+'</tr>').join('');
  $('#trends').hidden=false;
  $('#trends').innerHTML='<div class="sec-head"><h2 id="trends-title">近 7 日趋势 · 全计划</h2><p>'+dayPart(calendar[0])+' 至 '+dayPart(x.date)+' · 已核实 '+n+' / 7 天</p></div>'+
    '<div class="trend-grid">'+graph('spend','消耗（元）')+graph('roi','支付 ROI')+'</div>'+
    '<p class="trend-note">'+(n<2?'数据不足，暂不判断走势。':'')+(!previous?'前一自然日暂无完整数据，环比留空。':'')+'图例为所选日数值；缺报或未核实不连线，不按 0 处理。</p>'+
    '<details class="trend-values"><summary>查看每日数值'+arrow+'</summary><div><table><thead><tr><th scope="col">日期</th><th scope="col">乘方消耗</th><th scope="col">全域消耗</th><th scope="col">乘方 ROI</th><th scope="col">全域 ROI</th></tr></thead><tbody>'+histories+'</tbody></table></div></details>';
  const burned=plans.filter(p=>p.burn).sort((a,b)=>b.burn.spend-a.burn.spend);
  const burnTag=p=>p.burn?'<span class="burn-tag">连续空耗 '+p.burn.count+' 天 · '+money(p.burn.spend)+'</span>':'';
  if(burned.length) $('#overview').insertAdjacentHTML('afterend',
    '<section class="burn-alert"><h3>连续空耗预警 · '+burned.length+' 个计划</h3>'+
    burned.map(p=>'<button type="button" data-signal-type="plan" data-signal-val="'+esc(p.key)+'"><strong>'+esc(p.channel+' · '+p.name)+'</strong><span>连续 '+p.burn.count+' 天零成交 · 累计 '+money(p.burn.spend)+' ›</span></button>').join('')+
    '<small>近 7 天内，按渠道、计划全名及达人名唯一匹配；重名、缺报即中断。点击核对，不自动操作。</small></section>');
  else $('#trends').insertAdjacentHTML('beforeend','<p class="trend-note">连续空耗 · '+(!previous||!complete?'暂缺连续两日的完整数据。':'已核实的相邻日报里，暂未发现连续至少 2 天零成交且累计消耗超过 ¥300 的同名计划。')+'</p>');

  // A personal review queue on this browser only. Never included in the public report or summary.
  const choices=['','关停','观察','复刻','查退款'];
  const todoKeys=new Map(),todos=new Map();
  let temporary=false;
  for(const p of plans) {
    const same=plans.filter(q=>q.channel===p.channel&&q.name===p.name&&q.creator===p.creator);
    if(same.length!==1) continue; // An ambiguous duplicate cannot inherit another plan's mark.
    const storageKey='qc-daily:todo:v1:'+JSON.stringify([x.date,p.channel,p.name,p.creator]);
    todoKeys.set(p.key,storageKey);
    try {
      const current=localStorage.getItem(storageKey);
      if(choices.includes(current)&&current) todos.set(p.key,current);
    } catch {temporary=true;}
  }
  function updateTodos() {
    $('#todo-status').textContent='当日待办 '+todos.size+' 条 · '+(temporary?'本地存储不可用，新增标记仅本页有效。':'仅保存在本浏览器，')+'不执行投放操作。';
    $('#export-todos').disabled=!todos.size;
    for(const d of all('.plan')) {
      const action=todos.get(d.dataset.id)||'';
      const tag=d.querySelector('.todo-tag');
      tag.hidden=!action;
      tag.textContent=action?'待办 · '+action:'';
      d.querySelector('select[data-todo]').value=action;
    }
  }
  const taskControls=p=>'<div class="plan-actions"><label for="todo-'+p.key+'">今日待办</label>'+
    '<select data-todo="'+p.key+'" id="todo-'+p.key+'" aria-label="今日待办 '+esc(p.name)+'">'+
    choices.map(s=>'<option value="'+s+'" '+(todos.get(p.key)===s?'selected':'')+'>'+(s||'未标记')+'</option>').join('')+
    '</select><span>'+(todoKeys.has(p.key)?'仅个人标记，不会修改投放':'同名计划无法唯一匹配，标记仅本页有效')+'</span></div>';
  $('#list').addEventListener('change',e=>{
    if(!e.target.matches('select[data-todo]')) return;
    const key=e.target.dataset.todo, action=e.target.value;
    if(!plans.some(p=>p.key===key)||!choices.includes(action)) return;
    if(action) todos.set(key,action); else todos.delete(key);
    if(!todoKeys.has(key)) temporary=true;
    if(todoKeys.has(key)) {
      try {
        if(action) localStorage.setItem(todoKeys.get(key),action);
        else localStorage.removeItem(todoKeys.get(key));
      } catch {temporary=true;}
    }
    updateTodos();
  });
  window.addEventListener('storage',e=>{
    if(e.key===null) todos.clear();
    else for(const [key,storageKey] of todoKeys) if(storageKey===e.key) {
      if(e.newValue&&choices.includes(e.newValue)) todos.set(key,e.newValue);
      else todos.delete(key);
    }
    updateTodos();
  });
  $('#export-todos').onclick=()=>{
    const rows=[['日期','媒介','渠道','计划','达人','品类（推断）','消耗(元)','GMV(元)','支付ROI','1小时退款率','人工待办（未执行）']];
    for(const p of plans.filter(p=>todos.has(p.key))) rows.push([x.date,'歪歪',p.channel,p.name,p.creator,p.category,p.spend,p.gmv,p.roi,p.refund1h==null?'':fmt(p.refund1h,'refund1h'),todos.get(p.key)]);
    if(rows.length>1) download(rows,x.date+'-歪歪调整清单-仅标记.csv');
  };

  function dailyText() {

    const lines=[x.date+' 千川日报 · 媒介歪歪（全计划）'];
    if(complete) lines.push('两渠道合计：'+describe(totals));
    else lines.push('两渠道数据未齐，暂不合计。');
    for(const channel of channels) lines.push(channel.channel+'：'+(channel.status==='complete'?describe(channel):'未完整核实'));
    if(complete&&roiOf(cfStat)!=null&&roiOf(qyStat)!=null) {
      const cmp=M.change(cfStat,qyStat,'roi');
      lines.push(Number(fixed(Math.abs(cmp)))===0 ? '两渠道支付 ROI 接近。' :
        (cmp>0?'乘方':'全域')+'支付 ROI 比'+(cmp>0?'全域':'乘方')+'高 '+fixed(Math.abs(cmp))+'（按未取整值计算）。');
    }
    if(complete&&previous) lines.push('较前日：GMV '+deltaText('gmv')+'，消耗 '+deltaText('spend')+'，ROI '+deltaText('roi')+'，退款率 '+deltaText('refund1h')+'。');
    lines.push('重点复盘（以下仅限日消耗 ≥ ¥20 的 '+plans.length+' 个计划）');
    if(burned.length) lines.push('连续空耗：'+burned.map(p=>p.channel+' '+p.name+' '+p.burn.count+' 天 '+money(p.burn.spend)).join('；')+'（按同名匹配）');
    for(const [k,prefix,metric] of [
      ['zero','优先排查',p=>'零成交，消耗 '+money(p.spend)],
      ['replay','复看素材',p=>'ROI '+fmt(p.roi,'roi')+'，1h 净成交 '+money(p.net1h)],
      ['refund','核对退款',p=>'1h 退款 '+money(refundOf(p))]
    ]) {
      const items=reviewPicks[k].map(p=>p.channel+' '+p.name+'（'+metric(p)+'）');
      lines.push(prefix+'：'+(items.join('；')||'暂无可核实对象'));
    }
    return lines.join('\n');
  }
  bindCopy(dailyText,x.date+' 全计划摘要，不含个人待办');
  function bindCopy(makeText,label){
    $('#copy-report').disabled=false;
    $('#close-copy').onclick=()=>{$('#copy-fallback').hidden=true;$('#copy-report').focus();};
    let dismiss;
    $('#copy-report').onclick=async()=>{
      const text=makeText();
      $('#copy-fallback').hidden=true;
      clearTimeout(dismiss);
      try {
        await navigator.clipboard.writeText(text);
        $('#copy-feedback').hidden=false;
        $('#copy-feedback').textContent='已复制 '+label+'。';
        dismiss=setTimeout(()=>$('#copy-feedback').hidden=true,3600);
      } catch {
        $('#copy-feedback').hidden=true;
        $('#copy-fallback').hidden=false;
        $('#copy-text').value=text;
        $('#copy-text').focus();
        $('#copy-text').select();
      }
    };

  }

  function traffic(v) {
    const {ctr,cpc,cpm,flag}=M.videoMetrics(v);
    return '<div class="traffic"><span>CTR '+fmt(ctr,'refund1h')+'</span><span>CPC '+money(cpc)+'</span><span>CPM '+money(cpm)+'</span>'+
        (flag?'<span class="flag-tag">'+esc(flag)+'</span>':'')+'</div>';
  }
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

  const kwMatch=(plan,vs)=>{
    const kw=$('#search').value.toLowerCase().trim();
    return kw && ![plan.creator,plan.name,plan.category].join(' ').toLowerCase().includes(kw) &&
      vs.some(v=>[v.title,v.creator].join(' ').toLowerCase().includes(kw));
  };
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
    const tail=vs.filter(M.low);
    const renderRows=rows=>rows.map(v=>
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
          traffic(v)+
          '<div class="track"><b style="width:' + Math.min(100, v.spend * 100 / p.spend) + '%"></b></div>' +
          (v.note ? '<p class="small-note">' + esc(v.note) + '</p>' : '') +
        '</div>' + values(v, 0, chCls) + '</div>'
      ).join('');
    const collapsed=tail.length ? '<details class="tail" '+(kwMatch(p,tail)?'open':'')+'><summary><span><span class="expanded-label">收起</span><span class="collapsed-label">展开</span>其余 '+tail.length+' 条低消耗视频（合计 '+money(sum(tail,'spend'))+'）</span>'+arrow+'</summary>'+renderRows(tail)+'</details>' : '';
    return '<div class="videohead"><h3>视频明细 · ' + vs.length + ' 条</h3><span class="small">' + gross.length + ' 条主力消耗 ' + money(sumMain) + '，占计划 ' + share(sumMain, p.spend) + '</span></div>' +
      '<div class="vtable">' + hdr('视频 / 达人') + renderRows(vs.filter(v=>!M.low(v)))+collapsed  + '</div>' + (note ? '<p class="message">' + esc(note) + '</p>' : '');
  }

  let view='plan';
  function changeView(next){
    view=next;
    all('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  }
  all('[data-view]').forEach(b=>b.onclick=()=>{changeView(b.dataset.view);draw();});
  let filter='全部';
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
    changeView('plan');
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

    const compareRows=(a,b)=>Number(!!b.burn)-Number(!!a.burn)||(a[key] == null && b[key] == null
        ? b.spend - a.spend
        : a[key] == null
          ? 1
          : b[key] == null
            ? -1
            : (sort === 'roiAsc' ? 1 : -1) * (a[key] - b[key]) || b.spend - a.spend);
    shown = plans.filter(p => {
      if (filter !== '全部' && filter !== p.channel) return false;
      if (signalType) {
        if (signalType === 'zero' ? p.gmv !== 0 : p.key !== signalVal) return false;
      } else if (statusFilter !== 'all') {
        if (statusFilter === 'converted' && !(p.gmv > 0)) return false;
        if (statusFilter === 'zero' && p.gmv !== 0) return false;
        if (statusFilter === 'refund' && !(refundOf(p) > 0)) return false;
      }
      if (kw && ![p.creator, p.name, p.category, ...p.videos.flatMap(v => [v.title, v.creator, v.materialTail])].join(' ').toLowerCase().includes(kw)) {
        return false;
      }
      return true;
    }).sort(compareRows);

    const maxSpend = shown.reduce((m,p)=>Math.max(m,p.spend||0),0);
    const renderPlan=p=>{
          const chCls = p.channel === '全域' ? 'qy' : 'cf';
          return '<details class="plan" data-id="' + p.key + '" ' + (opened.has(p.key) || kw ? 'open' : '') + '>' +
            '<summary class="grid"><div>' +
              '<div class="smeta">' +
                '<span class="tag ' + chCls + '">' + esc(p.channel) + '</span>' +
                burnTag(p)+'<span class="todo-tag" hidden></span>'+
                '<span>'+esc(p.category)+'</span>'+
                (p.creator ? '<span>' + esc(p.creator) + '</span>' : '') +
                '<span class="meta-sep">·</span>' +
                '<span>' + (p.videos.length ? p.videos.length + ' 条视频' : '视频待核') + '</span>' +
                (p.netOrders1h != null ? '<span class="meta-sep">·</span><span>1h 净单 ' + p.netOrders1h + '</span>' : '') +
              '</div>' +
              '<strong class="pname">' + esc(p.name) + '</strong>' +
            '</div>' + values(p, maxSpend, chCls, true) + arrow + '</summary>' +
            '<div class="videos">' + taskControls(p) + videoRows(p) + '</div>' +
          '</details>';

    };
    const combined=view==='plan'?[]:M.groups(shown,view).sort(compareRows);
    const groupMax=Math.max(0,...combined.map(g=>g.spend));
    const renderGroup=g=>{
      const sub=['乘方','全域'].map((channel,j)=>{
        const rows=g.items.filter(p=>p.channel===channel);
        if(!rows.length) return '';
        const r=M.aggregate(rows);
        return '<div class="'+(j?'qy':'cf')+'-value">'+channel+' · '+money(r.spend)+' / GMV '+money(r.gmv)+' / ROI '+fmt(r.roi,'roi')+'</div>';
      }).join('');
      return '<details class="cluster" '+(kw?'open':'')+'><summary class="grid"><div>'+
        '<strong>'+esc(g.name)+'</strong> · '+g.plans+' 个计划 '+(g.burn?'<span class="burn-tag">含连续空耗</span>':'')+
        '<div class="cluster-amount">'+sub+'</div></div>'+values(g,groupMax,'group',true)+arrow+'</summary>'+
        g.items.map(renderPlan).join('')+'</details>';
    };
    const label=view==='creator'?'达人':'品类';
    $('#amount').textContent=(view==='plan'?'':combined.length+' 组 · ')+shown.length+' 个计划'+(shown.length?' · '+money(sum(shown,'spend')):'');
    $('#expand').disabled = !shown.length;
    $('#export').disabled = !shown.length;
    $('#view-note').hidden=view==='plan';
    $('#view-note').textContent=view==='creator'?'按计划达人署名汇总，同名合并。只统计当前筛选的计划，点击可查原计划。':
      '按计划名及视频标题推断品类，不代表准确 SKU。跨品类线索单列为混合，不拆分计划金额。只统计当前筛选的计划。';
    $('#list').innerHTML = !shown.length
      ? '<p class="empty">' + (plans.length || kw ? '当前筛选没有匹配计划。' : '暂无达到门槛且已核实的计划。') + '</p>'
      : view==='plan' ? hdr('渠道 / 计划')+shown.map(renderPlan).join('') :
        hdr(label+' / 分渠道表现')+combined.map(renderGroup).join('');
    updateTodos();
    for(const d of all('.cluster')) d.ontoggle=sync;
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

  const expanded = () => shown.length && all('.plan[open]').length === shown.length && !$('.cluster:not([open])');
  function sync() { $('#expand').textContent = expanded() ? '全部收起' : '全部展开'; }
  $('#expand').onclick = () => {
    let on = !expanded();
    all('.cluster,.plan').forEach(d => d.open = on);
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
  function bindNav(){
    const navLinks = all('[data-nav]');
    const mobileLinks = all('.mobile-nav a[href^="#"]');
    const setActiveSection = id => {
      navLinks.forEach(n => n.classList.toggle('active', n.dataset.nav === id));
      mobileLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
    };
    mobileLinks.forEach(a=>a.addEventListener('click',()=>setActiveSection(a.hash.slice(1))));
    navLinks.forEach(a => a.addEventListener('click', () => setActiveSection(a.dataset.nav)));
    if ('IntersectionObserver' in window) {
      const sections = ['overview','channels','product-sales','advice','content','methodology'].map(id => document.getElementById(id)).filter(Boolean);
      const io = new IntersectionObserver(entries => {
        const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length) setActiveSection(visible[0].target.id);
      }, { rootMargin: '-12% 0px -65% 0px', threshold: 0 });
      sections.forEach(s => io.observe(s));
    }

  }

  function download(rows,filename) {
    const field = t => {
      let s = String(t ?? '');
      if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    let csv = '\ufeff' + rows.map(row => row.map(field).join(',')).join('\r\n');
    const loc = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href=loc;
    a.download=filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(loc),10000);
  }
  // Export all matching plans and their videos, including collapsed rows.
  $('#export').onclick = () => {
    const rows = [['日期', '媒介', '渠道', '数据层级', '计划', '达人', '视频标题', '主力', '消耗占计划比例', '消耗(元)', '整体成交金额(元)', '支付ROI', '整体成交订单数', '1小时内退款率', '1小时净成交金额(元)', '1小时净单', '原视频', '说明', '素材尾号', '曝光', '点击','CTR','CPC(元)','CPM(元)','视频提示','推断品类']];
    if (shared) rows[0].splice(18, 1);
    const detail = r => [r.spend, r.gmv, r.roi, r.orders, r.refund1h == null ? '' : r.refund1h.toFixed(2) + '%', r.net1h, r.netOrders1h];
    for (const p of shown) {
      const base = [x.date, '歪歪', p.channel];
      rows.push([...base, '计划', p.name, p.creator, '', '', '', ...detail(p), '', p.note, '', '', '', '', '', '', '', p.category]);
      for (const v of p.videos) {
        const m=M.videoMetrics(v);
        rows.push([...base, '视频', p.name, v.creator || p.creator, v.title, v.major ? '是' : '否', share(v.spend, p.spend), ...detail(v), v.url, v.note, v.materialTail, v.impressions, v.clicks,m.ctr==null?'':fmt(m.ctr,'refund1h'),m.cpc==null?'':Number(fixed(m.cpc)),m.cpm==null?'':Number(fixed(m.cpm)),m.flag,p.category]);
      }
    }
    if (shared) for (const row of rows.slice(1)) row.splice(18, 1);
    const suffix = signalType === 'zero' || statusFilter === 'zero'
      ? '无成交'
      : signalType === 'plan'
        ? '单条计划'
        : statusFilter === 'converted'
          ? '有成交'
          : statusFilter === 'refund'
            ? '有退款'
            : filter;
    download(rows,x.date+'-歪歪千川明细-'+suffix+'.csv');
  };

  draw();
}

function rangeError(from,to,days){
  if(!DailyMetrics.valid(from)||!DailyMetrics.valid(to)) return '请填写有效的开始和结束日期。';
  if(from>to) return '结束日期不能早于开始日期。';
  if(!days.length) return '暂无已发布的日报。';
  if(from<days.at(-1)||to>days[0]) return '可选范围：'+days.at(-1)+' 至 '+days[0]+'。';
  return '';
}

;(function () {
  const current = new URL(location.href);
  const valid = DailyMetrics.valid;
  const scope = new URL('./', current.href);

  async function get(rel,signal) {
    const u = new URL(rel, scope);
    if (u.origin !== location.origin) throw Error('Cross-origin data blocked');
    const r = await fetch(u, { cache: 'no-store', credentials: 'omit', signal });
    if (!r.ok || !r.headers.get('Content-Type')?.includes('application/json')) throw Error('Missing published data');
    return await r.json();
  }

  let load = async () => {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    let index;
    try{index=await get('dates.json',controller.signal);}
    finally{clearTimeout(timeout);}
    if (!Array.isArray(index) || !index.every(valid)) throw Error('Invalid date list');
    const days = [...new Set(index)].sort().reverse();
    const requested = current.searchParams.get('day') || days[0];
    const indexed=new Set(days);
    const reportFor=async (day,timeout=20000)=>{
      if(!indexed.has(day)) return null;
      const abort=new AbortController();
      const id=setTimeout(()=>abort.abort(),timeout);
      try {
        return DailyMetrics.parse(await get('reports/'+day+'.json',abort.signal),day);
      } catch { return null; }
      finally { clearTimeout(id); }
    };
    if(current.searchParams.has('from')||current.searchParams.has('to')){
      const from=current.searchParams.get('from')||'',to=current.searchParams.get('to')||'';
      const error=rangeError(from,to,days);
      const slots=[];
      if(!error) {
        const first=Date.parse(from),last=Date.parse(to);
        for(let ms=first;ms<=last;ms+=86400000) slots.push({day:new Date(ms).toISOString().slice(0,10)});
        let index=0;
        const worker=async()=>{
          while(index<slots.length){
            const slot=slots[index++];
            slot.report=await reportFor(slot.day);
            slot.row=DailyMetrics.snapshot(slot.report);
            slot.reason=!indexed.has(slot.day)?'缺少日报':!slot.report?'读取失败，请重试':'全计划数据待核';
          }
        };
        await Promise.all(Array.from({length:Math.min(5,slots.length)},worker));
      }
      return app({days,requested,week:[],offline:false,shared:true,range:{from,to,days:slots,error}});
    }
    const week=days.includes(requested) ? await Promise.all(DailyMetrics.calendar(requested)
      .map(day=>reportFor(day,day===requested?20000:8000))) : [];
    const x=week.at(-1);

    if (x) {
      document.querySelector('#readout').hidden = false;
      document.querySelector('#content').hidden = false;
      document.querySelector('#export').disabled = false;
    }
    app({ x, days, requested: valid(requested) ? requested : '', offline: false, shared: true, week });
  };

  load().catch(() => {
    document.querySelector('#overview').innerHTML = '<div class="card" style="padding:24px;text-align:center"><h2>日报暂时未加载</h2><p style="margin-top:6px;color:var(--muted)">请稍后刷新页面。</p></div>';
    for (const id of ['readout','advice','content','trends','sidebar-filters']) document.getElementById(id).hidden=true;
    document.querySelector('#copy-report').disabled=true;
    document.querySelector('#sidebar-status').textContent='日报未加载';
    document.querySelector('#export').disabled = true;
  });
})();
