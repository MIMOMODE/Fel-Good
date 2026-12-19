import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
export async function checkReceipt(receipt){
 const {version}=JSON.parse(read('manifest.json'));
 const {claimFingerprint}=vm.runInNewContext(read('src/background/verification.js')+'\n;({claimFingerprint})',{crypto,TextEncoder});
 const [build,store,fingerprint,...rest]=receipt.trim().split(' ');
 return !rest.length&&build===version&&['steam','epic','indiegala','gog','prime','itch'].includes(store)&&fingerprint===await claimFingerprint(read);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const receipt=execFileSync('git',['log','-1','--format=%(trailers:key=Verified-Claim,valueonly)'],{encoding:'utf8'});
 if(!await checkReceipt(receipt)){
  console.error('A verified claim for this build is missing. Test a new offer locally, then add the Verified-Claim trailer described in docs/development.md.');
  process.exitCode=1;
 }else console.log('Confirmed claim recorded for this version and claim code.');
}
