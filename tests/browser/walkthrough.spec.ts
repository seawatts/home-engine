import {test,expect,type Page} from '@playwright/test';
type State={floor:number;mode:string;yaw:number;pitch:number;invertY:boolean;walk:number[];camera:number[];joystick:number[];stair:{low:number;high:number}|null;timeHour:number;solarDate:string;solar:{altitudeDeg:number;azimuthDeg:number;direction:number[]}|null;lightMode:string;quality:string;drawCalls:number;triangles:number;stream:{total:number;queued:number;loading:number;ready:number;failed:number;visible:number[];deferred:number;focused:boolean;evicted:number}|null;assets:Record<string,string>};
const state=(page:Page)=>page.evaluate(()=> (window as unknown as {__homeEngineDiagnostics:()=>State}).__homeEngineDiagnostics());
async function pointer(page:Page,type:string,id:number,x:number,y:number){await page.locator('#stage canvas').dispatchEvent(type,{pointerId:id,pointerType:'touch',clientX:x,clientY:y,isPrimary:id===1,bubbles:true,cancelable:true,buttons:type==='pointerup'||type==='pointercancel'?0:1})}
test.beforeEach(async({page})=>{
 // Core navigation must work even without any third-party graphics assets.
 await page.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:4173'?r.continue():r.abort());
 await page.goto('/?diagnostics=1');
 await expect(page.locator('#loading')).toHaveCount(0);
 await expect.poll(async()=> (await state(page)).drawCalls).toBeGreaterThan(0);
});
test('renders geometry and changes graphics quality without a page error',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 expect((await state(page)).triangles).toBeGreaterThan(0);
 await page.locator('[data-quality=performance]').click();
 await expect.poll(async()=> (await state(page)).quality).toBe('performance');
 await page.locator('[data-quality=ultra]').click();
 await expect.poll(async()=> (await state(page)).quality).toBe('ultra');
 await expect.poll(async()=> (await state(page)).drawCalls).toBeGreaterThan(0);
 await page.locator('[data-quality=balanced]').click();
 expect(errors).toEqual([]);
});
test('floating joystick and simultaneous look reset on cancel',async({page})=>{
 await page.locator('[data-mode=walk]').click();
 const initial=await state(page);
 await pointer(page,'pointerdown',1,110,130);await pointer(page,'pointermove',1,110,95);
 await expect(page.locator('#stick')).toBeVisible();
 await expect.poll(async()=> (await state(page)).joystick[1]).toBeLessThan(-.5);
 await pointer(page,'pointerdown',2,650,130);await pointer(page,'pointermove',2,680,160);
 await expect.poll(async()=> (await state(page)).pitch).toBeLessThan(initial.pitch);
 await expect.poll(async()=>{const a=await state(page);return Math.hypot(a.walk[0]-initial.walk[0],a.walk[2]-initial.walk[2])}).toBeGreaterThan(.03);
 await pointer(page,'pointercancel',1,110,95);await pointer(page,'pointerup',2,680,160);
 await expect(page.locator('#stick')).toBeHidden();expect((await state(page)).joystick).toEqual([0,0]);
});
test('invert Y persists and immersive mode restores controls',async({page})=>{
 await page.locator('[data-mode=walk]').click();await page.locator('#invert').click();
 await expect(page.locator('#invert')).toHaveAttribute('aria-pressed','true');
 const before=(await state(page)).pitch;
 await pointer(page,'pointerdown',2,650,120);await pointer(page,'pointermove',2,650,160);await pointer(page,'pointerup',2,650,160);
 expect((await state(page)).pitch).toBeGreaterThan(before);
 await page.locator('#immersive').click();await expect(page.locator('#menu')).toBeHidden();await expect(page.locator('#immersiveExit')).toBeVisible();
 await page.locator('#immersiveExit').click();await expect(page.locator('#menu')).toBeVisible();
 await page.reload();await expect(page.locator('#loading')).toHaveCount(0);await expect(page.locator('#invert')).toHaveAttribute('aria-pressed','true');
});
for(const [from,to,label] of [[0,1,'↑ Stairs up'],[1,0,'↓ Stairs down']] as const){
test('stairs traverse '+from+' to '+to,async({page})=>{
 test.setTimeout(120000);
 await page.locator('[data-quality=performance]').click();
 await page.locator('[data-floor="'+from+'"]').click();
 await page.getByRole('button',{name:label,exact:true}).click();
 await page.keyboard.down('w');
 try{await expect.poll(async()=> (await state(page)).floor,{timeout:90000}).toBe(to)}finally{await page.keyboard.up('w')}
});
}
test('day/night and lights controls update and persist',async({page})=>{
 await page.locator('[data-hour="22"]').click();await expect(page.locator('#timeLabel')).toHaveText('10:00 PM');expect((await state(page)).timeHour).toBe(22);
 await page.locator('#lights').click();expect((await state(page)).lightMode).toBe('on');
 await page.reload();await expect(page.locator('#loading')).toHaveCount(0);
 expect((await state(page)).timeHour).toBe(22);expect((await state(page)).lightMode).toBe('on');
});

