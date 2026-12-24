const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
function fixture(sharedStorage, clock) {
  const storage=sharedStorage||{};
  const nodes = { 'av-surface': {hidden:true}, 'browser-video': {hidden:true,pause(){},load(){},removeAttribute(){},play(){return Promise.resolve();}} };
  const timers = new Map(); let sequence=0, request;
  const instances=[], requests=[];
  class Hls { constructor(){this.events={};instances.push(this);} on(e,f){this.events[e]=f;} loadSource(url){this.url=url;} attachMedia(v){this.video=v;} destroy(){this.destroyed=true;} }
  Hls.isSupported=()=>true; Hls.Events={ERROR:'error',MANIFEST_PARSED:'parsed'};
  const api={open(){},getState(){return 'IDLE';},close(){},setListener(){},setDisplayRect(){},setDisplayMethod(){},prepareAsync(ok,fail){fail({message:'PLAYER_ERROR_CONNECTION_FAILED'});}};
  const context={URL,console,Date:clock||Date,localStorage:{getItem:k=>storage[k]||null,setItem:(k,v)=>{storage[k]=v;}},document:{getElementById:id=>nodes[id]},XMLHttpRequest:function(){request=this;requests.push(this);this.open=()=>{};this.send=()=>{};this.abort=()=>{this.aborted=true;};}};
  context.window={Hls,webapis:{avplay:api},setTimeout:f=>{const id=++sequence;timers.set(id,()=>{if(timers.delete(id))f();});return id;},clearTimeout:id=>timers.delete(id)};
  vm.runInNewContext(fs.readFileSync('LiveChannels/player.js','utf8'),context);
  return {window:context.window,storage,requests,api,player:context.window.channelPlayer,nodes,instances,timers,get request(){return request;}};
}
let f=fixture(),messages=[];
f.player.play({url:'https://example.com/live.m3u8'},m=>messages.push(m));
assert.equal(f.instances.length,1,'native failure invokes fallback');
f.instances[0].video.onplaying();assert.equal(messages.at(-1),'');
f.player.stop();assert(f.instances[0].destroyed);assert(f.nodes['browser-video'].hidden);assert.equal(f.timers.size,0);
f=fixture();f.player.play({url:'https://ncdn.telewebion.ir/tv1/live/playlist.m3u8'},()=>{});
const req=f.request;f.player.stop();req.status=200;req.responseText='#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n480p/index.m3u8';req.responseURL='https://live.telewebion.ir/ek/tv1/live/playlist.m3u8';req.onload();assert.equal(f.instances.length,0,'cancelled lookup must not start playback');
f=fixture();f.player.play({url:'https://live.telewebion.ir/ek/tv1/live/1080p/index.m3u8'},()=>{});
f.request.status=200;f.request.responseText=req.responseText;f.request.responseURL=req.responseURL;f.request.onload();assert.equal(f.instances[0].url,'https://live.telewebion.ir/ek/tv1/live/480p/index.m3u8');
f.player.stop();console.log('Player fallback, stop cleanup, resolver and cancellation passed');

f=fixture();let state='PLAYING';f.api.getState=()=>state;f.api.pause=()=>{state='PAUSED';};f.api.play=()=>{state='PLAYING';};assert.equal(f.player.setPaused(true),true);assert(f.player.isPaused());assert.equal(f.player.setPaused(false),false);assert.equal(state,'PLAYING');
f.nodes['browser-video'].hidden=false;f.nodes['browser-video'].pause=function(){this.paused=true;};f.nodes['browser-video'].play=function(){this.paused=false;return Promise.resolve();};f.player.setPaused(true);assert(f.player.isPaused());f.player.setPaused(false);assert(!f.player.isPaused());console.log('Native and compatibility pause/resume passed');

