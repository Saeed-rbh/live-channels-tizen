const health = require('./channel-health.json');
function nameOf(name) {
  let n=name.replace(/\s*\((?:\d+p|\d+[kK]|[FU]?HD|SD)\)\s*/g,' ').replace(/\s*\[(?:Geo-blocked|Not 24\/7)\]/gi,' ').replace(/[ⒼⓈⓎ]/g,'').trim().replace(/\s+(?:HD|SD|FHD)$/i,'').replace(/\s+/g,' ');
  const numbered=/^IRIB\s*(?:TV\s*)?([1-4])$/i.exec(n);
  if(numbered)return 'IRIB TV'+numbered[1];
  if(/^IRIB\s*(?:TV\s*)?5(?:\s*\(?Tehran\)?(?:\s*TV)?)?$/i.test(n))return 'IRIB TV5 (Tehran)';
  if(/^(?:CBS Sports )?Golazo Network$/i.test(n))return 'CBS Sports Golazo Network';
  if(/^Manoto(?: TV)?$/i.test(n))return 'Manoto';
  if(/^NHK World(?:[ -]Japan)?$/i.test(n))return 'NHK World-Japan';
  if(/^beIN Sports Xtra en Espa[nñ]ol$/i.test(n))return 'beIN Sports Xtra en Español';
  return n;
}
function sourceUrl(url,name) {
  try {
    const p=new URL(url);let network;
    if(p.hostname==='lenz.splus.ir'){
      const m=/^IRIB\s*(?:TV\s*)?([1-5])(?:\b|$)/i.exec(name);
      if(m)network=m[1]==='5'?'tehran':'tv'+m[1];
    }
    if(/(?:^|\.)telewebion\.(?:ir|com)$/.test(p.hostname)){
      const m=/\/(?:ek\/)?([^/]+)\/live\//.exec(p.pathname);if(m)network=m[1]==='tamasha'?'hdtest':m[1];
    }
    return network?'https://ncdn.telewebion.ir/'+network+'/live/playlist.m3u8':url;
  }catch(_){return url;}
}
const keyOf=c=>c.language+'|'+nameOf(c.name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function maintain(input) {
  const good=new Set(health.availableUrls),bad=new Set(health.unavailableUrls),repairs=new Map(health.repairs.map(r=>[r.url,r.preferredUrl]));
  const groups=new Map();
  for(const channel of input){
    const key=keyOf(channel);let group=groups.get(key);
    if(!group){group={firstUrl:channel.url,channel:{...channel,id:key,name:nameOf(channel.name)},sources:[],legacy:new Set(),names:new Set()};groups.set(key,group);}
    group.names.add(channel.name);
    group.channel.group=[...new Set((group.channel.group+';'+channel.group).split(';').filter(Boolean))].join(';');
    if(channel.verified)group.channel.verified=true;
    if(!group.channel.logo&&channel.logo)group.channel.logo=channel.logo;
    for(const url of [channel.url,...channel.alternativeUrls||[],...channel.legacyUrls||[]])group.legacy.add(url);
    const preferred=repairs.get(channel.url);
    const urls=[...(preferred?[preferred]:[]),channel.url,...channel.alternativeUrls||[]];
    for(const url of urls){
      const normalized=sourceUrl(url,channel.name);
      const score=good.has(url)?0:bad.has(url)?2:1;
      const userAgent=url===channel.url?channel.userAgent:channel.sourceUserAgents?.[url];
      const old=group.sources.find(s=>s.url===normalized);
      if(old){old.score=Math.min(old.score,score);if(!old.userAgent)old.userAgent=userAgent;continue;}
      group.sources.push({url:normalized,score,userAgent});
    }
  }
  const result=[];
  for(const group of groups.values()){
    const c=group.channel;group.sources.sort((a,b)=>a.score-b.score);
    c.url=group.sources[0].url;c.alternativeUrls=group.sources.slice(1).map(s=>s.url);
    // Sorting and source repair may promote a backup to the primary position.
    c.userAgent=group.sources[0].userAgent||'';
    delete c.sourceUserAgents;
    for(const source of group.sources.slice(1)){
      if(!source.userAgent)continue;
      c.sourceUserAgents=c.sourceUserAgents||{};
      c.sourceUserAgents[source.url]=source.userAgent;
    }
    const active=new Set(group.sources.map(s=>s.url));c.legacyUrls=[...group.legacy].filter(u=>!active.has(u));c.aliases=[...group.names].filter(n=>n!==c.name);
    c.sourceCheckedAt=health.checkedAt;
    if(health.repairs.some(r=>group.legacy.has(r.url)))c.playbackNote='Preferred source repaired after media-delivery audit on '+health.checkedAt+'. TV playback may vary.';
    // Native TV verification belongs to the tested URL, not a promoted backup.
    if(c.url!==group.firstUrl)c.verified=false;
    result.push(c);
  }
  return result.sort((a,b)=>Number(b.verified)-Number(a.verified)||a.name.localeCompare(b.name));
}
module.exports={maintain,nameOf,sourceUrl,keyOf};
