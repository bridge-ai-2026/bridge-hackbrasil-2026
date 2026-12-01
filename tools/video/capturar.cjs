const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { performance } = require('node:perf_hooks');
const prod = path.resolve(process.env.BRIDGE_VIDEO_WORK);
const out = path.resolve(process.env.BRIDGE_VIDEO_OUT);
const { chromium } = require(process.env.BRIDGE_PLAYWRIGHT || path.join(prod, 'deps/node_modules/playwright-core'));
const repo = path.resolve(process.argv[2]);
const shots = path.join(prod,'quadros');
const W = 1920, H = 930;
const marker = '<span class="mark"><i></i><i></i><i></i></span>';
const style = '<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{background:#123d2e;color:#f9f8ec;font-family:Segoe UI,Arial,sans-serif}.art{height:100%;position:relative;padding:70px 95px;overflow:hidden;background:radial-gradient(ellipse at 92% 92%,#315941 0%,#173e31 43%,#123a2c 77%)}.head{display:flex;align-items:center;justify-content:space-between}.brand{display:flex;align-items:center;gap:18px;font:600 55px Georgia;letter-spacing:-3px}.mark{display:inline-flex;align-items:end;gap:5px;width:46px;height:48px;transform:skew(-12deg)}.mark i{width:12px;background:#d5eba5;border-radius:2px}.mark i:nth-child(1){height:22px}.mark i:nth-child(2){height:42px}.mark i:nth-child(3){height:32px}.tag{font:600 22px Consolas,monospace;text-transform:uppercase;letter-spacing:2px;color:#d8e5d2}.line{height:1px;background:#789181;margin:37px 0}.hero{margin:100px 0 0;max-width:1320px;position:relative;z-index:1}.kicker{font:600 21px Consolas,monospace;text-transform:uppercase;letter-spacing:4px;color:#d7eab7}.hero h1{font:normal 124px/1.04 Georgia,serif;letter-spacing:-7px;margin:24px 0 38px}.hero p{font:400 34px/1.4 Segoe UI,Arial,sans-serif;color:#d6e4d5;margin:0;max-width:1080px}.rails{width:38%;height:65%;position:absolute;bottom:-2px;right:0;opacity:.19;display:flex;gap:24px;align-items:end;transform:skew(-13deg)}.rails i{border:1px solid #d8eab7;width:23%;background:linear-gradient(#b7d29211,#9ac67a50);height:40%}.rails i:nth-child(2){height:88%}.rails i:nth-child(3){height:64%}.cmd{display:inline-block;margin-top:42px;border:1px solid #8aa98b;border-radius:9px;background:#173c2c;padding:15px 23px;color:#d8eab7;font:23px Consolas,monospace}.light{background:#f4f4e9;color:#173e30}.light .head,.light .tag,.light .kicker{color:#385542}.codebox{display:grid;grid-template-columns:1fr 1.05fr;gap:80px;align-items:start;margin-top:65px}.codebox h1{font:normal 76px/1.08 Georgia;margin:22px 0 24px;letter-spacing:-4px}.codebox p{font-size:28px;line-height:1.45;max-width:550px}.codebox pre{margin:0;border-radius:10px;background:#183b2e;color:#e9f2dc;padding:32px;font:23px/1.55 Consolas,monospace;white-space:pre-wrap}.light .line{background:#ccd3c2}</style>';
const head=(tag)=>'<div class="head"><div class="brand">'+marker+'Bridge</div><div class="tag">'+tag+'</div></div><div class="line"></div>';
const safe=(s)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const html=(s)=>'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Bridge · Hack Brasil 2026</title>'+style+'<body>'+s+'</body></html>';
function card(final=false) {
  const link=process.env.BRIDGE_PUBLIC_DEMO;
  const access=link?'Demonstração pública · '+safe(link):'Executar a demonstração local · npm start';
  return html('<main class="art">'+head('Hack Brasil 2026')+'<div class="rails" aria-hidden="true"><i></i><i></i><i></i></div><section class="hero"><div class="kicker">'+(final?'Permanência estudantil':'Acesso à educação')+'</div><h1>'+(final?'Do sinal ao apoio.':'Permanência<br>estudantil.')+'</h1><p>'+(final?'Bridge · Inteligência de Permanência Acadêmica':'Quem acompanha uma atividade de laboratório que ficou para trás?')+'</p>'+(final?'<div class="cmd">'+access+'</div>':'')+'</section></main>');
}
function jsonView(item,filename) {
  return html('<main class="art light">'+head('Leitura do arquivo exportado')+'<section class="codebox"><div><span class="kicker">Auditoria da turma</span><h1>O registro do<br>encerramento.</h1><p>'+safe(filename)+'<br><small>Último evento do CASO-001</small></p></div><pre>'+safe(JSON.stringify(item,null,2))+'</pre></section></main>');
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const wait=async(page,selector)=>page.locator(selector).waitFor({state:'visible',timeout:5000});
async function main(){
  fs.mkdirSync(shots,{recursive:true});
  fs.mkdirSync(out,{recursive:true});
  const {createDemoServer}=await import(pathToFileURL(path.join(repo,'server.mjs')).href);
  const server=createDemoServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port+'/';
  const chrome=process.env.BRIDGE_CHROME || path.join(process.env.ProgramFiles,'Google','Chrome','Application','chrome.exe');
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,args:['--disable-extensions','--hide-scrollbars','--no-first-run','--force-color-profile=srgb']});
    const context=await browser.newContext({viewport:{width:W,height:H},locale:'pt-BR',acceptDownloads:true});
    const page=await context.newPage();
    const cdp=await context.newCDPSession(page);
    const timeline=JSON.parse(fs.readFileSync(path.join(prod,'tempos.json'),'utf-8'));
    const manifest={};
    let active=null, last=-1000, id=0;
    function persist(data,at) {
      if(!active)return;
      const file='quadros/'+active.key+'-'+String(id++).padStart(5,'0')+'.jpg';
      fs.writeFileSync(path.join(prod,file),data);
      manifest[active.key].push({at,file});
    }
    cdp.on('Page.screencastFrame',ev=>{
      cdp.send('Page.screencastFrameAck',{sessionId:ev.sessionId}).catch(()=>{});
      if(!active || !active.motion)return;
      const now=performance.now();
      if(now-last<82)return;
      last=now;
      persist(Buffer.from(ev.data,'base64'),active.offset+(now-active.clock)/1000);
    });
    const snap=async(at)=>persist(await page.screenshot({type:'jpeg',quality:95}),at);
    const begin=async(key)=>{
      manifest[key]=[];
      active={key,offset:0,clock:performance.now(),motion:false};
      await snap(0);
    };
    const segment=async(fraction,fn)=>{
      const t=timeline.scenes[active.key];
      active.offset=fraction*(t.end-t.start); active.clock=performance.now(); active.motion=true; last=-1000;
      await fn();
      await sleep(180);
      active.motion=false;
      await snap(active.offset+(performance.now()-active.clock)/1000);
    };
    let pointer={x:1100,y:290};
    const pointerScript=()=>{
      const p=document.createElement('div'); p.id='av-cursor';
      Object.assign(p.style,{position:'fixed',top:'0px',left:'0px',width:'32px',height:'32px',zIndex:'2147483647',pointerEvents:'none',opacity:'0',filter:'drop-shadow(0 2px 3px #15332755)'});
      p.innerHTML='<svg width="32" height="32" viewBox="0 0 32 32"><path d="M3 2L5 25L11 18L17 28L22 25L16 16L25 15Z" fill="#173e2d" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>';
      document.documentElement.append(p);
      document.addEventListener('mousemove',e=>{p.style.opacity='1';p.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)';});
      document.addEventListener('pointerdown',e=>{const ring=document.createElement('div'); Object.assign(ring.style,{position:'fixed',left:(e.clientX-15)+'px',top:(e.clientY-15)+'px',width:'30px',height:'30px',pointerEvents:'none',zIndex:'2147483646',border:'4px solid #679b3f',borderRadius:'50%'});document.documentElement.append(ring);ring.animate([{transform:'scale(.5)',opacity:.9},{transform:'scale(2)',opacity:0}],{duration:500}).finished.then(()=>ring.remove());});
    };
    const move=async(x,y)=>{
      const from=pointer;
      for(let i=1;i<=9;i++){
        const mix=i/9,curve=mix*mix*(3-2*mix);
        await page.mouse.move(from.x+(x-from.x)*curve,from.y+(y-from.y)*curve); await sleep(40);
      }
      pointer={x,y};
    };
    const over=async(selector,click=false)=>{
      const loc=page.locator(selector).first(); await loc.scrollIntoViewIfNeeded();
      const b=await loc.boundingBox(); if(!b)throw Error('Controle ausente '+selector);
      await move(b.x+b.width*.53,b.y+b.height*.55);
      if(click){ await page.mouse.down(); await sleep(110); await page.mouse.up(); await sleep(220); }
    };
    const state=async(word)=>{
      const text=await page.locator('.case-meta').innerText();
      if(!text.includes(word))throw Error('Estado esperado '+word+', encontrado '+text);
    };
    const screen=async(contents)=>{await page.setContent(contents,{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);};
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:95,maxWidth:W,maxHeight:H,everyNthFrame:1});
    await screen(card(false)); await begin('open');
    await page.goto(url); await wait(page,'#import-sample');
    await page.evaluate(()=>document.body.style.zoom='1.20');
    await page.evaluate(pointerScript);
    await begin('overview');
    await segment(.52,()=>over('#open-csv'));
    await begin('import');
    await segment(.025,()=>over('#open-csv',true));
    const csv=fs.readFileSync(path.join(repo,'sample.csv'),'utf8').trim();
    await segment(.22,async()=>{await page.locator('#csv-content').fill(csv);});
    await segment(.67,async()=>{await over('#csv-form button[type=submit]',true);await wait(page,'[data-case="CASO-001"]');});
    await begin('priority');
    await segment(.05,async()=>{await over('[data-case="CASO-001"]',true);await page.evaluate(()=>window.scrollTo({top:170,behavior:'smooth'}));await sleep(500);});
    await segment(.56,()=>over('.case-body .note'));
    await page.screenshot({path:path.join(prod,'ficha-real.jpg'),type:'jpeg',quality:94});
    await begin('approve');
    await segment(.09,()=>over('[data-action=approve]'));
    await segment(.56,async()=>{await over('[data-action=approve]',true);await state('Aprovado');});
    await begin('assign'); await segment(.18,async()=>{await over('[data-action=assign]',true);await state('Equipe atribuída');});
    await begin('offer');
    await segment(.08,async()=>{await over('#action-value');await page.locator('#action-value').selectOption('transporte');});
    await segment(.35,async()=>{await over('[data-action=offer]',true);await state('Oferta registrada');});
    await begin('reply');
    await segment(.08,()=>over('#action-value'));
    await segment(.41,async()=>{await page.locator('#action-value').selectOption('aceito');await over('[data-action=return]',true);await state('Retorno registrado');});
    await begin('close');
    await segment(.23,async()=>{await over('[data-action=close]',true);await state('Encerrado');});
    await segment(.62,async()=>{await page.evaluate(()=>window.scrollTo({top:0,behavior:'smooth'}));await sleep(500);await over('#n-done');});
    await begin('history');
    await segment(.02,async()=>{await over('[data-tab=history]',true);await wait(page,'.timeline');await page.locator('.timeline').evaluate(e=>e.scrollIntoView({block:'center',behavior:'smooth'}));await sleep(550);});
    if(await page.locator('.timeline li').count()!==6) throw Error('Esperava seis eventos do caso.');
    await segment(.61,()=>over('.timeline li:last-child'));
    await begin('export'); let download;
    await segment(.025,async()=>{const pending=page.waitForEvent('download');await over('#export',true);download=await pending;});
    const auditFile=path.join(prod,'auditoria-gravada.json');await download.saveAs(auditFile);
    const audit=JSON.parse(fs.readFileSync(auditFile,'utf8'));
    const selected=audit.filter(x=>x.caseId==='CASO-001'), closed=selected.find(x=>x.type==='close');
    if(!closed||!selected.find(x=>x.type==='offer'&&x.value==='transporte'))throw Error('Arquivo exportado diverge da demonstração');
    await segment(.35,async()=>{await screen(jsonView(closed,download.suggestedFilename()));});
    await screen(card(true)); await begin('end'); active=null;
    await cdp.send('Page.stopScreencast');
    fs.writeFileSync(path.join(prod,'captura.json'),JSON.stringify(manifest,null,2));
    fs.writeFileSync(path.join(prod,'execucao.json'),JSON.stringify({source:'Interface local da edição Hack Brasil 2026',download:download.suggestedFilename(),eventsInCase:selected.map(x=>x.type),classSize:csv.split(/\r?\n/).length-1,totalEvents:audit.length,frames:id,publicUrl:process.env.BRIDGE_PUBLIC_DEMO||null},null,2));
    // Thumbnail uses pixels captured from the running case.
    await page.setViewportSize({width:1280,height:720});
    const shot=fs.readFileSync(path.join(prod,'ficha-real.jpg')).toString('base64');
    await screen(html('<main class="art" style="padding:48px 58px">'+head('Hack Brasil 2026')+'<section style="position:relative;z-index:2;margin-top:80px"><div class="kicker">Acesso à educação</div><h1 style="font:normal 77px/1.02 Georgia;letter-spacing:-4px;margin:22px 0 26px">Permanência<br>estudantil.</h1><p style="font-size:28px;margin:0;color:#d6e7cc">Do sinal ao apoio.</p></section><div style="position:absolute;right:-140px;top:195px;width:765px;height:449px;border:9px solid #dce8cb;border-radius:12px;box-shadow:0 15px 32px #09291faa;overflow:hidden;transform:rotate(-3deg);background:#f8f8ef"><img alt="" style="width:100%;height:100%;object-fit:cover;object-position:50% 45%" src="data:image/jpeg;base64,'+shot+'"></div></main>'));
    await page.screenshot({path:path.join(out,'BRIDGE_HACKBRASIL_THUMBNAIL.png')});
    console.log('Captura real concluída:',id,'quadros,',selected.length,'eventos do caso,',audit.length,'eventos exportados.');
  } finally { if(browser)await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});