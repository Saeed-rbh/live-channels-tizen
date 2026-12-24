const assert=require('assert'),fs=require('fs'),vm=require('vm');
const {maintain,nameOf,keyOf,sourceUrl}=require('../scripts/maintain-catalog.cjs');
const library=require('../LiveChannels/channel-library.js');
let context={};vm.runInNewContext(fs.readFileSync('LiveChannels/catalog.js','utf8'),{window:context});const catalog=context.unifiedCatalog;
assert.equal(new Set(catalog.map(c=>c.id)).size,catalog.length,'one entry per canonical identity');
for(const c of catalog)assert.equal(new Set([c.url,...c.alternativeUrls]).size,c.alternativeUrls.length+1,c.name);
assert.equal(catalog.filter(c=>c.name==='IRIB TV3').length,1);
assert(catalog.some(c=>c.name==='IRIB TV1 +'),'time-shift/plus channel remains separate');
assert.notEqual(nameOf('BBC One East (720p)'),nameOf('BBC One West (1080p)'));
assert.notEqual(nameOf('Red Bull TV UK (1080p)'),nameOf('Red Bull TV US (1080p)'));
assert.notEqual(nameOf('NHK World Premium (720p)'),nameOf('NHK World-Japan'));
assert.equal(sourceUrl('https://lenz.splus.ir/PLTV/test/index.m3u8','IRIB5 Tehran TV'),'https://ncdn.telewebion.ir/tehran/live/playlist.m3u8');
const fixture=[{name:'IRIB3 (1080p)',language:'Persian',group:'Sports',url:'https://old.example/irib3'}, {name:'IRIB TV3',language:'Persian',group:'Football',url:'https://new.example/irib3'}];
const merged=maintain(fixture);assert.equal(merged.length,1);assert.equal(library.migrate(merged,fixture).length,1,'duplicate favorites collapse');
assert.equal(library.migrate(merged,fixture)[0].id,merged[0].id);
const channel={id:'one',name:'One',url:'https://new.example/live',alternativeUrls:['https://backup.example/live'],legacyUrls:['https://old.example/live']};
assert.equal(library.migrate([channel],[{url:channel.legacyUrls[0]}])[0],channel,'old source saved before repair migrates');
assert.equal(library.migrate([channel],[{url:'https://not-in-catalog'}]).length,0);
console.log('Catalog identity, regional/plus separation, source uniqueness and saved-channel migration passed');

const numbered=catalog.find(c=>c.name==='beIN Sports 1');assert(numbered);assert.equal(numbered.language,'Arabic');assert.equal(numbered.requested,true);assert(numbered.group.includes('Football'));assert.equal(catalog.filter(c=>c.language==='Arabic').length,1,'only explicitly requested numbered beIN exception');

