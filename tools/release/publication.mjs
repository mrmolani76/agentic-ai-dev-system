#!/usr/bin/env node
import {publicationCLI} from '../../core/release/publication.mjs';
import {projectConfig} from '../../src/install.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';
try{
  const root=process.cwd(),config=projectConfig(root);
  assertDevelopmentPolicy({...config,githubShipping:false});
  const result=await publicationCLI(root,config,process.argv.slice(2));
  console.log(JSON.stringify(result,null,2));if(result.status==='uncertain')process.exitCode=1;
}catch(err){console.error(err.message);process.exitCode=1;}