test('normal viewer starts compact and options can be reopened',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#loading')).toHaveCount(0);
 await expect(page.locator('#menu')).toHaveClass(/collapsed/);
 await expect(page.locator('#hide')).toHaveAttribute('aria-expanded','false');
 await page.locator('#hide').click();
 await expect(page.locator('#hide')).toHaveAttribute('aria-expanded','true');
 await page.locator('#graphics').click();
 await expect(page.locator('header details')).toHaveAttribute('open','');
 await page.locator('#closeGraphics').click();
 await expect(page.locator('header details')).not.toHaveAttribute('open','');
});

test('asset streaming follows floor visibility and counts every request exactly once',async({page})=>{
 await expect.poll(async()=> (await state(page)).stream?.visible).toEqual([1]);
 await page.locator('[data-floor="0"]').click();
 await expect.poll(async()=> (await state(page)).stream?.visible).toEqual([0]);
 await page.locator('[data-floor="all"]').click();
 await expect.poll(async()=> (await state(page)).stream?.visible).toEqual([0,1,2]);
 await expect.poll(async()=> (await state(page)).stream?.loading).toBe(0);
 const s=(await state(page)).stream!;
 expect(s.ready+s.failed+s.queued+s.loading).toBe(s.total);
 expect(s.queued).toBe(0);
});


test('foliage LOD diagnostics coexist with floor streaming', async({page})=>{
 await expect.poll(async()=> (await state(page)).assets.foliage).toMatch(/\d+ near \/ \d+ far/);
 await page.locator('[data-quality=performance]').click();
 await expect.poll(async()=> (await state(page)).quality).toBe('performance');
 const low=await state(page);
 expect(low.stream?.visible).toEqual([1]);
 expect(low.assets.foliage).toMatch(/leaf triangles before frustum culling/);
 await page.locator('[data-floor="all"]').click();
 await expect.poll(async()=> (await state(page)).stream?.visible).toEqual([0,1,2]);
 await expect.poll(async()=> (await state(page)).assets.foliage).toMatch(/leaf triangles before frustum culling/);
});


test('local reflection probes are gated by walkthrough and Ultra mode',async({page})=>{
 await page.locator('[data-quality=balanced]').click();
 await page.locator('[data-mode=walk]').click();
 await expect.poll(async()=> (await state(page)).assets.reflections).toMatch(/Off/);
 await page.locator('[data-quality=ultra]').click();
 await expect.poll(async()=> (await state(page)).assets.reflections,{timeout:30000}).toMatch(/Local probe|Unavailable/);
 await page.locator('[data-quality=balanced]').click();
 await expect.poll(async()=> (await state(page)).assets.reflections).toMatch(/Off/);
});


