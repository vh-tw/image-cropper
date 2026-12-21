const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {IDBFactory}=require('fake-indexeddb');const crypto=require('node:crypto').webcrypto;
const Geometry=require('../geometry.js'),code=fs.readFileSync(__dirname+'/../client.js','utf8');
function session(indexedDB){const controls=new Map(),downloads=[],warnings=[];function input(){const listeners=new Map();return {files:[],value:'',addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),click(){queueMicrotask(()=>listeners.get(this.files.length?'change':'cancel')?.())}}}
for(const name of ['#filePicker','#folderPicker','#progressPicker'])controls.set(name,input());controls.set('#outputFormat',{value:'png'});controls.set('#storageNotice',{});
const ctx={indexedDB,crypto,Geometry,structuredClone,File,Blob,TextEncoder,CustomEvent,queueMicrotask,setTimeout:fn=>{queueMicrotask(fn);return 1},navigator:{},URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:local'},revokeObjectURL(){}},document:{querySelector:s=>controls.get(s),dispatchEvent:e=>warnings.push(e.detail),body:{append(){}},createElement:()=>({click(){},remove(){}})}};
vm.createContext(ctx);vm.runInContext(code,ctx);return {api:vm.runInContext('Client',ctx),controls,downloads,warnings}}
function folderFiles(){return ['one.jpg','two.tiff'].map((name,i)=>{const file=new File(['image'+i],name,{lastModified:1234});Object.defineProperty(file,'webkitRelativePath',{value:'Originals/'+name});return file})}
test('folder selection, independent progress, session restore, undo history and backup round trip',async()=>{
 const db=new IDBFactory(),a=session(db);assert.equal((await a.api.api('state')).files.length,0);
 a.controls.get('#folderPicker').files=folderFiles();await a.api.choose();const s=await a.api.api('state');assert.equal(s.folderLabel,'Originals');assert.deepEqual(Array.from(s.files),['one.jpg','two.tiff']);
 const before={layout:'fixed-square-v2',rotation:0,brightness:0,crop:[.3,.3,.3,.2],edited:false};s.progress.items['one.jpg']={...before,rotation:12.3,brightness:-25,edited:true,history:{undo:[before],redo:[]}};
 await a.api.api('save',{folder:s.folder,progress:s.progress});
 const b=session(db),restored=await b.api.api('state');assert.equal(restored.folder,s.folder);assert.equal(restored.progress.items['one.jpg'].rotation,12.3);assert.equal(restored.progress.items['one.jpg'].history.undo.length,1);
 await b.api.backup(restored.progress);const backup=JSON.parse(await b.downloads[0].text());assert.equal(backup.progress.items['one.jpg'].rotation,12.3);
 const changed=structuredClone(restored.progress);changed.items['one.jpg'].rotation=90;await b.api.api('save',{folder:restored.folder,progress:changed});
 b.controls.get('#progressPicker').files=[new File([JSON.stringify(backup)],'progress.json')];await b.api.importProgress();const imported=(await b.api.api('state')).progress.items['one.jpg'];assert.equal(imported.rotation,12.3);assert.equal(imported.brightness,-25);assert.equal(imported.history.undo[0].brightness,0);
 const bad={...backup,workspace:'other-project',manifest:backup.manifest.map(([name,size,time])=>[name,size+1,time])};b.controls.get('#progressPicker').files=[new File([JSON.stringify(bad)],'bad.json')];await assert.rejects(()=>b.api.importProgress(),/different images/);
 const c=session(new IDBFactory());assert.equal((await c.api.api('state')).files.length,0);
});

