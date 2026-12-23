import fs from 'node:fs';
import path from 'node:path';

// Windows junctions are directory reparse points; Node lstat reports them
// as symbolic links. Use absolute targets, as required by junctions.
// No test ever succeeds just because a link could not be created.
function link(target, destination, type) {
  try {
    fs.symlinkSync(path.resolve(target),destination,type);
  } catch (error) {
    if (process.platform === 'win32' && ['EPERM','EACCES'].includes(error.code)) {
      throw new Error(`BLOCKED: Windows cannot create ${type} test fixture (${error.code}); verify filesystem and symlink privileges`,{cause:error});
    }
    throw error;
  }
  if (!fs.lstatSync(destination).isSymbolicLink()) throw Error('Expected a symbolic-link fixture');
}
export function directoryLinkFixture(target,destination) {
  link(target,destination,process.platform==='win32'?'junction':'dir');
}
export function fileLinkFixture(target,destination) {
  link(target,destination,'file');
}
