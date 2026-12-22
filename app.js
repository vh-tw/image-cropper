const $=s=>document.querySelector(s);
let state,active=null,zoom=100,timer,saveChain=Promise.resolve(),version=0,savedVersion=0,busy=false,observer;
const cache=new Map(),views=new Map(),angleEdits=new Map(),pendingDraws=new Map(),G=Geometry;let spaceDown=false;
let keyboardNavigation=false,statusKey='ready';
const t=(key,values)=>globalThis.I18n?.t(key,values)||key;
function setStatus(key){statusKey=key;$('#saved').textContent=t(key)}
async function api(path,data){return Client.api(path,data)}
function notice(s){$('#notice').textContent=globalThis.I18n?.message(s)||s;$('#notice').style.display='block';clearTimeout(notice.timer);notice.timer=setTimeout(()=>$('#notice').style.display='none',7000)}
function item(n){return state.progress.items[n]??={rotation:0,brightness:0,crop:null,edited:false}}
function changed(){version++;setStatus('saving');clearTimeout(timer);timer=setTimeout(()=>persist().catch(e=>notice(t('saveFailed')+e.message)),350);counts()}
function persist(){clearTimeout(timer);const v=version,payload=JSON.parse(JSON.stringify({folder:state.folder,progress:state.progress}));saveChain=saveChain.catch(()=>{}).then(async()=>{await api('save',payload);savedVersion=v;if(version===v)setStatus('saved')});return saveChain}
function isEdited(n){const it=item(n);return it.layout==='fixed-square-v2'?it.edited:Boolean(it.crop||it.rotation)}
function counts(){if(!state)return;const current=active?Number(active.row.dataset.index)+1:0;$('#count').textContent=t('count',{current,total:state.files.length})+' · '+t('editedCount',{count:state.files.filter(isEdited).length});navigationButtons()}
function navigationButtons(){const index=active?Number(active.row.dataset.index):-1;$('#previous').disabled=busy||index<=0;$('#next').disabled=busy||!state?.files.length||index>=state.files.length-1}
function badge(row,n){const yes=isEdited(n);const label=t(yes?'edited':'unmodified'),badgeElement=row.querySelector('.badge');if(badgeElement.textContent!==label)badgeElement.textContent=label;row.querySelector('.badge').classList.toggle('edited',yes);historyButtons(row,n)}
function setActive(row,n){if(active?.row!==row){active?.row.classList.remove('active');active={row,n};row.classList.add('active');state.progress.last=n;zoomControls(row);changed()}}
function zoomControls(row){zoom=Number(row?.dataset.zoom||100);if(!row)return;row.querySelector('.zoom').value=zoom;row.querySelector('.zoom-label').textContent=Number(zoom.toFixed(1))+'%'}
function applyZoom(row,value,source,point){
  if(!row)return;const panes=[...row.querySelectorAll('.pane')];if(source&&source!==panes[1])return;source=panes[1];
  value=Math.max(100,Math.min(800,value));
  if(value===100){const stage=source.querySelector('.stage');stage.style.width=stage.style.minWidth=(Number(source.dataset.baseSize)||source.clientWidth)+'px';stage.style.marginLeft=stage.style.marginTop='0px';source.scrollLeft=source.scrollTop=0;row.dataset.zoom=100;delete source.dataset.compact;delete source.dataset.baseSize;views.set(state.folder+'|'+row.dataset.name,100);zoomControls(row);repaint(row);return}
  const stage=source.querySelector('.stage'),rect=source.getBoundingClientRect(),sr=stage.getBoundingClientRect();
  const screen=point?[point[0]-rect.left,point[1]-rect.top]:[source.clientWidth/2,source.clientHeight/2];
  const anchor=[(rect.left+screen[0]-sr.left)/sr.width,(rect.top+screen[1]-sr.top)/sr.height];
  const base=Number(source.dataset.baseSize)||source.clientWidth,size=base*value/100;
  row.dataset.zoom=value;views.set(state.folder+'|'+row.dataset.name,value);source.style.overscrollBehavior='contain';
  const left=Math.max(0,(source.clientWidth-size)/2),top=Math.max(0,(source.clientHeight-size)/2+16);
  stage.style.width=stage.style.minWidth=size+'px';stage.style.marginLeft=left+'px';stage.style.marginTop=top+'px';
  source.scrollLeft=Math.max(0,Math.min(Math.max(0,size+left-source.clientWidth),left+anchor[0]*size-screen[0]));
  source.scrollTop=Math.max(0,Math.min(Math.max(0,size+top-source.clientHeight),top+anchor[1]*size-screen[1]));
  zoomControls(row);repaint(row);if(value>150)loadDetail(row,row.dataset.name);
}
function availableImageHeight(row){
  const viewport=window.visualViewport?.height||window.innerHeight||900;
  const header=$('header')?.getBoundingClientRect?.().height||0,nav=$('#navigation')?.getBoundingClientRect?.().height||0;
  const chrome=Math.max(0,(row.getBoundingClientRect?.().height||0)-(row.querySelector('.pair')?.getBoundingClientRect?.().height||0));
  return Math.max(80,Math.floor(viewport-header-nav-chrome-20));
}
function compactViewport(row,im){
  const height=availableImageHeight(row),panes=[...row.querySelectorAll('.pane')];
  for(const [index,pane]of panes.entries()){
    if(index>1){pane.style.height=height+'px';continue}
    const multiplier=index===1?Number(row.dataset.zoom||100)/100:1;
    if(index===1&&multiplier>1&&pane.dataset.baseSize)continue;
    const angle=index===0?0:item(row.dataset.name).rotation,width=pane.clientWidth||500,key=[width,height,angle,im.w,im.h].join('|');
    if(pane.dataset.compact===key)continue;pane.dataset.compact=key;
    const fitted=G.fitView(im.w,im.h,angle,width,height),size=fitted.size*multiplier,stage=pane.querySelector('.stage');
    pane.dataset.baseSize=fitted.size;pane.style.aspectRatio='auto';pane.style.height=height+'px';pane.style.overscrollBehavior=multiplier>1?'contain':'auto';
    stage.style.width=stage.style.minWidth=size+'px';stage.style.marginLeft=Math.max(0,(width-size)/2)+'px';stage.style.marginTop=Math.max(0,(height-size)/2+16)+'px';
    pane.scrollLeft=Math.max(0,(size-width)/2);pane.scrollTop=Math.max(0,(size-height)/2-16);
  }
}
function fitImage(row,align=true){
  if(!row)return;applyZoom(row,100);
  if(align){if(!cache.has(row.dataset.name))row.dataset.alignOnLoad='true';row.scrollIntoView({block:'start',behavior:'instant'})}
}
function repaint(row){const im=cache.get(row.dataset.name);if(!im)return;paintSource(row.querySelector('.original'),im,0);draw(row,row.dataset.name)}
async function loadDetail(row,n){const im=cache.get(n);if(!im||im.detail||im.loadingDetail)return;im.loadingDetail=true;try{const result=await Client.preview(Number(row.dataset.index),true),bitmap=result.bitmap;if(!row.isConnected||cache.get(n)!==im){bitmap.close();return}im.bitmap.close();im.bitmap=bitmap;im.detail=true;repaint(row)}catch(e){if(row.isConnected)notice(t('detailFailed')+e.message)}finally{im.loadingDetail=false}}
function handleWheel(e){
  const pane=e.target.closest?.('.pane'),row=pane?.closest('.photo');if(!row)return;
  if(pane.querySelector('.original')||pane.querySelector('.cropped-preview')){if(e.ctrlKey)e.preventDefault();return}
  const im=cache.get(row.dataset.name),canvas=pane.querySelector('canvas');
  const rect=canvas?.getBoundingClientRect();
  const inside=im&&rect&&G.contains([(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height,0,0],im.w,im.h,pane.querySelector('.original')?0:item(row.dataset.name).rotation);
  if(e.ctrlKey){if(!inside||!e.deltaY)return;e.preventDefault();if(busy||pane.querySelector('.original'))return;setActive(row,row.dataset.name);const unit=e.deltaMode===1?16:e.deltaMode===2?pane.clientHeight:1,delta=Math.max(-80,Math.min(80,e.deltaY*unit));applyZoom(row,Number(row.dataset.zoom)*Math.exp(-delta*.006),pane,[e.clientX,e.clientY]);return}
  const unit=e.deltaMode===1?16:e.deltaMode===2?(inside?pane.clientHeight:window.innerHeight):1;
  const dx=(e.deltaX||0)*unit,dy=(e.deltaY||0)*unit;
  e.preventDefault();
  if(inside){pane.scrollLeft+=dx;pane.scrollTop+=dy}
  else window.scrollBy({left:dx,top:dy,behavior:'instant'});
}
function bindViewport(row){const panes=[...row.querySelectorAll('.pane')];
  for(const pane of panes.slice(1,2)){
    let pan;pane.addEventListener('pointerdown',e=>{if(!(spaceDown||e.button===1))return;e.preventDefault();e.stopPropagation();pan={x:e.clientX,y:e.clientY,left:pane.scrollLeft,top:pane.scrollTop};pane.setPointerCapture(e.pointerId);pane.classList.add('panning')},true);
    pane.addEventListener('pointermove',e=>{if(!pan)return;e.preventDefault();e.stopPropagation();pane.scrollLeft=pan.left+pan.x-e.clientX;pane.scrollTop=pan.top+pan.y-e.clientY},true);
    const end=e=>{if(!pan)return;e.stopPropagation();pan=null;pane.classList.remove('panning');if(pane.hasPointerCapture(e.pointerId))pane.releasePointerCapture(e.pointerId)};pane.addEventListener('pointerup',end,true);pane.addEventListener('pointercancel',end,true);
  }
}
function handles(c){const [x,y,w,h]=c;return [[x,y],[x+w/2,y],[x+w,y],[x+w,y+h/2],[x+w,y+h],[x+w/2,y+h],[x,y+h],[x,y+h/2]]}
function knob(c,canvas){const [x,y,w]=c,px=1/(canvas.clientWidth||500);return [Math.max(18*px,Math.min(1-18*px,x+w/2)),Math.max(20*px,y-34*px)]}
function requestDraw(row,n){if(pendingDraws.has(row))return;pendingDraws.set(row,requestAnimationFrame(()=>{pendingDraws.delete(row);if(row.isConnected)draw(row,n)}))}
function cancelDraw(row){if(pendingDraws.has(row)){cancelAnimationFrame(pendingDraws.get(row));pendingDraws.delete(row)}}
function paintSource(c,im,angle,brightness=0){const pixels=Math.min(4096,Math.max(1400,Math.ceil(c.clientWidth*(window.devicePixelRatio||1))));const ctx=c.getContext('2d');if(c._paint?.bitmap===im.bitmap&&c._paint.angle===angle&&c._paint.brightness===brightness&&c.width===pixels)return ctx;if(c.width!==pixels){c.width=pixels;c.height=pixels}const s=c.width,d=Math.hypot(im.w,im.h)*1.12;ctx.clearRect(0,0,s,s);ctx.fillStyle='#fff';ctx.fillRect(0,0,s,s);ctx.save();ctx.translate(s/2,s/2);ctx.rotate(angle*Math.PI/180);ctx.filter='brightness('+(1+brightness/100)+')';ctx.drawImage(im.bitmap,-im.w/d*s/2,-im.h/d*s/2,im.w/d*s,im.h/d*s);ctx.restore();c._paint={bitmap:im.bitmap,angle,brightness};return ctx}
function drawCropPreview(row,picture,crop){
  const canvas=row.querySelector('.cropped-preview');if(!canvas)return;
  const ratio=crop[2]/crop[3],limit=1400,dpr=Math.min(2,window.devicePixelRatio||1);
  let w=Math.max(1,Math.round((canvas.clientWidth||300)*dpr)),h=Math.max(1,Math.round(w/ratio));
  if(h>limit){h=limit;w=Math.max(1,Math.round(h*ratio))}if(w>limit){w=limit;h=Math.max(1,Math.round(w/ratio))}
  const key=[w,h,...crop].join('|');if(canvas._source===picture._paint&&canvas._cropKey===key)return;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const ctx=canvas.getContext('2d'),s=picture.width;ctx.clearRect(0,0,w,h);ctx.drawImage(picture,crop[0]*s,crop[1]*s,crop[2]*s,crop[3]*s,0,0,w,h);
  canvas._source=picture._paint;canvas._cropKey=key;
}
function draw(row,n){cancelDraw(row);const im=cache.get(n),c=row.querySelector('.editor');if(!im||!c)return;const it=item(n);compactViewport(row,im);paintSource(row.querySelector('.picture'),im,it.rotation,it.brightness||0);drawCropPreview(row,row.querySelector('.picture'),it.crop);const pixels=Math.min(2048,Math.max(700,Math.ceil(c.clientWidth*(window.devicePixelRatio||1))));if(c.width!==pixels){c.width=pixels;c.height=pixels}const ctx=c.getContext('2d'),s=c.width,scale=s/(c.clientWidth||500),[x,y,w,h]=it.crop.map(v=>v*s);ctx.clearRect(0,0,s,s);
ctx.strokeStyle='#2563eb';ctx.lineWidth=2.5*scale;ctx.strokeRect(x,y,w,h);ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.strokeStyle='#ffffff66';ctx.lineWidth=scale;for(let i=1;i<3;i++){ctx.beginPath();ctx.moveTo(x+w*i/3,y);ctx.lineTo(x+w*i/3,y+h);ctx.moveTo(x,y+h*i/3);ctx.lineTo(x+w,y+h*i/3);ctx.stroke()}ctx.restore();ctx.fillStyle='white';ctx.strokeStyle='#2563eb';for(const [a,b]of handles(it.crop)){const size=12*scale;ctx.fillRect(a*s-size/2,b*s-size/2,size,size);ctx.strokeRect(a*s-size/2,b*s-size/2,size,size)}
const k=knob(it.crop,c);ctx.beginPath();ctx.moveTo(x+w/2,y);ctx.lineTo(k[0]*s,k[1]*s);ctx.strokeStyle='#2563eb';ctx.lineWidth=2*scale;ctx.stroke();ctx.beginPath();ctx.arc(k[0]*s,k[1]*s,17*scale,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.stroke();ctx.fillStyle='#2563eb';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`${21*scale}px Segoe UI`;ctx.fillText('↻',k[0]*s,k[1]*s+scale);badge(row,n);
const input=row.querySelector('.angle'),slider=row.querySelector('.angle-slider');if(document.activeElement!==input&&Number(input.value)!==Number(it.rotation.toFixed(1)))input.value=Number(it.rotation.toFixed(1));if(document.activeElement!==slider&&Number(slider.value)!==it.rotation)slider.value=it.rotation;
for(const input of row.querySelectorAll('.brightness,.brightness-slider'))if(document.activeElement!==input&&input.valueAsNumber!==(it.brightness||0))input.value=it.brightness||0;
}
function historyButtons(row,n){const it=item(n);for(const kind of ['undo','redo']){const b=row.querySelector('.'+kind);if(b)b.disabled=busy||!it.history?.[kind]?.length}}
function commit(row,n,before){const it=item(n);if(JSON.stringify(G.snapshot(it))===JSON.stringify(before)){draw(row,n);return}it.edited=true;G.record(it,before);draw(row,n);changed()}
function finishAngle(row,n){const entry=angleEdits.get(n);if(!entry)return;clearTimeout(entry.timer);angleEdits.delete(n);commit(row,n,entry.before)}
function undoRedo(row,n,direction){if(busy||!cache.has(n))return;finishAngle(row,n);const im=cache.get(n);if(G.restore(item(n),direction)){item(n).crop=G.fitCrop(item(n).crop,im.w,im.h,item(n).rotation);draw(row,n);changed()}}
function rotate(row,n,delta){if(busy||!cache.has(n))return;finishAngle(row,n);const it=item(n),before=G.snapshot(it),im=cache.get(n);it.rotation=G.norm(it.rotation+delta);it.crop=G.fitCrop(G.quarter(it.crop,delta),im.w,im.h,it.rotation);commit(row,n,before)}
function setAngle(row,n,value){if(busy||!cache.has(n)||!Number.isFinite(value))return;const it=item(n),im=cache.get(n);let entry=angleEdits.get(n);if(!entry){entry={before:G.snapshot(it)};angleEdits.set(n,entry)}clearTimeout(entry.timer);it.rotation=G.norm(value);it.crop=G.fitCrop(entry.before.crop,im.w,im.h,it.rotation);draw(row,n);entry.timer=setTimeout(()=>finishAngle(row,n),500)}
function setBrightness(row,n,value){if(busy||!cache.has(n)||!Number.isFinite(value))return;const it=item(n);let entry=angleEdits.get(n);if(!entry){entry={before:G.snapshot(it)};angleEdits.set(n,entry)}clearTimeout(entry.timer);it.brightness=Math.max(-50,Math.min(50,value));draw(row,n);entry.timer=setTimeout(()=>finishAngle(row,n),500)}
async function loadPreview(row,n,i,generation){try{const {bitmap,w,h}=await Client.preview(i);if(!row.isConnected||state.folder!==generation){bitmap.close();return}cache.set(n,{bitmap,w,h});let adjusted=G.upgrade(item(n),w,h);const fitted=G.fitCrop(item(n).crop,w,h,item(n).rotation);if(fitted.some((v,j)=>Math.abs(v-item(n).crop[j])>1e-10)){item(n).crop=fitted;adjusted=true}if(adjusted)changed();row.querySelectorAll('.loading').forEach(e=>e.remove());repaint(row);if(row.dataset.alignOnLoad){delete row.dataset.alignOnLoad;if(active?.row===row)row.scrollIntoView({block:'start',behavior:'instant'})}if(Number(row.dataset.zoom)>150)loadDetail(row,n)}catch(e){row.querySelectorAll('.loading').forEach(node=>node.textContent=t('loadFailed')+e.message)}}
function bindCanvas(row,n){const c=row.querySelector('.editor');let drag;
const position=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]};
const clamp=p=>p.map(v=>Math.max(0,Math.min(1,v)));
function hit(p){const crop=item(n).crop;if(!crop)return {mode:'none'};const rect=c.getBoundingClientRect(),k=knob(crop,c);if(Math.hypot((p[0]-k[0])*rect.width,(p[1]-k[1])*rect.height)<22)return {mode:'rotate'};const h=handles(crop).findIndex(a=>Math.abs(a[0]-p[0])*rect.width<15&&Math.abs(a[1]-p[1])*rect.height<15);if(h>=0)return {mode:'resize',handle:h};const [x,y,w,hgt]=crop;return {mode:p[0]>=x&&p[0]<=x+w&&p[1]>=y&&p[1]<=y+hgt?'move':'none'}}
c.onpointerdown=e=>{if(busy||!cache.has(n)||e.button!==0||drag)return;e.preventDefault();setActive(row,n);finishAngle(row,n);const p=position(e),mode=hit(p);if(mode.mode==='none')return;drag={pointerId:e.pointerId,before:G.snapshot(item(n)),lastValid:G.snapshot(item(n)),p:clamp(p),old:item(n).crop.slice(),rotation:item(n).rotation,previousAngle:Math.atan2(p[1]-.5,p[0]-.5)*180/Math.PI,accum:0,...mode};c.setPointerCapture(e.pointerId)};
c.onpointermove=e=>{if(!cache.has(n)||(drag&&e.pointerId!==drag.pointerId))return;if(drag&&e.pointerType==='mouse'&&e.buttons===0){end(e);return}const raw=position(e);if(!drag){const h=hit(raw);c.style.cursor=h.mode==='rotate'?'grab':h.mode==='move'?'move':h.mode==='resize'?['nwse-resize','ns-resize','nesw-resize','ew-resize','nwse-resize','ns-resize','nesw-resize','ew-resize'][h.handle]:'default';return}const p=clamp(raw),d=drag,it=item(n),im=cache.get(n);if(d.mode==='rotate'){const a=Math.atan2(raw[1]-.5,raw[0]-.5)*180/Math.PI;if(Math.hypot(raw[0]-.5,raw[1]-.5)<.015)return;d.accum+=G.angleDelta(a,d.previousAngle);d.previousAngle=a;it.rotation=G.norm(Math.round((d.rotation+d.accum)*10)/10);it.crop=G.fitCrop(d.old,im.w,im.h,it.rotation);c.style.cursor='grabbing'}else if(d.mode==='move'){const [x,y,w,h]=d.old;it.crop=[Math.max(0,Math.min(1-w,x+p[0]-d.p[0])),Math.max(0,Math.min(1-h,y+p[1]-d.p[1])),w,h]}else if(d.mode==='resize'){const [x,y,w,h]=d.old;let left=x,right=x+w,top=y,bottom=y+h;const handle=d.handle;if([0,6,7].includes(handle))left=p[0];if([2,3,4].includes(handle))right=p[0];if([0,1,2].includes(handle))top=p[1];if([4,5,6].includes(handle))bottom=p[1];it.crop=[Math.min(left,right),Math.min(top,bottom),Math.abs(right-left),Math.abs(bottom-top)]}if(d.mode==='move')it.crop=G.fitCrop(it.crop,im.w,im.h,it.rotation);else if(d.mode!=='rotate')it.crop=G.limitCrop(d.old,it.crop,im.w,im.h,it.rotation);if(d.mode==='resize'&&(it.crop[2]*c.clientWidth<Math.min(4,d.old[2]*c.clientWidth)||it.crop[3]*c.clientWidth<Math.min(4,d.old[3]*c.clientWidth)))it.crop=d.lastValid.crop.slice();else d.lastValid=G.snapshot(it);requestDraw(row,n)};
// Capture loss is not an explicit undo: retain the last valid rectangle.
function end(e){if(!drag||e.pointerId!==drag.pointerId)return;const finished=drag;drag=null;Object.assign(item(n),finished.lastValid);if(c.hasPointerCapture(e.pointerId))c.releasePointerCapture(e.pointerId);commit(row,n,finished.before)}c.onpointerup=end;c.onpointercancel=end;c.onlostpointercapture=end;
}
function render(){for(const row of pendingDraws.keys())cancelDraw(row);for(const [n]of angleEdits){const row=[...document.querySelectorAll('.photo')].find(r=>r.dataset.name===n);if(row)finishAngle(row,n)}observer?.disconnect();for(const im of cache.values())im.bitmap.close();cache.clear();$('#list').replaceChildren();active=null;let shown=0;observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);const row=entry.target;loadPreview(row,row.dataset.name,+row.dataset.index,state.folder)}},{rootMargin:'700px'});
state.files.forEach((n,i)=>{shown++;const row=document.createElement('section');row.className='photo';row.dataset.name=n;row.dataset.index=i;row.dataset.zoom=views.get(state.folder+'|'+n)||100;row.append($('#photoTemplate').content.cloneNode(true));I18n.apply(row);
row.querySelector('.name').textContent=`${String(i+1).padStart(2,'0')}  ${n}`;row.onpointerenter=()=>{if(!busy&&!keyboardNavigation)setActive(row,n)};row.onpointerdown=e=>{if(busy)return;keyboardNavigation=false;setActive(row,n);if(!e.target.closest('input,button,select')){const b=$('#next');(b.disabled?$('#previous'):b).focus({preventScroll:true})}};row.querySelector('.left').onclick=()=>rotate(row,n,-90);row.querySelector('.right').onclick=()=>rotate(row,n,90);row.querySelector('.reset').onclick=()=>{if(busy||!cache.has(n))return;finishAngle(row,n);const im=cache.get(n),before=G.snapshot(item(n));Object.assign(item(n),{layout:'fixed-square-v2',rotation:0,brightness:0,crop:G.frame(im.w,im.h),edited:false});if(G.record(item(n),before)){draw(row,n);changed()}else draw(row,n)};row.querySelector('.undo').onclick=()=>undoRedo(row,n,'undo');row.querySelector('.redo').onclick=()=>undoRedo(row,n,'redo');for(const input of row.querySelectorAll('.angle,.angle-slider')){input.value=item(n).rotation||0;input.oninput=()=>{if(input.value!=='')setAngle(row,n,Number(input.value))};input.onchange=()=>{finishAngle(row,n);draw(row,n)};input.onblur=()=>finishAngle(row,n)}for(const input of row.querySelectorAll('.brightness,.brightness-slider')){input.value=item(n).brightness||0;input.oninput=()=>{if(input.value!=='')setBrightness(row,n,input.valueAsNumber)};input.onchange=()=>{finishAngle(row,n);draw(row,n)};input.onblur=()=>finishAngle(row,n)}
for(const input of row.querySelectorAll('.angle,.angle-slider,.brightness,.brightness-slider'))input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();finishAngle(row,n);input.blur();const b=$('#next');(b.disabled?$('#previous'):b).focus({preventScroll:true})}};
row.querySelector('.zoom').oninput=e=>applyZoom(row,Number(e.target.value));row.querySelector('.fit').onclick=()=>fitImage(row);
badge(row,n);bindCanvas(row,n);bindViewport(row);$('#list').append(row);observer.observe(row)});
if(!shown){const empty=document.createElement('div');empty.className='empty';empty.dataset.i18n='empty';empty.textContent=t('empty');$('#list').append(empty)}counts()}
async function load(){state=await api('state');state.progress.items??={};render();refreshLanguage();setStatus('restored');const rows=[...document.querySelectorAll('.photo')],last=rows.find(r=>r.dataset.name===state.progress.last)||rows[0];if(last){setActive(last,last.dataset.name);fitImage(last,true)}}
function refreshLanguage(){I18n.apply();const label=state?.folderLabel||state?.folder||'';$('#path').textContent=state?.files.length?(/^\d+ selected images/.test(label)?state.files.length+(I18n.language==='zh'?' 張所選圖片':' selected images'):label):t('noFolder');setStatus(statusKey);updateFullscreenButton();initializeFolderSaving();if(state){counts();for(const row of document.querySelectorAll('.photo'))badge(row,row.dataset.name)}}
function navigateImage(delta){
 if(busy||!state?.files.length)return;const rows=[...document.querySelectorAll('.photo')],index=active?rows.indexOf(active.row):-1,nextIndex=index<0?0:index+delta;if(nextIndex<0||nextIndex>=rows.length)return;
 if(active)finishAngle(active.row,active.n);const row=rows[nextIndex];keyboardNavigation=true;setActive(row,row.dataset.name);if(delta>0)fitImage(row,true);else row.scrollIntoView({block:'start',behavior:'instant'});navigationButtons();const button=$('#next');(button.disabled?$('#previous'):button).focus({preventScroll:true});
}

