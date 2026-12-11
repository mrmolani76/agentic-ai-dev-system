import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
export const validRecipient=s=>typeof s==='string'&&s.length<=254&&/^[A-Za-z0-9][A-Za-z0-9._+%-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(s);
export class MockTransport {
  async send(){return {accepted:true,provider:'mock',mock:true};}
}
export class DisabledTransport {async send(){throw Error('Live email transport not configured');}}
// Submit to an operator-configured local MTA. Acceptance is not inbox delivery.
export class SendmailTransport {
  constructor(root,config){
    if(!path.isAbsolute(config.sendmailPath??'')||!validRecipient(config.emailFrom))throw Error('Absolute sendmailPath and valid emailFrom required');
    this.executable=fs.realpathSync(config.sendmailPath);this.from=config.emailFrom;
    const relative=path.relative(root,this.executable);if(!relative||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw Error('Sendmail must be outside the project');
    if(!fs.statSync(this.executable).isFile())throw Error('Invalid sendmail executable');fs.accessSync(this.executable,fs.constants.X_OK);
  }
  async send({to,subject,body}){
    if(!validRecipient(to)||typeof subject!=='string'||/[\x00-\x1f\x7f]/.test(subject)||subject.length>250||typeof body!=='string'||Buffer.byteLength(body)>16384)throw Error('Invalid email envelope');
    const content=`From: ${this.from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(body).toString('base64').match(/.{1,76}/g)?.join('\r\n')??''}\r\n`;
    return new Promise(resolve=>{
      let child;try{child=spawn(this.executable,['-i','-f',this.from,'--',to],{shell:false,stdio:['pipe','ignore','ignore'],env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}});}catch{return resolve({accepted:false,uncertain:true});}
      let done=false;const finish=r=>{if(done)return;done=true;clearTimeout(timer);resolve(r);};
      const timer=setTimeout(()=>{try{child.kill('SIGKILL');}catch{}finish({accepted:false,uncertain:true});},30000);
      child.on('error',()=>finish({accepted:false,uncertain:true}));
      child.on('close',(code,signal)=>finish(signal||code!==0?{accepted:false,uncertain:true}:{accepted:true,provider:'sendmail'}));
      child.stdin.on('error',()=>finish({accepted:false,uncertain:true}));child.stdin.end(content);
    });
  }
}
export function createTransport(config={},root=process.cwd()){
  if(config.emailTransport==='mock'||!config.emailTransport)return new MockTransport();
  if(config.emailTransport==='sendmail'&&config.emailShipping===true)return new SendmailTransport(root,config);
  return new DisabledTransport();
}
