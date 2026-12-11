import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCloudPolicy,reviewRequest} from '../tools/isolation/docker-cloud-launcher.mjs';
const policy={image:'trusted/image@sha256:'+'a'.repeat(64),provider:'anthropic',keyFile:'/operator/provider-key',models:['reviewed-model'],maxRequests:4,maxTokensPerRequest:256,allowSourceEgress:true};
const body={model:'reviewed-model',messages:[{role:'user',content:'Review this development code'}],stream:true,max_tokens:64};
test('explicit, bounded reviewed configuration',()=>{
  assert.equal(validateCloudPolicy(policy),policy);
  for(const change of [{allowSourceEgress:false},{provider:'arbitrary'},{maxRequests:65},{models:[]},{image:'latest'},{keyFile:'relative'},{url:'https://example.com'}])assert.throws(()=>validateCloudPolicy({...policy,...change}));
});
test('Anthropic text and local tool contracts only',()=>{
  assert.deepEqual(reviewRequest(policy,'POST','/v1/messages',body),body);
  const tool={name:'read_local',input_schema:{type:'object'}};
  assert.deepEqual(reviewRequest(policy,'POST','/v1/messages',{...body,tools:[tool]}).tools,[tool]);
  for(const change of [{model:'other'},{max_tokens:257},{tools:[{type:'web_search_20250305',name:'web_search'}]},{messages:[{role:'user',content:[{type:'image',source:{type:'url',url:'https://example.com'}}]}]},{metadata:{user_id:'x'}}])assert.throws(()=>reviewRequest(policy,'POST','/v1/messages',{...body,...change}));
  for(const [method,url] of [['GET','/v1/messages'],['POST','/v1/messages?x=1'],['POST','https://api.anthropic.com/v1/messages'],['POST','/v1/files'],['CONNECT','/v1/messages']])assert.throws(()=>reviewRequest(policy,method,url,body));
});
test('OpenAI chat cap normalization and restricted tools',()=>{
  const p=validateCloudPolicy({...policy,provider:'openai'});
  const b={model:'reviewed-model',messages:[{role:'user',content:'hello'}],max_tokens:40};
  const result=reviewRequest(p,'POST','/v1/chat/completions',b);
  assert.equal(result.max_completion_tokens,40);assert.equal(Object.hasOwn(result,'max_tokens'),false);
  assert.equal(reviewRequest(p,'POST','/v1/chat/completions',{model:b.model,messages:b.messages}).max_completion_tokens,256);
  for(const change of [{max_completion_tokens:1},{store:true},{tools:[{type:'web_search'}]},{messages:[{role:'user',content:[{type:'image_url',image_url:{url:'https://example.com'}}]}]}])assert.throws(()=>reviewRequest(p,'POST','/v1/chat/completions',{...b,...change}));
  assert.throws(()=>reviewRequest(p,'POST','/v1/responses',b));
});
