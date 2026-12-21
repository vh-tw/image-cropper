const {test}=require('node:test'),fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),G=require('../geometry.js');
function pane(left,width=500){
 const p={style:{},dataset:{},clientWidth:width,scrollLeft:0,scrollTop:0,getBoundingClientRect:()=>({left,top:100})};
 Object.defineProperty(p,'clientHeight',{get:()=>parseFloat(p.style.height)||500});
 const stage={style:{width:width+'px'},getBoundingClientRect:()=>({width:parseFloat(stage.style.width),height:parseFloat(stage.style.width),left:left-p.scrollLeft+(parseFloat(stage.style.marginLeft)||0),top:100-p.scrollTop+(parseFloat(stage.style.marginTop)||0)})};p.querySelector=()=>stage;return p;
}
test('editor zoom anchors the pointer, leaves original fixed, and Fit resets the editor',()=>{
 const ctx={Geometry:G,document:{querySelector:()=>({})},window:{devicePixelRatio:1}};vm.createContext(ctx);
 const source=fs.readFileSync(__dirname+'/../app.js','utf8');vm.runInContext(source.slice(0,source.indexOf('/* Initialize UI */')),ctx);
 const panes=[pane(0),pane(520)];ctx.row={dataset:{name:'a',zoom:100},querySelector:()=>({}),querySelectorAll:()=>panes};ctx.pane=panes[1];
 vm.runInContext("state={folder:'test',progress:{items:{a:{crop:[.2,.2,.4,.4],rotation:12.3}}}};var before=JSON.stringify(state.progress);applyZoom(row,200,pane,[720,250])",ctx);
 assert.equal(panes[1].scrollLeft,200);assert.equal(panes[1].scrollTop,150);assert.equal(panes[1].querySelector().style.width,'1000px');
 assert.equal(panes[0].scrollLeft,0);assert.equal(panes[0].scrollTop,0);assert.equal(panes[0].querySelector().style.width,'500px');
 vm.runInContext('applyZoom(row,400,pane,[720,250])',ctx);assert.equal(panes[1].scrollLeft,600);assert.equal(panes[1].scrollTop,450);
 assert.equal(vm.runInContext('JSON.stringify(state.progress)===before',ctx),true);
 vm.runInContext('applyZoom(row,100)',ctx);assert.equal(panes[1].scrollLeft,0);assert.equal(panes[1].scrollTop,0);assert.equal(panes[1].querySelector().style.width,'500px');
 vm.runInContext('applyZoom(row,1200)',ctx);assert.equal(ctx.row.dataset.zoom,800);
});
test('portrait, panoramic and rotated images fit completely with space for controls and rotation handle',()=>{
 for(const [w,h]of [[800,20000],[20000,800],[1000,1000],[1425,842]])for(const angle of [0,12,45,90,179,270])for(const [width,height]of [[700,400],[210,230],[1200,500]]){
  const v=G.fitView(w,h,angle,width,height),d=Math.hypot(w,h)*1.12,a=angle*Math.PI/180;
  const rw=(Math.abs(Math.cos(a))*w+Math.abs(Math.sin(a))*h)/d*v.size,rh=(Math.abs(Math.sin(a))*w+Math.abs(Math.cos(a))*h)/d*v.size;
  const cx=v.marginLeft-v.scrollLeft+v.size/2,cy=v.marginTop-v.scrollTop+v.size/2;
  assert.ok(cx-rw/2>=12-1e-8);assert.ok(cx+rw/2<=width-12+1e-8);
  assert.ok(cy-rh/2>=48-1e-8,'Top must leave room for the rotation handle');assert.ok(cy+rh/2<=height-16+1e-8);
 }
});
test('available image height subtracts real header, footer and per-photo tool heights',()=>{
 const ctx={Geometry:G,document:{querySelector:s=>({getBoundingClientRect:()=>({height:s==='header'?70:55})})},window:{innerHeight:760}};vm.createContext(ctx);
 const source=fs.readFileSync(__dirname+'/../app.js','utf8');vm.runInContext(source.slice(0,source.indexOf('/* Initialize UI */')),ctx);
 ctx.row={getBoundingClientRect:()=>({height:650}),querySelector:()=>({getBoundingClientRect:()=>({height:500})})};
 assert.equal(vm.runInContext('availableImageHeight(row)',ctx),465);
});
