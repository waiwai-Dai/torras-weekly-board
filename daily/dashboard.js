function app({x,days,requested,offline,shared}){
  const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[<>&"']/g,t=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[t]));
  const money=n=>n==null?'—':'¥'+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const fmt=(n,key)=>n==null?'—':key==='roi'?n.toFixed(2):key==='refund1h'?n.toFixed(2)+'%':key.toLowerCase().includes('orders')?String(n):money(n);
  const sum=(ps,k)=>ps.every(p=>Number.isFinite(p[k]))?Math.round(ps.reduce((n,p)=>n+p[k]*100,0))/100:null;
  const date=d=>d+'  周'+'日一二三四五六'[new Date(d+'T00:00:00Z').getUTCDay()];
  const yesterday=new Date(Date.now()+8*36e5-864e5).toISOString().slice(0,10);
  const options=offline?[x.date]:days;
  $('#date').innerHTML=options.length?options.map(d=>'<option value="'+d+'" '+(x?.date===d?'selected':'')+'>'+date(d)+'</option>').join(''):'<option>暂无统计日期</option>';
  $('#date').disabled=options.length<2&&!!x;
  $('#date').onchange=e=>location.assign('?day='+encodeURIComponent(e.target.value));
  if(!x){
    $('#overview').classList.add('empty-card');$('#overview').innerHTML='<h2 id="overview-title">暂无已核实日报</h2><p class="scope">'+esc(requested||'所选日期')+'无日报。请切换到其他日期或稍后刷新。</p>';
    $('#readout').hidden=true;$('#export').disabled=true;$('#content').hidden=true;return;
  }
  document.title=x.date+' · 歪歪的千川日报';
  const latest=x.channels.map(c=>c.checkedAt).sort().at(-1);
  const spendOrder=(a,b)=>b.spend-a.spend;
  const refundOf=p=>p.gmv!=null&&p.net1h!=null&&p.gmv>=p.net1h?Math.round((p.gmv-p.net1h)*100)/100:null;
  const stats=c=>({
    channel:c.channel,status:c.status,spend:sum(c.plans,'spend'),gmv:sum(c.plans,'gmv'),
    orders:sum(c.plans,'orders'),net1h:sum(c.plans,'net1h'),netOrders1h:sum(c.plans,'netOrders1h'),
    refundAmount:c.plans.every(p=>refundOf(p)!=null)?Math.round(c.plans.reduce((k,p)=>k+refundOf(p)*100,0))/100:null,
    plans:c.plans.length,videos:c.plans.reduce((n,p)=>n+p.videos.length,0)
  });
  const channels=x.channels.map(stats);
  const complete=channels.every(c=>c.status==='complete');
  const totals=complete?Object.fromEntries(['spend','gmv','orders','net1h','refundAmount','plans','videos'].map(k=>[k,sum(channels,k)])):null;
  const roiOf=t=>t.spend>0&&t.gmv!=null?t.gmv/t.spend:null;
  const ratioOf=t=>t.gmv>0&&t.refundAmount!=null?t.refundAmount*100/t.gmv:null;
  const metric=(label,v)=>'<div class="kpi"><span>'+label+'</span><b>'+v+'</b></div>';
  const bit=(label,v)=>'<span>'+label+' <b>'+v+'</b></span>';
  $('#overview').innerHTML='<div class="sec-head main-head"><div><h2 id="overview-title">两渠道合计</h2><p class="scope">只统计当日消耗满 ¥20 的计划</p></div><div class="updated '+(complete?'':'pending')+'"><b>'+
    (complete?'双渠道已核实':'待补齐')+'</b> '+(offline?'离线快照':x.date===yesterday?'昨日数据':'所选日期')+' · '+latest.slice(5)+' 更新（北京时间）</div></div>'+
    (complete?'<div class="metrics-strip">'+metric('成交 GMV',money(totals.gmv))+metric('投放消耗',money(totals.spend))+metric('支付 ROI',fmt(roiOf(totals),'roi'))+metric('成交订单',fmt(totals.orders,'orders'))+metric('1h 退款率',fmt(ratioOf(totals),'refund1h'))+'</div>'+
    '<div class="rollup-meta">'+bit('达标计划',totals.plans+' 个')+bit('有消耗视频明细',totals.videos+' 条')+bit('1h 净成交',money(totals.net1h))+bit('1h 退款金额',money(totals.refundAmount))+'</div>':
    '<p class="overview-note">至少有一个渠道未完整核实，暂不出合计。下方保留已获取的明细。</p>');
  const col=(s,i)=>(s.status==='unverified'?'<span class="missing">未核实</span>':'<span class="channel-label '+(i?'qy':'cf')+'">'+s.channel+'</span>');
  const tr=(label,val)=>'<tr><th scope="row">'+label+'</th>'+channels.map(s=>'<td>'+((s.status==='unverified'||(s.status==='partial'&&!s.plans))?'—':val(s))+'</td>').join('')+'</tr>';
  const compare='<table class="compare"><thead><tr><th scope="col">指标</th>'+channels.map((s,i)=>'<th scope="col">'+(s.status==='unverified'?'<span class="channel-label '+(i?'qy':'cf')+'">'+s.channel+'</span>':col(s,i))+'</th>').join('')+'</tr></thead><tbody>'+
    tr('消耗',s=>money(s.spend))+tr('成交 GMV',s=>money(s.gmv))+tr('支付 ROI',s=>fmt(roiOf(s),'roi'))+
    tr('订单 / 1h 净单',s=>fmt(s.orders,'orders')+' / '+fmt(s.plans?s.netOrders1h:null,'orders'))+
    tr('1h 退款率',s=>fmt(ratioOf(s),'refund1h'))+tr('1h 净成交',s=>money(s.net1h))+
    tr('计划 / 视频',s=>s.plans+' / '+s.videos)+'</tbody></table>';
  const mix=(key,name)=>{
    if(!totals||!(totals[key]>0))return '';
    const p=channels[0][key]*100/totals[key];
    return '<div class="mix-row"><strong>'+name+'</strong><span class="segmented" aria-hidden="true"><i style="width:'+p+'%"></i><i style="width:'+(100-p)+'%"></i></span><span class="mix-caption"><i class="cf">乘方 '+p.toFixed(1)+'%</i><i class="qy">全域 '+(100-p).toFixed(1)+'%</i></span></div>';
  };
  const mixRows=mix('spend','消耗占比')+mix('gmv','GMV 占比');
  $('#cards').innerHTML=compare+(mixRows?'<div class="mix" aria-label="渠道占比">'+mixRows+'</div>':'')+x.channels.filter(c=>c.status!=='complete').map(c=>'<div class="compare-detail">'+c.channel+(c.status==='partial'?'部分核实：':'未核实：')+esc(c.note||'等待数据补齐。')+'</div>').join('');
  $('#source').innerHTML=x.channels.filter(c=>c.note).map(c=>'<p>'+c.channel+'：'+esc(c.note)+(c.titleBasis?' '+esc(c.titleBasis):'')+'</p>').join('');
  const fields=[['spend','消耗'],['gmv','成交 GMV'],['roi','支付 ROI'],['orders','订单'],['refund1h','1h 退款率'],['net1h','1h 净成交']];
  const hdr=(type)=>'<div class="grid thead"><div>'+type+'</div>'+fields.map(([k,n])=>'<div>'+n+'</div>').join('')+'</div>';
  const values=p=>fields.map(([k,n],i)=>'<div class="val '+(i===0?'em ':'')+(p[k]==null?'missing':'')+'"><label>'+n+'</label>'+fmt(p[k],k)+'</div>').join('');
  const arrow='<span class="chev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>';
  const share=(a,b)=>(a*100/b).toFixed(1)+'%';
  let plans=x.channels.flatMap((c,j)=>c.plans.map((p,i)=>{
    let acc=0;
    const videos=p.videos.map(v=>{const major=acc*5<Math.round(p.spend*100)*4;acc+=Math.round(v.spend*100);return {...v,major}});
    return {...p,channel:c.channel,videos,key:j+'-'+i};
  }));
  function videoRows(p){
    let vs=p.videos;
    if(!vs.length)return '<p class="message">'+esc(p.note||'暂未核实到有消耗的视频，未将计划指标分摊到视频。')+'</p>';
    let vsSpend=sum(vs,'spend'),vsGMV=sum(vs,'gmv'),vsOrders=sum(vs,'orders'),gross=vs.filter(v=>v.major),sumMain=sum(gross,'spend');
    const diff=Math.round((p.spend-vsSpend)*100)/100;
    const conflict=(vsGMV!=null&&p.gmv!=null&&Math.abs(vsGMV-p.gmv)>.009)||(vsOrders!=null&&p.orders!=null&&vsOrders!==p.orders);
    let note=p.note||'';
    if(Math.abs(diff)>=.01&&!note.includes('¥'+Math.abs(diff).toFixed(2)))note+=' 视频消耗合计 '+money(vsSpend)+'，与计划相差 '+money(Math.abs(diff))+'。';
    if(conflict&&!p.note)note+=' 视频合计 GMV '+money(vsGMV)+'，订单 '+fmt(vsOrders,'orders')+'，与计划不一致，不做分摊。';
    return '<div class="videohead"><h3>视频明细 · '+vs.length+' 条</h3><span class="small">'+gross.length+' 条主力消耗 '+money(sumMain)+'，占计划 '+share(sumMain,p.spend)+'</span></div>'+
      '<div class="vtable">'+hdr('视频 / 达人')+vs.map(v=>'<div class="video grid"><div><strong>'+(v.major?'<span class="primary">主力</span>':'')+esc(v.title)+'</strong><div class="smeta">'+
      (v.materialTail?'<span>素材尾号 '+esc(v.materialTail)+'</span>':'')+(v.creator&&v.creator!==p.creator?'<span>'+esc(v.creator)+'</span>':'')+'<span>占计划 '+share(v.spend,p.spend)+'</span>'+(v.url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(v.url)+'">原视频</a>':'')+
      (v.netOrders1h!=null?'<span>1h 净单 '+v.netOrders1h+'</span>':'')+(v.impressions!=null?'<span>曝光 '+v.impressions.toLocaleString('zh-CN')+'</span>':'')+(v.clicks!=null?'<span>点击 '+v.clicks+'</span>':'')+'</div>'+
      '<div class="track"><b style="width:'+Math.min(100,v.spend*100/p.spend)+'%"></b></div>'+
      (v.note?'<p class="small">'+esc(v.note)+'</p>':'')+'</div>'+values(v)+'</div>').join('')+'</div>'+(note?'<p class="message">'+esc(note)+'</p>':'');
  }
  const mostSpend=plans.slice().sort(spendOrder)[0];
  const noSale=plans.filter(p=>p.gmv===0);
  const positiveRefund=plans.filter(p=>refundOf(p)>0).sort((a,b)=>refundOf(b)-refundOf(a));
  const refundableComplete=plans.every(p=>refundOf(p)!=null);
  const knownGMV=plans.filter(p=>p.gmv!=null).length;
  const ref=positiveRefund[0];
  const chevron='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  const signal=(title,desc,number,note,type,val)=>'<button class="signal" '+(type?'data-signal-type="'+type+'" data-signal-val="'+esc(val)+'"':'disabled')+'><span><strong>'+esc(title)+'</strong><span class="info">'+esc(desc)+'</span></span><span class="side"><b>'+esc(number)+'</b><span class="info">'+esc(note)+'</span></span>'+(type?chevron:'<span></span>')+'</button>';
  const sigs=(knownGMV
    ?signal('有消耗、无成交',noSale.length+' 个计划 · 整体成交金额为 ¥0',money(sum(noSale,'spend')),knownGMV===plans.length?'合计消耗':'已知 GMV 的计划',''+(noSale.length?'zero':''),'')
    :signal('有消耗、无成交','没有可用成交金额','—','待核实','',''))+
    (mostSpend?signal('消耗最高的单条计划',mostSpend.channel+' · '+(mostSpend.creator||mostSpend.name),money(mostSpend.spend),'GMV '+money(mostSpend.gmv)+' · ROI '+fmt(mostSpend.roi,'roi'),'plan',mostSpend.key):'')+
    (ref?signal('1h 退款金额最高',ref.channel+' · '+(ref.creator||ref.name),money(refundOf(ref)),(refundableComplete?'':'已知口径内 · ')+(ref.refund1h==null?'金额已核实':'退款率 '+fmt(ref.refund1h,'refund1h')),'plan',ref.key):
      (plans.length?signal('1h 退款金额','当日计划中'+(refundableComplete?'无已记录退款':'有部分退款数据缺失'), refundableComplete?'¥0.00':'—',refundableComplete?'已核实金额':'未作推断','',''):''));
  $('#signals').innerHTML=plans.length?(complete?'':'<p class="signals-empty">只查看已获取的计划，不视为全量。</p>')+sigs:'<p class="signals-empty">当前暂无已核实的达标计划，数据齐备后可从这里直接进入优先复盘的明细。</p>';
  if(complete&&totals.spend>0&&noSale.length){
    const noSaleShare=sum(noSale,'spend')*100/totals.spend;
    $('#review-note').hidden=false;
    $('#review-note').innerHTML='无成交计划占总消耗 <b>'+noSaleShare.toFixed(1)+'%</b>。这里的「无成交」只指统计日后台整体成交金额为 ¥0。';
  }
  // Advice is computed from the same public report; no thresholds/edits from the ad platform.
  const advice=$('#advice'), adviceItems=$('#advice-items');
  if(advice&&adviceItems){
    let safe=channels.filter(t=>t.status==='complete'&&t.plans>0);
    if(safe.length){
      advice.hidden=false;
      const inside=t=>plans.filter(p=>p.channel===t.channel);
      const split=t=>inside(t).filter(p=>p.gmv===0);
      const largestZero=t=>split(t).slice().sort(spendOrder)[0];
      const byEvidence=(a,b)=>{
        const ga=a.net1h??a.gmv,gb=b.net1h??b.gmv;
        return gb-ga||b.orders-a.orders||b.spend-a.spend;
      };
      const replay=t=>inside(t).filter(p=>p.orders>0&&p.gmv>0&&p.roi!=null&&roiOf(t)!=null&&p.roi>roiOf(t)).sort(byEvidence)[0];
      const refunds=t=>inside(t).filter(p=>refundOf(p)>0).sort((a,b)=>refundOf(b)-refundOf(a));
      const button=(p,title,body)=>'<button class="advice-link" data-signal-type="plan" data-signal-val="'+esc(p.key)+'"><span><strong>'+esc(p.channel+' · '+title)+'</strong><small>'+esc(body)+'</small></span>'+chevron+'</button>';
      const text=(name,body)=>'<div class="advice-link-text"><strong>'+esc(name)+'</strong> <span>'+esc(body)+'</span></div>';
      const lead=(title,desc,arr)=>'<article><h3>'+title+'</h3><p>'+desc+'</p>'+(arr.length?'<ul>'+arr.map(t=>'<li>'+t+'</li>').join('')+'</ul>':'<p>目前没有符合本项的已核实计划。</p>')+'</article>';
      const zeros=safe.flatMap(t=>{
        const p=largestZero(t),n=split(t).length;
        if(!p)return [];
        return [button(p,p.creator||p.name,n+' 个零成交计划共 '+money(sum(split(t),'spend'))+'；先查这条 '+money(p.spend))];
      });
      const candidates=safe.flatMap(t=>{
        const p=replay(t);
        if(!p)return [];
        return [button(p,p.creator||p.name,'支付 ROI '+fmt(p.roi,'roi')+' vs 渠道 '+fmt(roiOf(t),'roi')+'；'+p.orders+' 单；1h 净成交 '+money(p.net1h))];
      });
      const refundFocus=safe.flatMap(t=>{
        const r=refunds(t),p=r[0];if(!p)return [];
        const net=t.net1h==null||!(t.spend>0)?null:t.net1h/t.spend;
        const share=t.refundAmount>0?Math.round(1000*refundOf(p)/t.refundAmount)/10:null;
        const extra=p.orders==null?'':'；计划总成交 '+fmt(p.orders,'orders')+' 单';
        const note='1h 退款 '+money(refundOf(p))+(share==null?'':'（该渠道 '+share.toFixed(1)+'%）')+extra;
        return [button(p,p.creator||p.name,note+'；渠道支付 ROI '+fmt(roiOf(t),'roi')+'，1h 净成交÷消耗 '+fmt(net,'roi'))];
      });
      adviceItems.innerHTML='<div class="advice-list">'+
        lead('先排查无成交消耗','先看各渠道消耗最高的零成交计划，对照素材的曝光、点击和商品页承接。缺点击数据时，不判断问题归因。',zeros)+
        lead('复看当天转化素材','从当天 ROI 高于本渠道整体、且已成交的计划里，先复看净成交较高的一条。关注是哪条素材在带单，而不是马上加预算。',candidates)+
        lead('把退款单独复核','先核对退款金额最高的计划和退款原因，不把计划退款归到某条视频。1h 净成交÷消耗不等于支付 ROI；总成交单量用于判断样本大小。',refundFocus)+
        '</div>';
    }
  }
  let filter='全部',signalType='',signalVal='',shown=[],opened=new Set();
  const updateSignal=()=>{
    $('.active-signal').hidden=!signalType;
    $('#active-signal-text').textContent=signalType==='zero'?'已筛选：有消耗、无成交':'已定位：'+(plans.find(p=>p.key===signalVal)?.name||'单条计划');
  };
  function chooseChannel(key){
    filter=key;all('[data-key]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.key===key)));
  }
  function focusLedger(){
    $('#plan-title').focus({preventScroll:true});$('#content').scrollIntoView({block:'start'});
  }
  all('[data-signal-type]').forEach(b=>b.onclick=()=>{
    signalType=b.dataset.signalType;signalVal=b.dataset.signalVal;chooseChannel('全部');$('#search').value='';
    if(signalType==='plan')opened.add(signalVal);
    updateSignal();draw();focusLedger();
  });
  $('#clear-signal').onclick=()=>{signalType='';signalVal='';updateSignal();draw();$('#search').focus()};

  function draw(){
    const kw=$('#search').value.toLowerCase().trim(),sort=$('#sort').value,key=sort==='roiAsc'?'roi':sort;
    shown=plans.filter(p=>(filter==='全部'||filter===p.channel)&&(!signalType||(signalType==='zero'?p.gmv===0:p.key===signalVal))&&(!kw||[p.creator,p.name,...p.videos.flatMap(v=>[v.title,v.creator,v.materialTail])].join(' ').toLowerCase().includes(kw))).sort((a,b)=>a[key]==null&&b[key]==null?b.spend-a.spend:a[key]==null?1:b[key]==null?-1:(sort==='roiAsc'?1:-1)*(a[key]-b[key])||b.spend-a.spend);
    $('#amount').textContent=shown.length+' 个计划'+(shown.length?' · '+money(sum(shown,'spend')):'');
    $('#expand').disabled=!shown.length;$('#export').disabled=!shown.length;
    $('#list').innerHTML=!shown.length?'<p class="empty">'+(plans.length||kw?'当前筛选没有匹配计划。':'暂无达到门槛且已核实的计划。')+'</p>':
      hdr('渠道 / 计划')+shown.map(p=>'<details class="plan" data-id="'+p.key+'" '+(opened.has(p.key)||kw?'open':'')+'><summary class="grid"><div><div class="smeta"><span class="tag '+(p.channel==='全域'?'qy':'cf')+'">'+p.channel+'</span>'+
      (p.creator?'<span>'+esc(p.creator)+'</span>':'')+'<span>'+(p.videos.length?p.videos.length+' 条视频':'视频待核')+'</span>'+
      (p.netOrders1h!=null?'<span>1h 净单 '+p.netOrders1h+'</span>':'')+'</div><strong class="pname">'+esc(p.name)+'</strong></div>'+values(p)+arrow+'</summary>'+
      '<div class="videos">'+videoRows(p)+'</div></details>').join('');
    for(const d of all('.plan'))d.ontoggle=()=>{if(!d.isConnected)return;if(!kw)d.open?opened.add(d.dataset.id):opened.delete(d.dataset.id);sync()};
    sync();
  }
  const expanded=()=>shown.length&&all('.plan[open]').length===shown.length;
  function sync(){$('#expand').textContent=expanded()?'全部收起':'全部展开'}
  $('#expand').onclick=()=>{let on=!expanded();all('.plan').forEach(d=>d.open=on);sync()};
  for(const btn of all('[data-key]'))btn.onclick=()=>{signalType='';signalVal='';chooseChannel(btn.dataset.key);updateSignal();draw()};
  $('#search').oninput=draw;$('#sort').onchange=draw;
  $('#export').onclick=()=>{
    const rows=[['日期','媒介','渠道','数据层级','计划','达人','视频标题','主力','消耗占计划比例','消耗(元)','整体成交金额(元)','支付ROI','整体成交订单数','1小时内退款率','1小时净成交金额(元)','1小时净单','原视频','说明','素材尾号','曝光','点击']];
    if(shared)rows[0].splice(18,1);
    const detail=r=>[r.spend,r.gmv,r.roi,r.orders,r.refund1h==null?'':r.refund1h.toFixed(2)+'%',r.net1h,r.netOrders1h];
    for(const p of shown){
      const base=[x.date,'歪歪',p.channel];
      rows.push([...base,'计划',p.name,p.creator,'','','',...detail(p),'',p.note,'','','']);
      for(const v of p.videos)rows.push([...base,'视频',p.name,v.creator||p.creator,v.title,v.major?'是':'否',share(v.spend,p.spend),...detail(v),v.url,v.note,v.materialTail,v.impressions,v.clicks]);
    }
    if(shared)for(const row of rows.slice(1))row.splice(18,1);
    const field=t=>{let s=String(t??'');if(/^\s*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
    let csv='\ufeff'+rows.map(row=>row.map(field).join(',')).join('\r\n');
    const loc=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=loc;a.download=x.date+'-歪歪千川明细-'+(signalType==='zero'?'无成交':signalType==='plan'?'单条计划':filter)+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(loc),10000);
  };
  draw();
}
;(function(){
  const current=new URL(location.href), valid=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d);
  const scope=new URL('./',current.href);
  async function get(rel){
    const u=new URL(rel,scope);
    if(u.origin!==location.origin)throw Error('Cross-origin data blocked');
    const r=await fetch(u,{cache:'no-store',credentials:'omit'});
    if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Missing published data');
    return await r.json();
  }
  let load=async()=>{
    const index=await get('dates.json');
    if(!Array.isArray(index)||!index.every(valid))throw Error('Invalid date list');
    const days=[...new Set(index)].sort().reverse();
    const requested=current.searchParams.get('day')||days[0];
    const x=days.includes(requested)?await get('reports/'+requested+'.json'):null;
    if(x&&x.date!==requested)throw Error('Invalid date data');
    if(x){
      document.querySelector('#readout').hidden=false;
      document.querySelector('#content').hidden=false;
      document.querySelector('#export').disabled=false;
    }
    app({x,days,requested:valid(requested)?requested:'',offline:false,shared:true});
  };
  load().catch(()=>{
    document.querySelector('#overview').textContent='日报暂时未加载。请稍后刷新页面。';
    document.querySelector('#export').disabled=true;
  });
})();
