import test from 'node:test';
import assert from 'node:assert/strict';
import {MINT,isBase58,verifyReceipt,selectHistorical,getPrice,lookup} from '../lib/providers.mjs';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const signature='1'.repeat(64),recipient='1'.repeat(32);
const at=1700000000;
const balance=(amount)=>({accountIndex:1,mint:MINT,owner:'owner',programId:TOKEN,uiTokenAmount:{amount,decimals:6}});
const transfer=(amount,type='transferChecked')=>({programId:TOKEN,parsed:{type,info:{destination:recipient,source:'not-recipient',amount,mint:MINT,tokenAmount:{amount,decimals:6}}}});
const fixture=()=>({blockTime:at,slot:100,transaction:{signatures:[signature],message:{accountKeys:[{pubkey:'other'},{pubkey:recipient}],instructions:[transfer('1000000')]}},meta:{err:null,preTokenBalances:[balance('75000')],postTokenBalances:[balance('1075000')],innerInstructions:[]}});
const evidence={signature,recipient};
function reject(mut){const x=fixture();mut(x);assert.equal(verifyReceipt(x,evidence).ok,false);}
test('base58 checked by decoded length, not just pattern',()=>{assert.equal(isBase58(MINT,32),true);assert.equal(isBase58(signature,64),true);assert.equal(isBase58('z'.repeat(44),32),false);assert.equal(isBase58('0'.repeat(44),32),false);});
test('verify an exact incoming native USDC transfer, not wallet identity',()=>{assert.deepEqual(verifyReceipt(fixture(),evidence),{ok:true,signature,units:'1000000',blockTime:at,slot:100,inbound:1});assert.equal(verifyReceipt(fixture(),{...evidence,recipient:'different'}).ok,false);});
test('reject failed results and mismatched signatures',()=>{reject(x=>x.meta.err='failed');reject(x=>x.transaction.signatures=['different']);assert.equal(verifyReceipt(null,evidence).ok,false);});
test('missing finalized result or evidence is unresolved, not a resolved nonmatch',()=>{
  assert.equal(verifyReceipt(null,evidence).unresolved,true);
  const x=fixture();x.meta.preTokenBalances=null;
  assert.equal(verifyReceipt(x,evidence).unresolved,true);
  x.meta.err='failed';
  assert.equal(verifyReceipt(x,evidence).unresolved,false);
  assert.equal(verifyReceipt(fixture(),{...evidence,recipient:'different'}).unresolved,false);
});
test('reject wrong mint, decimals, program and changed owner',()=>{reject(x=>x.meta.postTokenBalances[0].mint='notUSDC');reject(x=>x.meta.postTokenBalances[0].uiTokenAmount.decimals=9);reject(x=>x.meta.postTokenBalances[0].programId='notSPL');reject(x=>x.meta.postTokenBalances[0].owner='different');});
test('reject missing balance data and missing block timestamp',()=>{reject(x=>x.meta.preTokenBalances=null);reject(x=>x.blockTime=null);});
test('reject unexplained balance increase and empty transfers',()=>{reject(x=>x.meta.postTokenBalances[0].uiTokenAmount.amount='2000000');reject(x=>x.transaction.message.instructions=[]);});
test('accept inner SPL transfer if exact balance evidence agrees',()=>{const x=fixture();x.transaction.message.instructions=[];x.meta.innerInstructions=[{index:0,instructions:[transfer('1000000','transfer')]}];assert.equal(verifyReceipt(x,evidence).ok,true);});
test('accept newly created token account with matched transfer',()=>{const x=fixture();x.meta.preTokenBalances=[];x.meta.postTokenBalances=[balance('1000000')];assert.equal(verifyReceipt(x,evidence).ok,true);});
test('do not count recipient self-transfer or wrong transferChecked mint',()=>{reject(x=>x.transaction.message.instructions[0].parsed.info.source=recipient);reject(x=>x.transaction.message.instructions[0].parsed.info.mint='different');});
test('choose only the latest valid observation at or before block time',()=>{const data=[[(at+1)*1000,4],[(at-600)*1000,1.001923],[(at-1000)*1000,1],[(at-100)*1000,0]];const p=selectHistorical(data,at);assert.equal(p.priceMicros,'1001923');assert.equal(p.ageSeconds,600);});
test('future-only, malformed and over-three-hour old markets are unavailable',()=>{for(const v of [[[(at+1)*1000,1]],[[(at-10801)*1000,.99]],[[at,Infinity]],null])assert.equal(selectHistorical(v,at).available,false);});
test('getPrice puts Analyst credentials only in CoinGecko auth header',async()=>{const p=await getPrice(at,{env:{COINGECKO_PRO_API_KEY:'FAKE_TEST_KEY'},fetcher:async(url,opts)=>{
  assert.equal(new URL(url).origin,'https://pro-api.coingecko.com');assert.equal(opts.headers['x-cg-pro-api-key'],'FAKE_TEST_KEY');assert.ok(!url.includes('FAKE_TEST_KEY'));
  return {ok:true,json:async()=>({prices:[[(at-100)*1000,1.002]]})};
}});assert.equal(p.available,true);});
test('market outages do not invalidate successful Solana payment',async()=>{const t=await lookup(evidence,{env:{},fetcher:async(url,opts)=>{
  if(new URL(url).hostname==='api.mainnet-beta.solana.com'){assert.equal(JSON.parse(opts.body).params[1].commitment,'finalized');return {ok:true,json:async()=>({result:fixture()})};}
  return {ok:false,status:429};
}});assert.equal(t.ok,true);assert.equal(t.mark.available,false);});
test('invalid inputs never call either provider',async()=>{await assert.rejects(lookup({signature:'bad',recipient},{env:{},fetcher:async()=>{throw Error('Must not call');}}),{status:400});});
