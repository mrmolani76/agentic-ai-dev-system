export const root='.cursor';
export function render(name,source){
 const match=source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);if(!match)throw Error('Invalid agent source');
 const description=match[1].match(/^description: (.+)$/m)?.[1];if(!description)throw Error('Missing description');
 const id=name.replace(/\.md$/,'');const readonly=['supervisor','analyst','architect','ui-ux','reviewer','security','performance'].some(x=>id==='aid-'+x);
 return '---\nname: '+id+'\ndescription: '+JSON.stringify(description)+'\nreadonly: '+readonly+'\n---\n'+match[2]+'\nCursor variant: use only approved local tools; no production or shipping. Read-only roles must not edit. Native tool and sandbox settings require separate review.\n';
}
