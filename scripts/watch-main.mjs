import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
const shaPattern=/^[0-9a-f]{40}$/;
export function releaseNeeded(remote,served){if(!shaPattern.test(remote)||served!==null&&!shaPattern.test(served))throw Error('Invalid commit SHA');return remote!==served;}
export function validateLink(link,env){if(!env.HOME_ENGINE_VERCEL_PROJECT_ID||!env.HOME_ENGINE_VERCEL_ORG_ID||link.projectId!==env.HOME_ENGINE_VERCEL_PROJECT_ID||link.orgId!==env.HOME_ENGINE_VERCEL_ORG_ID)throw Error('Vercel project link mismatch; set the expected project and organization IDs locally');}
export function validateOrigin(url){if(!['https://github.com/seawatts/home-engine.git','https://github.com/seawatts/home-engine','git@github.com:seawatts/home-engine.git'].includes(url))throw Error('Unexpected Git origin');}
async function marker(){const url=new URL('https://home-engine.vercel.app/release.json');url.searchParams.set('check',String(Date.now()));const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});if(res.status===404)return null;if(!res.ok)throw Error('Production marker request failed: '+res.status);const data=await res.json();if(!shaPattern.test(data.commit))throw Error('Invalid production marker');return data.commit;}
const command=(exe,args)=>execFileSync(exe,args,{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
const run=(exe,args)=>execFileSync(exe,args,{stdio:'inherit'});
async function main(){
 if(process.env.HOME_ENGINE_RELEASE_CHECKOUT!=='1')throw Error('Use a dedicated release checkout and set HOME_ENGINE_RELEASE_CHECKOUT=1');
 if(command('git',['rev-parse','--show-toplevel'])!==process.cwd())throw Error('Run from the checkout root');
 validateOrigin(command('git',['remote','get-url','origin']));
 validateLink(JSON.parse(await fs.readFile('.vercel/project.json','utf8')),process.env);
 if(command('git',['status','--porcelain']))throw Error('Release checkout must be clean');
 const gitDir=command('git',['rev-parse','--absolute-git-dir']),lockPath=path.join(gitDir,'home-engine-release.lock');
 const lock=await fs.open(lockPath,'wx');
 try{
  do{
   run('git',['fetch','--no-tags','origin','+refs/heads/main:refs/remotes/origin/main']);
   const target=command('git',['rev-parse','refs/remotes/origin/main']);
   if(releaseNeeded(target,await marker())){
    if(command('git',['status','--porcelain']))throw Error('Checkout became dirty');
    run('git',['checkout','--detach',target]);
    // Do not install or run any code until the repository and deployment target are verified.
    const config=JSON.parse(await fs.readFile('vercel.json','utf8'));
    if(config.git?.deploymentEnabled!==false)throw Error('Native Git deployment is enabled; do not deploy twice');
    const hasLock=await fs.access('package-lock.json').then(()=>true,()=>false);
    run('npm',hasLock?['ci','--no-audit','--no-fund']:['install','--no-package-lock','--no-audit','--no-fund']);
    run('npm',['run','verify:local']);
    if(command('git',['rev-parse','HEAD'])!==target||command('git',['status','--porcelain']))throw Error('Tested checkout changed');
    const latest=command('git',['ls-remote','origin','refs/heads/main']).split(/\s+/)[0];
    if(latest!==target){console.log('Main advanced during verification; skipping superseded commit '+target);if(process.argv.includes('--watch')){await sleep(1000);continue;}return;}
    await fs.writeFile('dist/release.json',JSON.stringify({commit:target})+'\n');
    run('npm',['run','stage:local']);
    // Failure stops the watcher. Never loop on a potentially successful upload.
    run('vercel',['deploy','--prebuilt','--prod','--yes']);
    let confirmed=false;for(let i=0;i<6;i++){if(await marker()===target){confirmed=true;break;}await sleep(5000);}
    if(!confirmed)throw Error('Deployment returned but production SHA was not confirmed. Inspect before restarting.');
    console.log('Production verified: '+target);
   }else console.log('Production already matches main: '+target);
   if(!process.argv.includes('--watch'))break;
   await sleep(60000);
  }while(true);
 }finally{await lock.close();await fs.unlink(lockPath);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){main().catch(e=>{console.error(e.message);process.exitCode=1;});}
