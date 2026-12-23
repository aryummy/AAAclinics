// Redraws public/img/head. First copy tools/lab.astro to src/pages, start the dev server, and install playwright-core. Run from the project folder, then remove the copy.
import {chromium} from 'playwright-core';import {createRequire} from 'node:module';const sharp=createRequire(process.cwd()+'/package.json')('sharp');
const O='./public/img/head/';const A={y:-.02,scale:1.1};
const S={front:[{...A,y:-.02,yaw:0}],ligaments:[{...A,yaw:.8,hollow:.6,sag:1,lig:1}],volume:[{...A,yaw:.64,hollow:.5,sag:1,vol:1}],lift:[{...A,yaw:.7,lift:1,sag:0}],sheet:[{...A,yaw:.7,hollow:.4,sag:.6,open:1,lig:1}],aged:[{...A,yaw:-.45,hollow:1,sag:1}]};
import {mkdirSync} from 'node:fs';mkdirSync(O,{recursive:true});
const b=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']});const p=await b.newPage({viewport:{width:900,height:1000}});
for(const [n,[s,f]] of Object.entries(S)){if(process.env.ONLY&&!process.env.ONLY.split(',').includes(n))continue;await p.goto('http://localhost:4321/lab/?s='+encodeURIComponent(JSON.stringify(s))+(f?'&f='+encodeURIComponent(JSON.stringify(f)):''));await p.waitForFunction(()=>document.title=='ok');await p.waitForTimeout(300);const buf=await p.screenshot({omitBackground:true});await sharp(buf).webp({quality:84}).toFile(O+n+'.webp');}
await b.close();
