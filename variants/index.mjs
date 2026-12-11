import * as opencode from './opencode/index.mjs';
import * as claude from './claude/index.mjs';
import * as cursor from './cursor/index.mjs';
const adapters={opencode,claude,cursor};
export const variants=Object.freeze(Object.keys(adapters));
export function adapter(name){if(!Object.hasOwn(adapters,name))throw Error('Unknown variant: '+name);return adapters[name]}
