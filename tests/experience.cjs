const assert=require('assert'),lib=require('../LiveChannels/experience.js');
const c={id:'english|a',name:'A',url:'https://a.test/live.m3u8',language:'English',group:'Football'},d={id:'english|b',name:'B',url:'https://b.test/live.m3u8',language:'English',group:'News'};
let saved={},storage={getItem:k=>saved[k]||null,setItem:(k,v)=>saved[k]=v},m=lib.create(storage,{[c.id]:{status:'unavailable',at:Date.now()}});
assert.equal(m.health(c).status,'unavailable');m.record(c,'working');assert.equal(m.health(c).status,'working');assert.equal(m.health(c,Date.now()+8*86400000).status,'unknown','stale status must not claim working');
m.addSource('Mine','https://list.test/list.m3u',[c,{...d,tvgId:'B'}]);assert.equal(m.merge([c]).length,2,'exact URL merges');
m.addSource('Backup','https://list.test/backup',[{...d,url:'https://backup.test/b.m3u8',tvgId:'B'}]);let merged=m.merge([c]);assert.equal(merged.length,2);assert.deepEqual(merged[1].alternativeUrls,['https://backup.test/b.m3u8'],'matching regional ID and language merges backup');
m.addSource('Different language','',[{...d,url:'https://french.test/b.m3u8',tvgId:'B',language:'French'}]);assert.equal(m.merge([c]).length,3,'regional languages must stay separate');
m.setting('resumeLast',true);const text=m.backup([d,c],[c]);assert(!text.includes('https://'),'settings export excludes source URLs and account details');m.setting('resumeLast',false);let r=m.restore(text,[c,d]);assert.deepEqual(r.favorites.map(c=>c.id),[d.id,c.id]);assert(m.state().resumeLast);
assert.throws(()=>m.restore('{"format":"other"}',[c]));
let before=JSON.stringify(m.state());storage.setItem=()=>{throw Error('quota');};assert.throws(()=>m.setting('resumeLast',false),/quota/);assert.equal(JSON.stringify(m.state()),before,'failed write rolls state back');storage.setItem=(k,v)=>saved[k]=v;
let now=Date.now(),p={title:'Soccer A v B',football:true,start:now+4*60000,end:now+2*3600000};assert(m.reminder(c,p));assert.equal(m.due(now).length,1);assert.equal(m.due(now).length,0,'reminders notify once');assert.equal(m.reminder(c,p),false,'same reminder toggles off');
const events=lib.events([c,d],()=>({programmes:[p]}),now,now);assert.equal(events.length,1);assert.equal(events[0].channels.length,2,'same scheduled programme combines listed channels');assert.equal(lib.football([{title:'Basketball'},{title:'Football highlights'}]).length,1);
const malformed=lib.validate({health:{a:{status:'working',at:'bad'}},imports:[{name:'Bad',channels:[{name:'script',url:'javascript:alert(1)'}]}],reminders:[{title:'bad'}]});assert.equal(malformed.imports[0].channels.length,0);assert.equal(malformed.reminders.length,0);assert.deepEqual(malformed.health,{});
console.log('Health freshness, source merging, regional identity, backup roundtrip, storage rollback, reminders and schedule grouping passed');

assert.equal(lib.football([{title:'American football NFL'},{title:'College football'},{title:'Football highlights',football:false}]).length,0,'football hub excludes American football and explicit non-soccer listings');
let payload=JSON.parse(text);payload.preferences.imports=[];let count=m.state().imports.length;m.restore(JSON.stringify(payload),[c,d]);assert.equal(m.state().imports.length,count,'settings restore cannot replace private sources');

let temp=lib.create({getItem:()=>null,setItem:()=>{}});temp.addSource('Refresh','https://source.test/list',[{name:'Stable channel',tvgId:'Stable.us',language:'English',url:'https://old.test/live'}],'same-source');let stable=temp.merge([])[0].id;temp.addSource('Refresh','https://source.test/list',[{name:'Stable channel',tvgId:'Stable.us',language:'English',url:'https://new.test/live'}],'same-source');assert.equal(temp.merge([])[0].id,stable,'provider refresh preserves channel identity when its stream URL changes');

assert.equal(lib.searchText('كیفیت ۱۲۳'),lib.searchText('کیفیت 123'),'normalize Persian and Arabic keyboard variants');m.rememberSearch('FIFA');m.rememberSearch('IRIB');m.rememberSearch('FIFA');assert.deepEqual(m.state().recentSearches.slice(0,2),['FIFA','IRIB'],'recent searches are deduplicated in recency order');