test('seasonal date changes solar altitude and persists',async({page})=>{
 await page.locator('[data-hour="13"]').click();
 await page.locator('#solarDate').fill('2026-06-21');
 await expect.poll(async()=> (await state(page)).solar?.altitudeDeg).toBeGreaterThan(64);
 await page.locator('#solarDate').fill('2026-12-21');
 await expect.poll(async()=> (await state(page)).solar?.altitudeDeg).toBeLessThan(22);
 await expect(page.locator('#sunsetPreset')).toHaveAttribute('data-hour','16.25');
 await page.reload();await expect(page.locator('#loading')).toHaveCount(0);
 expect((await state(page)).solarDate).toBe('2026-12-21');
});


test('walkthrough enables proximity streaming and overview restores eager loading',async({page})=>{
 await page.locator('[data-mode=walk]').click();
 await expect.poll(async()=> (await state(page)).stream?.focused).toBe(true);
 await page.locator('[data-floor="0"]').click();
 await expect.poll(async()=> (await state(page)).stream?.visible).toEqual([0]);
 expect((await state(page)).stream?.focused).toBe(true);
 await page.locator('[data-floor="all"]').click();
 await expect.poll(async()=> (await state(page)).stream?.focused).toBe(false);
 await expect.poll(async()=> (await state(page)).stream?.queued).toBe(0);
 expect((await state(page)).stream?.deferred).toBe(0);
});


test('packaged furniture is evicted on a hidden floor and reloaded in overview',async({page})=>{
 const packaged=await page.evaluate(async()=>{
  try{const r=await fetch('/engine-assets/catalog.json');if(!r.ok)return false;const c=await r.json();return ['SheenWoodLeatherSofa','SheenChair'].every(k=>c.assets?.[k]?.state==='bundled')}catch{return false}
 });
 expect(packaged,'Required packaged GLBs are missing from the tested build; run npm run assets:strict and rebuild').toBe(true);
 await expect.poll(async()=> (await state(page)).stream?.ready,{timeout:30000}).toBe(2);
 await page.locator('[data-mode=walk]').click();
 await page.locator('[data-floor="0"]').click();
 await expect.poll(async()=> (await state(page)).stream?.ready).toBe(0);
 await expect.poll(async()=> (await state(page)).stream?.evicted).toBeGreaterThanOrEqual(2);
 await page.locator('[data-floor="all"]').click();
 await expect.poll(async()=> (await state(page)).stream?.ready,{timeout:30000}).toBe(2);
 expect((await state(page)).stream?.failed).toBe(0);
});


test('baked diffuse lightmaps bind on daylight and disable at night or after repaint',async({page})=>{
 await page.locator('[data-hour="13"]').click();
 await expect.poll(async()=> (await state(page)).assets.lightmaps).toBe('6 of 6 active · diffuse sky bake');
 await page.locator('[data-hour="22"]').click();
 await expect.poll(async()=> (await state(page)).assets.lightmaps).toBe('0 of 6 active · diffuse sky bake');
 await page.locator('[data-hour="13"]').click();await page.locator('[data-color="#a4ad92"]').click();
 await expect.poll(async()=> (await state(page)).assets.lightmaps).toBe('4 of 6 active · diffuse sky bake');
 await page.locator('[data-color="#e8e3d8"]').click();
 await expect.poll(async()=> (await state(page)).assets.lightmaps).toBe('6 of 6 active · diffuse sky bake');
});
 
test('seasonal sun, baked lighting and proximity streaming coexist',async({page})=>{
 await page.locator('[data-hour="13"]').click();
 await page.locator('#solarDate').fill('2026-12-21');
 await expect.poll(async()=> (await state(page)).solar?.altitudeDeg).toBeLessThan(22);
 await expect.poll(async()=> (await state(page)).assets.lightmaps).toBe('6 of 6 active · diffuse sky bake');
 await page.locator('[data-mode=walk]').click();
 await expect.poll(async()=> (await state(page)).stream?.focused).toBe(true);
 await page.locator('[data-hour="22"]').click();
 await expect.poll(async()=> (await state(page)).assets.lightmaps).toBe('0 of 6 active · diffuse sky bake');
 expect((await state(page)).stream?.focused).toBe(true);
});