test('shared progress restores after download timestamps and folder names change',async()=>{
 const sender=session(new IDBFactory());sender.controls.get('#folderPicker').files=folderFiles();await sender.api.choose();
 const original=await sender.api.api('state'),before={layout:'fixed-square-v2',rotation:0,brightness:0,crop:[.3,.3,.3,.2],edited:false};
 original.progress.items['one.jpg']={...before,rotation:27.5,brightness:-20,edited:true,history:{undo:[before],redo:[]}};original.progress.last='one.jpg';await sender.api.backup(original.progress);
 const backup=JSON.parse(await sender.downloads[0].text()),receiverDB=new IDBFactory(),receiver=session(receiverDB);
 receiver.controls.get('#folderPicker').files=folderFiles().map(f=>{const copied=new File([f],f.name,{lastModified:987654321});Object.defineProperty(copied,'webkitRelativePath',{value:'Downloaded images/'+f.name});return copied}).reverse();
 await receiver.api.choose();const selected=await receiver.api.api('state');assert.notEqual(selected.folder,backup.workspace,'Local workspace ID should differ because timestamps changed');
 backup.manifest.reverse();receiver.controls.get('#progressPicker').files=[new File([JSON.stringify(backup)],'shared-progress.json')];await receiver.api.importProgress();
 const restored=await receiver.api.api('state');assert.equal(restored.folder,selected.folder);assert.equal(restored.progress.items['one.jpg'].rotation,27.5);assert.equal(restored.progress.items['one.jpg'].brightness,-20);assert.equal(restored.progress.items['one.jpg'].history.undo.length,1);assert.equal(restored.progress.last,'one.jpg');
 const reloaded=session(receiverDB);assert.equal((await reloaded.api.api('state')).progress.items['one.jpg'].brightness,-20);
 // A real size mismatch, missing file or duplicate manifest must fail without replacing progress.
 for(const manifest of [backup.manifest.slice(1),backup.manifest.map(([n,size,time])=>[n,size+1,time]),[backup.manifest[0],backup.manifest[0]]]){
  receiver.controls.get('#progressPicker').files=[new File([JSON.stringify({...backup,manifest})],'wrong.json')];await assert.rejects(()=>receiver.api.importProgress());assert.equal((await receiver.api.api('state')).progress.items['one.jpg'].rotation,27.5);
 }
});

test('shared progress maps Unicode-equivalent filenames and last image to local names',async()=>{
 const sender=session(new IDBFactory()),receiver=session(new IDBFactory()),from='Cafe\u0301.png',to='Caf\u00e9.png';
 sender.controls.get('#filePicker').files=[new File(['same image'],from,{lastModified:1})];await sender.api.choose('files');const original=await sender.api.api('state');original.progress.items[from]={layout:'fixed-square-v2',rotation:90,brightness:5,crop:[.3,.3,.2,.2],edited:true};original.progress.last=from;await sender.api.backup(original.progress);
 receiver.controls.get('#filePicker').files=[new File(['same image'],to,{lastModified:2})];await receiver.api.choose('files');receiver.controls.get('#progressPicker').files=[new File([await sender.downloads[0].text()],'shared.json')];await receiver.api.importProgress();const restored=(await receiver.api.api('state')).progress;
 assert.deepEqual(Object.keys(restored.items),[to]);assert.equal(restored.items[to].rotation,90);assert.equal(restored.last,to);
});
test('cancel selection, reject malformed progress, collision-safe output names',async()=>{
 const a=session(new IDBFactory());assert.equal((await a.api.choose()).changed,false);
 assert.throws(()=>a.api.validateProgress({items:{x:{rotation:Infinity}}}),/rotation/);
 for(const brightness of [NaN,Infinity,-51,51,'-25'])assert.throws(()=>a.api.validateProgress({items:{x:{rotation:0,brightness}}}),/brightness/);
 assert.equal(a.api.validateProgress({items:{old:{rotation:0}}}).items.old.brightness,0,'Older progress files default to unchanged brightness');
 assert.throws(()=>a.api.validateProgress({items:{x:{rotation:0,crop:[0,0,2,1]}}}),/crop/);
 assert.throws(()=>a.api.validateProgress(JSON.parse('{"items":{"__proto__":{"rotation":0}}}')),/name/);
 assert.equal(a.api.outputName('same.jpg','png'),'same.jpg.png');assert.equal(a.api.outputName('same.webp','png'),'same.webp.png');assert.equal(a.api.outputName('scan.tiff'),'scan.tiff.png');assert.equal(a.api.outputName('photo.jpg'),'photo.jpg');
 assert.equal(a.api.supportsFolder(),false);assert.throws(()=>a.api.chooseOutputDirectory(),/unavailable/);await assert.rejects(()=>a.api.exportImages(false,()=>{},{mode:'folder'}),/No ZIP/);
});