const primary='https://example.com/primary.m3u8', backup='https://example.com/backup.m3u8';
const channel={id:'english|example',name:'Example',language:'English',url:primary,alternativeUrls:[primary,backup,backup]};
f=fixture();messages=[];f.player.play(channel,m=>messages.push(m));
let oldError=f.instances[0].events.error;
f.instances[0].events.error(null,{fatal:true,response:{code:404}});
assert.equal(f.instances.length,2,'failure progresses from compatibility to the next source');
assert.equal(f.instances[1].url,backup);
f.instances[1].video.onplaying();assert.equal(messages.at(-1),'');
assert.equal(JSON.parse(f.storage['live-channels-preferred-sources'])[channel.id].url,backup,'successful backup remembered');
f.player.stop();f.player.play(channel,m=>messages.push(m));assert.equal(f.instances[2].url,backup,'remembered successful source tried first');
oldError(null,{fatal:true,response:{code:403}});assert.equal(f.instances.length,3,'old source callbacks cannot advance a new session');
const afterStop=f.instances[2].events.error;f.player.stop();afterStop(null,{fatal:true});assert.equal(f.instances.length,3,'Stop cancels retries');
assert.equal(f.timers.size,0);
f=fixture();messages=[];f.player.play(channel,m=>messages.push(m));
f.instances[0].events.error(null,{fatal:true,response:{code:404}});f.instances[1].events.error(null,{fatal:true,response:{code:403}});
assert.match(messages.at(-1),/No available source \(2 tried\).*403/,'finite exhaustion retains the last cause');assert.equal(f.timers.size,0);
f=fixture();f.player.play({url:'https://example.com/play.php?id=4'},()=>{});assert.equal(f.instances.length,1,'extensionless/PHP HLS can use compatibility playback');f.player.stop();
f=fixture();f.player.play(channel,()=>{});f.instances[0].video.onplaying();f.instances[0].video.onwaiting();
assert.equal(f.timers.size,1);[...f.timers.values()][0]();assert.equal(f.instances[1].url,backup,'buffering watchdog advances to backup');f.player.stop();
f=fixture();f.api.prepareAsync=function(ok){this.prepared=ok;};let played=0;f.api.play=()=>played++;
f.player.play(channel,()=>{});const late=f.api.prepared;f.player.stop();late();assert.equal(played,0,'late native prepare cannot restart playback after Stop');
console.log('Backup selection, memory, duplicate URLs, cancellation, PHP fallback, stalls and exhaustion passed');

f=fixture();f.player.play(channel,()=>{});f.instances[0].video.onplaying();f.instances[0].video.onwaiting();f.instances[0].video.paused=true;[...f.timers.values()][0]();assert.equal(f.instances.length,1,'intentional pause must not trigger failover');f.player.stop();

f=fixture();const events=[];f.player.play(channel,()=>{},e=>events.push(e));assert.equal(events[0].type,'connecting');f.instances[0].video.onplaying();assert(events.some(e=>e.type==='playing'));assert(f.player.nextSource(),'manual backup advances once');assert.equal(f.instances[1].url,backup);assert(!f.player.nextSource(),'manual skip cannot overrun backup list');f.player.stop();assert(!f.player.nextSource(),'stop invalidates manual skip');console.log('Player observations and manual backup controls passed');

f=fixture();let prepares=0;f.api.prepareAsync=(ok,fail)=>{prepares++;fail({message:'connection'});};f.player.play(channel,()=>{});f.instances[0].video.onplaying();f.player.stop();f.player.play(channel,()=>{});assert.equal(prepares,1,'remembered compatibility engine avoids repeated failed native setup');f.player.stop();
f=fixture();f.player.play(channel,()=>{});let recoveries=0;f.instances[0].recoverMediaError=()=>recoveries++;f.instances[0].video.onplaying();f.instances[0].events.error(null,{fatal:true,type:'mediaError'});assert.equal(recoveries,1,'one bounded media recovery before backup');f.instances[0].events.error(null,{fatal:true,type:'mediaError'});assert.equal(f.instances[1].url,backup,'repeated media error advances to backup');f.player.stop();assert.equal(f.timers.size,0);console.log('Engine memory and bounded media recovery passed');

