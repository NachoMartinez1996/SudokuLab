import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const listeners = {}, removed = [];
const scope = 'https://example.org/SudokuLab/';
let cacheName, assets, pending, activated = false;
const self = {registration:{scope},clients:{claim(){}},skipWaiting(){activated=true;},
  addEventListener(name,cb){const previous=listeners[name];listeners[name]=e=>{previous?.(e);cb(e);};}};
const old = 'sudoku-lab:'+scope+':1.1.0';
const caches = {open:async name => {
  cacheName = name;
  return {async addAll(reqs){assets=reqs;}};
},keys:async()=>[old,cacheName,'otra-app'],delete:async name=>removed.push(name)};
vm.runInNewContext(source,{self,caches,Request,URL});
const event = {waitUntil(p){pending=p;}};
listeners.install(event);
await pending;
assert.ok(assets.some(r=>r.url.includes('pwa-contact.js')));
for (const asset of assets) {
  assert.ok(asset.url.startsWith(scope));
  assert.ok(existsSync(new URL('../'+asset.url.slice(scope.length).split('?')[0],import.meta.url)));
}
assert.ok(!activated);
listeners.activate(event);
await pending;
assert.deepEqual(removed,[old]);
listeners.message({...event,data:{type:'SKIP_WAITING'}});
assert.ok(activated);
console.log('OK caché aislada, recursos locales y activación voluntaria');
