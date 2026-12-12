const {chromium}=require('/opt/npm-tools/node_modules/playwright');
const path=require('path');
const URL='file://'+path.resolve(__dirname,'index.html');
const log=[];const errs=[];
const ok=(n,c)=>{log.push((c?'PASS':'FAIL')+' — '+n);if(!c)process.exitCode=1};

(async()=>{
  const b=await chromium.launch();
  const ctx=await b.newContext({viewport:{width:1280,height:900}});
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push('pageerror: '+e.message));
  p.on('console',m=>{if(m.type()==='error'&&!/supabase|net::|Failed to load/i.test(m.text()))errs.push('console: '+m.text())});
  await p.goto(URL);

  await p.waitForSelector('[data-boot="local"]');
  ok('welcome screen shows',await p.isVisible('text=scientific second brain'));
  await p.click('[data-boot="local"]');
  await p.waitForSelector('.shell');
  ok('dashboard loads in local mode',await p.isVisible('text=Good'));
  ok('empty state offers demo',await p.isVisible('[data-act="demo"]'));

  await p.click('[data-act="demo"]');
  await p.waitForSelector('.tabs');
  ok('demo opens a page',(await p.textContent('h1')).includes('Digital PCR'));
  ok('demo page has tabs',(await p.$$('.tab')).length>=3);
  ok('reading mode renders callout',await p.isVisible('.callout'));

  const tabs=await p.$$('.tab');
  await tabs[1].click();
  await p.waitForTimeout(200);
  ok('second tab shows its own blocks',(await p.textContent('body')).includes('Partitioning'));

  await p.click('[data-act="mode"]');
  await p.waitForSelector('.blocks.edit');
  ok('edit mode shows block toolbar',await p.isVisible('.blk .bar'));
  await p.click('[data-addblock][data-type="paragraph"]');
  await p.waitForTimeout(150);
  const tas=await p.$$('.blk textarea');
  await tas[tas.length-1].fill('Partition volume variation matters at low concentration.');
  await p.waitForTimeout(1400);
  ok('save pill reports saved',/saved/i.test(await p.textContent('#savepill')));

  await p.click('.wrap [data-pagemenu]');
  await p.click('[data-mi="ren"]');
  await p.fill('.sheet input[name="v"]','Digital PCR (dPCR)');
  await p.click('.sheet form button.btn:not(.ghost)');
  await p.waitForTimeout(400);
  const titleVal=await p.inputValue('input[data-pagefield="title"]').catch(()=>'');
  ok('rename shows in the page header',titleVal.includes('dPCR'));

  await p.click('[data-act="newtab"]');
  await p.fill('.sheet input[name="v"]','Protocols');
  await p.click('.sheet form button.btn:not(.ghost)');
  await p.waitForTimeout(400);
  ok('new tab appears',(await p.textContent('.tabs')).includes('Protocols'));

  await p.reload();
  await p.waitForSelector('.shell');
  ok('still in local mode after reload',await p.isVisible('.side'));
  let bodyTxt=await p.textContent('body');
  ok('renamed page survived reload',bodyTxt.includes('dPCR'));
  ok('new tab survived reload',bodyTxt.includes('Protocols'));
  const stored=await p.evaluate(()=>localStorage.getItem('bk.local')||'');
  ok('typed text survived reload (in stored data)',stored.includes('Partition volume variation'));
  const tabBtns=await p.$$('.tab');
  for(const tb of tabBtns){if((await tb.textContent()).includes('Scientific principles')){await tb.click();break}}
  await p.waitForTimeout(300);
  ok('typed text shows on its own tab',(await p.textContent('.wrap')).includes('Partition volume variation'));

  await p.fill('#q','Poisson');
  await p.waitForTimeout(900);
  const hit=await p.$('.hit');
  ok('search returns a hit',!!hit);
  if(hit){await hit.click();await p.waitForTimeout(400);
    const hv=await p.inputValue('input[data-pagefield="title"]').catch(()=>'');
    const hh=hv||await p.textContent('.wrap h1').catch(()=>'');
    ok('search hit opens the right page',String(hh).includes('dPCR'))}

  await p.click('[data-act="connect"]').catch(()=>{});
  await p.waitForTimeout(300);
  if(await p.isVisible('#pickok')){
    await p.selectOption('#pickr','explains');
    await p.fill('#pickd','Check the link shows up both ways.');
    await p.click('#pickok');
    await p.waitForTimeout(400);
    ok('connection created',(await p.textContent('body')).includes('Explains'))}
  else ok('connection dialog opened',false);

  await p.click('[data-act="newcol"]');
  await p.fill('.sheet input[name="v"]','Bioprocessing');
  await p.click('.sheet form button.btn:not(.ghost)');
  await p.waitForTimeout(400);
  ok('collection page opens',(await p.textContent('h1')).includes('Bioprocessing'));
  await p.click('.wrap [data-colmenu]');
  await p.click('[data-mi="sub"]');
  await p.fill('.sheet input[name="v"]','Filtration');
  await p.click('.sheet form button.btn:not(.ghost)');
  await p.waitForTimeout(400);
  ok('subcollection created',(await p.textContent('body')).includes('Filtration'));

  await p.click('.wrap [data-colmenu]');
  await p.click('[data-mi="del"]');
  await p.click('[data-confirm]');
  await p.waitForTimeout(400);
  await p.goto(URL+'#/trash');await p.waitForTimeout(500);
  ok('deleted collection is in the trash',(await p.textContent('body')).includes('Bioprocessing'));
  await p.click('[data-restore]');
  await p.waitForTimeout(400);
  ok('restore empties it from the trash',!(await p.textContent('.wrap')).includes('Bioprocessing'));

  await p.goto(URL+'#/settings');await p.waitForTimeout(400);
  await p.selectOption('[data-set="theme"]','dark');
  await p.waitForTimeout(300);
  ok('dark theme applies',(await p.getAttribute('html','data-theme'))==='dark');
  await p.selectOption('[data-set="theme"]','auto');
  await p.goto(URL+'#/settings/data');await p.waitForTimeout(400);
  const dl=p.waitForEvent('download',{timeout:6000}).catch(()=>null);
  await p.click('[data-act="export"]');
  ok('backup downloads',!!(await dl));

  await p.goto(URL+'#/library');await p.waitForTimeout(400);
  ok('library renders',(await p.textContent('body')).includes('Knowledge Library'));

  await p.setViewportSize({width:390,height:844});
  await p.waitForTimeout(500);
  ok('mobile shows the quick-add button',await p.isVisible('.fab'));
  await p.click('[data-act="toggleside"]');
  await p.waitForTimeout(400);
  ok('sidebar slides out on mobile',await p.isVisible('.side.open'));

  await b.close();
  console.log(log.join('\n'));
  console.log(errs.length?'\nJS ERRORS:\n'+errs.join('\n'):'\nNo JS errors.');
})();
