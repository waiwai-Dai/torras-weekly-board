/* Pure, local-only KPI functions. No IDs, network, or mutable inputs. */
const DailyMetrics = (() => {
  const valid = date => typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date+'T00:00:00Z')) && new Date(date+'T00:00:00Z').toISOString().slice(0,10) === date;
  const calendar = date => Array.from({length:7}, (_,i) =>
    new Date(Date.parse(date+'T00:00:00Z') - (6-i)*86400000).toISOString().slice(0,10));
  const nonnegative = v => Number.isFinite(v) && v >= 0;
  const cents = n => Math.round(n*100);
  const sum = (items,key) => items.every(p=>Number.isFinite(p[key]))
    ? items.reduce((v,p)=>v+cents(p[key]),0)/100 : null;
  const refundOf = p => nonnegative(p.gmv) && nonnegative(p.net1h) && p.gmv >= p.net1h
    ? (cents(p.gmv)-cents(p.net1h))/100 : null;
  const roiOf = t => t?.spend>0 && nonnegative(t.gmv) ? cents(t.gmv)/cents(t.spend) : null;
  const ratioOf = t => t?.gmv>0 && nonnegative(t.refundAmount) ? cents(t.refundAmount)*100/cents(t.gmv) : null;
  function aggregate(plans) {
    const row = {plans:plans.length, videos:plans.reduce((n,p)=>n+p.videos.length,0)};
    for(const k of ['spend','gmv','orders','net1h','netOrders1h']) row[k]=sum(plans,k);
    row.refundAmount=sum(plans.map(p=>({amount:refundOf(p)})),'amount');
    row.roi=roiOf(row); row.refund1h=ratioOf(row);
    return row;
  }
  function parse(report,day) {
    if (!report || !valid(day) || report.date!==day || !Array.isArray(report.channels) ||
        report.channels.length!==2) return null;
    const channels = ['乘方','全域'].map(k=>report.channels.find(c=>c?.channel===k));
    if(!channels.every(c=> c && c.date===day && ['complete','partial','unverified'].includes(c.status) &&
       Array.isArray(c.plans) && c.plans.every(p=>typeof p?.name==='string' && p.name.trim() &&
       nonnegative(p.spend) && p.spend>=20 && Array.isArray(p.videos) &&
       p.videos.every(v=>v && nonnegative(v.spend))))) return null;
    const normalize = p => {
      const row={...p};
      for(const field of ['gmv','orders','net1h','netOrders1h','roi','refund1h'])
        if(!nonnegative(row[field])) row[field]=null;
      if(!(row.gmv>0)) row.refund1h=null;
      if(row.gmv===null || row.spend===0) row.roi=null;
      return row;
    };
    return {...report,channels:channels.map(c=>({...c,plans:c.plans.map(p=>({
      ...normalize(p),videos:p.videos.map(normalize).sort((a,b)=>b.spend-a.spend)
    }))}))};
  }
  // The published plans[] is an explicitly thresholded ledger, not the backend total.
  // Never recover missing orders or fees by averaging ratios or subtracting percentages.
  function overall(c) {
    const t=c?.overall, money=v=>nonnegative(v) && Number.isSafeInteger(cents(v)) && Math.abs(v*100-cents(v))<1e-6;
    const count=v=>Number.isSafeInteger(v) && v>=0;
    if(!c||c.status!=='complete'||!t||!money(t.spend)||!money(t.gmv)||!count(t.orders)) return null;
    const listed=aggregate(c.plans);
    if(cents(t.spend)<cents(listed.spend) ||
       (listed.gmv!=null && cents(t.gmv)<cents(listed.gmv)) ||
       (listed.orders!=null && t.orders<listed.orders) ||
       (t.plans!=null&&(!count(t.plans)||t.plans<c.plans.length))) return null;
    if(t.net1h!=null && (!money(t.net1h) || t.net1h>t.gmv)) return null;
    if(t.netOrders1h!=null && (!count(t.netOrders1h) || t.netOrders1h>t.orders)) return null;
    return rollup([t],c.channel);
  }
  function rollup(rows,channel) {
    if(!rows.length || rows.some(r=>!r)) return null;
    const t={channel,status:'complete'};
    for(const k of ['spend','gmv','orders','net1h','netOrders1h','plans']) t[k]=sum(rows,k);
    t.refundAmount=refundOf(t);
    t.roi=roiOf(t); t.refund1h=ratioOf(t);
    return t;
  }
  function snapshot(report) {
    if(!report || report.channels.length!==2) return null;
    const channels=report.channels.map(overall);
    const combined=rollup(channels);
    return combined?{date:report.date,channels,...combined}:null;
  }
  function interval(reports) {
    if(!reports.length || reports.some((r,i)=>!r||(i&&Date.parse(r.date)-Date.parse(reports[i-1].date)!==86400000))) return null;
    const rows=reports.map(snapshot);
    if(rows.some(r=>!r)) return null;
    const channels=['乘方','全域'].map((name,i)=>rollup(rows.map(r=>r.channels[i]),name));
    return {channels,...rollup(channels)};
  }
  function change(now,prev,k) {
    const a=now?.[k], b=prev?.[k];
    if(!Number.isFinite(a)||!Number.isFinite(b)) return null;
    if(k==='roi' || k==='refund1h') return a-b;
    return b>0 ? (cents(a)-cents(b))*100/cents(b) : null;
  }
  const realName = s => typeof s === 'string' && s.trim() && !/^(?:未知|未核实|待核|待核实|未标注|—|-)$/.test(s.trim());
  // This public projection has no plan IDs. Require exact, unique visible labels, never fuzzy matching.
  function unique(p,day) {
    const channel=day?.channels.find(c=>c.channel===p.channel);
    if(!channel || !realName(p.creator) || !realName(p.name)) return null;
    const matched=channel.plans.filter(q=>q.name===p.name);
    return matched.length===1 && matched[0].creator===p.creator ? matched[0] : null;
  }
  function streak(p,week) {
    let count=0,total=0;
    for(let i=week.length-1;i>=0;i--) {
      const day=week[i];
      if (!day || !day.channels.every(c=>c.status==='complete') ||
          (i<week.length-1 && Date.parse(week[i+1].date)-Date.parse(day.date)!==86400000)) break;
      const q=unique(p,day);
      if(!q || q.gmv!==0 || q.orders!==0 || !(q.spend>=20)) break;
      total+=cents(q.spend); count++;
    }
    return count>=2 && total>30000 ? {count,spend:total/100} : null;
  }
  function category(p) {
    const label=String(p.name||'').replace(p.creator||'','');
    const words=[label,...p.videos.map(v=>v.title||'')].join('\n');
    const types=[];
    if(/护屏|屏幕边框|屏幕手机支架/.test(words)) types.push('护屏支架');
    if(/真空(?:吸盘)?(?:手机|车载)?支架|真空吸盘/.test(words)) types.push('真空支架');
    if(!types.length && /支架/.test(words)) types.push('支架（款式待核）');
    if(/小冰充/.test(words)) types.push('小冰充');
    else if(/点烟|车载(?:快充头|充电器)|车充/.test(words)) types.push('车充（款式待核）');
    if(/抱抱线|快充线|数据线|充电线/.test(words)) types.push('线材');
    if(/(?:观景|景观)(?:车载)?香[薰熏]/.test(words)) types.push('观景香薰');
    else if(/香[薰熏]/.test(words)) types.push('香薰（款式待核）');
    if(/星空灯/.test(words)) types.push('星空灯');
    return types.length>1 ? '混合品类' : types[0] || '待核品类';
  }
  function groups(plans,view) {
    const map=new Map();
    for(const p of plans) {
      const key=view==='creator' ? (realName(p.creator) ? p.creator : '达人待核') : category(p);
      if(!map.has(key)) map.set(key,[]);
      map.get(key).push(p);
    }
    return Array.from(map,([name,items])=>({
      name,items,...aggregate(items),burn:items.some(p=>p.burn)
    }));
  }
  function videoMetrics(v) {
    const {impressions:i,clicks:c,spend:s}=v;
    const ctr=nonnegative(c)&&Number.isFinite(i)&&i>0 ? c*100/i : null;
    const cpc=nonnegative(s)&&Number.isFinite(c)&&c>0 ? cents(s)/(100*c) : null;
    const cpm=nonnegative(s)&&Number.isFinite(i)&&i>0 ? cents(s)*10/i : null;
    let flag='';
    if(nonnegative(i)&&nonnegative(c)&&c>i) flag='点击高于曝光 · 核对口径';
    else if(nonnegative(i) && i<=1 && s>=10) flag='曝光极少 · 核对消耗及回传';
    else if(v.gmv===0 && c>=50 && ctr>=5) flag='点击较多、零成交 · 核对转化';
    return {ctr,cpc,cpm,flag};
  }
  const low = v => !v.major && nonnegative(v.spend) && cents(v.spend)<1000;
  const majorVideos = p => {
    let cost=0;
    return p.videos.slice().sort((a,b)=>b.spend-a.spend).map(v=>{
      const major=cost*5<cents(p.spend)*4;
      cost+=cents(v.spend);
      return {...v,major};
    });
  };
  return {valid,calendar,parse,aggregate,change,snapshot,overall,interval,refundOf,roiOf,ratioOf,sum,unique,streak,category,groups,videoMetrics,low,majorVideos};
})();
if(typeof module!=='undefined' && module.exports) module.exports=DailyMetrics;