// Warm compatibility switching must skip master requests, but never reuse an unproven rendition.
let clockNow=Date.now();class Clock extends Date {static now(){return clockNow;}}
const irib={id:'persian|tv1',name:'IRIB TV1',language:'Persian',url:'https://ncdn.telewebion.ir/tv1/live/playlist.m3u8'};
f=fixture(undefined,Clock);f.player.play(irib,()=>{});
function resolveMaster(f){f.request.status=200;f.request.responseText='#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n480p/index.m3u8';f.request.responseURL=irib.url;f.request.onload();}
resolveMaster(f);f.player.stop();f.player.play(irib,()=>{});
assert.equal(f.requests.length,2,'unplayed rendition is not cached');resolveMaster(f);f.instances.at(-1).video.onplaying();f.player.stop();f.player.play(irib,()=>{});
assert.equal(f.requests.length,2,'proven warm rendition skips the master lookup');
assert.equal(f.instances.at(-1).url,'https://ncdn.telewebion.ir/tv1/live/480p/index.m3u8');
f.instances.at(-1).events.error(null,{fatal:true,type:'networkError',response:{code:403}});
assert.equal(f.requests.length,3,'expired or failed cached rendition gets a fresh master request');
resolveMaster(f);f.instances.at(-1).video.onplaying();f.player.stop();clockNow+=300001;f.player.play(irib,()=>{});
assert.equal(f.requests.length,4,'resolver cache expires after five minutes');f.player.stop();assert.equal(f.timers.size,0);
// Reopening a channel while no source has succeeded defers a recently exhausted source.
f=fixture(undefined,Clock);f.player.play(channel,()=>{});f.instances[0].events.error(null,{fatal:true,response:{code:404}});f.player.stop();f.player.play(channel,()=>{});
assert.equal(f.instances.at(-1).url,backup,'recently broken primary moves behind other candidates');
f.instances.at(-1).events.error(null,{fatal:true,response:{code:404}});assert.equal(f.instances.at(-1).url,primary,'cooldown never removes the remaining fallback');f.player.stop();clockNow+=300001;f.player.play(channel,()=>{});assert.equal(f.instances.at(-1).url,primary,'expired cooldown restores catalog order');f.player.stop();
console.log('Warm switching, cache expiry/recovery and failed-source ordering passed');

// A second engine may be the one that actually sustained playback.
f=fixture();
let listener;
f.api.setListener=l=>listener=l;
f.api.prepareAsync=ok=>ok();
f.api.play=()=>listener.oncurrentplaytime(100);
f.player.play(channel,()=>{});
listener.onerror('connection lost');
f.instances[0].video.onplaying();
assert.equal(JSON.parse(f.storage['live-channels-preferred-sources'])[channel.id].engine,'compat','engine preference follows successful fallback after native start');
f.player.stop();

// Direct HTML video must also recover after a stall, including after pause/resume.
f=fixture();
delete f.window.webapis;
const directVideo=f.nodes['browser-video'];
directVideo.play=function(){this.paused=false;return Promise.resolve();};
directVideo.pause=function(){this.paused=true;};
f.player.play({...channel,url:'https://example.test/main.mp4',alternativeUrls:[backup]},()=>{});
directVideo.onplaying();
directVideo.onwaiting();
assert.equal(f.timers.size,1,'direct browser buffering starts a watchdog');
f.player.setPaused(true);
assert.equal(f.timers.size,0,'pause suspends buffering timeout');
f.player.setPaused(false);
assert.equal(f.timers.size,1,'resume re-arms pending buffering timeout');
[...f.timers.values()][0]();
assert.equal(directVideo.src,backup,'stalled direct video advances to a backup');
f.player.stop();
assert.equal(f.timers.size,0);

f=fixture();
f.api.prepareAsync=(ok,fail)=>fail();
f.player.play(channel,()=>{});
assert.equal(f.instances.length,1);
f.instances[0].recoverMediaError=()=>{throw Error('decoder unavailable');};
f.instances[0].events.error(null,{fatal:true,type:'mediaError'});
assert.equal(f.instances[1].url,backup,'thrown recovery error immediately advances to backup');
f.player.stop();
console.log('Late engine changes, paused stall timers and decoder recovery passed');

f=fixture();
f.api.prepareAsync=()=>{throw Error('unexpected native prepare');};
let opened=0;
f.api.open=()=>opened++;
f.player.play(irib,()=>{});resolveMaster(f);f.instances[0].video.onplaying();f.player.stop();
f.player.play(irib,()=>{});
f.instances[1].events.error(null,{fatal:true,type:'networkError',response:{code:403}});
assert.equal(opened,0,'expired Telewebion rendition refreshes directly without a native timeout');
assert.equal(f.requests.length,2);
resolveMaster(f);f.instances.at(-1).video.onplaying();
f.instances.at(-1).events.error(null,{fatal:true,type:'networkError',response:{code:403}});
f.player.stop();f.player.play(irib,()=>{});
assert.equal(f.requests.length,3,'failed cold rendition is evicted before reopening');
f.player.stop();
f=fixture();
f.player.play({...channel,url:'https://example.test:bad/live',alternativeUrls:[backup]},()=>{});
assert.equal(f.instances[0].url,backup,'malformed source does not block valid backups');
f.player.stop();
console.log('Expired resolved streams and malformed URL recovery passed');

