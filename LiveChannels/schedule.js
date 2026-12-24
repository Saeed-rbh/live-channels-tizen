(function(root){
  'use strict';
  var prepared=new WeakMap();
  function programmes(entry){
    if(!entry||!Array.isArray(entry.programmes))return [];
    var cached=prepared.get(entry),source=entry.programmes;
    if(!cached||cached.source!==source||cached.length!==source.length){
      cached={source:source,length:source.length,sorted:source.filter(function(p){return p&&Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.end>p.start&&typeof p.title==='string';}).sort(function(a,b){return a.start-b.start;})};
      prepared.set(entry,cached);
    }
    return cached.sorted;
  }
  function listings(data,channel,now){
    var best={now:null,next:null,programmes:[],source:null},rank=0;
    if(!data||!data.channels)return best;
    // Keep one coherent schedule. Prefer a live listing, then future, then history.
    [channel.url].concat(channel.alternativeUrls||[],channel.legacyUrls||[]).some(function(url){
      var entry=data.channels[url],ps=programmes(entry);
      if(!ps.length)return false;
      var current=ps.find(function(p){return p.start<=now&&now<p.end;})||null;
      var next=ps.find(function(p){return current?p.start>=current.end:p.start>now;})||null;
      var score=current?3:next?2:1;
      if(score>rank){
        rank=score;
        best={now:current,next:next,programmes:ps,updated:entry.generatedAt,source:typeof entry.source==='string'?entry.source:null};
      }
      return rank===3;
    });
    best.programmes=best.programmes.slice();
    return best;
  }
  function windowFor(day,slot){
    // Use local clock boundaries. Adding elapsed hours to midnight misses
    // the last hour of a fall-back day and spills into the next spring day.
    var start=new Date(day),end=new Date(day);
    start.setHours(slot*3,0,0,0);
    end.setHours((slot+1)*3,0,0,0);
    return {start:start.getTime(),end:end.getTime()};
  }
  function today(programmes,now){
    var start=new Date(now);start.setHours(0,0,0,0);var end=new Date(start);end.setDate(end.getDate()+1);
    return programmes.filter(function(p){return p.start<end.getTime()&&p.end>start.getTime();});
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={listings:listings,windowFor:windowFor,today:today};return;}
  var data={channels:Object.create(null)},loaded=false,listeners=[];
  var pending=0,requestedBundle=false,nextFetch=0;
  var remoteUrl='https://raw.githubusercontent.com/Saeed-rbh/live-channels-tizen/main/LiveChannels/schedules.json';
  function hidden(){return root.document&&root.document.hidden;}
  function emit(){if(!hidden())listeners.forEach(function(fn){fn();});}
  function mergeGuide(value){
    if(!value||!Number.isFinite(value.generatedAt)||!value.channels||
       typeof value.channels!=='object'||Array.isArray(value.channels))return null;
    var now=Date.now(),usable=false,changed=false;
    // Providers can fail independently. Keep the newest usable schedule for
    // each feed regardless of which request finishes first.
    Object.keys(value.channels).forEach(function(url){
      var entry=value.channels[url],previous=data.channels[url];
      var rows=programmes(entry);
      if(!rows.length)return;
      var fresh=rows.some(function(p){return p.end>now;});
      if(fresh)usable=true;
      if(previous){
        var hadFuture=programmes(previous).some(function(p){return p.end>now;});
        if(hadFuture&&!fresh)return;
        if(hadFuture===fresh&&previous.generatedAt>=value.generatedAt)return;
      }
      entry.generatedAt=value.generatedAt;
      data.channels[url]=entry;
      changed=true;
    });
    return {changed:changed,usable:usable};
  }
  function fetchGuide(url){
    var finished=false;
    function finish(value){
      if(finished)return;
      finished=true;
      pending--;
      var result=mergeGuide(value);
      if(url===remoteUrl)nextFetch=Date.now()+(result&&result.usable?3600000:300000);
      if((result&&result.changed)||(!pending&&!loaded)){
        loaded=true;
        emit();
      }
    }
    try{
      var xhr=new XMLHttpRequest();
      xhr.open('GET',url,true);
      xhr.timeout=15000;
      xhr.onload=function(){
        var value=null;
        if(xhr.status===200||(xhr.status===0&&url==='schedules.json')){
          try{value=JSON.parse(xhr.responseText);}catch(e){}
        }
        finish(value);
      };
      xhr.onerror=xhr.ontimeout=function(){finish(null);};
      xhr.send();
    }catch(e){finish(null);}
  }
  root.channelSchedule={
    get:function(c){var result=listings(data,c,Date.now());result.loading=!loaded;return result;},
    today:today,windowFor:windowFor,
    subscribe:function(fn){listeners.push(fn);},
    refresh:function(){
      var now=Date.now();
      if(hidden()||pending||(now<nextFetch&&nextFetch-now<=3600000))return;
      pending=requestedBundle?1:2;
      if(!requestedBundle){
        requestedBundle=true;
        fetchGuide('schedules.json');
      }
      fetchGuide(remoteUrl);
    }
  };
  function tick(){
    if(hidden())return;
    root.channelSchedule.refresh();
    emit();
  }
  root.channelSchedule.refresh();
  setInterval(tick,60000);
  if(root.document)root.document.addEventListener('visibilitychange',tick);
}(this));
