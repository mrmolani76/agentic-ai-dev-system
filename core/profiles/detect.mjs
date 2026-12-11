import fs from 'node:fs';
import path from 'node:path';

function exists(root, rel) {
  try {
    const p = path.join(root, rel);
    const st=fs.lstatSync(p);
    return st.isFile() && st.nlink===1;
  } catch {
    return false;
  }
}

export function detectProfiles(root) {
  const hits = [];
  if (exists(root, 'composer.json') && exists(root, 'artisan')) hits.push({id: 'laravel', confidence: 'high', signals: ['composer.json', 'artisan']});
  else if (readDependency(root, 'composer.json', 'laravel/framework')) hits.push({id: 'laravel', confidence: 'low', signals: ['composer.json']});
  if (exists(root, 'nest-cli.json') || (exists(root, 'package.json') && readPkgName(root, '@nestjs/core'))) {
    hits.push({id: 'nestjs', confidence: exists(root, 'nest-cli.json') ? 'high' : 'medium', signals: ['nest-cli.json/@nestjs']});
  }
  if (exists(root, 'next.config.js') || exists(root, 'next.config.mjs') || exists(root, 'next.config.ts') || readPkgName(root, 'next')) {
    hits.push({id: 'nextjs', confidence: 'high', signals: ['next config/dependency']});
  }
  if (exists(root, 'nuxt.config.ts') || exists(root, 'nuxt.config.js') || readPkgName(root, 'nuxt')) {
    hits.push({id: 'nuxt', confidence: 'high', signals: ['nuxt config/dependency']});
  }
  if (exists(root, 'pyproject.toml') || exists(root, 'requirements.txt') || exists(root, 'setup.py')) {
    hits.push({id: 'python', confidence: 'medium', signals: ['python manifests']});
  }
  if (exists(root, 'pubspec.yaml')) hits.push({id: 'flutter', confidence: 'high', signals: ['pubspec.yaml']});
  return hits;
}

function readPkgName(root, dep) {
  try {
    if(!exists(root,'package.json'))return false;
    return readDependency(root,'package.json',dep);
  } catch {
    return false;
  }
}

function readDependency(root,file,dep){
  try{
    if(!exists(root,file))return false;
    const p=path.join(root,file);if(fs.lstatSync(p).size>1024*1024)return false;
    const pkg=JSON.parse(fs.readFileSync(p,'utf8'));
    return Boolean(pkg?.dependencies?.[dep]||pkg?.devDependencies?.[dep]||pkg?.require?.[dep]||pkg?.['require-dev']?.[dep]);
  }catch{return false;}
}
