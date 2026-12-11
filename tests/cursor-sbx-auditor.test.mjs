import test from 'node:test';
import assert from 'node:assert/strict';
import {audit} from '../tools/isolation/cursor-sbx-auditor.mjs';
// Synthetic schema only. This is not evidence of the real sbx JSON shape.
function fixture(){
 const name='aid-'+'a'.repeat(32),workspace='/project/.ai-agents/worker/checkout',template='example/cursor@sha256:'+'b'.repeat(64),agentDigest='c'.repeat(64),guestWorkspace='/workspace';
 const credentialServices=['cursor'],networkRules=[{host:'example.invalid',port:443,protocol:'https',methods:['POST'],paths:['/model']}];
 const inspect={name,agent:'cursor',template,agentDigest,mounts:[{host:workspace,guest:guestWorkspace,writable:true}],ports:[],sessions:[],hostHelpers:[],mcp:[],sshForwarding:false,rawCredentials:[],credentialServices};
 const policy={defaultDeny:true,udpEnabled:false,networkRules};
 const expected=structuredClone({inspect,policy});expected.inspect.name={$aid:'name'};expected.inspect.mounts[0].host={$aid:'workspace'};
 const facts=Object.fromEntries(['name','agent','template','agentDigest','mounts','ports','sessions','hostHelpers','mcp','sshForwarding','rawCredentials','credentialServices'].map(k=>[k,['inspect',k]]));
 Object.assign(facts,{hostWorkspace:['inspect','mounts','0','host'],guestWorkspace:['inspect','mounts','0','guest'],mountWritable:['inspect','mounts','0','writable'],defaultDeny:['policy','defaultDeny'],udpEnabled:['policy','udpEnabled'],networkRules:['policy','networkRules']});
 return {input:{name,workspace,template,profileSha256:'d'.repeat(64),inspect,policy},profile:{format:1,reviewedActualSchema:true,reviewedCredentialBindings:true,reviewedEffectivePolicy:true,template,agentDigest,guestWorkspace,credentialServices,networkRules,expected,facts}};
}
test('exact reviewed synthetic evidence binds sandbox and mount',()=>{const {input,profile}=fixture();assert.deepEqual(audit(input,profile),{approved:true,name:input.name,hostWorkspace:input.workspace,guestWorkspace:profile.guestWorkspace});});
for(const [label,mutate] of [
 ['extra mount',f=>f.input.inspect.mounts.push({host:'/home',guest:'/host',writable:false})],
 ['unknown field',f=>f.input.inspect.unreviewed=true],
 ['missing field',f=>delete f.input.inspect.agentDigest],
 ['changed policy',f=>f.input.policy.defaultDeny=false],
 ['raw credentials even with matching snapshot',f=>{f.input.inspect.rawCredentials=['raw'];f.profile.expected.inspect.rawCredentials=['raw'];}],
 ['wrong template',f=>f.input.template='other@sha256:'+'e'.repeat(64)],
 ['wildcard destination',f=>f.profile.networkRules[0].host='*.example.invalid'],
 ['unreviewed schema',f=>f.profile.reviewedActualSchema=false],
 ['unbound mount path',f=>f.profile.facts.hostWorkspace=['inspect','name']],
 ['unscoped policy',f=>f.profile.facts.defaultDeny=['inspect','defaultDeny']]
])test('reject '+label,()=>{const f=fixture();mutate(f);assert.throws(()=>audit(f.input,f.profile));});
