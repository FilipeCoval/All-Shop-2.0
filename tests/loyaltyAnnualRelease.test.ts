import assert from 'node:assert/strict';
import { loyaltyWritesEnabled, loyaltyMedalsWritesEnabled } from '../src/server/loyaltyActivation';
import { closeAnnualForCustomer } from '../src/server/loyaltyAnnual';
const before=Date.parse('2026-12-31T23:59:59Z'),after=Date.parse('2027-01-01T00:00:00Z');
const oldEnv=process.env.VERCEL_ENV,oldFlag=process.env.ALLSHOP_LOYALTY_WRITE_ENABLED;
const restoreEnv=(key:string,value:string|undefined)=>value===undefined?delete process.env[key]:process.env[key]=value;
let reads=0, txCount=0;
const alreadyClosed={medals:[{year:2026,level:'Ouro'}]};
const db:any={collection:()=>({doc:()=>({get:async()=>{reads++;return {data:()=>alreadyClosed};}})}),runTransaction:async()=>{txCount++;throw Error('A confirmed medal must not be rewritten.');}};
try{
  process.env.VERCEL_ENV='preview';process.env.ALLSHOP_LOYALTY_WRITE_ENABLED='true';
  assert.equal(loyaltyWritesEnabled(),false);assert.equal(loyaltyMedalsWritesEnabled(),false);
  await closeAnnualForCustomer(db,'fixture',after);assert.equal(reads,0);
  process.env.VERCEL_ENV='production';delete process.env.ALLSHOP_LOYALTY_WRITE_ENABLED;
  assert.equal(loyaltyWritesEnabled(),false);assert.equal(loyaltyMedalsWritesEnabled(),true);
  await closeAnnualForCustomer(db,'fixture',before);assert.equal(reads,0);
  await closeAnnualForCustomer(db,'fixture',after);assert.equal(reads,1);assert.equal(txCount,0);
  process.env.ALLSHOP_LOYALTY_WRITE_ENABLED='true';assert.equal(loyaltyWritesEnabled(),true);
}finally{restoreEnv('VERCEL_ENV',oldEnv);restoreEnv('ALLSHOP_LOYALTY_WRITE_ENABLED',oldFlag);}
console.log('Production annual medals independent of wallet activation, preview protected, no premature closing and idempotent existing medal: OK');
