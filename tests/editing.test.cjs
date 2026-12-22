const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),G=require('../geometry.js');
const ctx={Geometry:G,document:{querySelector:()=>({content:'test'})},window:{},setTimeout,clearTimeout,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/../i18n.js','utf8'),ctx);
const code=fs.readFileSync(__dirname+'/../app.js','utf8');vm.runInContext(code.slice(0,code.indexOf("/* Initialize UI */")),ctx);
const c={clientWidth:500,getBoundingClientRect:()=>({left:0,top:0,width:500,height:500}),setPointerCapture(){},hasPointerCapture:()=>false,style:{}};
ctx.row={querySelector:selector=>selector==='.editor'?c:{disabled:false}};
vm.runInContext("state={folder:'test',progress:{items:{a:{layout:'fixed-square-v2',rotation:0,crop:G.frame(120,80),edited:false},b:{layout:'fixed-square-v2',rotation:0,crop:G.frame(120,80),edited:false}}}};cache.set('a',{w:120,h:80});setActive=()=>{};draw=()=>{};changed=()=>{};var original=G.snapshot(item('a'));bindCanvas(row,'a')",ctx);
const event=(x,y)=>({clientX:x,clientY:y,button:0,pointerId:1,preventDefault(){}}),f=G.frame(120,80);
c.onpointerdown(event((f[0]+f[2])*500,(f[1]+f[3])*500));
c.onpointermove(event(1000,1000));
assert.ok(G.contains(vm.runInContext("item('a').crop",ctx),120,80,0));
c.onpointermove(event(300,290));c.onpointerup(event(300,290));
assert.equal(vm.runInContext("item('a').history.undo.length",ctx),1,'one continuous drag should create one undo entry');
vm.runInContext("undoRedo(row,'a','undo')",ctx);
const restored=JSON.parse(vm.runInContext("JSON.stringify(G.snapshot(item('a')))",ctx));
restored.crop.forEach((v,i)=>assert.ok(Math.abs(v-f[i])<1e-10));assert.equal(restored.edited,false);
vm.runInContext("undoRedo(row,'a','redo')",ctx);assert.equal(vm.runInContext("item('a').history.undo.length",ctx),1);
assert.equal(vm.runInContext("item('b').history",ctx),undefined);
const before=vm.runInContext("JSON.stringify(item('a'))",ctx);
c.onpointerdown(event(0,0));c.onpointermove(event(500,500));c.onpointerup(event(500,500));
assert.equal(vm.runInContext("JSON.stringify(item('a'))",ctx),before,'starting a new crop outside the source must be ignored');
// Inside the actual picture, but outside the existing crop: neither a click,
// slight mouse jitter, nor dragging back across the crop may replace it.
for(const end of [[410,250],[412,252],[200,220]]){
  c.onpointerdown(event(410,250));c.onpointermove(event(...end));c.onpointerup(event(...end));
  assert.equal(vm.runInContext("JSON.stringify(item('a'))",ctx),before,'outside-crop gestures must preserve crop, angle and undo history');
}
vm.runInContext("setAngle(row,'a',37.4);finishAngle(row,'a')",ctx);
assert.ok(G.contains(vm.runInContext("item('a').crop",ctx),120,80,37.4));
vm.runInContext("undoRedo(row,'a','undo')",ctx);assert.equal(vm.runInContext("item('a').rotation",ctx),0);
console.log('PASS: pointer resize boundaries, grouped drag undo, redo, independent image histories, ignore outside image, free rotation containment and undo');
vm.runInContext("setBrightness(row,'a',-10);setBrightness(row,'a',-30);finishAngle(row,'a');undoRedo(row,'a','undo')",ctx);
assert.equal(vm.runInContext("item('a').brightness",ctx),0,'One brightness gesture should be one undo step');
vm.runInContext("undoRedo(row,'a','redo')",ctx);assert.equal(vm.runInContext("item('a').brightness",ctx),-30);
assert.equal(vm.runInContext("item('b').brightness||0",ctx),0,'Brightness histories must be independent');

// Normal release, cancellation and capture loss all retain the last valid edit.
for(const resize of [false,true])for(const ending of ['onpointerup','onpointercancel','onlostpointercapture']){
 vm.runInContext("state.progress.items.a={layout:'fixed-square-v2',rotation:0,brightness:0,crop:[.4,.35,.2,.2],edited:true};bindCanvas(row,'a')",ctx);
 const initial=vm.runInContext("JSON.stringify(item('a').crop)",ctx),start=resize?[300,275]:[250,225];
 c.onpointerdown(event(...start));c.onpointermove(event(start[0]+20,start[1]+15));const during=vm.runInContext("JSON.stringify(item('a').crop)",ctx);assert.notEqual(during,initial);
 c[ending](event(start[0]+20,start[1]+15));c.onpointerup(event(start[0]+20,start[1]+15));c.onlostpointercapture(event(start[0]+20,start[1]+15));
 assert.equal(vm.runInContext("JSON.stringify(item('a').crop)",ctx),during,ending+' must preserve '+(resize?'resize':'move'));
 assert.equal(vm.runInContext("item('a').history.undo.length",ctx),1,'One edit must create exactly one undo step');
 vm.runInContext("undoRedo(row,'a','undo')",ctx);assert.equal(vm.runInContext("JSON.stringify(item('a').crop)",ctx),initial);
}
vm.runInContext("state.progress.items.a={layout:'fixed-square-v2',rotation:0,crop:[.4,.35,.2,.2],edited:true};bindCanvas(row,'a')",ctx);
c.onpointerdown(event(300,275));c.onpointermove(event(320,290));const valid=vm.runInContext("JSON.stringify(item('a').crop)",ctx);
c.onpointermove(event(201,176));c.onpointerup(event(201,176));assert.equal(vm.runInContext("JSON.stringify(item('a').crop)",ctx),valid,'Too-small resize must retain last valid size instead of jumping to gesture start');
vm.runInContext("state.progress.items.a={layout:'fixed-square-v2',rotation:0,crop:[.4,.3,.006,.35],edited:true};bindCanvas(row,'a')",ctx);
c.onpointerdown(event(201.5,193.75));c.onpointermove(event(221.5,203.75));const narrow=vm.runInContext("JSON.stringify(item('a').crop)",ctx);c.onpointerup(event(221.5,203.75));assert.equal(vm.runInContext("JSON.stringify(item('a').crop)",ctx),narrow,'Moving an existing narrow crop must not reset its position');
console.log('PASS: move/resize release and capture loss, grouped undo, last valid resize and narrow crop move');
