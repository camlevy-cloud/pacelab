import {setPrivateData} from './private-data.ts';
import './style.css';
const root=document.getElementById('root')!;
function status(message:string){root.replaceChildren();const main=document.createElement('main');const h=document.createElement('h1');h.textContent='PaceLab';const p=document.createElement('p');p.textContent=message;main.append(h,p);const a=document.createElement('a');a.href='/account';a.textContent='Account & sign in';a.className='button';main.append(a);const b=document.createElement('button');b.className='button secondary';b.textContent='Retry';b.onclick=()=>location.reload();main.append(b);root.append(main);}
status('Loading your private training dashboard…');
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
(async()=>{try{const r=await fetch('/api/dashboard',{credentials:'same-origin',cache:'no-store',redirect:'error'});if(r.status===401){location.replace('/account');return;}if(!r.ok)throw Error('Unavailable');setPrivateData(await r.json());await import('./main.tsx');}catch{status('Validated private training data is unavailable. No public or demo data has been substituted.');}})();
