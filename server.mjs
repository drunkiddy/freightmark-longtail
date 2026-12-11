import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {loadEnvFile} from 'node:process';
import verify from './api/verify.mjs';
try{loadEnvFile();}catch(e){if(e.code!=='ENOENT')throw e;}
const assets={'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/app.mjs':['app.mjs','text/javascript'],'/ledger.mjs':['ledger.mjs','text/javascript'],'/icon.svg':['icon.svg','image/svg+xml']};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  if(path==='/api/verify')return verify(req,res);
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end('Method not allowed');return;}
  const match=assets[path];
  if(!match){res.writeHead(404).end('Not found');return;}
  try{const contents=await readFile(new URL('./public/'+match[0],import.meta.url));res.writeHead(200,{'Content-Type':match[1]+'; charset=utf-8'}).end(req.method==='HEAD'?'':contents);}
  catch{res.writeHead(500).end('Asset not available');}
});
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Freightmark listening on '+server.address().port));
