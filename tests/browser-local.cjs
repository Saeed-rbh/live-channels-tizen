// Run in a fresh Chromium profile. Intercept the preview in the debugging pipe
// so the suite needs no HTTP server, open debug port, or external streams.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const runSmoke=require('./browser-smoke.cjs');
const app=path.resolve(process.argv[2]||'LiveChannels');
const browser=process.env.CHROME_BIN||[
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'
].find(p=>fs.existsSync(p));
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};

function connect(proc,errors){
  let sequence=0,buffer='';
  const pending=new Map();
  function fail(error){
    for(const request of pending.values()){
      clearTimeout(request.timer);
      request.reject(error);
    }
    pending.clear();
  }
  proc.once('exit',code=>fail(Error('Chromium exited with code '+code)));
  proc.once('error',fail);
  proc.stdio[3].on('error',fail);
  proc.stdio[4].on('error',fail);
  function send(method,params={},sessionId){
    return new Promise((resolve,reject)=>{
      const id=++sequence;
      if(!proc.stdio[3].writable)return reject(Error('Chromium connection closed'));
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Timeout calling '+method));},30000);
      pending.set(id,{resolve,reject,timer});
      proc.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  function route({requestId,request},sessionId){
    const u=new URL(request.url);
    const name=u.pathname==='/'?'index.html':u.pathname.slice(1);
    const file=path.resolve(app,name);
    const type=types[path.extname(file)];
    const mock=name==='$WEBAPIS/webapis/webapis.js';
    if(u.origin!=='http://127.0.0.1:9807'||!file.startsWith(app+path.sep)||!type||(!mock&&!fs.existsSync(file))){
      return send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'},sessionId);
    }
    return send('Fetch.fulfillRequest',{requestId,responseCode:200,
      responseHeaders:[{name:'Content-Type',value:type}],
      body:mock?'':fs.readFileSync(file).toString('base64')
    },sessionId);
  }
  proc.stdio[4].setEncoding('utf8').on('data',chunk=>{
    buffer+=chunk;
    let end;
    while((end=buffer.indexOf('\0'))!==-1){
      const msg=JSON.parse(buffer.slice(0,end));
      buffer=buffer.slice(end+1);
      const request=pending.get(msg.id);
      if(request){
        pending.delete(msg.id);
        clearTimeout(request.timer);
        if(msg.error)request.reject(Error(msg.error.message));
        else request.resolve(msg.result);
      }else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails);
      else if(msg.method==='Fetch.requestPaused')route(msg.params,msg.sessionId).catch(e=>errors.push(e.message));
    }
  });
  return send;
}

async function checkStorage(call,mode){
  // The mock AVPlay setup registered by runSmoke runs before this script.
  const {identifier}=await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.failureMode=${JSON.stringify(mode)};
    window.originalGet=localStorage.getItem.bind(localStorage);
    window.beforeFavorites='[{"name":"Original","group":"Test","url":"https://sample.test/previous"}]';
    localStorage.setItem('live-channels-favorites',beforeFavorites);
    function denied(){throw Error('Storage denied');}
    if(failureMode==='getter')Object.defineProperty(window,'localStorage',{get:denied});
    else Storage.prototype.getItem=denied;
  `});
  await call('Page.navigate',{url:'http://127.0.0.1:9807/?storage='+mode});
  try{
    for(let retry=0;retry<100;retry++){
      await new Promise(resolve=>setTimeout(resolve,50));
      const {result}=await call('Runtime.evaluate',{expression:'window.failureMode==='+JSON.stringify(mode)+'&&!!window.featureUI'});
      if(result.value)break;
      if(retry===99)throw Error('App did not launch under storage failure: '+mode);
    }
    const {result,exceptionDetails}=await call('Runtime.evaluate',{returnByValue:true,awaitPromise:true,expression:`(async()=>{
      document.querySelector('[data-home="org"]').click();
      document.querySelector('#favorite-channel').click();
      document.querySelector('.channel').click();
      await new Promise(r=>setTimeout(r,350));
      document.querySelector('#back').click();
      return {warning:!document.querySelector('#temporary-session').hidden,
        saved:liveApp.favorites().length,recent:liveApp.recent().length,
        intact:originalGet('live-channels-favorites')===beforeFavorites,
        sources:originalGet('live-channels-preferred-sources')};
    })()`});
    assert(!exceptionDetails,JSON.stringify(exceptionDetails));
    assert.deepEqual(result.value,{warning:true,saved:1,recent:1,intact:true,sources:null});
    console.log('STORAGE',mode,'passed');
  }finally{await call('Page.removeScriptToEvaluateOnNewDocument',{identifier});}
}

async function main(){
  assert(browser,'Set CHROME_BIN to your Chrome or Chromium executable');
  assert(fs.existsSync(path.join(app,'index.html')),'Expected a LiveChannels app directory');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'live-channels-test-'));
  const proc=spawn(browser,['--headless','--disable-background-networking','--disable-extensions',
    '--no-first-run','--no-default-browser-check','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
    {stdio:['ignore','ignore','pipe','pipe','pipe']});
  let stderr='';
  proc.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-2000);});
  const errors=[],send=connect(proc,errors);
  const exited=once(proc,'exit').catch(()=>{});
  try{
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const call=(method,params)=>send(method,params,sessionId);
    await call('Fetch.enable',{patterns:[{urlPattern:'*'}]});
    await runSmoke(call,errors);
    await call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
    for(const mode of ['getter','read'])await checkStorage(call,mode);
    assert.deepEqual(errors,[]);
  }catch(error){
    if(stderr)console.error(stderr);
    throw error;
  }finally{
    if(proc.pid&&proc.exitCode===null&&proc.signalCode===null){
      const timeout=setTimeout(()=>proc.kill('SIGKILL'),5000);
      await send('Browser.close').catch(()=>{});
      await exited;
      clearTimeout(timeout);
    }
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:4});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
