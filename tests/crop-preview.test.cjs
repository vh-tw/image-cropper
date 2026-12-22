const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createCanvas}=require('@napi-rs/canvas');
test('live preview shows only crop pixels and refreshes when crop or source changes',()=>{
 const ctx={Geometry:require('../geometry.js'),document:{querySelector:()=>({})},window:{devicePixelRatio:1}};vm.createContext(ctx);
 const code=fs.readFileSync(__dirname+'/../app.js','utf8');vm.runInContext(code.slice(0,code.indexOf('/* Initialize UI */')),ctx);
 const source=createCanvas(100,100),s=source.getContext('2d');s.fillStyle='red';s.fillRect(0,0,50,100);s.fillStyle='blue';s.fillRect(50,0,50,100);source._paint={};
 const preview=createCanvas(1,1);preview.clientWidth=200;ctx.picture=source;ctx.row={querySelector:()=>preview};
 vm.runInContext('drawCropPreview(row,picture,[0,0,.5,1])',ctx);assert.equal(preview.width,200);assert.equal(preview.height,400);assert.deepEqual([...preview.getContext('2d').getImageData(100,200,1,1).data],[255,0,0,255]);
 vm.runInContext('drawCropPreview(row,picture,[.5,0,.5,1])',ctx);assert.deepEqual([...preview.getContext('2d').getImageData(100,200,1,1).data],[0,0,255,255]);
 s.fillStyle='rgb(128,0,0)';s.fillRect(50,0,50,100);source._paint={};vm.runInContext('drawCropPreview(row,picture,[.5,0,.5,1])',ctx);assert.deepEqual([...preview.getContext('2d').getImageData(100,200,1,1).data],[128,0,0,255]);
});
