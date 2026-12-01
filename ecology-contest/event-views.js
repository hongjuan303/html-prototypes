import {TRACKS,TODAY,uid,eventBy,validateEvent} from './model.js?v=20261124-v2';
import {STUDIO_URL,stageNames,trackDefaults,examplePrizes,trackLabel,trackTypeLabel,deadline,firstDay} from './config.js?v=20261124-v2';

import {qrImage,imageUploadControl,bindImageUploads} from './image-upload.js?v=20261201-v1';

export function createEventViews(c){
  const {esc,money,button,field,input,textarea,options,modal,bindForm,closeModal,persist,render,toast}=c;
  const state=()=>c.getState();
  const safeURL=url=>/^(https?:\/\/|\.\/assets\/|data:image\/(png|jpeg|webp);base64,)/i.test(url||'')?url:'';
  function rewards(e){return `<h2>奖项与奖励</h2><p class="muted">以下为每件获奖作品对应的奖励，非奖池总额。赛事与金额均为示例。</p><div class="reward-table"><table><thead><tr><th>赛道 / 奖项</th><th>名额</th><th>现金</th><th>积分</th><th>实物</th></tr></thead><tbody>${e.prizes.map(p=>`<tr><td><b>${esc(p.rank)}</b><small>${esc(trackLabel(e.tracks.find(t=>t.name===p.track)||{name:p.track}))}</small></td><td>${p.count} 名</td><td>${p.cash?'¥ '+money(p.cash):'—'}</td><td>${p.credits?money(p.credits):'—'}</td><td>${esc(p.goods||'—')}</td></tr>`).join('')}</tbody></table></div><p>获奖后可在「我的赛事」查看奖项，联系商务领取奖励。积分由业务人工处理，不自动发放。</p><h2>参赛支持</h2><p class="pre-line">${esc(e.benefits||'暂无额外参赛福利，以赛事公告为准。')}</p>`;}
  function resources(e){return `<h2>创作资料</h2><p>从主题出发，找到属于你的故事。请先阅读资料允许的使用范围。</p><div class="resource-list">${e.resources.map(r=>`<article><span class="resource-symbol">▤</span><div><h3>${esc(r.title)}</h3><p>${esc(r.usage)}</p></div>${safeURL(r.url)?`<a class="btn" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" ${r.url.startsWith('./assets/')?'download':''}>${r.url.startsWith('./assets/')?'下载资料':'查看资料'} ↗</a>`:'<span class="muted">资料待配置</span>'}</article>`).join('')||'<div class="notice">主办单位暂未提供创作资料，可依据赛事主题自主创作。</div>'}</div>`;}
  function schedule(e){const groups=new Map();for(const t of e.tracks){const key=[t.start,t.end,t.reviewStart,t.reviewEnd,t.resultStart,t.resultEnd].join();const g=groups.get(key);if(g)g.labels.push(trackLabel(t));else groups.set(key,{...t,labels:[trackLabel(t)]});}return `<h2>赛事安排</h2><p>请留意所参赛赛道的时间安排。投稿截止后进入评选，未通过不再开放修改或重投。</p>${[...groups.values()].map(t=>`<section class="track-schedule"><h3>${esc(groups.size===1&&e.tracks.length>1?'全部赛道':t.labels.join(' / '))}</h3><div class="public-stages">${[[t.start,t.end],[t.reviewStart,t.reviewEnd],[t.resultStart,t.resultEnd]].map((dates,i)=>`<div class="${TODAY>=dates[0]&&TODAY<=dates[1]?'current':''}"><b>${i+1}</b><h4>${stageNames[i]}</h4><p>${dates[0]}<br>至 ${dates[1]}</p></div>`).join('')}</div></section>`).join('')}`;}
  function qr(e,kind){return qrImage(e,kind,esc);}
  function winner(w,e){const a=state().awards.find(a=>a.work===w.id&&e.resultsPublished);if(!a||w.user!=='me')return '';return `<section class="winner-panel"><div><span class="overline">AWARD WINNER</span><h3>恭喜获得${esc(a.rank)}</h3><p>${[a.cash?'现金 ¥'+money(a.cash):'',a.credits?money(a.credits)+' 积分':'',a.goods].filter(Boolean).map(esc).join(' · ')}</p><p>请扫描右侧二维码，联系商务领取奖励。</p><small>咨询时请提供赛事名称和作品名称，便于核对获奖信息。</small></div>${qr(e,'award')}</section>`;}
  function consult(e){modal('赛事咨询',`<div class="consult-panel">${qr(e,'consult')}<h3>${esc(e.title)}</h3><p>参赛要求、万相创作积分扶持等问题，请联系商务客服咨询。具体扶持内容及申请条件以商务确认为准。</p><small class="muted">获奖用户请前往「我的赛事」作品详情查看领奖入口。</small></div>`,button('关闭','close'));}
  function editEvent(id){
    const original=eventBy(state(),id);
    const status=original?.status ?? '草稿';
    const fullEdit=['草稿','即将开始'].includes(status);
    const collecting=status==='征集中';
    const readOnly=!fullEdit && !collecting;
    const tracks=original?.tracks||[trackDefaults({name:TRACKS[0],start:TODAY,end:'2026-11-30',brief:'围绕赛事主题完成原创创作。'})];
    const e=original||{title:'',subtitle:'',region:'',host:'',organizer:'',supporters:'',intro:'',benefits:'',mode:'独立赛道',review:'单次审核',image:'',rewardSummary:'现金 · 创作积分 · 实物奖励',tracks,prizes:examplePrizes(tracks),resources:[],consultQR:'',awardQR:''};
    modal(original?'配置赛事':'新建赛事',`<form id="event-form" class="event-editor"><div class="editor-nav"><a href="#config-base">基本信息</a><a href="#config-tracks">赛道与赛程</a><a href="#config-rewards">奖项与支持</a><a href="#config-contact">资料与商务</a></div>${readOnly?'<p class="config-access-note">'+esc(status)+' · 配置只读</p>':''}<h3 id="config-base">基本信息</h3><div class="form-grid">${field('赛事名称 *',input('title',e.title,'请输入赛事名称',true),'full')}${field('赛事副标题',input('subtitle',e.subtitle,'一句话介绍赛事'),'full')}${field('合作城市 / 地区',input('region',e.region,'请输入合作城市或地区（选填）'))}${field('主办单位 *',input('host',e.host,'请输入主办单位',true))}${field('承办单位',input('organizer',e.organizer))}${field('支持单位',input('supporters',e.supporters))}${imageUploadControl('cover',e,esc)}${field('卡片奖励摘要 *',input('rewardSummary',e.rewardSummary,'简述赛事激励',true))}${field('赛事介绍 *',textarea('intro',e.intro,'赛事背景、创作主题与故事案例',true),'full')}</div><h3 id="config-tracks">赛道与赛程</h3><p class="muted">按赛事选择一个或多个赛道。名称可自定义，投稿表单按作品类型展示。</p><p class="muted">各赛道独立参赛，时间分别配置；用户端统一展示「审核中」。</p>${TRACKS.map((name,i)=>{const t=e.tracks.find(t=>t.name===name),d=t||trackDefaults({name,start:TODAY,end:'2026-11-30',brief:'围绕赛事主题完成原创作品。'});return `<section class="track-config"><label><input name="track${i}" type="checkbox" ${t?'checked':''}> 开放${esc(trackTypeLabel(name))}</label><div class="track-config-fields" ${t?'':'hidden'}><div class="form-grid">${field('赛道名称 *',input('trackTitle'+i,trackLabel(d),'如：山海故事剧本赛道',true),'full')}${field('创作方向 *',textarea('brief'+i,d.brief,'说明创作主题与内容要求',true),'full')}${field('提交材料 *',textarea('requirements'+i,d.requirements,'向参赛者说明需要提交的材料',true),'full')}${[['start','作品提交开始'],['end','作品提交截止'],['reviewStart','主办单位审核开始'],['reviewEnd','主办单位审核结束'],['resultStart','结果公示开始'],['resultEnd','结果公示结束']].map(([key,label])=>field(label+' *',input(key+i,d[key],'',true,'date'))).join('')}</div></div></section>`;}).join('')}<h3 id="config-rewards">奖项与参赛支持</h3><p class="muted">奖励为每件获奖作品所得，现金、积分、实物可组合。</p><div id="prize-rows"></div>${button('＋ 添加奖项','add-prize')}<div class="editor-field">${field('参赛支持 / 福利',textarea('benefits',e.benefits,'只填写业务已确认的权益；未配置则不作承诺'))}</div><h3 id="config-contact">创作资料与商务联系</h3><div id="resource-rows"></div>${button('＋ 添加创作资料','add-resource')}<div class="form-grid editor-field">${['consult','award'].map(kind=>imageUploadControl(kind,e,esc)).join('')}</div><div class="form-error" role="alert"></div><div class="form-actions">${button(readOnly?'关闭':'取消','close')}${readOnly?'':'<button class="btn primary" type="submit">保存'+(original?'配置':'为草稿')+'</button>'}</div></form>`,'',true);
    const form=document.querySelector('#event-form');
    const selected=()=>TRACKS.filter((name,i)=>form.elements['track'+i].checked);
    const prizeRow=p=>`<div class="config-row prize-row"><div class="form-grid">${field('所属赛道 *',`<select data-prize="track">${options(TRACKS,p.track)}</select>`)}${field('奖项名称 *',`<input data-prize="rank" value="${esc(p.rank||'')}" required>`)}${field('名额 *',`<input data-prize="count" type="number" min="1" step="1" value="${p.count||1}" required>`)}${field('现金（元 / 件）',`<input data-prize="cash" type="number" min="0" step="0.01" value="${p.cash||0}">`)}${field('积分（分 / 件）',`<input data-prize="credits" type="number" min="0" step="1" value="${p.credits||0}">`)}${field('实物（每件获奖作品所得）',`<input data-prize="goods" value="${esc(p.goods||'')}">`)}</div><button type="button" class="btn text danger-text" data-remove-row>移除此奖项</button></div>`;
    const resourceRow=r=>`<div class="config-row resource-row">${field('资料名称 *',`<input data-resource="title" value="${esc(r.title||'')}" required>`)}${field('资料链接 *',`<input data-resource="url" value="${esc(r.url||'')}" placeholder="https://…" required>`)}${field('允许使用范围 *',`<input data-resource="usage" value="${esc(r.usage||'')}" required>`)}<button type="button" class="btn text danger-text" data-remove-row>移除此资料</button></div>`;
    form.querySelector('#prize-rows').innerHTML=e.prizes.map(prizeRow).join('');form.querySelector('#resource-rows').innerHTML=e.resources.map(resourceRow).join('');
    function syncTracks(){
      TRACKS.forEach((name,i)=>{
        const box=form.elements['track'+i];
        const panel=box.closest('.track-config').querySelector('.track-config-fields');
        panel.hidden=!box.checked;
        panel.querySelectorAll('input,textarea').forEach(control=>control.disabled=!box.checked||!fullEdit);
      });
      form.querySelectorAll('[data-prize="track"] option').forEach(option=>option.disabled=!selected().includes(option.value));
    }
    syncTracks();
    if(!fullEdit){
      const editableDuringCollection='[name="subtitle"],[name="intro"],[data-image-upload="cover"],[data-image-upload="consult"],[data-resource],[data-action="add-resource"],.resource-row [data-remove-row],button[type="submit"]';
      for(const control of form.querySelectorAll('input,textarea,select,button:not([data-action="close"])')){
        control.disabled=!(collecting && control.matches(editableDuringCollection));
      }
    }
    form.addEventListener('click',ev=>{
      const nav=ev.target.closest('.editor-nav a');
      if(nav){
        ev.preventDefault();
        form.querySelector(nav.getAttribute('href')).scrollIntoView({block:'start',behavior:'smooth'});
        return;
      }
      const control=ev.target.closest('button');
      if(!control||control.disabled||readOnly)return;
      if(fullEdit && control.dataset.action==='add-prize'){
        form.querySelector('#prize-rows').insertAdjacentHTML('beforeend',prizeRow({track:selected()[0]}));
        syncTracks();
      }
      if(control.dataset.action==='add-resource')form.querySelector('#resource-rows').insertAdjacentHTML('beforeend',resourceRow({}));
      if(control.hasAttribute('data-remove-row') && (fullEdit||control.closest('.resource-row')))control.closest('.config-row').remove();
    });
    if(readOnly){
      form.addEventListener('submit',ev=>ev.preventDefault());
      return;
    }
    form.addEventListener('change',ev=>{
      if(fullEdit && ev.target.matches('.track-config input[type="checkbox"]'))syncTracks();
    });
    const uploads=bindImageUploads(form);
    c.setCleanup(uploads.cleanup);
    bindForm('event-form',async d=>{
      const current=original && eventBy(state(),id);
      if(original && current?.status!==status)throw Error('赛事状态已变更，请重新打开配置');
      const resources=[...form.querySelectorAll('.resource-row')].map(row=>Object.fromEntries(
        [...row.querySelectorAll('[data-resource]')].map(input=>[input.dataset.resource,input.value])
      ));
      for(const resource of resources){
        if(!safeURL(resource.url)||resource.url.startsWith('data:'))throw Error('资料链接须为 HTTPS/HTTP 地址或本地演示资料路径');
      }
      let record={...(current||e),subtitle:d.subtitle||'',intro:d.intro,resources};
      if(fullEdit){
        const dates=['start','end','reviewStart','reviewEnd','resultStart','resultEnd'];
        const tracks=TRACKS.flatMap((name,i)=>selected().includes(name)?[{
          name,title:d['trackTitle'+i],brief:d['brief'+i],requirements:d['requirements'+i],
          ...Object.fromEntries(dates.map(key=>[key,d[key+i]]))
        }]:[]);
        const prizes=[...form.querySelectorAll('.prize-row')].map(row=>Object.fromEntries(
          [...row.querySelectorAll('[data-prize]')].map(input=>{
            const key=input.dataset.prize;
            return [key,['cash','credits','count'].includes(key)?Number(input.value):input.value];
          })
        ));
        const base=['title','region','host','organizer','supporters','benefits','rewardSummary'];
        Object.assign(record,Object.fromEntries(base.map(key=>[key,d[key]||''])),{
          tracks,prizes,mode:'独立赛道',review:'单次审核',id:current?.id||uid('event'),
          status,resultsPublished:current?.resultsPublished||false
        });
        validateEvent(record);
        record.date=firstDay(record).replaceAll('-','.')+' — '+deadline(record).replaceAll('-','.');
      }
      const images=await uploads.prepare();
      if(original && eventBy(state(),id)!==current || current && current.status!==status)throw Error('赛事配置已变更，请重新打开配置');
      Object.assign(record,images);
      if(current)state().events[state().events.indexOf(current)]=record;
      else state().events.unshift(record);
      persist();closeModal();render();toast('赛事配置已保存，官网同步展示');
    });
  }
  return {rewards,resources,schedule,winner,consult,editEvent};
}