function setBusy(value){busy=value;document.body.classList.toggle('busy',value);document.querySelectorAll('header button,header select,#importProgress,#backupProgress,#downloadZip').forEach(b=>b.disabled=value);for(const row of document.querySelectorAll('.photo'))historyButtons(row,row.dataset.name);navigationButtons()}
async function chooseImages(mode){if(busy)return;for(const row of document.querySelectorAll('.photo'))finishAngle(row,row.dataset.name);setBusy(true);try{if(state?.files.length)await persist();const r=await Client.choose(mode);if(r.changed)await load()}catch(e){notice(e.message)}finally{setBusy(false)}}
$('#choose').onclick=()=>chooseImages('folder');$('#chooseFiles').onclick=()=>chooseImages('files');
$('#backupProgress').onclick=async()=>{if(busy)return;for(const row of document.querySelectorAll('.photo'))finishAngle(row,row.dataset.name);try{await Client.backup(state.progress);notice(t('backupSaved'))}catch(e){notice(e.message)}};
$('#importProgress').onclick=async()=>{if(busy)return;for(const row of document.querySelectorAll('.photo'))finishAngle(row,row.dataset.name);setBusy(true);try{if(state.files.length)await persist();const result=await Client.importProgress();if(result.changed)await load();if(result.applied!==undefined)notice(I18n.language==='zh'?'已套用 '+result.applied+' 張；找不到 '+result.missing+' 張；同名無法確定 '+result.ambiguous+' 張。'+(result.sizeDifferent?'其中 '+result.sizeDifferent+' 張檔案大小不同，請確認圖片。':''):'Applied '+result.applied+'; missing '+result.missing+'; ambiguous '+result.ambiguous+'.'+(result.sizeDifferent?' Size differs for '+result.sizeDifferent+' image(s); please check them.':''))}catch(e){notice(e.message)}finally{setBusy(false)}};
async function exportImages(onlyEdited,mode='folder'){if(busy)return;if(!state?.files.length){notice(t('selectFirst'));return}for(const row of document.querySelectorAll('.photo'))finishAngle(row,row.dataset.name);setBusy(true);try{
  // Request the destination immediately from this click, before awaiting storage.
  const directory=mode==='folder'?await Client.chooseOutputDirectory():null;
  await persist();setStatus('exporting');const r=await Client.exportImages(onlyEdited,message=>$('#saved').textContent=I18n.message(message),{directory,mode});
  notice(t('result',{count:r.count,folder:r.folder})+(r.errors.length?'\n'+r.errors.join('\n'):''));setStatus(r.errors.length?'partial':'exported');
}catch(e){if(e.name==='AbortError')setStatus('cancelled');else notice(t('saveFailed')+e.message)}finally{setBusy(false)}}
function updateFullscreenButton(){const on=!!(document.fullscreenElement||document.webkitFullscreenElement),button=$('#fullscreen');button.dataset.i18n=on?'exitFullscreen':'fullscreen';button.textContent=t(button.dataset.i18n);button.setAttribute('aria-pressed',String(on))}

