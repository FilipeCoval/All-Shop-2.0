import assert from 'node:assert/strict';
import { birthdayRunDays } from '../src/server/birthdayAwards';
import handler, { birthdayCronAuthorized } from '../src/server/birthdayCron';
import { loyaltyProgramStatus } from '../src/server/loyaltyActivation';

assert(!birthdayCronAuthorized(undefined, undefined));
assert(!birthdayCronAuthorized('Bearer incorrect', 'fixture-secret'));
assert(birthdayCronAuthorized('Bearer fixture-secret', 'fixture-secret'));
assert.deepEqual(birthdayRunDays(Date.parse('2027-01-01T10:00:00Z')), ['2027-01-01']);
assert.deepEqual(birthdayRunDays(Date.parse('2027-06-08T23:30:00Z')), ['2027-06-08','2027-06-09']);
assert.deepEqual(birthdayRunDays(Date.parse('2028-03-01T10:00:00Z')), ['2028-02-29','2028-03-01']);
const original={...process.env};
try {
  process.env.CRON_SECRET='fixture-secret';process.env.ALLSHOP_LOYALTY_WRITE_ENABLED='true';process.env.VERCEL_ENV='production';
  assert.equal(loyaltyProgramStatus(Date.parse('2026-12-31T23:59:59Z')).active,false);
  assert.equal(loyaltyProgramStatus(Date.parse('2027-01-01T00:00:00Z')).active,true);
  for(const [method,authorization,env,expected] of [['GET','','production',401],['POST','Bearer fixture-secret','production',405],['GET','Bearer fixture-secret','preview',409]] as const){
    process.env.VERCEL_ENV=env;
    const response:any={code:0,setHeader(){},status(code:number){this.code=code;return this;},json(){return this;}};
    const database=new Proxy({}, {get(){throw Error('Rejected calls must not access the database');}}) as any;
    await handler({method,headers:{authorization},query:{}} as any,response,{database});
    assert.equal(response.code,expected);
  }
  assert.equal(loyaltyProgramStatus(Date.parse('2027-01-01T10:00:00Z')).active,false,'Preview never activates financial rewards');
} finally { for(const key of ['CRON_SECRET','ALLSHOP_LOYALTY_WRITE_ENABLED','VERCEL_ENV']) if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key]; }
console.log('Birthday scheduler auth, Lisbon dates, leap-day recovery and production-only activation: OK');
