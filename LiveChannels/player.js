(function () {
  'use strict';

  var surface = document.getElementById('av-surface');
  var video = document.getElementById('browser-video');
  var close = function () {};
  var generation = 0;
  var activeEngine = '';
  var resolvedStreams = new Map();
  var failedSources = new Map();
  var REUSE_MS = 5 * 60000;
  function rememberResolved(key,url){
    resolvedStreams.delete(key);
    resolvedStreams.set(key,{url:url,engine:activeEngine,at:Date.now()});
    if(resolvedStreams.size>100)resolvedStreams.delete(resolvedStreams.keys().next().value);
  }
  var advanceSource = function(){return false;};

  // Each engine owns one deadline. Pause suspends it without forgetting why
  // we were waiting. Repeated waiting events cannot extend the deadline.
  var activeWatch=null;
  function playbackWatch(fail){
    var deferredError=null;
    var timer=null,delay=0,message='',paused=false,closed=false,stall=false;
    function clear(){
      window.clearTimeout(timer);
      timer=null;
      delay=0;
    }
    function arm(){
      if(closed||paused||!delay||timer!==null)return;
      timer=window.setTimeout(function(){
        timer=null;
        if(!closed&&!paused&&(!stall||!isPaused()))fail(message);
      },delay);
    }
    function start(ms,text,isStall){
      clear();
      delay=ms;
      message=text;
      stall=!!isStall;
      arm();
    }
    var watch={
      start:start,
      waiting:function(){if(!delay)start(20000,'Stream stalled while buffering.',true);},
      ready:clear,
      paused:function(){return paused;},
      pause:function(value){
        paused=value;
        if(paused){window.clearTimeout(timer);timer=null;}
        else arm();
      },
      deferFailure:function(reason){
        if(!paused)return false;
        deferredError=deferredError||reason||'The paused stream ended.';
        return true;
      },
      resumeRecovery:function(){
        if(!deferredError||closed)return false;
        paused=false;
        fail(deferredError);
        return true;
      },
      resumeFailed:function(){if(!paused&&!closed)fail('The TV could not resume this stream.');},
      close:function(){closed=true;clear();if(activeWatch===watch)activeWatch=null;}
    };
    activeWatch=watch;
    return watch;
  }

  function playCompatible(channel, report, onFailure) {
    if (!window.Hls || !window.Hls.isSupported()) {
      onFailure('Compatibility playback is unavailable on this device.');
      return;
    }
    activeEngine='compat';
    var active = true;
    var recoveredMedia=false;
    var hls;
    var watch=playbackWatch(fail);
    var mediaErrorTimer=null;
    close = function () {
      if (!active) return;
      active = false;
      watch.close();
      window.clearTimeout(mediaErrorTimer);
      video.onplaying = video.onwaiting = video.onerror = video.onended = null;
      if (hls) hls.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.hidden = true;
    };
    function fail(message) {
      if (!active||watch.deferFailure(message)) return;
      close();
      onFailure(message);
    }
    report('Connecting with compatibility player…');
    surface.hidden = true;
    video.hidden = false;
    watch.start(15000,'Stream connection timed out.');
    video.onplaying = function () {
      if (!active) return;
      watch.ready();
      window.clearTimeout(mediaErrorTimer);
      if(!watch.paused())report('');
    };
    video.onwaiting = function () {
      if (!active) return;
      if(!watch.paused())report('Buffering…');
      watch.waiting();
    };
    function recoverMedia(){
      if(!active)return;
      window.clearTimeout(mediaErrorTimer);
      if(watch.deferFailure('The paused video could not be decoded.'))return;
      if(recoveredMedia||!hls||typeof hls.recoverMediaError!=='function'){
        fail('The TV could not decode this stream.');
        return;
      }
      recoveredMedia=true;
      if(!watch.paused())report('Recovering video…');
      watch.start(15000,'Video recovery timed out.');
      try{hls.recoverMediaError();}catch(e){fail('The TV could not recover this stream.');}
    }
    video.onerror = function () {
      // HLS may report the same decoder failure during this event dispatch.
      if(!active)return;
      window.clearTimeout(mediaErrorTimer);
      mediaErrorTimer=window.setTimeout(recoverMedia,0);
    };
    video.onended = function () { fail('The stream ended.'); };
    try {
      hls = new window.Hls({ enableWorker: false, backBufferLength: 10, maxBufferLength: 15 });
      hls.on(window.Hls.Events.ERROR, function (event, data) {
        if (active && data.fatal) {
          if(data.type==='mediaError'){recoverMedia();return;}
          var code = data.response && data.response.code;
          fail(code ? 'Stream provider returned HTTP ' + code + '.' :
            (data.type === 'networkError' ? 'The stream provider did not respond. Try again later.' : 'Stream unavailable (' + data.details + ').'));
        }
      });
      hls.on(window.Hls.Events.MANIFEST_PARSED, function () {
        if (!active||watch.paused()) return;
        try{
          var attempt = video.play();
          if (attempt) attempt.catch(function () { if(!watch.paused())fail('The TV could not start this stream.'); });
        }catch(e){fail('The TV could not start this stream.');}
      });
      hls.loadSource(channel.url);
      if(active)hls.attachMedia(video);
    } catch (error) { fail('Compatibility player: ' + error.message); }
  }

  function offline(){
    return window.navigator&&window.navigator.onLine===false;
  }
  function playWithFallback(channel, report, onFailure) {
    // Allow the first attempt even on a local network. Once it fails, a
    // second engine or a new playlist lookup cannot repair lost connectivity.
    if(channel.preferredEngine==='compat'&&window.Hls&&window.Hls.isSupported()){
      playCompatible(channel,report,function(message){
        if(offline())onFailure(message);
        else playDirect(channel,report,onFailure);
      });
      return;
    }
    playDirect(channel, report, function (message) {
      if(offline()){onFailure(message);return;}
      if (!/\.(?:mpd|mp4|webm|ts)(?:[?#]|$)/i.test(channel.url) && window.Hls && window.Hls.isSupported()) {
        playCompatible(channel, report, onFailure);
      } else { onFailure(message); }
    });
  }

  function playDirect(channel, report, onFailure) {
    var api = window.webapis && window.webapis.avplay;
    activeEngine=api?'native':'browser';
    var active = true;
    var failed = false;
    var watch=playbackWatch(fail);
    var started = false;
    var buffering = false;
    var lastPosition = null;

    function status(message) {
      if (active && !failed && !watch.paused()) report(message);
    }

    function playing() {
      if (!active || failed) return;
      started = true;
      watch.ready();
      status('');
    }

    function fail(message) {
      if (!active || failed || watch.deferFailure(message)) return;
      failed = true;
      close();
      onFailure(message || 'This stream could not play. Return to the guide to try another channel.');
    }

    status('Connecting…');
    watch.start(10000,'The stream took too long to respond. Return to the guide to try another channel.');

    close = function () {
      if (!active) return;
      active = false;
      watch.close();
      if (api) {
        try {
          var state = api.getState();
          if (state === 'READY' || state === 'PLAYING' || state === 'PAUSED') api.stop();
        } catch (error) {
          console.warn('AVPlay stop failed', error);
        }
        try {
          if (api.getState() !== 'NONE') api.close();
        } catch (error) {
          console.warn('AVPlay close failed', error);
        }
        surface.hidden = true;
      } else {
        video.onplaying = video.onwaiting = video.onerror = video.onended = null;
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.hidden = true;
      }
    };

    try {
      if (api) {
        surface.hidden = false;
        api.open(channel.url);
        if (channel.userAgent) api.setStreamingProperty('USER_AGENT', channel.userAgent);
        api.setListener({
          onbufferingstart: function () {
            if (!active) return;
            status('Buffering…');
            buffering=true;
            if(started)watch.waiting();
          },
          onbufferingcomplete: function () {
            if (!active) return;
            buffering=false;
            if (started) playing();
          },
          oncurrentplaytime: function (ms) {
            if(!active||watch.paused())return;
            var moved=Number.isFinite(ms)&&ms>(lastPosition===null?0:lastPosition);
            if(Number.isFinite(ms))lastPosition=ms;
            // Some AVPlay streams resume ticking without a buffering-complete callback.
            if((!started&&!buffering)||(buffering&&moved)){
              buffering=false;
              playing();
            }
          },
          onerror: function (error) {
            console.warn('AVPlay playback error', error);
            fail('Samsung player: ' + error);
          },
          onstreamcompleted: function () { fail('The stream ended.'); }
        });
        // AVPlay always uses a 1920×1080 coordinate space for the TV display.
        api.setDisplayRect(0, 0, 1920, 1080);
        api.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
        api.prepareAsync(function () {
          if (!active) return;
          try {
            api.play();
          } catch (error) {
            console.warn('AVPlay could not start', error);
            fail();
          }
        }, function (error) {
          if(!active)return;
          error=error||{};
          console.warn('AVPlay prepare failed', error);
          fail('Samsung player: ' + (error.message || error.name || 'Could not prepare stream'));
        });
      } else {
        video.hidden = false;
        video.onplaying = playing;
        video.onwaiting = function () { if(active){status('Buffering…');watch.waiting();} };
        video.onerror = function () { fail(); };
        video.onended = function () { fail('The stream ended.'); };
        video.src = channel.url;
        var attempt = video.play();
        if (attempt) attempt.catch(function () { if(!watch.paused())fail(); });
      }
    } catch (error) {
      console.warn('Player setup failed', error);
      fail();
    }
  }

  function playSource(channel, report, onFailure) {
    close();
    channel = Object.assign({}, channel);
    var parsedUrl = new URL(channel.url);
    var legacyIrib = /^IRIB(?: TV)?([1-5])(?:\b|$)/i.exec(channel.name || '');
    if (parsedUrl.hostname === 'lenz.splus.ir' && legacyIrib) {
      channel.url = 'https://ncdn.telewebion.ir/' + (legacyIrib[1] === '5' ? 'tehran' : 'tv' + legacyIrib[1]) + '/live/playlist.m3u8';
      parsedUrl = new URL(channel.url);
    }
    if (parsedUrl.hostname === 'lenz.splus.ir' && parsedUrl.pathname.indexOf('/3221226637/') !== -1) {
      channel.url = 'https://ncdn.telewebion.ir/tv1/live/playlist.m3u8';
      parsedUrl = new URL(channel.url);
    }
    var host = parsedUrl.hostname;
    if (/(?:^|\.)(?:youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com|dai\.ly)$/.test(host)) {
      close = function () {};
      onFailure('This source links to a video website instead of a direct TV stream.');
      return;
    }
    var telewebion = /(?:^|\.)telewebion\.(?:ir|com)$/.test(host);
    if (telewebion) {
      var network = /\/(?:ek\/)?([^/]+)\/live\//.exec(parsedUrl.pathname);
      if (network && network[1] === 'tamasha') network[1] = 'hdtest';
      if (network) channel.url = 'https://ncdn.telewebion.ir/' + network[1] + '/live/playlist.m3u8';
    }
    var ifilm = host === 'live.presstv.co.uk' && /^https:\/\/live\.presstv\.co\.uk\/hls\/ifilm/i.test(channel.url);
    var original = function (message) { onFailure(message); };
    if (!telewebion && !ifilm) {
      playWithFallback(channel, report, original);
      return;
    }

    // Reuse only a rendition that actually produced video. Expiry or any error
    // returns to a fresh master lookup, so signed/rotating URLs can recover.
    var resolverKey = channel.url;
    var cached = resolvedStreams.get(resolverKey);
    if(cached && Date.now()-cached.at<REUSE_MS){
      var rendition = Object.assign({},channel,{url:cached.url,preferredEngine:cached.engine});
      var playCached=telewebion&&window.Hls&&window.Hls.isSupported()?playCompatible:playWithFallback;
      playCached(rendition,report,function(message){
        if(offline()){onFailure(message);return;}
        resolvedStreams.delete(resolverKey);
        playSource(channel,report,onFailure);
      });
      return;
    }
    resolvedStreams.delete(resolverKey);
    var request = new XMLHttpRequest();
    var cancelled = false;
    close = function () {
      cancelled = true;
      request.abort();
    };
    report('Finding a compatible stream…');

    function start(url) {
      if (cancelled) return;
      cancelled = true;
      if (!url || url === channel.url) {
        playWithFallback(channel, report, original);
        return;
      }
      var rendition = { url: url, userAgent: channel.userAgent, preferredEngine:channel.preferredEngine };
      function resolvedReport(text){if(!text)rememberResolved(resolverKey,url);report(text);}
      if (telewebion && window.Hls && window.Hls.isSupported()) {
        playCompatible(rendition, resolvedReport, function(message){
          resolvedStreams.delete(resolverKey);
          original(message);
        });
        return;
      }
      playWithFallback(rendition, resolvedReport, function (message) {
        if(offline()){original(message);return;}
        resolvedStreams.delete(resolverKey);
        report('Trying the original stream…');
        playWithFallback(channel, report, original);
      });
    }

    request.onload = function () {
      if (request.status !== 200 || !/^#EXTM3U/.test(request.responseText)) {
        start();
        return;
      }
      var lines = request.responseText.split(/\r?\n/).map(function (line) { return line.trim(); });
      var variant = lines.find(function (line, index) {
        if (!/^#EXT-X-STREAM-INF:/.test(lines[index - 1] || '')) return false;
        return telewebion ? /^480p\/index\.m3u8(?:[?#]|$)/i.test(line) : /_4_\d+\/index\.m3u8(?:[?#]|$)/i.test(line);
      });
      if (!variant) {
        start();
        return;
      }
      var resolved;
      try {
        resolved = new URL(variant, request.responseURL || channel.url);
      } catch (error) {
        start();
        return;
      }
      var expectedHost = telewebion ? /(?:^|\.)telewebion\.ir$/ : /^live\.presstv\.co\.uk$/;
      start(resolved.protocol === 'https:' && expectedHost.test(resolved.hostname) ? resolved.href : null);
    };
    request.onerror = request.ontimeout = function () { start(); };
    try {
      request.open('GET', channel.url, true);
      request.timeout = 6000;
      request.send();
    } catch (error) {
      start();
    }
  }

  function preferences() {
    try {
      var stored = JSON.parse((window.channelStorage||localStorage).getItem('live-channels-preferred-sources') || '{}');
      var valid = {};
      if (stored && typeof stored === 'object') Object.keys(stored).forEach(function (key) {
        var value = stored[key];
        if (value && typeof value.url === 'string' && Number.isFinite(value.at)) valid[key] = value;
      });
      return valid;
    }
    catch (error) { return {}; }
  }

  function prunePreferences(catalog){
    var saved=preferences(),keys=Object.keys(saved);
    if(!keys.length)return;
    var valid=new Map();
    catalog.forEach(function(c){valid.set(c.id||c.language+'|'+c.name,c);});
    var changed=false;
    keys.forEach(function(key){
      var c=valid.get(key),value=saved[key];
      if(!c||Date.now()-value.at>=7*86400000||
         (c.url!==value.url&&(c.alternativeUrls||[]).indexOf(value.url)<0)){
        delete saved[key];
        changed=true;
      }
    });
    if(changed){
      try{(window.channelStorage||localStorage).setItem('live-channels-preferred-sources',JSON.stringify(saved));}
      catch(error){console.warn('Could not update source preferences',error);}
    }
  }

  function play(channel, report, observe) {
    var session = ++generation;
    close();
    close = function () {};
    var key = channel.id || channel.language + '|' + channel.name;
    var saved = preferences();
    var urls = [channel.url].concat(channel.alternativeUrls || []).filter(function (url, index, all) {
      if(typeof url!=='string'||all.indexOf(url)!==index)return false;
      try{return /^https?:$/.test(new URL(url).protocol);}catch(e){return false;}
    });
    var preferred = saved[key];
    var now=Date.now();
    failedSources.forEach(function(at,url){if(now-at>=REUSE_MS)failedSources.delete(url);});
    // Keep every backup available, but defer sources that recently exhausted both engines.
    urls=urls.filter(function(url){return !failedSources.has(url);}).concat(urls.filter(function(url){return failedSources.has(url);}));
    if (preferred && !failedSources.has(preferred.url) && Date.now() - preferred.at < 7 * 86400000 && urls.indexOf(preferred.url) !== -1) {
      urls.splice(urls.indexOf(preferred.url), 1); urls.unshift(preferred.url);
    }
    var index = 0;
    var attempt = 0;
    var lastError = '';
    var skipped = false;
    function emit(type,message){if(observe){try{observe({type:type,channel:channel,index:index,total:urls.length,message:message||'',engine:activeEngine});}catch(e){console.warn('Playback observer failed',e);}}}
    function save(url) {
      var latest = preferences();
      if (url) latest[key] = { url: url, at: Date.now(), engine: activeEngine };
      else delete latest[key];
      var keys = Object.keys(latest).sort(function (a, b) { return latest[b].at - latest[a].at; });
      var bounded = {};
      keys.slice(0, 500).forEach(function (id) { bounded[id] = latest[id]; });
      try { (window.channelStorage||localStorage).setItem('live-channels-preferred-sources', JSON.stringify(bounded)); } catch (error) {}
    }
    function next(message) {
      if (session !== generation) return;
      lastError = message || lastError;
      var currentAttempt = ++attempt;
      close(); close = function () {};
      if (index >= urls.length) {
        if(skipped){
          emit('backupFailed',lastError);
          report('No remaining backup. Select Retry to try the skipped sources again.');
          return;
        }
        emit('exhausted',lastError);
        report('No available source (' + urls.length + ' tried). ' + (lastError || 'Return to choose another channel.'));
        return;
      }
      var url = urls[index++];
      activeEngine='';
      emit('connecting');
      var rememberedEngine = '';
      var prefix = index > 1 ? 'Trying backup ' + (index - 1) + ' of ' + (urls.length - 1) + ' · ' : '';
      var agent=url===channel.url?channel.userAgent:(channel.sourceUserAgents||{})[url];
      var candidate = Object.assign({}, channel, { url: url, userAgent:agent||'', preferredEngine:preferred&&preferred.url===url&&Date.now()-preferred.at<7*86400000?preferred.engine:'' });
      playSource(candidate, function (text) {
        if (session !== generation || currentAttempt !== attempt) return;
        if (!text && rememberedEngine!==activeEngine) { rememberedEngine=activeEngine; failedSources.delete(url); save(url); emit('playing'); }
        report(text ? prefix + text : '');
      }, function (error) {
        if (session !== generation || currentAttempt !== attempt) return;
        // Losing the TV's network says nothing about this channel. Keep its
        // proven source available and leave further attempts to the viewer.
        if(offline()){
          emit('offline');
          report('The TV appears offline. Check your connection, then select Retry.');
          return;
        }
        emit('failure',error);
        failedSources.delete(url);failedSources.set(url,Date.now());
        if(failedSources.size>500)failedSources.delete(failedSources.keys().next().value);
        var current = preferences()[key];
        if (current && current.url === url) save(null);
        next(error);
      });
    }
    advanceSource=function(){
      if(session!==generation||index>=urls.length)return false;
      skipped=true;
      emit('switching','Source skipped');
      next('Source skipped');
      return true;
    };
    next();
  }

  function setPaused(paused) {
    // A failed paused engine may already have closed itself. Let the next
    // source report its own state instead of sending play() to a dead engine.
    if(!paused&&activeWatch&&activeWatch.resumeRecovery())return null;
    try {
      if (!video.hidden) {
        var watch=activeWatch;
        if(watch)watch.pause(paused);
        if (paused) video.pause();
        else {
          var result = video.play();
          if (result) result.catch(function () { if(watch)watch.resumeFailed(); });
        }
        return paused;
      }
      var api = window.webapis && window.webapis.avplay;
      if (!api) return null;
      var state = api.getState();
      if (state !== 'PLAYING' && state !== 'PAUSED') return null;
      if(activeWatch)activeWatch.pause(paused);
      if (paused && state === 'PLAYING') api.pause();
      else if (!paused && state === 'PAUSED') api.play();
      return paused;
    } catch (error) { if(activeWatch)activeWatch.pause(enginePaused());console.warn('Playback control failed', error); return null; }
  }
  function isPaused() {
    return !!(activeWatch&&activeWatch.paused())||enginePaused();
  }
  function enginePaused(){
    if (!video.hidden) return video.paused;
    try { return window.webapis.avplay.getState() === 'PAUSED'; } catch (error) { return false; }
  }

  window.channelPlayer = {
    play: play,
    prunePreferences: prunePreferences,
    nextSource: function(){return advanceSource();},
    setPaused: setPaused,
    isPaused: isPaused,
    stop: function () { generation++; activeEngine=''; advanceSource=function(){return false;}; close(); close = function () {}; }
  };
}());
