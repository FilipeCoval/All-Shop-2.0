import assert from 'node:assert/strict';
import { createBackgroundUpdates, withDeadline } from '../src/pwa/requiredBuild';
let version='A', safe=false, reachable=true, cached=false, time=1000, writes=0, prepared=0;
const updates=createBackgroundUpdates({current:'A',now:()=>time,
 version:async()=>{if(!reachable)throw Error('offline');return version;},
 prepare:async()=>{prepared++;return !cached;},safe:()=>safe,
 apply:async()=>{writes++;return true;},
});
await updates.tick();assert.equal(updates.state().pending,'');
version='B';await updates.tick();assert.equal(prepared,1);assert.equal(writes,0,'Prepare while busy, without reload');
safe=true;await updates.tick(false);assert.equal(writes,1);
await updates.tick(false);assert.equal(writes,1,'No repeated navigation while cached');
reachable=false;time+=130000;await updates.tick();assert.equal(updates.state().checking,false);assert.equal(updates.state().applying,false);
reachable=true;version='A';await updates.tick();assert.equal(updates.state().pending,'','Rollback/current clears stale pending state');
version='C';cached=true;await updates.tick();assert.equal(writes,1,'A newer metadata file alone is insufficient');
cached=false;time+=11000;await updates.tick(false);assert.equal(writes,2,'Cache recovery retries without a sticky updating flag');
await assert.rejects(withDeadline(new Promise(()=>{}),5),/timed out/);
let fail=true;const recovery=createBackgroundUpdates({current:'A',now:()=>time,version:async()=> 'B',prepare:async()=>true,safe:()=>true,apply:async()=>{if(fail)throw Error('activation failed');}});
await recovery.tick();assert.equal(recovery.state().applying,false);
fail=false;await recovery.tick();assert.equal(recovery.state().failure,'');
console.log('Background updates: preparation, safe moments, bounded failures, cache/rollback recovery, no repeated navigation or sticky flags passed');
