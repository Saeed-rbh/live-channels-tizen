/* Persistent library features. No requests are made merely to browse a channel. */
(function (root) {
  'use strict';
  var KEY='live-channels-experience-v1', DAY=86400000;
  var searchCache=new WeakMap();
  function channelSearch(c,groups){
    var cached=searchCache.get(c);
    if(!cached){cached={};searchCache.set(c,cached);}
    if(groups&&cached.groups===groups)return cached.expanded;
    if(!groups&&cached.raw!==undefined)return cached.raw;
    var terms=[c.name,c.language].concat(groups||c.group,c.aliases||[]);
    if(c.language==='Persian')terms.push('فارسی','Farsi');
    var text=searchText(terms.join(' '));
    if(groups){cached.groups=groups;cached.expanded=text;}
    else cached.raw=text;
    return text;
  }
  function searchMatcher(query){
    var terms=searchText(query).split(' ').filter(Boolean);
    return function(c,groups){
      if(!terms.length)return true;
      var text=channelSearch(c,groups);
      return terms.every(function(term){return text.indexOf(term)>=0;});
    };
  }
  function recentQueries(values){
    var seen=new Set(),out=[];
    for(var i=0;i<values.length&&out.length<6;i++){
      if(typeof values[i]!=='string')continue;
      var label=values[i].trim().slice(0,100),normalized=searchText(label);
      if(!normalized||seen.has(normalized))continue;
      seen.add(normalized);
      out.push(label);
    }
    return out;
  }
  function identity(c){return c.id||c.language+'|'+c.name.toLowerCase();}
  function hash(s){var h=2166136261;for(var i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(36);}
  var feedVersions=new WeakMap(),importedAt=new WeakMap();
  function feedVersion(c){
    if(!feedVersions.has(c)){
      // Channel identity survives provider refreshes. Playback evidence applies
      // only to the stream addresses and player settings that were tested.
      var feeds=[c.url].concat(c.alternativeUrls||[]).map(function(url){
        return [url,(url===c.url?c.userAgent:(c.sourceUserAgents||{})[url])||''];
      });
      feedVersions.set(c,hash(JSON.stringify(feeds)));
    }
    return feedVersions.get(c);
  }
  function http(s){if(typeof s!=='string')return false;try{return /^https?:$/.test(new URL(s).protocol);}catch(e){return false;}}
  function cleanChannel(c){
    if(!c||typeof c.name!=='string'||!c.name.trim()||!http(c.url))return null;
    return {id:typeof c.id==='string'?c.id:'import|'+hash(typeof c.tvgId==='string'&&c.tvgId?c.tvgId+'|'+(c.language||''):c.url),name:c.name.trim().slice(0,200),url:c.url,language:typeof c.language==='string'?c.language.slice(0,60):'',group:typeof c.group==='string'&&c.group.trim()?c.group.slice(0,500):'Imported',tvgId:typeof c.tvgId==='string'?c.tvgId.slice(0,200):'',logo:typeof c.logo==='string'&&/^https:\/\//.test(c.logo)?c.logo:'',userAgent:typeof c.userAgent==='string'?c.userAgent.slice(0,500):'',alternativeUrls:Array.isArray(c.alternativeUrls)?c.alternativeUrls.filter(http).slice(0,30):[],sourceName:typeof c.sourceName==='string'?c.sourceName.slice(0,100):'My playlist'};
  }
  function sameReminder(r,c,p){
    return r.channelId===identity(c)&&r.start===p.start&&r.title===p.title.slice(0,300);
  }
  function defaults(){return {hideUnavailable:true,resumeLast:false,motion:true,hiddenCategories:[],hiddenChannels:[],recentSearches:[],imports:[],health:{},reminders:[]};}
  function validate(value){
    var d=defaults(),v=value&&typeof value==='object'?value:{};
    ['hideUnavailable','resumeLast','motion'].forEach(function(k){if(typeof v[k]==='boolean')d[k]=v[k];});
    if(Array.isArray(v.recentSearches))d.recentSearches=recentQueries(v.recentSearches);
    if(Array.isArray(v.hiddenChannels))d.hiddenChannels=Array.from(new Set(v.hiddenChannels.filter(function(x){return typeof x==='string'&&x.length<500;}))).slice(0,10000);
    if(Array.isArray(v.hiddenCategories))d.hiddenCategories=v.hiddenCategories.filter(function(x){return typeof x==='string'&&x.length<100;}).slice(0,100);
    if(Array.isArray(v.imports))d.imports=v.imports.slice(0,12).filter(function(x){return x&&typeof x.name==='string'&&Array.isArray(x.channels);}).map(function(x){return {id:typeof x.id==='string'?x.id:'source|'+hash(x.name),name:x.name.slice(0,100),url:http(x.url)?x.url:'',at:Number(x.at)||0,channels:x.channels.slice(0,5000).map(cleanChannel).filter(Boolean)};});
    if(d.imports.reduce(function(n,s){return n+s.channels.length;},0)>5000)d.imports=[];
    if(v.health&&typeof v.health==='object')Object.keys(v.health).slice(0,5000).forEach(function(k){var x=v.health[k];if(x&&['working','unstable','unavailable'].indexOf(x.status)>=0&&Number.isFinite(x.at))d.health[k]={status:x.status,at:x.at,feeds:typeof x.feeds==='string'?x.feeds.slice(0,16):'',reason:typeof x.reason==='string'?x.reason.slice(0,200):'',reported:!!x.reported,failures:Math.min(99,Number(x.failures)||0)};});
    if(Array.isArray(v.reminders))d.reminders=v.reminders.slice(0,100).filter(function(r){return r&&typeof r.channelId==='string'&&typeof r.title==='string'&&Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.end>r.start;}).map(function(r){return {channelId:r.channelId,title:r.title.slice(0,300),start:r.start,end:r.end,notified:!!r.notified};});
    return d;
  }
  function create(storage,seed){
    var persistenceTimer=0,hiddenRef,hiddenIds;
    var state;try{state=validate(JSON.parse(storage.getItem(KEY)||'null'));}catch(e){state=defaults();}
    function save(){var text=JSON.stringify(state);if(text.length>3500000)throw Error('Library is too large. Remove a source before adding another.');storage.setItem(KEY,text);if(persistenceTimer){clearTimeout(persistenceTimer);persistenceTimer=0;}}
    function flush(){if(!persistenceTimer)return;clearTimeout(persistenceTimer);persistenceTimer=0;try{save();}catch(e){console.warn('Could not save playback health',e);}}
    function writeHealth(c,type,message){var id=identity(c),old=state.health[id]||{};state.health[id]={status:type,at:Date.now(),feeds:feedVersion(c),reason:(message||'').replace(/https?:\/\/\S+/g,'[source]').slice(0,200),failures:type==='working'?0:(old.failures||0)+1};}
    function change(fn,afterSave){
      var previous=JSON.stringify(state),saved=false;
      try{
        fn();
        save();
        saved=true;
        if(afterSave)afterSave();
      }catch(e){
        state=JSON.parse(previous);
        if(saved)save();
        throw e;
      }
    }
    function health(c,now){
      now=now||Date.now();var h=state.health[identity(c)],base=seed&&seed[identity(c)];
      if(h&&!h.reported&&(h.feeds?h.feeds!==feedVersion(c):importedAt.get(c)>h.at))h=null;
      if(importedAt.has(c))base=null;
      if(h&&now>=h.at&&now-h.at<7*DAY)return {status:h.status,at:h.at,evidence:h.reported?'Reported by you on this device':'Playback on this device',reason:h.reason};
      if(base&&base.status!=='unknown'&&now>=base.at&&now-base.at<7*DAY)return {status:base.status,at:base.at,checkedDate:base.checkedDate,evidence:'Network media check · TV playback may vary',reason:''};
      return {status:'unknown',at:(h||base||{}).at||0,evidence:'No recent playback check',reason:''};
    }
    return {
      state:function(){return state;},save:save,flush:flush,health:health,
      isHidden:function(c){if(hiddenRef!==state.hiddenChannels){hiddenRef=state.hiddenChannels;hiddenIds=new Set(hiddenRef);}return hiddenIds.has(identity(c));},
      hideChannel:function(c,hidden){change(function(){var id=identity(c);state.hiddenChannels=state.hiddenChannels.filter(function(x){return x!==id;});if(hidden){if(state.hiddenChannels.length>=10000)throw Error('Maximum hidden channels reached. Restore some channels first.');state.hiddenChannels.push(id);}});},
      reportBroken:function(c){change(function(){state.health[identity(c)]={status:'unstable',at:Date.now(),reported:true,reason:'Reported as broken by you',failures:0};});},
      rememberSearch:function(query){query=query.trim().slice(0,100);if(query)change(function(){state.recentSearches=recentQueries([query].concat(state.recentSearches));});},
      setting:function(key,value){if(['hideUnavailable','resumeLast','motion','hiddenCategories','hiddenChannels'].indexOf(key)<0)return;change(function(){var candidate={};candidate[key]=value;state[key]=validate(candidate)[key];});},
      record:function(c,type,message){change(function(){writeHealth(c,type,message);});},
      recordPlayback:function(c,type,message){writeHealth(c,type,message);if(!persistenceTimer)persistenceTimer=setTimeout(flush,150);},
      addSource:function(name,url,channels,id){
        var clean=channels.map(cleanChannel).filter(Boolean);if(!clean.length)throw Error('No playable HTTP channels found in this playlist.');
        // Pasted playlists have no URL. Two unrelated files often share the default name.
        var sourceId=id||'source|'+hash(name+'|'+(url||JSON.stringify(clean)));
        change(function(){
          var next=state.imports.slice();
          var index=next.findIndex(function(source){return source.id===sourceId;});
          if(index<0&&next.length>=12)throw Error('Maximum 12 imported sources. Remove a source first.');
          next[index<0?next.length:index]={id:sourceId,name:name.slice(0,100),url:url||'',at:Date.now(),channels:clean};
          if(next.reduce(function(n,s){return n+s.channels.length;},0)>5000)throw Error('Maximum 5,000 imported channels.');
          state.imports=next;
        });
        return clean.length;
      },
      removeSource:function(id){change(function(){state.imports=state.imports.filter(function(s){return s.id!==id;});});},
      merge:function(base){
        var out=base.map(function(c){return Object.assign({},c,{alternativeUrls:(c.alternativeUrls||[]).slice()});}),byUrl=new Map(),byId=new Map();
        if(!state.imports.length)return out;
        var firstName=new Map(),ambiguous=new Set();
        function key(c){return c.tvgId+'|'+(c.language||'');}
        function feedName(c){
          // Ignore quality labels only. Numbers, regions, time shifts and
          // language variants distinguish the programmes a viewer will see.
          return searchText(c.name).replace(/\s+\(?(?:sd|hd|fhd|uhd|4k|[0-9]+p)\)?$/,'').replace(/\s+/g,'');
        }
        function register(c){
          if(!c.tvgId)return;
          var id=key(c),name=feedName(c);
          if(!firstName.has(id))firstName.set(id,name);
          else if(firstName.get(id)!==name)ambiguous.add(id);
        }
        // Inspect all sources up front, so provider order cannot assign the
        // unsuffixed identity to a different numbered feed on each refresh.
        state.imports.forEach(function(source){source.channels.forEach(register);});
        out.forEach(function(c){if(c.tvgId&&firstName.has(key(c)))register(c);});
        function matchKey(c){
          var id=key(c);
          return ambiguous.has(id)?id+'|'+feedName(c):id;
        }
        function index(c){
          [c.url].concat(c.alternativeUrls).forEach(function(u){if(!byUrl.has(u))byUrl.set(u,c);});
          if(c.tvgId&&!byId.has(matchKey(c)))byId.set(matchKey(c),c);
        }
        out.forEach(index);
        state.imports.forEach(function(source){
          source.channels.forEach(function(entry){
            var c=Object.assign({},entry,{sourceName:source.name,alternativeUrls:entry.alternativeUrls.slice()});
            var match=byUrl.get(c.url)||(c.tvgId&&byId.get(matchKey(c)));
            if(c.tvgId&&ambiguous.has(key(c)))c.id+='|'+hash(feedName(c));
            if(match){
              [c.url].concat(c.alternativeUrls).forEach(function(u){
                if(byUrl.has(u))return;
                if(u===c.url&&c.userAgent){
                  match.sourceUserAgents=Object.assign({},match.sourceUserAgents);
                  match.sourceUserAgents[u]=c.userAgent;
                }
                importedAt.set(match,Math.max(importedAt.get(match)||0,source.at));
                match.alternativeUrls.push(u);
                byUrl.set(u,match);
              });
              return;
            }
            c.alternativeUrls=Array.from(new Set(c.alternativeUrls)).filter(function(u){return u!==c.url&&!byUrl.has(u);});
            importedAt.set(c,source.at);
            out.push(c);
            index(c);
          });
        });
        return out;
      },
      reminder:function(c,p){
        var exists=state.reminders.some(function(r){return sameReminder(r,c,p);});
        change(function(){
          state.reminders=state.reminders.filter(function(r){return r.end>Date.now()&&!sameReminder(r,c,p);});
          if(!exists){
            if(state.reminders.length>=100)throw Error('Remove a reminder first.');
            state.reminders.push({channelId:identity(c),title:p.title.slice(0,300),start:p.start,end:p.end,notified:false});
          }
        });
        return !exists;
      },
      due:function(now){var found=state.reminders.filter(function(r){return !r.notified&&r.start-5*60000<=now&&r.end>now;});if(found.length)change(function(){found.forEach(function(r){r.notified=true;});});return found;},
      backup:function(favorites,recent){return JSON.stringify({format:'LiveChannelsSettings',version:1,preferences:{hideUnavailable:state.hideUnavailable,resumeLast:state.resumeLast,motion:state.motion,hiddenCategories:state.hiddenCategories,hiddenChannels:state.hiddenChannels},favorites:favorites.map(identity),recent:recent.map(identity),reminders:state.reminders},null,2);},
      restore:function(text,catalog,applyCollections,allowPartial){
        var backup;
        try{backup=JSON.parse(text);}catch(e){throw Error('This is not valid JSON.');}
        if(!backup||backup.format!=='LiveChannelsSettings'||backup.version!==1)throw Error('Choose a Live Channels settings backup.');
        function requireList(value,limit){
          if(!Array.isArray(value)||value.length>limit||value.some(function(x){return typeof x!=='string'||!x.trim();})){
            throw Error('The backup contains an invalid channel or category list.');
          }
          return Array.from(new Set(value));
        }
        var prefs=backup.preferences===undefined?{}:backup.preferences;
        if(!prefs||typeof prefs!=='object'||Array.isArray(prefs))throw Error('Invalid backup preferences.');
        var next=Object.assign({},state);
        ['hideUnavailable','resumeLast','motion'].forEach(function(k){
          if(!Object.prototype.hasOwnProperty.call(prefs,k))return;
          if(typeof prefs[k]!=='boolean')throw Error('Invalid backup preferences.');
          next[k]=prefs[k];
        });
        if(prefs.hiddenCategories!==undefined)next.hiddenCategories=requireList(prefs.hiddenCategories,100);
        if(prefs.hiddenChannels!==undefined)next.hiddenChannels=requireList(prefs.hiddenChannels,10000);
        if(backup.reminders!==undefined){
          next.reminders=validate({reminders:backup.reminders}).reminders;
          if(!Array.isArray(backup.reminders)||next.reminders.length!==backup.reminders.length)throw Error('The backup contains an invalid reminder.');
        }
        var byId=new Map();
        catalog.forEach(function(c){byId.set(identity(c),c);});
        function resolve(ids){return ids.map(function(id){return byId.get(id);}).filter(Boolean);}
        var favorites=requireList(backup.favorites,500),recent=requireList(backup.recent,500);
        var result={favorites:resolve(favorites),recent:resolve(recent)};
        var missingFavorites=favorites.length-result.favorites.length,missingRecent=recent.length-result.recent.length;
        // An old backup may refer to a playlist the viewer has not imported yet.
        // Report any losses before writing preferences or either collection.
        if(!allowPartial&&(missingFavorites||missingRecent)){
          var warning=Error('Some channels are missing from this library. Import their playlists first or restore only the available channels.');
          warning.code='MISSING_CHANNELS';
          warning.missingFavorites=missingFavorites;
          warning.missingRecent=missingRecent;
          warning.matchedFavorites=result.favorites.length;
          warning.matchedRecent=Math.min(20,result.recent.length);
          throw warning;
        }
        result.recent=result.recent.slice(0,20);
        change(function(){state=validate(next);},function(){if(applyCollections)applyCollections(result);});
        return result;
      }
    };
  }
  function football(programmes,channel){
    if(channel&&/\bNFL\b/i.test(channel.name))return [];
    return programmes.filter(function(p){
      if(p.football===false)return false;
      // Some XMLTV feeds flag gridiron coverage as "football" too.
      if(/\b(?:american football|college football|australian football|gaelic football|NFL|ACC Huddle|SEC Nation|college gameday|fantasy footballers?|(?:SEC|B1G|pro|fantasy) football|football america|pinstripe bowl)\b/i.test(p.title))return false;
      return p.football===true||/\b(?:soccer|football|premier league|champions league|la liga|ligue 1|serie a|bundesliga|world cup qualifying)\b|فوتبال/i.test(p.title);
    });
  }
  function events(catalog,get,day,now){
    var start=new Date(day);start.setHours(0,0,0,0);var end=new Date(start);end.setDate(end.getDate()+1);var grouped=new Map();
    catalog.forEach(function(c){football(get(c).programmes,c).forEach(function(p){if(p.start>=end.getTime()||p.end<=start.getTime())return;var key=p.title.trim().toLowerCase()+'|'+p.start;var e=grouped.get(key);if(!e){e={title:p.title,start:p.start,end:p.end,channels:[],listings:[],programme:p};grouped.set(key,e);}if(!e.channels.some(function(x){return identity(x)===identity(c);})){e.channels.push(c);e.listings.push(p);e.end=Math.max(e.end,p.end);}});});
    return Array.from(grouped.values()).sort(function(a,b){return a.start-b.start;});
  }
  function searchText(text){return text.normalize('NFKD').replace(/[\u200c\u200d;]+/g,' ').replace(/\u0640/g,'').replace(/[\u0300-\u036f\u064b-\u065f]/g,'').replace(/ك/g,'ک').replace(/ي/g,'ی').replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d));}).replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d));}).replace(/\s+/g,' ').trim().toLowerCase();}
  var api={searchMatcher:searchMatcher,sameReminder:sameReminder,searchText:searchText,channelSearch:channelSearch,create:create,identity:identity,validate:validate,football:football,events:events,http:http,hash:hash};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.libraryExperience=api;
}(this));
