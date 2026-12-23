import {coreRoles} from '../../core/roles/registry.mjs';

export const root = '.codex';
export const skillsRoot = '.agents';
export const agentExtension = '.toml';

// JSON basic-string escapes are a TOML-compatible subset for well-formed
// Unicode; TOML also requires escaping the otherwise literal DEL character.
function tomlString(value) {
  if (!value.isWellFormed()) throw Error('Invalid Unicode in Codex agent source');
  return JSON.stringify(value).replace(/\x7f/g, '\\u007F');
}

export function render(name, source, {baseRole = null} = {}) {
  const match = source.replace(/\r\n/g,'\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw Error('Invalid agent source');
  const description = match[1].match(/^description: (.+)$/m)?.[1];
  if (!description) throw Error('Missing description');

  const id = name.replace(/\.(?:md|toml)$/, '');
  const custom = id.startsWith('aid-custom-');
  if (!custom && !coreRoles.some(role => id === 'aid-'+role)) throw Error('Unknown Codex role');
  if (custom !== Boolean(baseRole) || custom && (!/^aid-custom-[a-z][a-z0-9-]{0,39}$/.test(id) || !['ui-ux', 'performance'].includes(baseRole))) {
    throw Error('Invalid native custom role binding');
  }

  if (!match[2].trim()) throw Error('Missing developer instructions');
  const developerInstructions = match[2].trim() +
    '\n\nCodex adapter note: follow the active invocation sandbox and approval policy. This file grants no permissions. A separate CLI invocation does not inherit IDE session approvals.';
  return [
    `name = ${tomlString(id)}`,
    `description = ${tomlString(description)}`,
    `developer_instructions = ${tomlString(developerInstructions)}`,
    '',
  ].join('\n');
}
