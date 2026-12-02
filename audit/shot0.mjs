import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', headless: true });
for (const [n,w,h] of [['phone',390,844],['desktop',1440,900]]) {
  const p = await b.newPage({ viewport:{width:w,height:h}, deviceScaleFactor:1 });
  const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); p.on('requestfailed',r=>errs.push('FAILED '+r.url()));
  const t0=Date.now(); await p.goto('http://localhost:8080/',{waitUntil:'load'}); 
  await p.waitForTimeout(7000);
  console.log(n,'load+first frame ms:',Date.now()-t0,'errors:',errs.slice(0,5));
  await p.screenshot({path:`shots/00_signin_${n}.png`});
  await p.close();
}
await b.close();
