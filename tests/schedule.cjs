const assert=require('assert'),epg=require('../LiveChannels/schedule.js');
process.env.TZ='America/Toronto';
const now=Date.parse('2026-11-06T15:00:00Z'),channel={url:'https://example.com/live.m3u8'};
const a={start:now-3600000,end:now,title:'Previous'},b={start:now,end:now+3600000,title:'Soccer',football:true},c={start:now+3600000,end:now+7200000,title:'Next'};
const data={channels:{[channel.url]:{source:'test',programmes:[c,a,b]}}};
let result=epg.listings(data,channel,now);assert.equal(result.now.title,'Soccer');assert.equal(result.next.title,'Next');
assert.equal(epg.listings(data,channel,now+3600000).now.title,'Next');
assert.equal(epg.listings(data,{url:'different'},now).now,null);
assert.equal(epg.listings(data,channel,now+86400000).now,null);
assert.equal(epg.listings(data,channel,now+86400000).next,null,'expired guide must not be presented as next');
const midnight=Date.parse('2026-11-06T05:00:00Z');
assert.equal(epg.today([{start:midnight-3600000,end:midnight+3600000},{start:midnight-7200000,end:midnight},{start:midnight+86400000,end:midnight+90000000}],now).length,1,'include overlap at midnight; exclude previous and next day');
console.log('Schedule boundaries, stale data, exact-channel lookup and local-day checks passed');

const repaired={url:'https://new.example/live.m3u8',alternativeUrls:[channel.url]};
assert.equal(epg.listings(data,repaired,now).now.title,'Soccer','source repair retains guide lookup through the old source');
assert.equal(epg.listings(data,{url:'https://new.example/live.m3u8',legacyUrls:[channel.url]},now).now.title,'Soccer','merged legacy source retains schedule');

const feeds={channels:{
  [repaired.url]:{source:'expired',programmes:[a]},
  [channel.url]:{source:'current',programmes:[b,c]}
}};
assert.equal(epg.listings(feeds,repaired,now).source,'current','expired primary cannot mask a current backup listing');
feeds.channels[repaired.url].programmes=[null,{},c];
assert.equal(epg.listings(feeds,repaired,now).now.title,'Soccer','ignore malformed rows and prefer on-air listings');
feeds.channels[repaired.url].programmes=[b];
assert.equal(epg.listings(feeds,repaired,now).source,'expired','primary wins for equally current schedules');
feeds.channels[repaired.url].programmes=[a];
assert.equal(epg.listings(feeds,repaired,now+86400000).programmes[0].title,'Previous','retain historical guide for yesterday');

const vm=require('node:vm'),fs=require('node:fs'),requests=[];
const env={XMLHttpRequest:function(){requests.push(this);this.open=()=>{};this.send=()=>{};},setInterval(){}};
vm.runInNewContext(fs.readFileSync('LiveChannels/schedule.js','utf8'),env);
let updates=0;env.channelSchedule.subscribe(()=>updates++);
requests[0].onerror();
assert.equal(env.channelSchedule.get(channel).loading,true,'wait for the other guide before declaring listings unavailable');
Object.assign(requests[1],{status:200,responseText:JSON.stringify({...data,generatedAt:now})});
requests[1].onload();
assert.equal(updates,1,'one update for a successful load');
assert.equal(env.channelSchedule.get(channel).loading,false);
console.log('Guide fallback, malformed rows and asynchronous loading passed');

for(const [day,hours] of [['2026-03-08',23],['2026-11-01',25],['2026-11-06',24]]){
  const date=new Date(day+'T00:00:00');
  const slots=Array.from({length:8},(_,i)=>epg.windowFor(date,i));
  assert.equal(slots[0].start,date.getTime());
  assert.equal(slots.at(-1).end-date.getTime(),hours*3600000,'all local hours covered on '+day);
  slots.forEach(({start,end},i)=>{
    assert.equal(new Date(start).getHours(),i*3);
    if(i)assert.equal(start,slots[i-1].end);
    assert(end>start);
  });
}
console.log('Guide windows cover local 23-, 24- and 25-hour days');

function guideSession(){
  let wall=now,tick,visibility;
  const pending=[],doc={hidden:false,addEventListener(k,f){if(k==='visibilitychange')visibility=f;}};
  class Clock extends Date{static now(){return wall;}}
  const page={document:doc,Date:Clock,setInterval(f){tick=f;},XMLHttpRequest:function(){
    this.open=(_,url)=>this.url=url;this.send=()=>pending.push(this);
  }};
  vm.runInNewContext(fs.readFileSync('LiveChannels/schedule.js','utf8'),page);
  return {pending,guide:page.channelSchedule,pass(ms){wall+=ms;tick();},hidden(flag){doc.hidden=flag;visibility?.();},
    answer(i,channels,generatedAt=wall){
      Object.assign(pending[i],{status:200,responseText:JSON.stringify({channels,generatedAt})});
      pending[i].onload();
    }};
}
const other={url:'https://other.test/feed'},otherData={[other.url]:{programmes:[{...b,title:'Local news'}]}};
for(const reverse of [false,true]){
  const session=guideSession();
  const local=()=>session.answer(0,data.channels,now-1000),remote=()=>session.answer(1,otherData,now);
  if(reverse){remote();local();}else{local();remote();}
  assert.equal(session.guide.get(channel).now?.title,'Soccer','partial guide cannot discard current bundled coverage');
  assert.equal(session.guide.get(other).now?.title,'Local news');
  session.pass(3600000);
  assert.equal(session.pending.length,3,'hourly guide refresh does not re-read the bundled JSON');
  session.answer(2,{[channel.url]:{programmes:[null,{}]}});
  assert.equal(session.guide.get(channel).now?.title,'Next','malformed replacement cannot erase a usable schedule');
}
const sleep=guideSession();
sleep.answer(0,data.channels);sleep.pending[1].onerror();
sleep.pass(60000);assert.equal(sleep.pending.length,2,'do not continuously retry a failed feed');
sleep.pass(240000);assert.equal(sleep.pending.length,3,'a network failure retries after five minutes');
sleep.answer(2,data.channels);
sleep.hidden(true);sleep.pass(3600000);
assert.equal(sleep.pending.length,3,'no background refresh while suspended');
sleep.hidden(false);assert.equal(sleep.pending.length,4,'wake fetches a due guide immediately');
sleep.guide.refresh();assert.equal(sleep.pending.length,4,'one in-flight refresh at a time');
console.log('Partial EPG coverage, retry timing, suspension and wake refresh passed');
