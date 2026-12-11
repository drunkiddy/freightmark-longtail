import test from 'node:test';
import assert from 'node:assert/strict';

class Element {
  children=[]; handlers=new Map(); dataset={};
  firstChild={textContent:''}; textContent=''; value='';
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(){}
  addEventListener(name,fn){this.handlers.set(name,fn);}
  fire(name){return this.handlers.get(name)({preventDefault(){}});}
}

test('live receipt results maintain the distinction between not checked and unpaid',async(t)=>{
  const elements=new Map();
  const el=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  const a='1'.repeat(64), b='2'.repeat(64);
  const originalDocument=globalThis.document, originalFetch=globalThis.fetch;
  const response=(data,status=200)=>({ok:status<300,json:async()=>data});
  const receipt=(signature,units,mark={available:false})=>({ok:true,signature,units,mark,slot:1});
  async function submit(f,signatures=a){
    globalThis.fetch=f;
    el('amount').value='1000'; el('recipient').value='1'.repeat(32); el('signatures').value=signatures;
    await el('live-form').fire('submit');
  }
  try{
    globalThis.document={getElementById:el,createElement:()=>new Element()};
    await import('../public/app.mjs');
    el('live-mode').fire('click');
    await t.test('timeout or RPC outage leaves no nominal shortfall on the screen',async()=>{
      await submit(async()=>{throw new DOMException('timed out','TimeoutError');});
      assert.equal(el('status').textContent,'Verification incomplete');
      assert.equal(el('received-caption').textContent,'Verified so far');
      assert.equal(el('received').textContent,'0.00');
      assert.equal(el('shortfall').textContent,'—');
      assert.equal(el('receipt-list').children[0].children[1].textContent,'Unresolved');
    });
    await t.test('partial success shows verified tokens but not an amount owed',async()=>{
      await submit(async(_url,opts)=>JSON.parse(opts.body).signature===a
        ? response(receipt(a,'700000000',{available:true,priceMicros:'1000000',observedAtMs:1700000000000,ageSeconds:20}))
        : response({error:'RPC unavailable'},503),a+' '+b);
      assert.equal(el('status').textContent,'Verification incomplete');
      assert.equal(el('received').textContent,'700.00');
      assert.equal(el('shortfall').textContent,'—');
      assert.equal(el('mark-note').textContent,'Partial mark for verified receipts only');
    });
    await t.test('a CoinGecko-only outage still matches finalized USDC',async()=>{
      await submit(async()=>response(receipt(a,'1000000000')));
      assert.equal(el('status').textContent,'Matched');
      assert.equal(el('received').textContent,'1,000.00');
      assert.equal(el('shortfall').textContent,'0.00');
      assert.equal(el('mark').textContent,'—');
    });
    await t.test('a definite nonmatch never says unpaid or shows an owing figure',async()=>{
      await submit(async()=>response({ok:false,signature:a,unresolved:false,reason:'Wrong receiving account'}));
      assert.equal(el('status').textContent,'No match');
      assert.equal(el('shortfall').textContent,'—');
      assert.equal(el('receipt-list').children[0].children[1].textContent,'Not counted');
    });
    await t.test('a malformed verification reply is unresolved',async()=>{
      await submit(async()=>response({ok:true,signature:a,units:'junk'}));
      assert.equal(el('status').textContent,'Verification incomplete');
      assert.equal(el('shortfall').textContent,'—');
    });
  }finally{
    if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;
    globalThis.fetch=originalFetch;
  }
});