const feedA={...fixture[0],name:'Test News',userAgent:'PrimaryAgent'};
const feedB={...fixture[1],name:'Test News HD',userAgent:'SecondAgent'};
const uaMerged=maintain([feedA,feedB])[0];
assert.equal(uaMerged.userAgent,'PrimaryAgent');
assert.equal(uaMerged.sourceUserAgents?.[feedB.url],'SecondAgent','merging channels retains the backup’s own player requirements');
assert.equal(uaMerged.sourceUserAgents?.[feedA.url],undefined,'primary user agent is stored only once');
console.log('Source-specific catalog user agents passed');
const experience=require('../LiveChannels/experience.js');
for(const [query,expected] of [
 ['شبکه سه','IRIB TV3'],['شبكه ۳','IRIB TV3'],['شبکه ٣','IRIB TV3'],['IRIB TV 3','IRIB TV3'],
 ['ورزش','IRIB Varzesh'],['بی بی سی','BBC Persian'],['بی‌بی‌سی','BBC Persian'],['بیبیسی','BBC Persian'],
 ['ایران اینترنشنال','Iran International'],['منوتو','Manoto'],['من و تو','Manoto'],
 ['پرشیانا اسپورت ۲','Persiana Sports 2'],['شبکه تهران','IRIB TV5 (Tehran)'],['تلوبیون ورزش ۳','Telewebion Sport 3'],
 ['شبکه آبادان','Abadan TV']
]){
  const match=c=>experience.channelSearch(c).includes(experience.searchText(query));
  const found=catalog.find(c=>c.name===expected);
  assert(found&&match(found),query+' finds '+expected);
  assert(experience.channelSearch(found,found.group.split(';')).includes(experience.searchText(query)),'guide also finds '+expected);
}
assert(!catalog.some(c=>/group-title=/.test(c.name)),'playlist metadata is not a display name');
console.log('Persian searches, digit variants and clean names passed');
const persianChannels=catalog.filter(c=>c.language==='Persian');
assert(persianChannels.length>=300);
for(const channel of persianChannels){
  const aliases=channel.aliases.filter(a=>/[\u0621-\u063a\u0641-\u064a\u067e\u0686\u0698\u06a9\u06af\u06cc]/.test(a));
  assert(aliases.length,channel.name+' should have a Persian search spelling');
  assert(aliases.every(a=>experience.channelSearch(channel).includes(experience.searchText(a))));
}
console.log('Checked native search labels for '+persianChannels.length+' Persian channels');

for(const failure of ['read','getter']){
  let available=false,warnings=0;
  const data=new Map([['favorites','original']]);
  const store={
    getItem(k){if(!available)throw Error('Read error');return data.get(k)||null;},
    setItem(k,v){data.set(k,v);},removeItem(k){data.delete(k);}
  };
  const host={get localStorage(){if(!available&&failure==='getter')throw Error('Access denied');return store;}};
  const session=library.storageSession(host,()=>warnings++);
  assert.equal(session.getItem('favorites'),null);
  available=true;
  session.setItem('favorites','temporary');
  assert.equal(session.getItem('favorites'),'temporary');
  session.removeItem('favorites');
  assert.equal(session.getItem('favorites'),null);
  assert.equal(warnings,1);
  const reopened=library.storageSession(host);
  assert.equal(reopened.getItem('favorites'),'original','automatic migration must never overwrite unreadable collections');
  store.setItem=()=>{throw Error('Storage full');};
  assert.throws(()=>reopened.setItem('favorites','new'),/Storage full/,'quota errors must still reach the UI');
}
console.log('Temporary storage, saved library isolation and quota errors passed');

const parsePlaylist=require('../LiveChannels/playlist.js');
const samplePlaylist=[
  '\uFEFF#EXTM3U',
  '#EXTINF:-1 tvg-id="One.test" tvg-name="One, International" tvg-language="English",',
  '#EXTGRP:News',
  '#EXTVLCOPT:http-user-agent=Sample Player',
  'one.m3u8',
  '#EXTINF:-1 tvg-name="Old name" group-title="Football",Sports, East',
  '#EXTGRP:Ignored fallback',
  '/two.m3u8',
  '#EXTINF:-1 tvg-name="سه" tvg-language="Persian",  ',
  'three.m3u8',
  '#EXTINF:-1 tvg-id="unnamed",',
  'untitled.ts'
].join('\r\n');
const importedRows=parsePlaylist(samplePlaylist,'https://local.test/list/channels.m3u');
assert.deepEqual(importedRows.map(c=>c.name),['One, International','Sports, East','سه'],'fall back to tvg-name only when the display name is empty');
assert.deepEqual(importedRows.map(c=>c.group),['News','Football',''],'EXTGRP supplies a missing category without replacing group-title');
assert.equal(importedRows[0].url,'https://local.test/list/one.m3u8');
assert.equal(importedRows[0].userAgent,'Sample Player');
assert.equal(importedRows[1].userAgent,'');
console.log('M3U alternate names, group fallbacks, metadata boundaries and relative streams passed');