m.hideChannel(c,true);m.hideChannel(c,true);assert(m.isHidden(c));assert.equal(m.state().hiddenChannels.length,1,'hiding twice stays deduplicated');
assert(lib.create(storage).isHidden(c),'hidden channels persist after restart');
const hiddenBackup=m.backup([d,c],[c]);m.hideChannel(c,false);assert(!m.isHidden(c));m.restore(hiddenBackup,[c,d]);assert(m.isHidden(c),'hidden choices round-trip in backups');
assert(!hiddenBackup.includes('https://'),'hidden backup contains IDs only');
m.reportBroken(c);assert.equal(m.health(c).status,'unstable');assert.match(m.health(c).evidence,/Reported by you/);assert.equal(m.isHidden(c),true,'report does not change explicit hiding');m.record(c,'working');assert.equal(m.health(c).status,'working');assert.match(m.health(c).evidence,/Playback/);
before=JSON.stringify(m.state());storage.setItem=()=>{throw Error('quota');};assert.throws(()=>m.hideChannel(d,true),/quota/);assert.equal(JSON.stringify(m.state()),before);assert.throws(()=>m.reportBroken(d),/quota/);assert.equal(JSON.stringify(m.state()),before);storage.setItem=(k,v)=>saved[k]=v;
const old=JSON.parse(text);delete old.preferences.hiddenChannels;m.restore(JSON.stringify(old),[c,d]);assert(m.isHidden(c),'legacy backup does not erase hidden choices');m.setting('hiddenChannels',[]);assert(!m.isHidden(c));
assert.deepEqual(lib.validate({hiddenChannels:['a','a',null,4]}).hiddenChannels,['a']);
console.log('Channel hiding, reports, restore compatibility and storage rollback passed');

const pasted=lib.create({getItem:()=>null,setItem:()=>{}});
pasted.addSource('My playlist','',[c]);
pasted.addSource('My playlist','',[d]);
assert.equal(pasted.merge([]).length,2,'adding a second pasted playlist cannot silently overwrite the first');
pasted.addSource('My playlist','',[c]);
assert.equal(pasted.state().imports.length,2,'importing identical content again does not duplicate the source');
const imported=lib.create({getItem:()=>null,setItem:()=>{}});
imported.addSource('Backup list','',[{...c,alternativeUrls:[d.url]},{...d}]);
assert.equal(imported.merge([]).length,1,'an imported alternative URL must not produce a duplicate channel');
const long={title:'A'.repeat(310),start:Date.now()+1000,end:Date.now()+5000};
const reminderStore={getItem:()=>saved.r,setItem:(k,v)=>saved.r=v};
const reminders=lib.create(reminderStore);
reminders.reminder(c,long);
assert.equal(lib.create(reminderStore).reminder(c,long),false,'reminders match after titles are truncated for storage');
console.log('Independent pasted lists, duplicate alternate URLs and reminder identity passed');

const sports=[{...c,tvgId:'Sports.test',name:'Sports 1'},{...d,tvgId:'Sports.test',name:'Sports 2'}];
const ambiguous=lib.create({getItem:()=>null,setItem:()=>{}});
ambiguous.addSource('Sports','',[{name:'Sports 1',language:'English',tvgId:'Sports.test',url:'https://new.test/one'},{name:'Sports 3',language:'English',tvgId:'Sports.test',url:'https://new.test/three'}]);
const sportsMerged=ambiguous.merge(sports);
assert.deepEqual(sportsMerged[0].alternativeUrls,['https://new.test/one']);
assert.deepEqual(sportsMerged[1].alternativeUrls,[]);
assert.equal(sportsMerged[2].name,'Sports 3','shared provider IDs must not send an unknown feed to a different numbered channel');
console.log('Ambiguous channel ID matching passed');
const footballSamples=['Live: ACC Huddle','SEC Football Final','Pro Football Weekly','The Fantasy Footballers','Women’s College Soccer','UEFA Champions League'].map(title=>({title,football:true}));
assert.deepEqual(lib.football(footballSamples).map(p=>p.title),['Women’s College Soccer','UEFA Champions League']);
assert.equal(lib.football([{title:'The Insiders',football:true}],{name:'NFL Network'}).length,0);
console.log('Football guide excludes explicit gridiron listings even with an upstream football flag');
const longer={...p,end:p.end+600000,description:'Longer broadcast'};
const shared=lib.events([c,d],x=>({programmes:[x===c?p:longer]}),now,now)[0];
assert.equal(shared.listings[1],longer,'programme detail and reminders use the selected broadcaster’s own end time');
assert.equal(shared.end,longer.end);
const userAgents=lib.create({getItem:()=>null,setItem:()=>{}});
const main={...c,tvgId:'ua',userAgent:'FirstAgent'},additional={...c,tvgId:'ua',url:'https://backup.test/feed',userAgent:'SecondAgent'};
userAgents.addSource('second','',[additional]);
const combined=userAgents.merge([main])[0];
assert.equal(combined.sourceUserAgents?.[additional.url],'SecondAgent');
assert.equal(main.sourceUserAgents,undefined,'merging never mutates the bundled source metadata');
console.log('Imported backup user agents passed');