f=fixture();
f.player.play(channel,()=>{});
const engine=f.instances[0];
let mediaRecoveries=0;
engine.recoverMediaError=()=>mediaRecoveries++;
engine.video.onplaying();
engine.video.onwaiting();
const staleStall=[...f.timers.values()][0];
engine.video.onerror();
engine.events.error(null,{type:'mediaError',fatal:true});
assert.equal(mediaRecoveries,1);
assert.equal(f.timers.size,1,'only recovery deadline remains after concurrent video and HLS errors');
staleStall();
assert.equal(f.instances.length,1);
engine.video.onplaying();
assert.equal(f.timers.size,0);
f.player.stop();

f=fixture();
let nativeState='IDLE';
f.api.setListener=l=>listener=l;
f.api.prepareAsync=ok=>ok();
f.api.getState=()=>nativeState;
f.api.play=()=>{nativeState='PLAYING';};
f.api.pause=()=>{nativeState='PAUSED';};
f.api.stop=()=>{nativeState='IDLE';};
f.player.play(channel,()=>{});
listener.onbufferingstart();listener.oncurrentplaytime(0);
assert.equal(f.timers.size,1,'zero time during startup buffering cannot cancel startup deadline');
assert(!f.storage['live-channels-preferred-sources']);
listener.onbufferingcomplete();listener.oncurrentplaytime(1100);
assert.equal(f.timers.size,0);
listener.onbufferingstart();
f.player.setPaused(true);
assert.equal(f.timers.size,0);
f.player.setPaused(false);
assert.equal(f.timers.size,1);
[...f.timers.values()][0]();
assert.equal(f.instances[0].url,primary,'resume after native buffering still allows compatibility recovery');
f.player.stop();

f=fixture();
f.player.play(channel,()=>{});
let rejectPlay;
const starting=f.instances[0].video;
starting.play=()=>({catch(reject){rejectPlay=reject;}});
starting.pause=()=>rejectPlay({name:'AbortError'});
f.instances[0].events.parsed();
f.player.setPaused(true);
assert.equal(f.instances.length,1,'pause while starting must not skip to another source');
assert.equal(f.timers.size,0);
f.player.stop();
console.log('Decoder race, native startup buffering, resume and intentional pause passed');

// A manually skipped stream is not a failed stream.
f=fixture();
const skippedEvents=[],skippedMessages=[];
f.player.play(channel,m=>skippedMessages.push(m),e=>skippedEvents.push(e));
f.instances[0].video.onplaying();
assert(f.player.nextSource());
f.instances[1].events.error(null,{fatal:true,type:'networkError'});
assert(!skippedEvents.some(e=>e.type==='exhausted'),'a failed manual backup cannot hide a working primary');
assert.equal(skippedEvents.at(-1).type,'backupFailed');
assert.match(skippedMessages.at(-1),/Retry/);
assert.equal(JSON.parse(f.storage['live-channels-preferred-sources'])[channel.id].url,primary);
f.player.play(channel,()=>{});
assert.equal(f.instances.at(-1).url,primary,'retry goes back to the proven primary');
f.player.stop();
console.log('Manual backup failure preserves working primary and retries it first');

f=fixture();
f.player.play(channel,()=>{});
const interrupted=f.instances[0];
interrupted.video.onplaying();
interrupted.video.pause=function(){this.paused=true;};
interrupted.video.play=function(){this.paused=false;return Promise.resolve();};
f.player.setPaused(true);
interrupted.events.error(null,{fatal:true,type:'networkError'});
assert.equal(f.instances.length,1,'a failure while paused cannot start another stream behind the user’s back');
assert(f.player.isPaused());
f.player.setPaused(false);
assert.equal(f.instances.length,2,'resume continues recovery after the paused stream failed');
assert.equal(f.instances[1].url,backup);
f.player.stop();
assert.equal(f.timers.size,0);

