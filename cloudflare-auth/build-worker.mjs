import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const assets={};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};
function walk(dir,rel=''){
 for(const e of readdirSync(dir,{withFileTypes:true})){
  const p=join(dir,e.name),r=rel+'/'+e.name;
  if(e.isDirectory()){walk(p,r);continue;}
  if(r==='/sw.js')continue;
  const ext=r.slice(r.lastIndexOf('.'));
  if(!types[ext])throw Error('Unexpected asset type '+ext);
  if(!/^\/(?:index\.html|manifest\.webmanifest|icon-(192|512)\.png|assets\/[A-Za-z0-9_.-]+\.(?:js|css))$/.test(r))throw Error('Unexpected asset path');
  const binary=ext==='.png';
  assets[r==='/index.html'?'/':r]={type:types[ext],binary,data:readFileSync(p).toString(binary?'base64url':'utf8')};
 }
}
walk('dist');
if(!assets['/']||!Object.keys(assets).some(k=>k.endsWith('.js')))throw Error('Missing app build');
for(const e of Object.values(assets))if(!e.binary&&/private training data is unavailable/i.test(e.data)===false&&/"sourceSyncAtUtc":"20\d\d-/.test(e.data))throw Error('Embedded snapshot detected');
const source=readFileSync('cloudflare-auth/worker.mjs','utf8'),anchor='const ASSETS = {};';
if(source.split(anchor).length!==2)throw Error('Asset anchor missing');
mkdirSync('cloudflare-auth/deploy',{recursive:true});
const output=source.replace(anchor,()=> 'const ASSETS = '+JSON.stringify(assets)+';');
if(Buffer.byteLength(output)>2500000)throw Error('Worker exceeds conservative code size bound');
writeFileSync('cloudflare-auth/deploy/worker.mjs',output);
console.log('Prepared code-only Worker: '+Buffer.byteLength(output)+' bytes, '+Object.keys(assets).length+' assets');
