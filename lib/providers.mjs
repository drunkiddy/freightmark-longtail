export const MINT='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const HOUR=3600;
const safeAmount=(x)=>typeof x==='string'&&/^\d{1,20}$/.test(x);
export function isBase58(s,size){
  if(typeof s!=='string'||s.length>100||!s.length)return false;
  let n=0n;
  for(const c of s){const i=B58.indexOf(c); if(i<0)return false; n=n*58n+BigInt(i);}
  const leading=(s.match(/^1*/)?.[0].length??0);
  return leading+(n>0n?Math.ceil(n.toString(2).length/8):0)===size;
}
function parsedTransfers(tx){
  return (tx.transaction?.message?.instructions??[]).concat((tx.meta?.innerInstructions??[]).flatMap(g=>g.instructions??[]));
}
export function verifyReceipt(tx,{signature,recipient}){
  const reject=(reason,unresolved=false)=>({ok:false,signature,reason,unresolved});
  if(!tx)return reject('Transaction not found at finalized commitment. Check the signature or retry.',true);
  if(tx.transaction?.signatures?.[0]!==signature)return reject('RPC did not return the requested signature.',true);
  if(tx.meta?.err===undefined)return reject('Missing execution metadata.',true);
  if(tx.meta.err!==null)return reject('Transaction failed on-chain.');
  if(!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0||!Number.isSafeInteger(tx.slot)||tx.slot<0)return reject('No reliable block time or slot.',true);
  const {preTokenBalances: pre,postTokenBalances: post}=tx.meta;
  if(!Array.isArray(pre)||!Array.isArray(post))return reject('Missing token balance evidence.',true);
  const keys=tx.transaction?.message?.accountKeys;
  if(!Array.isArray(keys))return reject('Missing transaction account list.',true);
  const idx=keys.findIndex(k=>(typeof k==='string'?k:k.pubkey)===recipient);
  if(idx<0)return reject('Recipient token account is not in this transaction.');
  const end=post.find(b=>b.accountIndex===idx), start=pre.find(b=>b.accountIndex===idx);
  const genuine=(v)=>v?.mint===MINT&&v?.programId===TOKEN&&v?.uiTokenAmount?.decimals===6&&safeAmount(v.uiTokenAmount.amount);
  if(!genuine(end)||start&&!genuine(start)||start&&start.owner!==end.owner)return reject('Recipient is not a stable, native USDC SPL token account in this transaction.');
  let total=0n, inbound=0;
  for(const ix of parsedTransfers(tx)){
    const p=ix.parsed, info=p?.info;
    if(ix.programId!==TOKEN||!['transferChecked','transfer'].includes(p?.type)||!info||info.destination!==recipient||info.source===recipient)continue;
    if(p.type==='transferChecked'&&(info.mint!==MINT||info.tokenAmount?.decimals!==6))return reject('Unexpected transfer mint or decimals.');
    const amount=p.type==='transferChecked'?info.tokenAmount?.amount:info.amount;
    if(!safeAmount(amount))return reject('Transfer amounts could not be validated.',true);
    total+=BigInt(amount); inbound++;
  }
  const delta=BigInt(end.uiTokenAmount.amount)-BigInt(start?.uiTokenAmount.amount??'0');
  if(!inbound||total<=0n||delta!==total)return reject('No unambiguous incoming USDC: parsed transfer total and balance increase must agree.',delta>0n||total>0n);
  return {ok:true,signature,units:total.toString(),blockTime:tx.blockTime,slot:tx.slot,inbound};
}
export function selectHistorical(prices,at,maxAgeSeconds=3*HOUR){
  const points=Array.isArray(prices)?prices.filter(p=>Array.isArray(p)&&Number.isSafeInteger(p[0])&&Number.isFinite(p[1])&&p[1]>0&&p[1]<100&&Math.round(p[1]*1e6)>0).sort((a,b)=>a[0]-b[0]):[];
  const last=points.filter(p=>p[0]<=at*1000).at(-1);
  if(!last)return {available:false,reason:'No earlier CoinGecko observation returned.'};
  const ageSeconds=Math.floor((at*1000-last[0])/1000);
  if(ageSeconds>maxAgeSeconds)return {available:false,reason:'Nearest earlier CoinGecko observation is stale.',ageSeconds};
  return {available:true,priceMicros:String(Math.round(last[1]*1e6)),observedAtMs:last[0],ageSeconds,source:'CoinGecko · aggregate USDC/USD'};
}
const historyCache=new Map();
async function requestJSON(fetcher,url,opts){
  const res=await fetcher(url,{...opts,signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!res.ok)throw new Error('Provider did not return data.');
  return res.json();
}
export async function getPrice(at,{env=process.env,fetcher=fetch}={}){
  const key=env.COINGECKO_PRO_API_KEY||env.COINGECKO_DEMO_API_KEY;
  const pro=!!env.COINGECKO_PRO_API_KEY;
  // Six-hour buckets enable short-lived reuse between requests without looking ahead in value selection.
  const bucket=Math.floor(at/21600)*21600;
  const host=pro?'https://pro-api.coingecko.com':'https://api.coingecko.com';
  const from=bucket-86400,to=Math.min(bucket+21600,Math.floor(Date.now()/1000));
  if(from>=to)return {available:false,reason:'No historical range available.'};
  const url=host+'/api/v3/coins/usd-coin/market_chart/range?'+new URLSearchParams({vs_currency:'usd',from:String(from),to:String(to)});
  const cached=fetcher===fetch&&historyCache.get(url);
  let prices;
  try{
    const headers={accept:'application/json',...(key?{[pro?'x-cg-pro-api-key':'x-cg-demo-api-key']:key}:{})};
    if(cached&&cached.until>Date.now()){prices=await cached.value;}
    else {
      const value=requestJSON(fetcher,url,{headers}).then(data=>data.prices);
      if(fetcher===fetch){
        if(historyCache.size>=48)historyCache.delete(historyCache.keys().next().value);
        historyCache.set(url,{until:Date.now()+120000,value});
      }
      prices=await value;
    }
  }catch{
    if(fetcher===fetch)historyCache.delete(url);
    return {available:false,reason:key?'Historical market feed unavailable.':'Historical market feed needs an available server-side CoinGecko key.'};
  }
  return selectHistorical(prices,at);
}
export async function lookup({signature,recipient},{env=process.env,fetcher=fetch}={}){
  if(!isBase58(signature,64)||!isBase58(recipient,32))throw Object.assign(new Error('Use a valid Solana signature and 32-byte USDC token-account address.'),{status:400});
  let data;
  try{
    data=await requestJSON(fetcher,env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com',{method:'POST',headers:{'Content-Type':'application/json',accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTransaction',params:[signature,{commitment:'finalized',maxSupportedTransactionVersion:0,encoding:'jsonParsed'}]})});
  }catch{
    throw Object.assign(new Error('Solana RPC unavailable. Try again shortly.'),{status:503});
  }
  if(data.error)throw Object.assign(new Error('Solana RPC could not read this transaction.'),{status:503});
  const receipt=verifyReceipt(data.result,{signature,recipient});
  if(!receipt.ok)return receipt;
  const mark=await getPrice(receipt.blockTime,{env,fetcher});
  return {...receipt,mark};
}
