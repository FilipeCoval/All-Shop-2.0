import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateChain, parseStatus, worktreeState } from '../scripts/check-sync.mjs';

const A='a'.repeat(40), B='b'.repeat(40);
const fixture=()=>({main:A,production:{id:'dpl_A',commit:A,state:'READY',automaticGitSource:true},domains:[{origin:'https://example.test',deploymentId:'dpl_A',bundleDeploymentIds:['dpl_A'],commit:A}],expected:A});
test('approved chain aligns; detect deployment, bundle, expected SHA and incomplete verification',()=>{
 assert.deepEqual(evaluateChain(fixture()),[]);
 const mismatched=fixture();mismatched.production.commit=B;
 assert.ok(evaluateChain(mismatched).some(issue=>issue.code==='GITHUB_VERCEL_DIFFER'));
 const stale=fixture();stale.domains[0].bundleDeploymentIds=['dpl_OLD'];
 assert.ok(evaluateChain(stale).some(issue=>issue.code==='HTML_BUNDLE_DIFFER'));
 const alias=fixture();alias.domains[0].deploymentId='dpl_OTHER';
 assert.ok(evaluateChain(alias).some(issue=>issue.code==='DOMAIN_DEPLOYMENT_DIFFER'));
 const missing=fixture();missing.domains=[{origin:'https://example.test',error:'offline'}];
 assert.ok(evaluateChain(missing).some(issue=>issue.level==='incomplete'));
 const manual=fixture();manual.production.automaticGitSource=false;
 assert.ok(evaluateChain(manual).some(issue=>issue.code==='MANUAL_SOURCE'));
 const expected=fixture();expected.expected=B;
 assert.ok(evaluateChain(expected).some(issue=>issue.code==='EXPECTED_COMMIT_DIFFER'));
});
test('status supports spaces, renamed files and untracked paths',()=>{
 assert.deepEqual(parseStatus(' M a file.md\0R  new name.js\0old name.js\0?? new test.mjs\0'),[
  {status:' M',path:'a file.md'},{status:'R ',path:'new name.js',originalPath:'old name.js'},{status:'??',path:'new test.mjs'}]);
});
test('audit preserves tracked edits, untracked data, staging and HEAD',()=>{
 const repo=mkdtempSync(join(tmpdir(),'allshop-sync-fixture-'));
 const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},windowsHide:true,stdio:['ignore','pipe','pipe']});
 git('init','--initial-branch=main');
 writeFileSync(join(repo,'tracked.txt'),'original\n');writeFileSync(join(repo,'staged.txt'),'original\n');
 git('add','.');git('-c','user.name=Sync test','-c','user.email=sync@example.test','-c','commit.gpgsign=false','commit','-m','Fixture');
 writeFileSync(join(repo,'tracked.txt'),'local work must remain\n');writeFileSync(join(repo,'staged.txt'),'staged work must remain\n');git('add','staged.txt');writeFileSync(join(repo,'new test.mjs'),'untracked work must remain\n');
 const before={head:git('rev-parse','HEAD'),status:git('status','--porcelain=v1','-z'),index:readFileSync(join(repo,'.git/index')),tracked:readFileSync(join(repo,'tracked.txt')),untracked:readFileSync(join(repo,'new test.mjs'))};
 const report=worktreeState(repo);assert.equal(report.changes.length,3);assert.ok(report.changes.every(change=>change.sha256));
 assert.equal(git('rev-parse','HEAD'),before.head);assert.equal(git('status','--porcelain=v1','-z'),before.status);
 assert.deepEqual(readFileSync(join(repo,'.git/index')),before.index);assert.deepEqual(readFileSync(join(repo,'tracked.txt')),before.tracked);assert.deepEqual(readFileSync(join(repo,'new test.mjs')),before.untracked);
});
