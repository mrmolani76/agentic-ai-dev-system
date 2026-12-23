export const root='.cursor';
export function render(name,source,{baseRole=null}={}){
 const match=source.replace(/\r\n/g,'\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);if(!match)throw Error('Invalid agent source');
 const description=match[1].match(/^description: (.+)$/m)?.[1];if(!description)throw Error('Missing description');
 const id=name.replace(/\.md$/,'');
 const custom=id.startsWith('aid-custom-');
 if(custom!==Boolean(baseRole)||custom&&(!/^aid-custom-[a-z][a-z0-9-]{0,39}$/.test(id)||!['ui-ux','performance'].includes(baseRole)))throw Error('Invalid native custom role binding');
 const readonly=custom||['supervisor','analyst','architect','ui-ux','reviewer','security','performance'].some(x=>id==='aid-'+x);
 return '---\nname: '+id+'\ndescription: '+JSON.stringify(description)+'\nreadonly: '+readonly+'\n---\n'+match[2]+'\nCursor variant: use only approved local tools; no production or shipping. Read-only roles must not edit. Native tool and sandbox settings require separate review.\n';
}
