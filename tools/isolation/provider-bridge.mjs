// Bake into the reviewed image at /usr/local/lib/aid/provider-bridge.mjs.
// Worker has only loopback and one socket to a fixed, policy-enforcing broker.
import http from 'node:http';
import {spawn} from 'node:child_process';
const [provider,command,...args]=process.argv.slice(2);
if(!['anthropic','openai'].includes(provider)||!['claude','opencode'].includes(command))throw Error('Unsupported provider/client');
const server=http.createServer((req,res)=>{
  if(req.method!=='POST'){req.resume();res.writeHead(403);return res.end();}
  const upstream=http.request({socketPath:'/run/aid-provider.sock',path:req.url,method:'POST',headers:{'content-type':req.headers['content-type']??'application/json'},timeout:180000},reply=>{
    res.writeHead(reply.statusCode,{'content-type':reply.headers['content-type']??'application/json'});reply.on('error',()=>res.destroy());reply.pipe(res);
  });
  upstream.on('error',()=>{if(res.headersSent)res.destroy();else{res.writeHead(502);res.end();}});
  upstream.on('timeout',()=>upstream.destroy());res.once('close',()=>upstream.destroy());req.on('error',()=>upstream.destroy());req.pipe(upstream);
});
server.maxConnections=8;server.requestTimeout=30000;server.headersTimeout=10000;
const sockets=new Set();server.on('connection',s=>{sockets.add(s);s.once('close',()=>sockets.delete(s));});
server.on('error',()=>{process.exitCode=125;});
server.listen(0,'127.0.0.1',()=>{
  const base='http://127.0.0.1:'+server.address().port;
  const env={PATH:'/usr/local/bin:/usr/bin:/bin',HOME:'/tmp',LANG:'C.UTF-8',...provider==='anthropic'?{ANTHROPIC_BASE_URL:base,ANTHROPIC_API_KEY:'gateway-placeholder'}:{OPENAI_BASE_URL:base+'/v1',OPENAI_API_KEY:'gateway-placeholder'}};
  // OpenCode image/provider config must independently be reviewed to use this endpoint.
  const child=spawn(command,args,{shell:false,env,stdio:['ignore','inherit','inherit']});
  const finish=code=>{for(const s of sockets)s.destroy();server.close();process.exitCode=code;};
  child.once('error',()=>finish(125));child.once('close',(code,signal)=>finish(signal||code===null?125:code));
});
