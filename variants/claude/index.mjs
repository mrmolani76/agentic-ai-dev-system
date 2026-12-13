export const root='.claude';
export function render(name,source,{baseRole=null}={}){
 const match=source.replace(/\r\n/g,'\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);if(!match)throw Error('Invalid agent source');
 const description=match[1].match(/^description: (.+)$/m)?.[1];if(!description)throw Error('Missing description');
 const id=name.replace(/\.md$/,'');
 const custom=id.startsWith('aid-custom-');
 if(custom!==Boolean(baseRole)||custom&&(!/^aid-custom-[a-z][a-z0-9-]{0,39}$/.test(id)||!['ui-ux','performance'].includes(baseRole)))throw Error('Invalid native custom role binding');
 const readonly=custom||['analyst','architect','ui-ux','reviewer','security','performance'].some(x=>id==='aid-'+x);
 const tools=id==='aid-supervisor'?'Agent, Read, Grep, Glob, Skill':readonly?'Read, Grep, Glob, Skill':'Read, Grep, Glob, Edit, Write, Bash, Skill';
 return '---\nname: '+id+'\ndescription: '+JSON.stringify(description)+'\ntools: '+tools+'\nmodel: inherit\npermissionMode: default\n---\n'+match[2]+'\nClaude Code variant: use only approved tools. No permission bypass, production or shipping. Supervisor delegates only to the listed core roles unless explicitly authorized.\n';
}
