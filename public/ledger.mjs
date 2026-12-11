export const UNITS = 1000000n;
export function toUnits(v) {
  if (typeof v !== 'string' || !/^\d{1,12}(?:\.\d{1,6})?$/.test(v)) throw new Error('Enter up to 12 digits and 6 decimal places.');
  const [whole,fraction=''] = v.split('.');
  return BigInt(whole)*UNITS+BigInt(fraction.padEnd(6,'0'));
}
export function fmtUnits(v,min=2) {
  v=BigInt(v); const neg=v<0n; if(neg)v=-v;
  const dec=(v%UNITS).toString().padStart(6,'0').replace(/0+$/,'').padEnd(min,'0');
  return (neg?'−':'')+(v/UNITS).toLocaleString('en-US')+(dec?'.'+dec:'');
}
export function marked(units, priceMicros) {
  return (BigInt(units)*BigInt(priceMicros)+500000n)/UNITS;
}
export function fmtUSD(um) {
  const v=BigInt(um); const cents=((v<0n?-v:v)+5000n)/10000n;
  return (v<0n&&cents!==0n?'−':'')+'$'+(cents/100n).toLocaleString('en-US')+'.'+(cents%100n).toString().padStart(2,'0');
}
export function reconcile(expected, transfers) {
  expected=BigInt(expected); if(expected<=0n)throw new Error('Invoice amount must be above zero.');
  const seen=new Set(), unchecked=new Set(), receipts=[]; let received=0n, duplicate=0, priced=0;
  let markedMicros=0n;
  for(const tx of transfers){
    if(!tx?.ok){
      if(tx?.unresolved&&tx.signature)unchecked.add(tx.signature);
      continue;
    }
    const id=tx.signature;
    if(typeof id!=='string'||id==='')throw new Error('Receipt requires a transaction ID.');
    if(seen.has(id)){duplicate++;continue;}
    const units=BigInt(tx.units);
    if(units<=0n)continue;
    seen.add(id); receipts.push(tx); received+=units;
    if(tx.mark?.priceMicros && BigInt(tx.mark.priceMicros)>0n){
      priced++; markedMicros+=marked(units,tx.mark.priceMicros);
    }
  }
  const unresolved=[...unchecked].filter(id=>!seen.has(id)).length;
  const short=unresolved||received===0n?null:expected>received?expected-received:0n;
  const excess=unresolved?null:received>expected?received-expected:0n;
  return {expected,receipts,received,duplicate,unresolved,short,excess,markedMicros,priced,
    fullyPriced:priced===receipts.length&&priced>0,
    status:unresolved?'Verification incomplete':received===0n?'No match':short>0n?'Short':excess>0n?'Overpaid':'Matched'};
}
