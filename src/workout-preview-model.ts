export type Step={role:string;length:number;unit:'mi'|'m'|'min';target:string;targetType:'HR'|'Pace';selfPaced:boolean};
const line=/^(Warmup|Easy|Steady|Tempo|Interval|Recovery|Float|Cooldown) \| ([0-9]+(?:\.[0-9]{1,2})?) (mi|m|min) \| (HR ([0-9]{3})-([0-9]{3}) bpm|Pace ([0-9]{1,2}:[0-5][0-9])-([0-9]{1,2}:[0-5][0-9]) \/mi)$/;
export function parsePreview(text:unknown):Step[]|null{
 if(typeof text!=='string'||text.length>3000)return null;
 const lines=text.split('\n');if(lines.length<1||lines.length>30)return null;
 const steps:Step[]=[];let mi=0,min=0;
 for(const l of lines){const m=line.exec(l);if(!m)return null;const n=Number(m[2]),unit=m[3] as Step['unit'];
  if(!Number.isFinite(n)||n<=0||unit==='mi'&&(n<.05||n>12)||unit==='m'&&(!Number.isInteger(n)||n<50||n>19312)||unit==='min'&&(!Number.isInteger(n)||n>90))return null;
  if(unit==='min')min+=n;else mi+=unit==='mi'?n:n/1609.344;
  const hr=!!m[5],seconds=(s:string)=>Number(s.split(':')[0])*60+Number(s.split(':')[1]),selfPaced=hr&&m[5]==='100'&&m[6]==='200';
  if(hr?(!selfPaced&&(Number(m[5])<100||Number(m[6])>190||Number(m[5])>=Number(m[6]))):(seconds(m[7])<300||seconds(m[8])>900||seconds(m[7])>=seconds(m[8])))return null;
  steps.push({role:m[1],length:n,unit,target:m[4],targetType:hr?'HR':'Pace',selfPaced});
 }
 return mi<=12&&min<=90&&mi+min/5<=18?steps:null;
}
export function previewWidths(steps:Step[]){const timed=steps.every(s=>s.unit==='min'),distance=steps.every(s=>s.unit!=='min');return {mode:timed?'Duration':distance?'Distance':'Schematic',widths:steps.map(s=>timed?s.length:distance?(s.unit==='mi'?s.length*1609.344:s.length):1)};}
