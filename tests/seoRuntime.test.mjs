import assert from 'node:assert/strict';
import ts from 'typescript';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Unlike tsx/Vite, native Node rejects JSON imports without an import attribute.
// Exercise the actual runtime import graph before publishing server functions.
const output = mkdtempSync(join(tmpdir(), 'allshop-seo-runtime-'));
try {
  writeFileSync(join(output,'package.json'), '{"type":"module"}');
  for (const dir of ['src/domain','src/server']) {
    mkdirSync(join(output,dir), {recursive:true});
    for (const name of readdirSync(dir).filter(n=>n.endsWith('.ts'))) {
      const code=ts.transpileModule(readFileSync(join(dir,name),'utf8'), {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
      writeFileSync(join(output,dir,name.replace(/\.ts$/,'.js')),code);
    }
  }
  const {renderProductHtml,sitemapXml}=await import(pathToFileURL(resolve(output,'src/server/publicSeo.js')).href);
  const product={id:123,name:'PLA teste',price:12.5,stock:1,image:'/brand/all-shop-logo.png',description:'Teste',features:[],category:'Impressão 3D'};
  const template=readFileSync('index.html','utf8');
  const html=renderProductHtml(template,product);
  assert.match(html,/\/optimized\//);
  assert.match(html,/<h1[^>]*>PLA teste<\/h1>/);
  assert.match(sitemapXml([{product}]),/\/p\/123/);
  console.log('Native Node SEO imports, product HTML and sitemap: OK');
} finally {rmSync(output,{recursive:true,force:true});}