async function toggleFullscreen(){try{if(document.fullscreenElement||document.webkitFullscreenElement){const exit=document.exitFullscreen||document.webkitExitFullscreen;if(!exit)throw Error('Fullscreen exit is unavailable');await exit.call(document)}else{const enter=document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen;if(!enter)throw Error('Fullscreen is not supported in this browser / 此瀏覽器不支援全螢幕');await enter.call(document.documentElement)}updateFullscreenButton()}catch(e){notice(t('fullscreenFailed')+e.message)}}
function initializeFolderSaving(){const hint=$('#folderSaveHint');hint.hidden=Client.supportsFolder();if(!hint.hidden)hint.textContent=t('folderUnavailable')}
/* Initialize UI */
const measureHeader=()=>document.documentElement.style.setProperty('--header-height',document.querySelector('header').getBoundingClientRect().height+'px');
new ResizeObserver(()=>{measureHeader();if(active&&Number(active.row.dataset.zoom||100)===100)fitImage(active.row)}).observe(document.querySelector('header'));measureHeader();
initializeFolderSaving();
$('#exportAll').onclick=()=>exportImages(false);
$('#fullscreen').onclick=toggleFullscreen;
document.addEventListener('fullscreenchange',updateFullscreenButton);
document.addEventListener('webkitfullscreenchange',updateFullscreenButton);
$('#downloadZip').onclick=()=>exportImages(false,'zip');
$('#previous').onclick=()=>navigateImage(-1);$('#next').onclick=()=>navigateImage(1);
for(const button of document.querySelectorAll('[data-language]'))button.onclick=()=>{I18n.set(button.dataset.language);refreshLanguage()};
window.addEventListener('resize',()=>{for(const row of document.querySelectorAll('.photo'))if(cache.has(row.dataset.name))repaint(row);if(active&&Number(active.row.dataset.zoom||100)===100)fitImage(active.row)});
window.addEventListener('wheel',handleWheel,{passive:false});
window.addEventListener('pointermove',()=>keyboardNavigation=false);
window.addEventListener('keydown',e=>{if(e.code==='Space'&&!/INPUT|SELECT|BUTTON/.test(document.activeElement.tagName)){spaceDown=true;e.preventDefault()}});
window.addEventListener('keyup',e=>{if(e.code==='Space')spaceDown=false});window.addEventListener('blur',()=>spaceDown=false);
window.onkeydown=e=>{
 if(busy||e.isComposing||/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)||document.activeElement.isContentEditable)return;
 if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();if(!e.repeat)navigateImage(e.shiftKey?-1:1);return}
 if(!active)return;if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();undoRedo(active.row,active.n,e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo');return}
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key.toLowerCase()==='r'){e.preventDefault();rotate(active.row,active.n,e.shiftKey?-90:90)}
};
window.addEventListener('beforeunload',e=>{for(const row of document.querySelectorAll('.photo'))finishAngle(row,row.dataset.name);if(version!==savedVersion){persist().catch(()=>{});e.preventDefault();e.returnValue=''}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const row of document.querySelectorAll('.photo'))finishAngle(row,row.dataset.name);if(document.hidden&&version!==savedVersion)persist().catch(()=>{})});
refreshLanguage();load().catch(e=>{notice(e.message);setStatus('failed')});
