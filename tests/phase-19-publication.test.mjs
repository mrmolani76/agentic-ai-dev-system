import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {packageIdentity,inspectTarball} from '../core/release/publication-artifact.mjs';
import {assertOperation,isDeliveryOperation} from '../core/approvals/policy.mjs';
import {BOUND_OPERATIONS} from '../core/approvals/binding.mjs';
const manifest=Buffer.from(JSON.stringify({name:'example-package',version:'1.2.3',private:false}));
const blob=b=>createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
function archive(name,bytes,type='0'){
  const h=Buffer.alloc(512);h.write(name);h.write('0000644\0',100);h.write(bytes.length.toString(8).padStart(11,'0')+'\0',124);h.fill(32,148,156);h.write(type,156);h.write('ustar\0',257);h.write(h.reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148);return gzipSync(Buffer.concat([h,bytes,Buffer.alloc((512-bytes.length%512)%512+1024)]));
}
test('publication operations require bound shipping approvals',()=>{for(const op of ['release-object','package-publish']){assert.equal(assertOperation(op),op);assert.equal(isDeliveryOperation(op),true);assert.equal(BOUND_OPERATIONS.has(op),true);}});
test('private, mismatched and registry overriding packages are refused',()=>{
  assert.throws(()=>packageIdentity({name:'x',version:'1.2.3',private:true},'v1.2.3'),/private:false/);
  assert.throws(()=>packageIdentity({name:'x',version:'1.2.3',private:false},'v1.2.4'),/signed tag/);
  assert.throws(()=>packageIdentity({name:'x',version:'1.2.3',private:false,publishConfig:{}},'v1.2.3'),/overrides/);
  assert.equal(packageIdentity({name:'x',version:'1.2.3-rc.1',private:false},'v1.2.3-rc.1').distTag,'next');
});
test('only committed file bytes and ordinary package paths accepted',()=>{
  const tracked=new Map([['package.json',blob(manifest)]]);const valid=inspectTarball(archive('package/package.json',manifest),tracked,'sha1');assert.deepEqual(valid.files,['package.json']);
  assert.throws(()=>inspectTarball(archive('package/package.json',Buffer.from('{}')),tracked,'sha1'),/committed blob/);
  assert.throws(()=>inspectTarball(archive('package/../package.json',manifest),tracked,'sha1'),/Unsafe/);
  assert.throws(()=>inspectTarball(archive('package/package.json',manifest,'2'),tracked,'sha1'),/ordinary files/);
});
