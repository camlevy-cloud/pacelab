// A local presentation preference only. Never used for authorization or delivery.
type HistoryRow={issue:number;state:string};
export const isReviewed=(row:HistoryRow)=>['responded','rejected','approved_manual'].includes(row.state);
export function validHistoryCutoff(value:unknown):number{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:0;
}
export function nextHistoryCutoff(rows:HistoryRow[],prior:number):number{
 return rows.reduce((n,r)=>isReviewed(r)&&Number.isSafeInteger(r.issue)&&r.issue>0?Math.max(n,r.issue):n,validHistoryCutoff(prior));
}
export function hideFromHistory(row:HistoryRow,cutoff:number):boolean{
 return isReviewed(row)&&Number.isSafeInteger(row.issue)&&row.issue>0&&row.issue<=validHistoryCutoff(cutoff);
}
