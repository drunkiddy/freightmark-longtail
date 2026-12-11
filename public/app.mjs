import {toUnits,fmtUnits,fmtUSD,reconcile} from './ledger.mjs';
const $=(id)=>document.getElementById(id);
const mk=(tag,value,cls)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;if(cls)e.className=cls;return e;};
const sim=(signature,units,priceMicros)=>({ok:true,signature,units,mark:{priceMicros,available:true}});
const cases=[
  {id:'FM-1042',lane:'Omaha to Greensboro',name:'Matched, below $1',detail:'Same token count, different dollar value',amount:'1000',tx:[sim('Sample receipt A','1000000000','990000')]},
  {id:'FM-1061',lane:'Concord to Ottawa',name:'True token shortfall',detail:'Two partial receipts, still 50 USDC short',amount:'1000',tx:[sim('Sample receipt B','700000000','1000200'),sim('Sample receipt C','250000000','999000')]},
  {id:'FM-1078',lane:'Concord to Bentonville',name:'Duplicate in the export',detail:'Same signature must not count twice',amount:'1250',tx:[sim('Sample receipt D','1250000000','1000000'),sim('Sample receipt D','1250000000','1000000')]},
  {id:'FM-1090',lane:'Madison to Chicago',name:'Paid without a market mark',detail:'A missing price doesn’t mean a missing payment',amount:'950',tx:[{ok:true,signature:'Sample receipt E',units:'950000000',mark:{available:false,reason:'No recent synthetic observation.'}}]},
  {id:'FM-1104',lane:'Reno to Sacramento',name:'Verification incomplete',detail:'700 USDC verified and one receipt still unresolved',amount:'1000',tx:[sim('Sample receipt F','700000000','1000000'),{ok:false,signature:'Sample receipt G',unresolved:true,reason:'Simulated provider timeout.'}]}
];
let mode='demo',selected=0,run=0;
const buttons=[];
const age=(n)=>n<60?n+' sec before settlement':Math.floor(n/60)+' min before settlement';
const dt=(n)=>new Date(n).toISOString().replace('T',' ').slice(0,16)+' UTC';
function showRow(tx,target,live=false){
  const el=mk('li');const info=mk('div');
  if(live&&tx.signature&&/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(tx.signature)){
    const a=mk('a',tx.signature.slice(0,10)+'…'+tx.signature.slice(-6));a.href='https://explorer.solana.com/tx/'+encodeURIComponent(tx.signature);a.target='_blank';a.rel='noopener noreferrer';info.append(a);
  }else info.append(mk('span',tx.signature||'Receipt'));
  let label,detail;
  if(!tx.ok){label=tx.unresolved?'Unresolved':'Not counted';detail=tx.reason;}
  else {
    label=fmtUnits(tx.units)+' USDC';
    detail=tx.mark?.available
      ? (live?'CoinGecko $'+(Number(tx.mark.priceMicros)/1e6).toFixed(6)+' · '+dt(tx.mark.observedAtMs)+' · '+age(tx.mark.ageSeconds):'Synthetic price $'+(Number(tx.mark.priceMicros)/1e6).toFixed(6))
      : tx.mark?.reason||'No market mark available.';
    if(live)detail='Slot '+tx.slot+' · '+detail;
  }
  info.append(mk('span',detail,'detail'));el.append(info,mk('strong',label,!tx.ok?'rejected':''));target.append(el);
}
function blank(){
  $('invoice-id').textContent='LIVE RECONCILIATION';$('lane').textContent='Verify an invoice';
  for(const id of ['expected','received','shortfall','mark'])$(id).textContent='—';
  $('status').textContent='Ready';$('status').dataset.status='Ready';
  $('received-caption').textContent='Received';
  $('excess').textContent='Based on verified receipts';$('mark-note').textContent='USD mark estimate';
  $('interpretation').textContent='Enter the expected USDC amount, exact receiving token account and one or more finalized transaction signatures.';
  $('receipt-list').replaceChildren();$('dup').textContent='';$('live-alert').hidden=true;
}
function render(entry){
  const live=!entry.demo;
  const r=reconcile(toUnits(entry.amount),entry.tx);
  $('invoice-id').textContent=entry.id;
  $('lane').textContent=entry.lane;
  $('status').textContent=r.status;$('status').dataset.status=r.status;
  $('expected').textContent=fmtUnits(r.expected);
  $('received-caption').textContent=r.unresolved?'Verified so far':'Received';
  $('received').textContent=fmtUnits(r.received);
  $('shortfall').textContent=r.short===null?'—':fmtUnits(r.short);
  $('excess').textContent=r.short===null?'Not determined':r.excess>0n?fmtUnits(r.excess)+' USDC over expected':'Based on verified receipts';
  $('mark').textContent=r.priced?(r.markedMicros>0n&&r.markedMicros<5000n?'< $0.01':fmtUSD(r.markedMicros)):'—';
  $('mark-note').textContent=r.unresolved&&r.priced?'Partial mark for verified receipts only':r.fullyPriced?'USD mark, not cash proceeds':r.priced?'Partial mark. Some receipts unpriced.':'No usable market observation';
  if(r.unresolved){
    $('interpretation').textContent='Some submitted receipts remain unresolved. Check the receipt audit or retry before drawing a conclusion about the balance.';
  }else if(r.status==='Short'){
    $('interpretation').textContent='The verified receipts are '+fmtUnits(r.short)+' USDC below the invoice amount. Confirm that all relevant receipts are included.';
  }else if(r.status==='Overpaid'){
    $('interpretation').textContent='Received '+fmtUnits(r.excess)+' USDC above the expected amount. Review its allocation.';
  }else{
    $('interpretation').textContent=r.status==='Matched'?'Token amount matched. A different USD mark does not create a USDC shortfall.':'No matching receipts were verified. This does not establish whether the invoice was paid.';
  }
  $('dup').textContent=r.duplicate?r.duplicate+' repeated signature'+(r.duplicate===1?'':'s')+' ignored.':''; 
  const list=$('receipt-list');list.replaceChildren();
  [...r.receipts,...entry.tx.filter(x=>!x.ok)].forEach(tx=>showRow(tx,list,live));
}
function select(i){
  selected=i;buttons.forEach((btn,j)=>btn.setAttribute('aria-pressed',String(i===j)));
  render({...cases[i],demo:true,id:'INVOICE '+cases[i].id});
}
function setMode(next){
  if(mode===next)return;
  mode=next;run++;
  const live=next==='live';
  $('demo-mode').setAttribute('aria-pressed',String(!live));$('live-mode').setAttribute('aria-pressed',String(live));
  $('sample-controls').hidden=live;$('live-form').hidden=!live;$('verify').disabled=false;
  $('mode-note').textContent=live?'Read-only verified receipts. Confirm separately that the transfers belong to your invoice.':'Illustrative invoices, receipts and prices. No real customer data.';
  $('attribution').firstChild.textContent=live?'Historical aggregate price data by ':'Sample prices are synthetic. Live price data by ';
  if(live)blank();else select(selected);
}
cases.forEach((item,i)=>{
  const btn=mk('button');btn.type='button';btn.append(mk('strong',item.name),mk('small',item.detail));btn.addEventListener('click',()=>select(i));$('cases').append(btn);buttons.push(btn);
});
$('demo-mode').addEventListener('click',()=>setMode('demo'));
$('live-mode').addEventListener('click',()=>setMode('live'));
$('public-example').addEventListener('click',()=>{
  $('amount').value='0.000100';
  $('recipient').value='A6v9z13N4yJteEaT6ibMis4NPCjtUDBzRJ5dhvfZW36F';
  $('signatures').value='3hKPPa6VTRVcWM6MGP5d75F2QF3kkw2E4bi2PBc36f1CB9MWY44e79ou2w2WQADUZqxSTcLVCR68JtWur2rfJWC8';
  $('mode-note').textContent='Real public Solana receipt. The sample invoice amount is illustrative; this is not identified as a freight payment.';
});
$('live-form').addEventListener('submit',async(e)=>{
  e.preventDefault();const ticket=++run;const alert=$('live-alert');alert.hidden=false;
  const amount=$('amount').value.trim(),recipient=$('recipient').value.trim();
  const list=$('signatures').value.trim().split(/\s+/).filter(Boolean);
  try{
    if(toUnits(amount)<=0n)throw Error('Invoice amount must be above zero.');
    if(list.length<1||list.length>5)throw Error('Enter 1 to 5 signatures.');
    const chars=/^[1-9A-HJ-NP-Za-km-z]+$/;
    if(!chars.test(recipient)||recipient.length<32||list.some(s=>!chars.test(s)||s.length<64||s.length>90))throw Error('Check the token-account address and signatures.');
  }catch(err){blank();alert.hidden=false;alert.textContent=err.message;return;}
  blank();alert.hidden=false;alert.textContent='Checking finalized receipts and historical prices…';$('verify').disabled=true;
  const unique=[...new Set(list)];
  const txs=await Promise.all(unique.map(async(signature)=>{
    try{
      const res=await fetch('/api/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({signature,recipient}),signal:AbortSignal.timeout(19000)});
      const out=await res.json();
      if(!res.ok)throw Error(out?.error||'Verification failed.');
      if(out?.signature!==signature||typeof out.ok!=='boolean'||(out.ok&&!/^[1-9]\d{0,19}$/.test(out.units)))throw Error('Unexpected verification response. Try again.');
      return out;
    }catch(err){return {ok:false,signature,unresolved:true,reason:err.name==='TimeoutError'?'Lookup timed out. Try again.':err.message};}
  }));
  if(run!==ticket||mode!=='live')return;
  $('verify').disabled=false;
  alert.hidden=!txs.some(x=>!x.ok);
  alert.textContent=alert.hidden?'':txs.some(x=>x.unresolved)?'At least one lookup remains unresolved. See the receipt audit for details.':'Some receipts did not match. See the receipt audit for details.';
  const repeats=list.length-unique.length;
  const bySig=new Map(txs.map(t=>[t.signature,t]));
  render({id:'LIVE RECONCILIATION',lane:'Your USDC invoice',amount,tx:[...txs,...list.filter((s,i)=>list.indexOf(s)!==i&&bySig.get(s)?.ok).map(s=>bySig.get(s))]});
  if(repeats)$('dup').textContent=repeats+' repeated signature'+(repeats===1?'':'s')+' ignored.';
});
select(0);