const networkStorage={getItem(){return this.s||null;},setItem(k,v){this.s=v;}};
const history=lib.create(networkStorage,{[main.id]:{status:'unavailable',at:Date.now()}});
history.record(main,'unavailable');
history.addSource('repair','https://sample.test/repair',[additional],'repair');
const repaired=history.merge([main])[0];
assert.equal(history.health(repaired).status,'unknown','a new backup deserves a fresh playback check even when the old primary was unavailable');
history.record(repaired,'working');
assert.equal(lib.create(networkStorage).health(repaired).status,'working','verified health persists for unchanged streams');
history.record(repaired,'unavailable');
history.addSource('repair','https://sample.test/repair',[{...additional,url:'https://new.test/changed'}],'repair');
assert.equal(history.health(history.merge([main])[0]).status,'unknown','rotated stream URL invalidates stale health');
history.reportBroken(repaired);
assert.equal(history.health(history.merge([main])[0]).status,'unstable','manual reports survive playlist refresh');
assert(!JSON.stringify(history.state().health).includes('https://'),'health does not store provider URLs');

const ordered=lib.create({getItem:()=>null,setItem(){}});
ordered.addSource('First','https://source.test/one',[main],'first');
ordered.addSource('Second','https://source.test/two',[additional],'second');
ordered.addSource('First','https://source.test/one',[{...main,url:'https://new.test/first'}],'first');
assert.equal(ordered.merge([])[0].url,'https://new.test/first','refresh preserves provider priority');
assert.deepEqual(ordered.state().imports.map(x=>x.id),['first','second']);
console.log('Changed feed health, manual reports and priority on refresh passed');

const reuse=lib.create({getItem:()=>null,setItem(){}});
const variants=['Sport 1','Sport 2','Sport 3','Sport 1 HD'].map((name,i)=>({name,url:'https://demo.test/'+i,language:'English',tvgId:'shared.test'}));
reuse.addSource('Sports','https://demo.test/list',variants);
const firstPass=reuse.merge([]);
assert.equal(firstPass.length,3,'a reused provider identifier cannot collapse numbered channels');
assert.deepEqual(firstPass[0].alternativeUrls,[variants[3].url],'HD variant of the same name remains a backup');
assert.equal(new Set(firstPass.map(c=>c.id)).size,3);
reuse.hideChannel(firstPass[1],true);
reuse.addSource('Sports','https://demo.test/list',[variants[2],variants[1],variants[0],variants[3]]);
const reordered=reuse.merge([]);
assert.equal(reordered.find(c=>c.name==='Sport 1').id,firstPass[0].id);
assert.deepEqual(reordered.filter(c=>reuse.isHidden(c)).map(c=>c.name),['Sport 2']);
const oneBase=reuse.merge([{...variants[0],id:'base',url:'https://demo.test/existing'}]);
assert.equal(oneBase.length,3,'a single matching base record does not absorb other numbered channels');
assert.deepEqual(oneBase[0].alternativeUrls,[variants[0].url,variants[3].url]);
console.log('Shared guide IDs and stable imported identities after reorder passed');

const searches=lib.create({getItem:()=>null,setItem(){}});
for(const q of ['FIFA','fifa','كیفیت','کیفیت','شبکه ٣','شبکه ۳'])searches.rememberSearch(q);
assert.deepEqual(searches.state().recentSearches,['شبکه ۳','کیفیت','fifa']);
assert.deepEqual(lib.validate({recentSearches:['BBC','bbc','BBC','SPORTS']}).recentSearches,['BBC','SPORTS']);
const sportsTest={name:'beIN Sports 1',group:'Sports;Football',language:'English'};
for(const q of ['sports football','football bein','english football','Sports;Football'])assert(lib.searchMatcher(q)(sportsTest),q);
assert(!lib.searchMatcher('news football')(sportsTest));
console.log('Normalized recent searches and multi-field search passed');

const restoreStorage=new Map();
const restoreModel=lib.create({getItem:k=>restoreStorage.get(k),setItem:(k,v)=>restoreStorage.set(k,v)});
restoreModel.setting('motion',false);
const backupBefore=restoreStorage.get('live-channels-experience-v1');
const goodBackup=JSON.parse(restoreModel.backup([c,d],[c]));
let overwrites=0;
for(const damaged of [
  {favorites:[null]}, {recent:[42]}, {preferences:{motion:'yes'}},
  {preferences:{hiddenChannels:[false]}}, {reminders:[{title:'Missing times'}]}
]){
  const invalid=JSON.stringify({...goodBackup,...damaged});
  assert.throws(()=>restoreModel.restore(invalid,[c,d],()=>overwrites++),/backup/i);
}
assert.throws(()=>restoreModel.restore(JSON.stringify(goodBackup),[c],()=>overwrites++),e=>e.code==='MISSING_CHANNELS'&&e.missingFavorites===1&&e.missingRecent===0);
assert.equal(overwrites,0);
assert.equal(restoreStorage.get('live-channels-experience-v1'),backupBefore);
const accepted=restoreModel.restore(JSON.stringify(goodBackup),[c],()=>overwrites++,true);
assert.deepEqual(accepted.favorites,[c]);
assert.equal(overwrites,1);
const many=Array.from({length:45},(_,i)=>({...c,id:'test|'+i}));
const manyBackup=restoreModel.backup(many,many);
assert.equal(restoreModel.restore(manyBackup,many).recent.length,20,'Last watched respects its limit after restore');
assert.equal(restoreModel.restore(manyBackup,many).favorites.length,45);
console.log('Invalid backup refusal, partial restore warning and recent channel limit passed');
