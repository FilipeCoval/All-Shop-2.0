import assert from 'node:assert/strict';
import { watchStoreUpdates } from '../src/pwa/storeUpdates';
function fixture(standalone: boolean, waiting = true) {
  const registration = new EventTarget() as EventTarget & {waiting: unknown; installing: EventTarget & {state:string}};
  const workers = new EventTarget();
  let posts=0, reloads=0, prompts=0, ready=0;
  let apply: (()=>Promise<void>)|undefined;
  registration.waiting=waiting?{postMessage(message: unknown){assert.deepEqual(message,{type:'SKIP_WAITING'});posts++;}}:null;
  registration.installing=Object.assign(new EventTarget(),{state:'installing'});
  watchStoreUpdates(registration as unknown as ServiceWorkerRegistration, {
    standalone:()=>standalone, workers:workers as unknown as ServiceWorkerContainer,
    updateAvailable:fn=>{prompts++;apply=fn;},reload:()=>{reloads++;},offlineReady:()=>{ready++;},
  });
  return {registration,workers,install(){registration.dispatchEvent(new Event('updatefound'));registration.installing.state='installed';registration.installing.dispatchEvent(new Event('statechange'));},get counts(){return {posts,reloads,prompts,ready};},get apply(){return apply;}};
}
const browser=fixture(false);
assert.deepEqual(browser.counts,{posts:0,reloads:0,prompts:0,ready:0});
browser.install();browser.workers.dispatchEvent(new Event('controllerchange'));
assert.equal(browser.counts.prompts,0);assert.equal(browser.counts.reloads,0);assert.equal(browser.counts.posts,0);
const pwa=fixture(true);
assert.equal(pwa.counts.prompts,1);assert.equal(pwa.counts.reloads,0);
await pwa.apply!();assert.equal(pwa.counts.posts,1);assert.equal(pwa.counts.reloads,0);
pwa.workers.dispatchEvent(new Event('controllerchange'));pwa.workers.dispatchEvent(new Event('controllerchange'));
assert.equal(pwa.counts.reloads,1);
const first=fixture(false,false);first.install();assert.equal(first.counts.ready,1);assert.equal(first.counts.prompts,0);
console.log('Store updates: browser never prompts/reloads; installed PWA waits for explicit apply and reloads once; first install offline readiness OK');
