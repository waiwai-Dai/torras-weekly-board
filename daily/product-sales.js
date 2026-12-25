/* Product attribution, not advertised-item inference. Currency arithmetic is in integer fen. */
const ProductSales = (() => {
  'use strict';
  const label = { cf: '乘方', qy: '全域' };
  const safe = n => Number.isSafeInteger(n) && n >= 0;
  const validDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const optional = n => n === null || safe(n);
  const yuan = v => v == null ? '—' : '¥'+(v/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const num = v => v == null ? '—' : v.toLocaleString('zh-CN');
  const pct = (v,n) => !safe(v)||!safe(n)||!n ? '—' : (100*v/n).toFixed(1)+'%';
  const esc = v => String(v??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ZERO=()=>({gmvCents:0,orders:0});
  const add = (to, r) => { to.gmvCents += r.gmvCents; to.orders += r.orders; };
  const statuses=new Set(['verified','partial','unavailable']);
  const bases={qianchuanProductGross:'千川商品级整体成交'};
  const sources={qianchuanProductAnalysis:'千川 · 商品分析',qianchuanPlanProducts:'千川 · 计划商品明细',qianchuanTransactionProducts:'千川 · 成交商品',doudianAttributedOrders:'抖店 · 千川归因成交商品'};
  function channelSlot(value) {
    if(!value || !statuses.has(value.status) || !Object.hasOwn(bases,value.basis) || !Object.hasOwn(sources,value.source) || !Array.isArray(value.rows) ||
       !optional(value.baseGmvCents) || !optional(value.baseOrders)) return null;
    if(value.status==='unavailable' || (value.checkMethod!=null&&!['dailyControl','nativeDayArchiveAndMonth'].includes(value.checkMethod))) return null;
    const seen=new Set(), records=[];
    for(const r of value.rows) {
      if(!r || !/^p[a-z0-9]{2,18}$/.test(r.key) || seen.has(r.key) ||
        typeof r.name!=='string' || !r.name.trim() || r.name.length>256 ||
        !safe(r.gmvCents) || !safe(r.orders)) return null;
      seen.add(r.key);
      if(r.gmvCents || r.orders) records.push(r);
    }
    const sum=ZERO(); records.forEach(r=>add(sum,r));
    // Reject invalid sums rather than silently clipping or creating a negative balance.
    const over=(value.baseGmvCents!==null&&sum.gmvCents>value.baseGmvCents)||
      (value.baseOrders!==null&&sum.orders>value.baseOrders);
    if(over||!safe(sum.gmvCents)||!safe(sum.orders)) return null;
    const complete=value.status==='verified' && value.baseGmvCents===sum.gmvCents && value.baseOrders===sum.orders;
    return {rows:records,sum,basis:value.basis,source:value.source,checkMethod:value.checkMethod||'dailyControl',baseGmvCents:value.baseGmvCents,baseOrders:value.baseOrders,complete};
  }
  function aggregate(slots, channel, metric='gmvCents', basis='qianchuanProductGross') {
    const keys=channel==='cf'||channel==='qy'?[channel]:['cf','qy'];
    const known=ZERO(), groups=new Map(), issues=[], completed=[], expected=slots.length*keys.length;
    let available=0, baseGmvCents=0, baseOrders=0, unknownGmv=false, unknownOrders=false;
    let archiveAndMonth=0,drift=0,deltaGmv=0,deltaOrders=0,comparGmv=0,comparOrders=0;const evidence=new Set(),archiveTotal=ZERO();let archiveComplete=expected>0;
    for(const slot of slots) for(const k of keys) {
      const archive=slot.archive?.[k];
      if(archive&&Number.isFinite(archive.gmv)&&archive.gmv>=0&&safe(archive.orders)){
        archiveTotal.gmvCents+=Math.round(archive.gmv*100);archiveTotal.orders+=archive.orders;
      }else archiveComplete=false;
      const v=channelSlot(slot.products?.[k]);
      if(!v||v.basis!==basis) { unknownGmv=true;unknownOrders=true;issues.push(slot.day.slice(5)+' '+label[k]+(v?'：仅有'+bases[v.basis]+'口径':'：商品明细未核实'));continue; }
      evidence.add(sources[v.source]);
      if(v.complete&&v.checkMethod==='nativeDayArchiveAndMonth')archiveAndMonth++;
      available++;
      const different=archive&&((v.baseGmvCents!=null&&archive.gmv!=null&&Math.round(archive.gmv*100)!==v.baseGmvCents)||
        (v.baseOrders!=null&&archive.orders!=null&&archive.orders!==v.baseOrders));
      if(different) drift++;
      if(archive&&Number.isFinite(archive.gmv)&&safe(v.baseGmvCents)){deltaGmv+=v.baseGmvCents-Math.round(archive.gmv*100);comparGmv++;}
      if(archive&&safe(archive.orders)&&safe(v.baseOrders)){deltaOrders+=v.baseOrders-archive.orders;comparOrders++;}
      if(v.baseGmvCents==null) unknownGmv=true; else baseGmvCents+=v.baseGmvCents;
      if(v.baseOrders==null) unknownOrders=true; else baseOrders+=v.baseOrders;
      if(v.complete) completed.push([slot.day,k]); else issues.push(slot.day.slice(5)+' '+label[k]+'：商品归属未核全');
      add(known,v.sum);
      for(const r of v.rows) {
        let item=groups.get(r.key);
        if(!item) { item={key:r.key,name:r.name,...ZERO(),cf:ZERO(),qy:ZERO()};groups.set(r.key,item); }
        item.name=r.name; add(item,r); add(item[k],r);
      }
    }
    return {expected,available,complete:completed.length===expected&&expected>0,verified:completed.length,known,issues,drift,archiveAndMonth,deltaGmv,deltaOrders,comparGmv,comparOrders,archiveTotal:archiveComplete?archiveTotal:null,evidence:[...evidence],
      baseGmvCents:unknownGmv?null:baseGmvCents,baseOrders:unknownOrders?null:baseOrders,
      residualGmvCents:unknownGmv?null:baseGmvCents-known.gmvCents,residualOrders:unknownOrders?null:baseOrders-known.orders,
      rows:[...groups.values()].sort((a,b)=>b[metric]-a[metric] || b[metric==='orders'?'gmvCents':'orders']-a[metric==='orders'?'gmvCents':'orders']||a.name.localeCompare(b.name,'zh-CN')||a.key.localeCompare(b.key))};
  }
  async function mount(days) {
    if(!days || !days.length || days.some(s=>!validDay(s.day))) return;
    const box=document.querySelector('#product-sales');
    if(!box) return;
    box.hidden=false;
    document.querySelectorAll('[data-product-nav]').forEach(e=>e.hidden=false);
    const host=document.querySelector('#ps-results'), scope=document.querySelector('#ps-scope'),
      caption=document.querySelector('#ps-date'), sort=document.querySelector('#ps-sort');
    caption.textContent=days.length===1?days[0].day:days[0].day+' 至 '+days.at(-1).day;
    let metric='gmvCents';
    const cache=new Map();
    async function month(m) {
      const ac=new AbortController(), t=setTimeout(()=>ac.abort(),10000);
      try { const r=await fetch('./products/'+m+'.json',{cache:'no-store',credentials:'omit',signal:ac.signal});
        if(!r.ok) return null;
        const v=await r.json();
        return v?.schema===1 && v.month===m && v.days && typeof v.days==='object' && !Array.isArray(v.days)?v:null;
      } catch {return null;} finally {clearTimeout(t);}
    }
    await Promise.all([...new Set(days.map(s=>s.day.slice(0,7)))].map(async m=>cache.set(m,await month(m))));
    const slots=days.map(s=>({day:s.day,archive:s.archive,products:cache.get(s.day.slice(0,7))?.days[s.day]}));
    function draw() {
      const a=aggregate(slots,'all',metric,'qianchuanProductGross'),moneyFirst=metric==='gmvCents';
      scope.textContent=a.complete?'总计已对账':'未核齐 · '+a.verified+'/'+a.expected+' 个渠道日';
      scope.className='ps-stamp'+(!a.complete?' partial':'');
      const summary='<div class="ps-metrics"><div><span>'+(a.complete?'商品成交总额':'已核商品金额（部分）')+'</span><b>'+yuan(a.available?a.known.gmvCents:null)+'</b></div>'+
        '<div><span>'+(a.complete?'成交订单':'已核订单')+'</span><b>'+num(a.available?a.known.orders:null)+'</b></div><div><span>'+(a.complete?'出单商品数':'已核商品数')+'</span><b>'+num(a.available?a.rows.length:null)+'</b></div></div>';
      const issue=a.issues.length?'<details class="ps-issue"><summary>查看未核齐日期和渠道（'+a.issues.length+'）</summary><p>'+a.issues.map(esc).join('；')+'</p></details>':'';
      const dimNote='千川商品级整体成交 · 同一商品合并统计，不按投放渠道拆分。不是买家实付金额，也不拆分颜色、款式等规格。';
      const notice=(!a.complete&&a.available?'<p class="ps-note">只列已核实的商品，不是整个所选范围的完整销售额。缺失不计为 0。</p>':'')+
        (a.drift?'<p class="ps-note"><b>历史快照对照：</b>'+a.drift+' 个渠道日与原日报有差异。在可比范围，本次复核金额较快照 '+(a.comparGmv?(a.deltaGmv>=0?'+':'−')+yuan(Math.abs(a.deltaGmv)):'—')+'，订单 '+(a.comparOrders?(a.deltaOrders>=0?'+':'−')+num(Math.abs(a.deltaOrders))+' 单':'—')+'。使用本次商品复核值，不覆盖历史总览；快照差额不计入未归属。</p>':'');
      let body='';
      if(a.rows.length) {
        const den=moneyFirst?a.baseGmvCents:a.baseOrders;
        body='<div class="ps-scroll"><table class="ps-table"><thead><tr><th scope="col">商品</th><th scope="col">成交 GMV</th><th scope="col">订单</th><th scope="col">'+(moneyFirst?'GMV':'订单')+'占比</th></tr></thead><tbody>'+
        a.rows.map((r,i)=>'<tr><th scope="row"><span class="ps-rank">'+String(i+1).padStart(2,'0')+'</span><span class="ps-name">'+esc(r.name)+'</span></th><td>'+yuan(r.gmvCents)+'</td><td>'+num(r.orders)+'</td><td>'+pct(r[metric],den)+'</td></tr>').join('')+'</tbody></table></div>';
      } else body='<p class="ps-empty">'+(!a.available?'所选日期尚无可核实的商品成交明细。':a.complete?'已核对：所选范围无成交。':'暂无可列出的已核实出单商品。')+'</p>';
      const gap=(!a.complete && (a.residualGmvCents>0||a.residualOrders>0))?
        '<p class="ps-note"><b>未归属商品：</b>'+yuan(a.residualGmvCents)+' · '+num(a.residualOrders)+' 单。不分摊到已知商品。</p>':'';
      const method=a.archiveAndMonth?'<p class="ps-foot">核对方式：'+a.archiveAndMonth+' 个渠道日使用千川原生分日商品明细，与归档日账金额、单量相符，并通过同期全量计划核对；这些日期未重复抓取当日全计划总表。'+(a.verified>a.archiveAndMonth?'另有 '+(a.verified-a.archiveAndMonth)+' 个渠道日与本次后台分日控制直接核对。':'')+'</p>':'';
      const archiveNote=a.archiveTotal&&(!a.complete||a.drift)?'<p class="ps-note">原日报全计划快照：'+yuan(a.archiveTotal.gmvCents)+' / '+num(a.archiveTotal.orders)+' 单。仅供核对，不分摊到商品。</p>':'';
      host.innerHTML='<p class="ps-basis-note">'+dimNote+'</p>'+summary+notice+body+gap+archiveNote+method+issue+'<p class="ps-foot">'+(a.evidence.length?a.evidence.join('、')+' · ':'')+'全部歪歪计划，不设 ¥20 门槛。统计整体支付成交，不扣 1 小时退款；占比以所选范围的同口径整体成交为分母，分母未核齐或为 0 时显示「—」。</p>';
    }
    sort.disabled=false;sort.onchange=()=>{metric=sort.value==='orders'?'orders':'gmvCents';draw();};
    draw();
    // The target was hidden while the selected report was loading. Native hash scrolling may have missed it.
    // Respect a reader who has already moved away rather than forcing a delayed jump.
    if(location.hash==='#product-sales' && window.scrollY<2) requestAnimationFrame(()=>{
      if(location.hash==='#product-sales' && window.scrollY<2) box.scrollIntoView({block:'start',behavior:'instant'});
    });
  }
  return {channelSlot,aggregate,mount};
})();
if(typeof module!=='undefined'&&module.exports) module.exports=ProductSales;
