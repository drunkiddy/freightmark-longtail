import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {reconcile,toUnits,fmtUnits,fmtUSD} from '../public/ledger.mjs';
const dir=process.argv[2]||'evidence';
mkdirSync(dir,{recursive:true});
const source=process.argv[3];
const live=source?JSON.parse(readFileSync(source,'utf8')):null;
if(!live?.ok||!live?.mark?.available)throw Error('Pass a verified live receipt JSON from the hosted verifier.');
const receipt=(signature,units,priceMicros)=>({ok:true,signature,units,mark:{priceMicros}});
const a=receipt('Sample receipt A','1000000000','990000'), b=receipt('Sample receipt B','700000000','1000200'), c=receipt('Sample receipt C','250000000','999000'), d=receipt('Sample receipt D','1250000000','1000000');
const liveR=reconcile(live.units,[live]);
const scenarios=[
 {tag:'01 / SAMPLE DESK', title:'How many tokens arrived?', route:'Omaha to Greensboro', r:reconcile(toUnits('1000'),[a]), desc:['1,000 USDC arrived for a 1,000 USDC invoice.','At an illustrative $0.99 price, its USD mark is $990, not a shortage.'], hint:'SYNTHETIC INVOICE, RECEIPT AND PRICE'},
 {tag:'02 / SAMPLE DESK', title:'Spot a real shortfall.', route:'Concord to Ottawa', r:reconcile(toUnits('1000'),[b,c]), desc:['Two receipts of 700 and 250 USDC total 950.','The remaining 50 USDC is the shortfall, regardless of the USD mark.'],hint:'SYNTHETIC INVOICE, RECEIPTS AND PRICES'},
 {tag:'03 / SAMPLE DESK', title:'One signature. One receipt.', route:'Concord to Bentonville', r:reconcile(toUnits('1250'),[d,d]), desc:['A transaction listed twice is still one transfer.','The audit records one ignored duplicate; received USDC stays at 1,250.'],hint:'SYNTHETIC INVOICE, RECEIPT AND PRICE'},
 {tag:'04 / LIVE VERIFIER', title:'Check the source.', route:'Solana finalized receipt · slot '+live.slot, r:liveR, desc:['CoinGecko observed $'+(Number(live.mark.priceMicros)/1e6).toFixed(6)+' per USDC at '+new Date(live.mark.observedAtMs).toISOString().slice(11,16)+' UTC.','This public receipt is real. The matching invoice amount is illustrative.'],hint:'PUBLIC RECEIPT '+live.signature.slice(0,16)+'…  /  PRICE DATA BY COINGECKO'}
];
const escape=v=>String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const txt=(x,y,v,size=22,c='#eef5ee',w=500)=>'<text x="'+x+'" y="'+y+'" font-family="DejaVu Sans,sans-serif" font-size="'+size+'" font-weight="'+w+'" fill="'+c+'">'+escape(v)+'</text>';
const rect=(x,y,w,h,r,c,s)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"'+(s?' stroke="'+s+'"':'')+'/>';
const wrap=(inside)=>'<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">'+rect(0,0,1280,720,0,'#111712')+rect(70,51,50,50,10,'#cbf987')+'<path d="M83 88V65h25v6H89v5h13v6H89v6z" fill="#182211"/>'+txt(136,83,'FREIGHTMARK',23,'#eef5ee',700)+txt(899,82,'LONG TAIL  /  ANALYTICS',17,'#b4c5b6',700)+inside+'</svg>';
const mark=r=>r.markedMicros>0n&&r.markedMicros<5000n?'< $0.01':fmtUSD(r.markedMicros);
scenarios.forEach((s,i)=>{
 const values=[fmtUnits(s.r.expected),fmtUnits(s.r.received),fmtUnits(s.r.short),mark(s.r)];
 const labels=['INVOICE / USDC','RECEIVED / USDC','SHORTFALL / USDC','USD MARK'];
 let block=txt(70,150,s.tag,20,'#cbf987',700)+txt(70,229,s.title,54,'#eef5ee',700)+rect(70,276,1140,248,17,'#18211a','#33433a')+txt(96,326,s.route,24,'#eef5ee',700);
 for(let j=0;j<4;j++){
  const x=96+277*j;
  block+=rect(x,350,255,111,8,'#121b15','#33433a')+txt(x+14,381,labels[j],16,'#b4c5b6',700)+txt(x+14,426,values[j],31,j===2?'#cbf987':'#eef5ee',700);
 }
 block+=txt(97,499,s.hint,15,'#b4c5b6',600)+txt(70,579,s.desc[0],22,'#eef5ee',650)+txt(70,616,s.desc[1],20,'#b4c5b6')+txt(70,681,'FREIGHTMARK-LONGTAIL.VERCEL.APP  •  VERIFIED OUTPUT WALKTHROUGH',15,'#b4c5b6',600);
 writeFileSync(dir+'/frame-'+(i+1)+'.svg',wrap(block));
});
writeFileSync(dir+'/frame-5.svg',wrap(txt(70,181,'KNOW WHAT SETTLED.',62,'#cbf987',700)+txt(70,251,'A settlement desk for USDC freight invoices.',37,'#eef5ee',700)+txt(70,351,'1. Verify finalized receipts on Solana.',28,'#eef5ee')+txt(70,405,'2. Mark their value with earlier CoinGecko prices.',28,'#eef5ee')+txt(70,459,'3. Keep token shortfalls separate from USD marks.',28,'#eef5ee')+txt(70,610,'freightmark-longtail.vercel.app',25,'#cbf987',700)+txt(70,667,'READ ONLY  •  NO WALLET  •  NO CUSTOMER DATA',16,'#b4c5b6',650)));
