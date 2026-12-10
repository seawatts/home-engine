import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {releaseNeeded,validateLink,validateOrigin} from '../scripts/watch-main.mjs';
const a='a'.repeat(40),b='b'.repeat(40);
test('release identity skips the deployed commit and detects new main',()=>{assert.equal(releaseNeeded(a,a),false);assert.equal(releaseNeeded(a,b),true);assert.equal(releaseNeeded(a,null),true);assert.throws(()=>releaseNeeded('bad',a));assert.throws(()=>releaseNeeded(a,'bad'));});
test('release target must match explicit local project and organization IDs',()=>{const link={projectId:'p',orgId:'o'},env={HOME_ENGINE_VERCEL_PROJECT_ID:'p',HOME_ENGINE_VERCEL_ORG_ID:'o'};validateLink(link,env);assert.throws(()=>validateLink(link,{}));assert.throws(()=>validateLink({...link,orgId:'other'},env));});
test('unexpected Git remotes are rejected before running build commands',()=>{validateOrigin('https://github.com/seawatts/home-engine.git');validateOrigin('git@github.com:seawatts/home-engine.git');assert.throws(()=>validateOrigin('https://github.com/another/repo.git'));});

test('manual and watched releases use the same guarded entrypoint',()=>{const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));assert.equal(pkg.scripts['release:local'],'node scripts/watch-main.mjs');});
