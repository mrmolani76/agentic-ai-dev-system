export const root = '.codex';
export const skillsRoot = '.agents';
export const agentExtension = '.toml';

export function render(name, source, {baseRole = null} = {}) {
  const match = source.replace(/\r\n/g,'\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw Error('Invalid agent source');
  const description = match[1].match(/^description: (.+)$/m)?.[1];
  if (!description) throw Error('Missing description');

  const id = name.replace(/\.(?:md|toml)$/, '');
  const custom = id.startsWith('aid-custom-');
  if (custom !== Boolean(baseRole) || custom && (!/^aid-custom-[a-z][a-z0-9-]{0,39}$/.test(id) || !['ui-ux', 'performance'].includes(baseRole))) {
    throw Error('Invalid native custom role binding');
  }

  const developerInstructions = match[2].trim() +
    '\n\nCodex adapter note: follow the parent session sandbox and approval policy. This file does not grant additional permissions.';
  return [
    `name = ${JSON.stringify(id)}`,
    `description = ${JSON.stringify(description)}`,
    `developer_instructions = ${JSON.stringify(developerInstructions)}`,
    '',
  ].join('\n');
}
