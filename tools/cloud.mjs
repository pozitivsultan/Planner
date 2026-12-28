// One personal account per server. Store outside the site root.
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,renameSync,existsSync,mkdirSync} from 'node:fs';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {join} from 'node:path';
const {PLANNER_ORIGIN:origin,PLANNER_PASSWORD:password,PLANNER_DIR:dir,PORT=8080}=process.env;
if(!origin||!dir||!password||password.length<16) throw Error('Set PLANNER_ORIGIN, PLANNER_DIR and PLANNER_PASSWORD (16+ characters)');
mkdirSync(dir,{recursive:true,mode:0o700});
const path=join(dir,'planner.bin');
const auth=Buffer.from('Basic '+Buffer.from('planner:'+password).toString('base64'));
createServer(async(req,res)=>{
 const send=(code,data)=>{res.statusCode=code;res.end(data)};
 if(req.url!='/sync'||req.headers.origin&&req.headers.origin!==origin)return send(403);
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type,X-Version');
 res.setHeader('Access-Control-Expose-Headers','X-Version');
 res.setHeader('Access-Control-Allow-Methods','GET,HEAD,PUT,OPTIONS');
 res.setHeader('Cache-Control','no-store');
 if(req.method==='OPTIONS')return send(204);
 const got=Buffer.from(req.headers.authorization||'');
 if(got.length!==auth.length||!timingSafeEqual(auth,got))return send(401);
 try{
  const parts=[];let n=0;
  if(req.method==='PUT')for await(const chunk of req){
   n+=chunk.length;if(n>128*1024*1024)return send(413);
   parts.push(chunk);
  }
  const old=existsSync(path)?readFileSync(path):null;
  let v=old?old.subarray(0,36).toString():'empty';
  if(req.method==='PUT'){
   if(req.headers['x-version']!==v)return send(409);
   if(n<50)return send(400);
   v=randomUUID();
   writeFileSync(path+'.tmp',Buffer.concat([Buffer.from(v),...parts]),{mode:0o600});
   if(old)writeFileSync(path+'.previous',old,{mode:0o600});
   renameSync(path+'.tmp',path);
  }
  res.setHeader('X-Version',v);
  send(200,req.method==='GET'?old?.subarray(36):undefined);
 }catch{send(500)}
}).listen(Number(PORT),'127.0.0.1');
