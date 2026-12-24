const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lib=require('../LiveChannels/experience.js'),epg=require('../LiveChannels/schedule.js');
const catalogue={window:{}};vm.runInNewContext(fs.readFileSync('LiveChannels/catalog.js','utf8'),catalogue);
const channels=catalogue.window?catalogue.window.unifiedCatalog:catalogue.unifiedCatalog;
assert(channels&&channels.length>3000);
const terms=(c,groups)=>[c.name,c.language].concat(groups||c.group,c.aliases||[],c.language==='Persian'?['فارسی','Farsi']:[]).join(' ');
for(const c of channels){
 const groups=c.group.split(';').map(x=>!x.trim()||/^undefined$/i.test(x.trim())?'Uncategorized':x.trim());if(c.language==='Persian')groups.push('Persian');
 assert.equal(lib.channelSearch(c),lib.searchText(terms(c)));
 assert.equal(lib.channelSearch(c,groups),lib.searchText(terms(c,groups)));
}
const queries=['irib','football','persian','english','sports','news','فیلم','شبکه سه','فارسی'];
const time=fn=>{const t=performance.now();for(let i=0;i<8;i++)for(const q of queries)fn(q);return performance.now()-t;};
const baseline=q=>channels.filter(c=>lib.searchText(terms(c)).includes(q));
const indexed=q=>channels.filter(c=>lib.channelSearch(c).includes(q));
for(const q of queries)assert.deepEqual(indexed(q).map(c=>c.id),baseline(q).map(c=>c.id));
console.log('Search equality across '+channels.length+' channels; baseline '+time(baseline).toFixed(1)+' ms, cached '+time(indexed).toFixed(1)+' ms (local CPU benchmark)');
let writes=0,raw,timers=new Map(),sequence=0;const sandbox={module:{exports:{}},console,URL,setTimeout:fn=>{timers.set(++sequence,fn);return sequence;},clearTimeout:id=>timers.delete(id)};
vm.runInNewContext(fs.readFileSync('LiveChannels/experience.js','utf8'),sandbox);
const model=sandbox.module.exports.create({getItem:()=>raw||null,setItem:(_,s)=>{raw=s;writes++;}}),c=channels[0];
model.recordPlayback(c,'unstable');model.recordPlayback(c,'working');assert.equal(model.health(c).status,'working');assert.equal(writes,0);assert.equal(timers.size,1);model.flush();assert.equal(writes,1);assert.equal(timers.size,0);assert.equal(JSON.parse(raw).health[c.id].status,'working');
model.recordPlayback(c,'working');model.hideChannel(c,true);assert.equal(writes,2,'explicit changes persist immediately, including pending health');assert.equal(timers.size,0);model.flush();assert.equal(writes,2,'no duplicate write after immediate save');
const imports=model.state().imports;model.setting('motion',false);assert.equal(model.state().imports,imports,'preference changes preserve catalogue identity');
model.hideChannel(c,false);assert.equal(model.isHidden(c),false,'hidden index invalidates after edits');
const item={url:'https://example.test/live'},now=Date.now(),data={channels:{[item.url]:{programmes:[{start:now+1000,end:now+2000,title:'Next'},{start:now-1000,end:now+1000,title:'Now'}]}}};
const first=epg.listings(data,item,now);first.programmes.pop();assert.equal(epg.listings(data,item,now).programmes.length,2,'callers cannot mutate cached programme arrays');assert.equal(epg.listings(data,item,now+1000).now.title,'Next','now/next remains current on cache hits');data.channels[item.url].programmes=[{start:now-1000,end:now+1000,title:'New guide'}];assert.equal(epg.listings(data,item,now).now.title,'New guide','new guide data invalidates schedule index');
console.log('Batched health persistence, explicit saves, index invalidation and schedule-cache isolation passed');
