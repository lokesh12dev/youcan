import { chromium } from 'playwright-core';
import fs from 'fs';
const role = process.argv[2]; // client|trainer|owner
const creds = { client:['lokesh@forgefitness.app'], trainer:['trainer@forgefitness.app'], owner:['owner@forgefitness.app'] }[role];
const tabs = ['home','exercises','learn','space','settings'];
const b = await chromium.launch({ channel:'chrome', headless:true });
const p = await b.newPage({ viewport:{width:390,height:844} }); p.on('close',()=>console.log('PAGE CLOSED at',cur)); p.on('crash',()=>console.log('PAGE CRASHED at',cur)); b.on('disconnected',()=>console.log('BROWSER DISCONNECTED at',cur));
const calls=[]; const errs=[];
p.on('request', r=>{ const u=r.url(); if(u.includes(':3030')&&!u.includes('/media/')) calls.push({tab:cur,m:r.method(),u:u.replace('http://localhost:3030',''),auth:!!r.headers()['authorization']}); });
p.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,160)); });
let cur='login';
await p.goto('http://localhost:8080/'); await p.waitForTimeout(6000);
// type credentials
await p.mouse.click(195,380); await p.keyboard.press('Meta+A'); await p.keyboard.type(creds[0]);
await p.mouse.click(195,440); await p.keyboard.press('Meta+A'); await p.keyboard.type('Forge@123');
await p.mouse.click(195,496); cur='post-login'; await p.waitForTimeout(3500);
const snap = async (name)=>{ await p.screenshot({path:`shots/${role}_${name}.png`}); };
for (let i=0;i<5;i++){
  cur=tabs[i];
  await p.setViewportSize({width:390,height:844}); await p.waitForTimeout(700);
  console.log('tab',tabs[i]); await p.mouse.click(39+78*i, 812); await p.waitForTimeout(2500);
  await snap(`${tabs[i]}_phone`);
  await p.mouse.move(195,500); await p.mouse.wheel(0,700); await p.waitForTimeout(700); await snap(`${tabs[i]}_phone_scrolled`);
  await p.setViewportSize({width:1440,height:900}); await p.waitForTimeout(1500);
  await snap(`${tabs[i]}_desktop`);
}
fs.writeFileSync(`shots/${role}_network.json`, JSON.stringify({calls,errs},null,1));
const byTab={}; for(const c of calls){ (byTab[c.tab] ||= []).push(`${c.m} ${c.u.split('?')[0]} auth=${c.auth}`);} 
console.log(role,'API calls by tab:'); for(const k in byTab) console.log(' ',k,[...new Set(byTab[k])].slice(0,8)); console.log(' console errors:',errs.length, errs.slice(0,3));
await b.close();
