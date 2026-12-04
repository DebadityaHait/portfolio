import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import worker from '../worker/index.js';
const shell=readFileSync('index.html','utf8');
const env={RESUMES:{async get(){return null},async head(){return null}},ASSETS:{async fetch(request){return new URL(request.url).pathname.endsWith('.pdf')?new Response('%PDF-demo',{headers:{'Content-Type':'application/pdf'}}):new Response(shell,{headers:{'Content-Type':'text/html','ETag':'"shell"','Content-Length':String(shell.length)}})}}};
const invoke=(path,method='GET')=>worker.fetch(new Request('https://dhait.de'+path,{method}),env,{});
for(const [path,title] of [['/resumes','Debaditya Hait | Resumes'],['/resume/sde','Debaditya Hait | Software Engineering Resume'],['/resume/ai','Debaditya Hait | AI / ML Engineering Resume']]){const r=await invoke(path);const body=await r.text();assert.equal(r.status,200);assert.ok(body.includes(`<title>${title}</title>`));assert.ok(body.includes(`property="og:url" content="https://dhait.de${path}"`));assert.ok(body.includes('assets/share-resume.png'));assert.ok(!body.includes('A work in progress'));assert.equal(r.headers.get('etag'),null)}
const head=await invoke('/resume/sde','HEAD');assert.equal(head.status,200);assert.equal(await head.text(),'');
const pdf=await invoke('/resume/sde?file=1');assert.equal(pdf.headers.get('content-type'),'application/pdf');
assert.ok(shell.includes('assets/share-portfolio.png'));assert.ok(shell.includes('twitter:card'));assert.ok(!shell.includes('A work in progress'));
console.log('Share metadata: homepage, resume selector, SDE/AI pages, HEAD, and PDF routes passed.');
