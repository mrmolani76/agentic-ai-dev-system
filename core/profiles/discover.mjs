import fs from 'node:fs';
import path from 'node:path';
import {detectProfiles} from './detect.mjs';

// Bounded, read-only discovery. Never descend into hidden, dependency,
// generated, work-tracker or independently versioned directories.
const excluded = /^(?:node_modules|vendor|dist|build|coverage|work|storage|cache|public|tmp|temp|target|__pycache__)$/i;
const safeName = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
const markers = ['package.json','composer.json','artisan','nest-cli.json','next.config.js','next.config.mjs','next.config.ts','nuxt.config.js','nuxt.config.ts','pyproject.toml','requirements.txt','setup.py','pubspec.yaml'];
function stat(file) {
  try { return fs.lstatSync(file); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

export function discoverModules(dir) {
  const root = fs.realpathSync(dir);
  if (!stat(root)?.isDirectory()) throw Error('Project directory required');
  const modules = [], warnings = new Set();
  const maxDepth = 4, maxDirectories = 512, maxModules = 16;
  const queue = [{rel:'.', depth:0}];
  let visited = 0;
  while (queue.length) {
    if (visited >= maxDirectories) { warnings.add('Directory discovery limit reached; review omitted modules'); break; }
    const {rel,depth} = queue.shift();
    const absolute = path.join(root,rel);
    visited++;
    try {
      const st = stat(absolute);
      if (!st?.isDirectory() || st.isSymbolicLink()) continue;
      if (rel !== '.' && (stat(path.join(absolute,'.git')) || fs.realpathSync(absolute) !== absolute)) continue;
      const unsafe = markers.some(name => {
        const m = stat(path.join(absolute,name));
        return m && (!m.isFile() || m.nlink !== 1 || m.size > 1024*1024);
      });
      if (unsafe) warnings.add('Unsafe or oversized framework marker encountered; review manually');
      const profiles = unsafe ? [] : detectProfiles(absolute);
      if (profiles.length) {
        if (modules.length >= maxModules) { warnings.add('Module discovery limit reached; review omitted modules'); break; }
        modules.push({path:rel,profiles});
        // A detected application is a module boundary, not a grant to inspect its source tree.
        // Root can still be a workspace with child applications.
        if (rel !== '.') continue;
      }
      const children = fs.readdirSync(absolute,{withFileTypes:true})
        .filter(e => e.isDirectory() && !e.isSymbolicLink() && safeName.test(e.name) && !excluded.test(e.name))
        .sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      if (depth === maxDepth) {
        if (children.length) warnings.add('Depth limit reached; review deeper modules manually');
        continue;
      }
      for (const child of children) {
        if (visited + queue.length >= maxDirectories) { warnings.add('Directory discovery limit reached; review omitted modules'); break; }
        queue.push({rel:rel === '.' ? child.name : rel+'/'+child.name,depth:depth+1});
      }
    } catch {
      warnings.add('A directory could not be inspected safely; review manually');
    }
  }
  return {modules,warnings:[...warnings],complete:warnings.size===0};
}

// Explicit module selections remain authoritative. Discovery is a read-only
// default, not an authorization to execute any candidate check.
export function selectOnboardingModules(root, modules) {
  if (!Array.isArray(modules) || modules.length > 16 || new Set(modules).size !== modules.length || modules.includes('.')) {
    throw Error('Select up to 16 distinct non-root modules');
  }
  if (modules.length) return {paths:['.',...modules],warnings:[],mode:'explicit'};
  const discovery = discoverModules(root);
  return {paths:['.',...discovery.modules.filter(m=>m.path!=='.').map(m=>m.path)],warnings:discovery.warnings,mode:'automatic'};
}
