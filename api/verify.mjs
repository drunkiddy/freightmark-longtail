import {lookup} from '../lib/providers.mjs';
const counts=new Map();
function allowed(req){
  const now=Date.now();
  const ip=String(req.headers['x-vercel-forwarded-for']??req.socket?.remoteAddress??'local').split(',')[0].trim();
  for(const [key,val] of counts)if(now>=val.until)counts.delete(key);
  const limit=counts.get(ip)??{n:0,until:now+60000};
  if(limit.n>=12||counts.size>=2048&&!counts.has(ip))return false;
  limit.n++; counts.set(ip,limit); return true;
}
export default async function handler(req,res){
  const reply=(code,data)=>{res.statusCode=code;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));};
  if(req.method!=='POST'){res.setHeader('Allow','POST');return reply(405,{error:'Use POST.'});}
  if(!String(req.headers['content-type']).startsWith('application/json'))return reply(415,{error:'Use JSON.'});
  if(Number(req.headers['content-length'])>2048)return reply(413,{error:'Request is too large.'});
  let body=req.body;
  try{
    if(body==null){
      let data='';
      for await(const chunk of req){data+=chunk;if(data.length>2048)return reply(413,{error:'Request is too large.'});}
      body=JSON.parse(data);
    }else if(typeof body==='string')body=JSON.parse(body);
  }catch{return reply(400,{error:'Invalid JSON.'});}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['signature','recipient'].includes(k)))return reply(400,{error:'Send only a signature and recipient token account.'});
  if(!allowed(req))return reply(429,{error:'Too many lookups. Try again in a minute.'});
  try{return reply(200,await lookup(body));}
  catch(err){return reply(err.status??500,{error:err.status?err.message:'Could not verify the receipt.'});}
}