f=fixture();
nativeState='IDLE';
f.api.setListener=l=>listener=l;
f.api.prepareAsync=ok=>ok();
f.api.getState=()=>nativeState;
f.api.play=()=>{nativeState='PLAYING';};
f.api.pause=()=>{nativeState='PAUSED';};
f.api.stop=()=>{nativeState='IDLE';};
f.player.play(channel,()=>{});
listener.oncurrentplaytime(100);
listener.onbufferingstart();
listener.oncurrentplaytime(100);
assert.equal(f.timers.size,1,'repeated timestamps are not playback progress');
listener.oncurrentplaytime(2100);
assert.equal(f.timers.size,0,'native playback progress clears a stale buffering deadline');
f.player.setPaused(true);
nativeState='NONE';
listener.onerror('expired');
assert.equal(f.instances.length,0,'native failure cannot auto-play compatibility video during a pause');
assert(f.player.isPaused(),'pause intent survives a native player closing itself');
f.player.setPaused(false);
assert.equal(f.instances[0].url,primary,'resume restarts recovery when native player is no longer ready');
f.player.stop();
console.log('Pause intent survives engine errors and AVPlay progress clears stale buffering');

f=fixture();
const agents=[];
f.api.setStreamingProperty=(name,value)=>agents.push([name,value]);
f.api.prepareAsync=ok=>ok();
f.api.play=()=>{};
f.player.play({...channel,userAgent:'PrimaryAgent',alternativeUrls:[backup,'https://third.test/live'],sourceUserAgents:{[backup]:'SecondAgent'}},()=>{});
f.player.nextSource();f.player.nextSource();
assert.deepEqual(agents,[['USER_AGENT','PrimaryAgent'],['USER_AGENT','SecondAgent']],'each native stream receives only its own user agent');
f.player.stop();
console.log('Primary and backup stream headers stay separate');

f=fixture();
f.window.navigator={onLine:true};
const offlineEvents=[],offlineStatus=[];
f.player.play(channel,m=>offlineStatus.push(m),e=>offlineEvents.push(e.type));
f.instances[0].video.onplaying();
f.window.navigator.onLine=false;
f.instances[0].events.error(null,{fatal:true,type:'networkError'});
assert.equal(offlineEvents.at(-1),'offline','a device outage is not a provider failure');
assert(!offlineEvents.includes('failure')&&!offlineEvents.includes('exhausted'));
assert.match(offlineStatus.at(-1),/offline.*Retry/i);
assert.equal(f.instances.length,1,'do not use every backup while offline');
assert.equal(JSON.parse(f.storage['live-channels-preferred-sources'])[channel.id].url,primary);
f.window.navigator.onLine=true;
f.player.play(channel,()=>{});
assert.equal(f.instances.at(-1).url,primary,'a device outage does not penalize the last successful source');
f.player.stop();
console.log('Offline failures preserve channel health and source preference');

f=fixture();
f.window.navigator={onLine:false};
const disconnected=[];
f.player.play(channel,()=>{},e=>disconnected.push(e.type));
assert.equal(disconnected.at(-1),'offline','a native HLS error while offline must not wait for the other playback engine');
assert.equal(f.instances.length,0);
assert.equal(f.timers.size,0);
f.player.stop();

f=fixture();
f.window.navigator={onLine:true};
let nativeStarts=0;
f.api.open=()=>nativeStarts++;
f.player.play(channel,()=>{});
f.instances[0].video.onplaying();
f.player.stop();
f.player.play(channel,()=>{},e=>disconnected.push(e.type));
f.window.navigator.onLine=false;
f.instances[1].events.error(null,{fatal:true,type:'networkError'});
assert.equal(nativeStarts,1,'offline compatibility failure skips the native retry');
assert.equal(disconnected.at(-1),'offline');
f.player.stop();

f=fixture();
f.window.navigator={onLine:true};
f.player.play(irib,()=>{});
resolveMaster(f);
f.instances[0].video.onplaying();
f.player.stop();
f.player.play(irib,()=>{},e=>disconnected.push(e.type));
f.window.navigator.onLine=false;
f.instances[1].events.error(null,{fatal:true,type:'networkError'});
assert.equal(f.requests.length,1,'network loss must not trigger a new master lookup');
assert.equal(disconnected.at(-1),'offline');
f.player.stop();
console.log('Offline HLS recovery skips unnecessary engines and playlist lookups');
