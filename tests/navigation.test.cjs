const {test}=require('node:test'),vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
test('next fits only the target editor, previous preserves zoom, and navigation stops at both ends',()=>{
 const controls=new Map(),rows=[0,1,2].map(index=>({dataset:{index,name:String(index),zoom:index===1?400:200},querySelector:()=>({}),scrollIntoView(options){this.scrolled=options},classList:{add(){},remove(){}}}));
 const context={Geometry:require('../geometry.js'),document:{querySelectorAll:selector=>selector==='.photo'?rows:[],querySelector:selector=>{if(!controls.has(selector))controls.set(selector,{focus(){this.focused=true}});return controls.get(selector)}},window:{}};
 vm.createContext(context);const code=fs.readFileSync(__dirname+'/../app.js','utf8');vm.runInContext(code.slice(0,code.indexOf('/* Initialize UI */')),context);
 context.rows=rows;vm.runInContext("state={files:['0','1','2'],progress:{items:{},last:null}};changed=()=>{};applyZoom=(row,value)=>row.dataset.zoom=value;active={row:rows[0],n:'0'};navigateImage(1)",context);
 assert.equal(rows[1].dataset.zoom,100);assert.equal(rows[0].dataset.zoom,200);assert.equal(vm.runInContext('active.n',context),'1');assert.equal(rows[1].scrolled.behavior,'instant');
 vm.runInContext('navigateImage(-1)',context);assert.equal(rows[0].dataset.zoom,200);assert.equal(vm.runInContext('active.n',context),'0');assert.equal(controls.get('#previous').disabled,true);
 vm.runInContext('navigateImage(-1);navigateImage(1);navigateImage(1);navigateImage(1)',context);assert.equal(vm.runInContext('active.n',context),'2');assert.equal(controls.get('#next').disabled,true);
 vm.runInContext('busy=true;navigateImage(-1)',context);assert.equal(vm.runInContext('active.n',context),'2');
});
