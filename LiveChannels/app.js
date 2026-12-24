/* global parsePlaylist, channelPlayer */
(function () {
  'use strict';

  var storage=window.channelLibrary.storageSession(window,function(){
    document.getElementById('temporary-session').hidden=false;
    document.getElementById('temporary-settings').hidden=false;
  });
  window.channelStorage=storage;
  var experience = window.libraryExperience.create(storage, window.catalogHealth);
  var catalog = experience.merge(window.unifiedCatalog);
  var catalogImports=experience.state().imports;
  var groupCache=new WeakMap();
  var recentSaveTimer=0;
  var currentChannel = null;
  var failedSources = false;
  var offlinePlayback = false;
  var sources = [
    { name: 'All channels', channels: catalog },
    { name: 'Persian', channels: catalog.filter(function (c) { return c.language === 'Persian'; }) },
    { name: 'English', channels: catalog.filter(function (c) { return c.language === 'English'; }) }
  ];
  var sourceIndex = 0;
  var savedMode = '';
  var favorites = readSaved('favorites');
  var recent = readSaved('recent');
  favorites = window.channelLibrary.migrate(catalog, favorites);
  recent = window.channelLibrary.migrate(catalog, recent);
  function collectionText(items) {
    // Keep the fields older builds need for migration, without copying backup
    // streams, logos, or provider metadata into every saved channel.
    return JSON.stringify(items.map(function(c){return {id:c.id,name:c.name,group:c.group,url:c.url};}));
  }
  function syncCollections(){
    channelPlayer.prunePreferences(catalog);
    try {
      storage.setItem('live-channels-favorites',collectionText(favorites));
      storage.setItem('live-channels-recent',collectionText(recent));
    } catch (error) { console.warn('Could not migrate saved channels',error); }
  }
  syncCollections();
  var channels = [];
  var selectedGroup = '';
  var groupButtons = Object.create(null);
  var results = [];
  var cards = new Map();
  var rowStep = 0;
  var scrollFrame;
  var returnScroll;
  var request = null;
  var loadMessage = '';
  var returnFocus;
  var overlayTimer;

  var home = document.getElementById('home');
  var homeButtons = Array.from(home.querySelectorAll('[data-home]'));
  var homeFocus = homeButtons[0];
  var favoriteButton = document.getElementById('favorite-channel');
  var guide = document.getElementById('guide');
  var sourceNav = document.getElementById('sources');
  sources.forEach(function (source, index) {
    if (index < 3) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.dataset.source = index;
    button.textContent = source.name;
    button.setAttribute('aria-pressed', 'false');
    sourceNav.insertBefore(button, document.getElementById('reload'));
  });
  sourceNav.addEventListener('focusin', function (event) {
    event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  var sourceButtons = sourceNav.querySelectorAll('[data-source]');
  var search = document.getElementById('search');
  var status = document.getElementById('status');
  var categories = document.getElementById('categories');
  var activeSource = document.getElementById('active-source');
  var browseHeading = document.getElementById('browse-heading');
  var resultsHeading = document.getElementById('results-heading');
  var viewport = document.getElementById('channel-scroll');
  var list = document.getElementById('channels');
  var detailsEmpty = document.getElementById('details-empty');
  var detailsContent = document.getElementById('details-content');
  var detailsTitle = document.getElementById('details-title');
  var detailsLogo = document.getElementById('details-logo');
  var detailsGroup = document.getElementById('details-group');
  var watchButton = document.getElementById('watch-channel');
  var manageButton = document.getElementById('manage-channel');
  var loading = document.getElementById('loading');
  var selectedIndex = 0;
  var detailChannel = null;
  var screen = document.getElementById('screen');
  var controls = document.getElementById('player-controls');
  var back = document.getElementById('back');
  var playStatus = document.getElementById('play-status');

  function readSaved(key) {
    try {
      var value = JSON.parse(storage.getItem('live-channels-' + key) || '[]');
      return Array.isArray(value) ? value.filter(function (channel) {
        return channel && typeof channel.name === 'string' && typeof channel.group === 'string' &&
          typeof channel.url === 'string' && /^https?:\/\//.test(channel.url);
      }).slice(0, key==='recent'?20:500) : [];
    } catch (error) { return []; }
  }

  function flushPlaybackSaves(){
    if(recentSaveTimer){window.clearTimeout(recentSaveTimer);recentSaveTimer=0;try{storage.setItem('live-channels-recent',collectionText(recent));}catch(e){console.warn('Could not save recent channels',e);}}
    experience.flush();
  }
  window.addEventListener('pagehide',flushPlaybackSaves);
  function saveFavorites(value){
    if(value.length>500)throw Error('Maximum 500 favorites. Remove a favorite first.');
    try{storage.setItem('live-channels-favorites',collectionText(value));}
    catch(error){throw Error('Could not save favorites. Check your TV storage.');}
    favorites=value;
    updateHome();
    updateFavorite();
  }
  function toggleFavorite(channel){
    var exists=favorites.some(function(c){return c.url===channel.url;});
    saveFavorites(exists?favorites.filter(function(c){return c.url!==channel.url;}):favorites.concat([channel]));
    return !exists;
  }
  function setCollections(value){
    var previous=storage.getItem('live-channels-favorites');
    storage.setItem('live-channels-favorites',collectionText(value.favorites));
    try{storage.setItem('live-channels-recent',collectionText(value.recent));}
    catch(error){
      if(previous===null)storage.removeItem('live-channels-favorites');
      else storage.setItem('live-channels-favorites',previous);
      throw Error('Could not restore your library. Check your TV storage.');
    }
    favorites=value.favorites;
    recent=value.recent;
    window.clearTimeout(recentSaveTimer);
    recentSaveTimer=0;
    updateHome();
    updateFavorite();
  }

  function setText(node,text){if(node.textContent!==text)node.textContent=text;}
  function updateHome() {
    setText(document.getElementById('favorite-count'), favorites.length ? favorites.length + (favorites.length === 1 ? ' saved channel' : ' saved channels') : 'Save the channels you love');
    setText(document.getElementById('recent-count'), recent.length ? recent.length + (recent.length === 1 ? ' recently opened channel' : ' recently opened channels') : 'Your viewing history starts here');
  }

  function showHome() {
    window.tvMotion.cancel(viewport);
    home.hidden = false;
    guide.hidden = true;
    updateHome();
    homeFocus.focus();
    window.tvMotion.enter(home.querySelector('.dashboard'));
  }

  function syncSavedChannels() {
    channels = savedMode === 'favorites' ? favorites : recent;
    loadMessage = channels.length ? '' : (savedMode === 'favorites' ? 'Add favorites from a channel’s details.' : 'Channels you open will appear here.');
    for (var i=0;i<sourceButtons.length;i++) sourceButtons[i].setAttribute('aria-pressed','false');
  }

  function openHomeSection(button) {
    window.tvMotion.cancel(home.querySelector('.dashboard'));
    homeFocus = button;
    home.hidden = true;
    guide.hidden = false;
    var section = button.dataset.home;
    if (section === 'org' || section === 'free' || section === 'sports') {
      load(section === 'free' ? 1 : 0, true);
      if (section === 'sports' && groupButtons.Sports) groupButtons.Sports.click();
    } else {
      if (request) {
        var previousRequest = request;
        request = null;
        previousRequest.abort();
      }
      savedMode = section;
      syncSavedChannels();
      selectedGroup = '';
      search.value = '';
      browseHeading.textContent = 'Categories';
      renderCategories();
      filter();
    }
    sourceButtons[sourceIndex].focus();
    window.tvMotion.enter(viewport);
  }

  function updateFavorite() {
    var saved = detailChannel && favorites.some(function (channel) { return channel.url === detailChannel.url; });
    favoriteButton.textContent = saved ? 'Remove from favorites' : 'Add to favorites';
    favoriteButton.setAttribute('aria-pressed', String(Boolean(saved)));
  }

  function groupsFor(channel) {
    if(groupCache.has(channel))return groupCache.get(channel);
    var groups = channel.group.split(';').map(function (name) {
      name = name.trim();
      return !name || /^undefined$/i.test(name) ? 'Uncategorized' : name;
    });
    if (channel.language === 'Persian') groups.push('Persian');
    groups=groups.filter(function (name, index) { return groups.indexOf(name) === index; });
    groupCache.set(channel,groups);return groups;
  }

  function renderCategories() {
    var counts = Object.create(null);
    var visibleCount=0;
    channels.forEach(function (channel) {
      channel.groups = groupsFor(channel);
      if(experience.isHidden(channel)||(experience.state().hideUnavailable&&experience.health(channel).status==='unavailable'))return;
      visibleCount++;
      channel.groups.forEach(function (group) {
        counts[group] = (counts[group] || 0) + 1;
      });
    });
    categories.textContent = '';
    groupButtons = Object.create(null);
    if (!channels.length) {selectedGroup='';return;}

    var order = ['Persian', 'Sports', 'Football', 'Combat Sports', 'Motorsport', 'Tennis', 'Cricket', 'Basketball', 'Golf', 'Outdoor Sports', 'News', 'Weather', 'Politics & Public Affairs', 'Business & Finance', 'Movies & Series', 'Classic TV & Westerns', 'Comedy', 'Crime & Investigation', 'Entertainment', 'Kids & Family', 'Documentaries', 'Education', 'Technology & Gaming', 'Music', 'Food & Cooking', 'Travel', 'Lifestyle', 'Automotive', 'Pets & Animals', 'Local & Regional', 'General TV', 'Faith & Culture', 'Shopping'];
    var names = Object.keys(counts).filter(function(name){return experience.state().hiddenCategories.indexOf(name)<0;}).sort(function (a, b) {
      return (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)) || a.localeCompare(b);
    });
    if(selectedGroup && names.indexOf(selectedGroup)<0)selectedGroup='';
    [''].concat(names).forEach(function (group) {
      var item = document.createElement('li');
      var button = document.createElement('button');
      var title = document.createElement('span');
      var count = document.createElement('span');
      button.type = 'button';
      button.className = 'category';
      button.setAttribute('aria-pressed', String(group === selectedGroup));
      title.textContent = group === 'Sports' ? 'All Sports' : group || 'All channels';
      count.textContent = (group ? counts[group] : visibleCount).toLocaleString();
      count.setAttribute('aria-hidden', 'true');
      button.appendChild(title);
      button.appendChild(count);
      button.addEventListener('click', function () {
        groupButtons[selectedGroup].setAttribute('aria-pressed', 'false');
        selectedGroup = group;
        button.setAttribute('aria-pressed', 'true');
        filter();
      });
      groupButtons[group] = button;
      item.appendChild(button);
      categories.appendChild(item);
    });
  }

  function channelArtwork(element, channel) {
    var letters = document.createElement('span');
    letters.textContent = Array.from(channel.name).slice(0, 2).join('').toUpperCase();
    element.textContent = '';
    element.appendChild(letters);
    if (!channel.logo) return;

    var logo = document.createElement('img');
    logo.alt = '';
    logo.decoding = 'async';
    logo.loading = element===detailsLogo?'eager':'lazy';
    logo.referrerPolicy = 'no-referrer';
    logo.onload = function () {
      letters.hidden = true;
      logo.classList.add('ready');
    };
    logo.onerror = function () { logo.remove(); };
    element.appendChild(logo);
    logo.src = channel.logo;
  }

  function showDetails(index, refresh) {
    selectedIndex = index;
    var channel = results[index];
    detailsEmpty.hidden = Boolean(channel);
    detailsContent.hidden = !channel;
    var sameChannel=detailChannel===channel;
    if (sameChannel && !refresh) return;
    detailChannel = channel;
    if (!channel) return;
    activeSource.textContent = channel.sourceName || sources[sourceIndex].name;
    updateFavorite();
    document.getElementById('playback-note').textContent = channel.playbackNote || '';
    detailsTitle.textContent = channel.name;
    var health=experience.health(channel);
    var healthText=health.status==='unknown'?'Not checked':health.status.charAt(0).toUpperCase()+health.status.slice(1);
    var healthDate=health.checkedDate|| (health.at?new Date(health.at).toLocaleDateString():'');
    document.getElementById('details-health').textContent=healthText+(health.status==='unknown'?'':(health.checkedDate?' · Network check':' · This device'))+(healthDate?' · '+healthDate:'');
    document.getElementById('details-health').title=health.evidence;
    document.getElementById('details-health').className='health-detail health-'+health.status;
    detailsGroup.textContent = channel.groups.join(' · ');
    if(!sameChannel)channelArtwork(detailsLogo, channel);
    updateSchedule();
  }

  var dayGuide = document.getElementById('day-guide');
  var scheduleButton = document.getElementById('schedule-button');
  function programmeTime(p) {
    return p ? (new Date(p.start).toDateString() !== new Date().toDateString() ? new Date(p.start).toLocaleDateString([], {weekday:'short',month:'short',day:'numeric'}) + ' · ' : '') + new Date(p.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) + ' – ' + new Date(p.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '';
  }
  function updateSchedule() {
    if (!detailChannel || !window.channelSchedule) return;
    var epg = window.channelSchedule.get(detailChannel);
    document.getElementById('epg-now').textContent = epg.now ? epg.now.title : (epg.loading ? 'Loading schedule…' : 'No current listing');
    document.getElementById('epg-next').textContent = epg.next ? epg.next.title : (epg.loading ? 'Loading schedule…' : 'No upcoming listing');
    document.getElementById('epg-now-time').textContent = programmeTime(epg.now);
    document.getElementById('epg-next-time').textContent = programmeTime(epg.next);
    document.getElementById('epg-now').classList.toggle('football-programme', Boolean(epg.now && epg.now.football));
    document.getElementById('epg-next').classList.toggle('football-programme', Boolean(epg.next && epg.next.football));
    var progress=document.getElementById('epg-progress');progress.hidden=!epg.now;
    var percent=epg.now?Math.max(0,Math.min(100,100*(Date.now()-epg.now.start)/(epg.now.end-epg.now.start))):0;
    progress.firstChild.style.width=percent+'%';progress.setAttribute('aria-valuenow',String(Math.round(percent)));
    document.getElementById('epg-source').textContent=epg.source?'Guide: '+epg.source.toUpperCase()+' · Local time':(epg.loading?'':'Schedule unavailable for this feed');
    scheduleButton.textContent = "Today's schedule";
  }
  function renderDay() {
    if (!detailChannel || !window.channelSchedule) return;
    var epg=window.channelSchedule.get(detailChannel),now=Date.now();
    document.getElementById('day-title').textContent=detailChannel.name;
    document.getElementById('day-date').textContent=new Date(now).toLocaleDateString([], {weekday:'long',month:'long',day:'numeric'});
    var list=document.getElementById('day-list');list.textContent='';
    var ps=window.channelSchedule.today(epg.programmes,now);
    if(!ps.length){list.textContent=epg.loading?'Loading schedule…':'No schedule available for today.';return;}
    ps.forEach(function(p){
      var row=document.createElement('button');row.type='button';row.className='day-programme';
      row.dataset.listing=JSON.stringify([window.libraryExperience.identity(detailChannel),p.start,p.title]);
      row.classList.toggle('is-now',p.start<=now&&p.end>now);
      var time=document.createElement('time');time.textContent=programmeTime(p);
      var text=document.createElement('span');text.textContent=p.title;text.dir='auto';
      if(p.football)text.className='football-programme';
      row.appendChild(time);row.appendChild(text);row.onclick=function(){closeDay();if(window.featureUI)window.featureUI.programme(detailChannel,p);};list.appendChild(row);
    });
  }
  function focusDayListing(key){
    var row=key&&Array.from(document.querySelectorAll('.day-programme')).find(function(n){return n.dataset.listing===key;});
    (row||document.getElementById('close-day')).focus();
    if(row)row.scrollIntoView({block:'nearest'});
  }
  function openDay(key){
    renderDay();
    dayGuide.hidden=false;
    if(!key)document.getElementById('day-list').scrollTop=0;
    focusDayListing(key);
  }
  function closeDay(){dayGuide.hidden=true;scheduleButton.focus();}
  scheduleButton.addEventListener('click',function(){openDay();});
  document.getElementById('close-day').addEventListener('click',closeDay);
  if(window.channelSchedule)window.channelSchedule.subscribe(function(){
    updateSchedule();
    if(dayGuide.hidden)return;
    var key=dayGuide.contains(document.activeElement)&&document.activeElement.dataset.listing;
    var scroll=document.getElementById('day-list').scrollTop;
    renderDay();
    document.getElementById('day-list').scrollTop=scroll;
    if(key)focusDayListing(key);
  });

  function render(reuse) {
    loading.hidden = !request;
    var queryButton=document.getElementById('current-search');queryButton.hidden=!search.value.trim();if(!queryButton.hidden&&queryButton.dataset.query!==search.value.trim()){queryButton.dataset.query=search.value.trim();window.uiIcons.label(queryButton,'search',search.value.trim());}
    showDetails(0);
    resultsHeading.textContent = selectedGroup || (savedMode === 'favorites' ? 'Favorites' : savedMode === 'recent' ? 'Recently watched' : 'All channels');
    status.textContent = loadMessage || (results.length ?
      results.length.toLocaleString() + (results.length === 1 ? ' channel' : ' channels') :
      'No channels match your search.');
    if(!reuse){list.textContent = '';cards.clear();}
    else cards.forEach(function(item,index){updateCardMetadata(item,results[index]);});
    viewport.scrollTop = 0;
    layoutGrid();
  }

  function updateCardMetadata(item,channel){
    var h=experience.health(channel),metadata=item.querySelector('.channel-meta');
    setText(metadata,[channel.language,h.status==='unknown'?'Not checked':h.status.charAt(0).toUpperCase()+h.status.slice(1),channel.group.replace(/;/g,' · ')].filter(Boolean).join(' · '));
    var now=window.channelSchedule&&window.channelSchedule.get(channel).now,programme=item.querySelector('.channel-programme');
    if(now){if(!programme){programme=document.createElement('span');programme.className='channel-programme';metadata.parentNode.insertBefore(programme,metadata);}setText(programme,now.title);}else if(programme)programme.remove();
  }
  function createCard(index) {
    var channel = results[index];
    var item = document.createElement('li');
    var button = document.createElement('button');
    var mark = document.createElement('span');
    var name = document.createElement('span');
    var number = document.createElement('span');
    button.type = 'button';
    button.className = 'channel';
    button.title = channel.name;
    mark.className = 'channel-mark';
    mark.setAttribute('aria-hidden', 'true');
    channelArtwork(mark, channel);
    number.className = 'channel-number';
    number.textContent = index + 1;
    number.setAttribute('aria-hidden', 'true');
    name.className = 'channel-name';
    name.textContent = channel.name;
    name.dir = 'auto';
    button.appendChild(number);
    button.appendChild(mark);
    var copy = document.createElement('span');
    copy.className = 'channel-copy';
    copy.appendChild(name);
    var metadata = document.createElement('span');
    metadata.className = 'channel-meta';
    var h=experience.health(channel);
    metadata.textContent = [channel.language, h.status==='unknown'?'Not checked':h.status.charAt(0).toUpperCase()+h.status.slice(1), channel.group.replace(/;/g, ' · ')].filter(Boolean).join(' · ');
    var now=window.channelSchedule&&window.channelSchedule.get(channel).now;
    if(now){var programme=document.createElement('span');programme.className='channel-programme';programme.textContent=now.title;copy.appendChild(programme);}
    copy.appendChild(metadata);
    button.appendChild(copy);
    button.addEventListener('focus', function () { showDetails(index); });
    button.addEventListener('click', function () {
      showDetails(index);
      watch(channel, button);
    });
    item.appendChild(button);
    button.dataset.index = index;
    item.setAttribute('aria-posinset', index + 1);
    item.setAttribute('aria-setsize', results.length);
    positionCard(item, index);
    return item;
  }

  function positionCard(item, index) {
    item.style.top = index * rowStep + 'px';
  }

  function layoutGrid() {
    if (guide.hidden) return;
    var style = window.getComputedStyle(list);
    rowStep = parseFloat(style.fontSize) * Number(style.getPropertyValue('--row-step'));
    list.style.height = results.length * rowStep + 'px';
    cards.forEach(positionCard);
    renderWindow();
  }

  function renderWindow() {
    if (guide.hidden || !rowStep) return;
    var top = viewport.scrollTop - list.offsetTop;
    var first = Math.max(0, Math.floor(top / rowStep) - 2);
    var end = Math.min(results.length, Math.ceil((top + viewport.clientHeight) / rowStep) + 2);
    var focused = document.activeElement;
    cards.forEach(function (item, index) {
      if ((index < first || index >= end) && !item.contains(focused)) {
        item.remove();
        cards.delete(index);
      }
    });

    var retained = Number(focused.dataset.index);
    var after = retained >= end ? cards.get(retained) : null;
    for (var index = end - 1; index >= first; index -= 1) {
      if (!cards.has(index)) {
        var card = createCard(index);
        list.insertBefore(card, after || null);
        cards.set(index, card);
      }
      after = cards.get(index);
    }
  }

  function focusCard(index) {
    if (index < 0 || index >= results.length) return;
    var top = list.offsetTop + index * rowStep;
    if (top < viewport.scrollTop + 5) {
      viewport.scrollTop = top - 5;
    } else if (top + rowStep > viewport.scrollTop + viewport.clientHeight) {
      viewport.scrollTop = top + rowStep - viewport.clientHeight;
    }
    renderWindow();
    cards.get(index).firstChild.focus({ preventScroll: true });
    renderWindow();
  }

  function filter() {
    var matches = window.libraryExperience.searchMatcher(search.value);
    var next = channels.filter(function (channel) {
      return !experience.isHidden(channel) && (!experience.state().hideUnavailable || experience.health(channel).status!=='unavailable') &&
        (!selectedGroup || channel.groups.indexOf(selectedGroup) !== -1) &&
        matches(channel,channel.groups);
    });
    var reuse=next.length===results.length&&next.every(function(c,i){return c===results[i];});
    results=next;render(reuse);
  }

  function load(index, reload) {
    if (request && index === sourceIndex && !reload) return;
    if (request) {
      var oldRequest = request;
      request = null;
      oldRequest.abort();
    }

    savedMode = '';
    sourceIndex = index;
    var source = sources[index];
    for (var i = 0; i < sourceButtons.length; i += 1) {
      sourceButtons[i].setAttribute('aria-pressed', String(i === index));
    }

    channels = [];
    selectedGroup = '';
    browseHeading.textContent = 'Categories';
    renderCategories();
    if (source.channels) {
      channels = source.channels.slice();
      loadMessage = '';
      search.value = '';
      renderCategories();
      filter();
      return;
    }
    if (source.setup) {
      loadMessage = source.setup;
      filter();
      return;
    }
    loadMessage = 'Loading ' + source.name + '…';
    var xhr = new XMLHttpRequest();
    request = xhr;
    filter();

    function finish(error) {
      if (request !== xhr) return;
      request = null;
      loadMessage = error ? 'Could not load ' + source.name + '. Select Reload to try again.' :
        (channels.length ? (index > 2 ? 'Community playlist • Not all channels playback-tested.' : '') : source.name + ' has no playable HTTP channels.');
      renderCategories();
      filter();
    }

    xhr.onload = function () {
      if (request !== xhr) return;
      try {
        if (xhr.status < 200 || xhr.status >= 300) throw new Error('HTTP ' + xhr.status);
        channels = parsePlaylist(xhr.responseText, xhr.responseURL || source.url);
        channels.forEach(function (channel) { channel.sourceName = source.name; });
        finish(false);
      } catch (error) {
        console.warn('Playlist load failed', error);
        finish(true);
      }
    };
    xhr.onerror = xhr.ontimeout = function () { finish(true); };
    try {
      xhr.open('GET', source.url, true);
      xhr.timeout = 20000;
      xhr.send();
    } catch (error) {
      console.warn('Playlist request failed', error);
      finish(true);
    }
  }

  function showControls() {
    window.clearTimeout(overlayTimer);
    var reveal=controls.hidden||window.tvMotion.isLeaving(controls);
    controls.hidden = false;
    if(reveal)window.tvMotion.reveal(controls);
    if(reveal||!controls.contains(document.activeElement)||document.activeElement.disabled)document.getElementById('toggle-player').focus();
    if (!playStatus.textContent) {
      overlayTimer = window.setTimeout(function () { window.tvMotion.hide(controls); }, 3500);
    }
  }

  function watch(channel, button) {
    var reveal=screen.hidden||controls.hidden||window.tvMotion.isLeaving(controls);
    window.tvMotion.cancel(controls);
    window.tvMotion.cancel(viewport);
    window.tvMotion.cancel(home.querySelector('.dashboard'));
    controls.hidden=reveal;
    if(!dayGuide.hidden)closeDay();
    currentChannel=channel;
    failedSources=false;
    returnFocus = button;
    if(screen.hidden) returnScroll = viewport.scrollTop;
    guide.hidden = true;
    screen.hidden = false;
    document.body.classList.add('playing');
    document.getElementById('now-playing').textContent = channel.name;
    document.getElementById('player-meta').textContent = [channel.language, channel.group.replace(/;/g, ' · ')].filter(Boolean).join(' · ');
    window.uiIcons.label(document.getElementById('toggle-player'),'pause','Pause');
    var isSaved=favorites.some(function(c){return c.url===channel.url;});window.uiIcons.label(document.getElementById('player-favorite'),isSaved?'check':'star',isSaved?'Saved':'Favorite');
    channelPlayer.play(channel, function (message) {
      if(playStatus.textContent==='Paused')window.uiIcons.label(document.getElementById('toggle-player'),'pause','Pause');
      playStatus.textContent = message;
      showControls();
    }, function(event){
      if(event.type==='failure'){failedSources=true;try{experience.recordPlayback(channel,'unstable',event.message);}catch(e){console.warn('Health save failed');}}
      if(event.type==='playing'){
        window.uiIcons.label(document.getElementById('toggle-player'),'pause','Pause');
        recent=[channel].concat(recent.filter(function(c){return c.url!==channel.url;})).slice(0,20);
        if(!recentSaveTimer)recentSaveTimer=window.setTimeout(flushPlaybackSaves,150);
        updateHome();
        try{experience.recordPlayback(channel,failedSources?'unstable':'working',failedSources?'Playing through a backup':'');}catch(e){}
      }
      if(event.type==='exhausted'){try{experience.recordPlayback(channel,'unavailable',event.message);}catch(e){}}
      offlinePlayback=event.type==='offline';
      var result=offlinePlayback?' · Offline':event.type==='backupFailed'?' · Backup failed':event.type==='exhausted'?' · Unavailable':failedSources?' · Recovery active':'';
      document.getElementById('player-source').textContent='Source '+event.index+' / '+event.total+result;
      document.getElementById('player-backup').disabled=event.index>=event.total;
      updatePlayerSchedule();
    });
  }

  window.addEventListener('online',function(){
    if(!offlinePlayback||screen.hidden)return;
    offlinePlayback=false;
    playStatus.textContent='Network reconnected. Select Retry to resume.';
    var sourceLabel=document.getElementById('player-source');
    sourceLabel.textContent=sourceLabel.textContent.replace(/ · Offline$/,'');
    showControls();
    document.getElementById('player-retry').focus();
  });

  function closePlayer() {
    offlinePlayback=false;
    window.clearTimeout(overlayTimer);
    window.tvMotion.cancel(controls);
    channelPlayer.stop();
    screen.hidden = true;
    guide.hidden = false;
    document.body.classList.remove('playing');
    var url=currentChannel&&currentChannel.url;
    currentChannel=null;
    detailChannel=null;
    if(savedMode)syncSavedChannels();
    renderCategories();
    filter();
    var restored=results.findIndex(function(c){return c.url===url;});showDetails(restored<0?0:restored);
    viewport.scrollTop = returnScroll;
    if(results.length && returnFocus===watchButton){
      focusCard(selectedIndex);
      watchButton.focus({preventScroll:true});
    }else if(returnFocus && returnFocus.isConnected && returnFocus.getClientRects().length)returnFocus.focus({ preventScroll: true });
    else if(results.length)focusCard(Math.min(selectedIndex,results.length-1));
    else sourceButtons[sourceIndex].focus();
    layoutGrid();
    window.tvMotion.enter(viewport);
  }

  // A TV overlay can blur a button without changing the active view.
  // Resume from that button before applying the next direction.
  function rememberFocus(view) {
    var last;
    view.addEventListener('focusin', function (event) { last = event.target; });
    return function () {
      if (document.activeElement === document.body && last && view.contains(last) &&
          !last.disabled && last.getClientRects().length) last.focus({preventScroll:true});
    };
  }
  var recoverHome = rememberFocus(home);
  var recoverGuide = rememberFocus(guide);
  var toolbarReturn = homeButtons[0];

  function move(code) {
    recoverGuide();
    var active = document.activeElement;
    var top = Array.from(sourceNav.querySelectorAll('button')).concat(Array.from(document.querySelectorAll('#guide-tools button'))).filter(function(b){return !b.hidden;});
    var groups = Array.from(categories.querySelectorAll('button'));
    var selected = groupButtons[selectedGroup];
    var topIndex = top.indexOf(active);
    if(active===document.getElementById('search-button')){if(code===40)target=selected||groups[0];else if(code===39&&results.length)focusCard(selectedIndex);else if(code===38)target=sourceButtons[sourceIndex];if(target)target.focus();return true;}
    var groupIndex = groups.indexOf(active);
    var cardIndex = Number(active.dataset.index);
    var target;

    if (topIndex !== -1) {
      if (code === 37) target = top[topIndex - 1];
      if (code === 39) target = top[topIndex + 1];
      if (code === 40) {
        if (results.length && topIndex > 0) focusCard(selectedIndex);
        else target = selected || document.getElementById('search-button');
      }
      if (code === 38) target = document.getElementById('search-button');
    } else if (groupIndex !== -1) {
      if (code === 38) target = groups[groupIndex - 1] || document.getElementById('search-button');
      if (code === 40) target = groups[groupIndex + 1];
      if (code === 39) {
        if (results.length) focusCard(selectedIndex);
        else target = document.getElementById('search-button');
      }
    } else if (active === search) {
      if (code === 38) target = document.getElementById('search-button');
      else if (code !== 40) return false;
      else if (results.length) focusCard(selectedIndex);
      else target = selected;
    } else if (active === watchButton || active === favoriteButton || active === scheduleButton || active === manageButton) {
      if (code === 37) focusCard(selectedIndex);
      var actions=[scheduleButton,watchButton,favoriteButton,manageButton],actionIndex=actions.indexOf(active);
      if(code===38) target=actions[actionIndex-1]||document.getElementById('search-button');
      if(code===40) target=actions[actionIndex+1];
    } else if (Number.isInteger(cardIndex)) {
      if (code === 37) target = document.getElementById('search-button');
      if (code === 39) target = watchButton;
      if (code === 38) {
        if (cardIndex > 0) focusCard(cardIndex - 1);
        else target = document.getElementById('search-button');
      }
      if (code === 40) focusCard(cardIndex + 1);
      if (code === 33 || code === 34) {
        var step = Math.max(1, Math.floor(viewport.clientHeight / rowStep) - 1);
        focusCard(Math.max(0, Math.min(results.length - 1, cardIndex + (code === 33 ? -step : step))));
      }
    } else {
      target = sourceButtons[sourceIndex];
    }
    if (target) {target.focus();target.scrollIntoView({block:'nearest'});}
    return true;
  }

  for (var i = 0; i < sourceButtons.length; i += 1) {
    sourceButtons[i].addEventListener('click', function () {
      load(Number(this.getAttribute('data-source')), false);
    });
  }
  document.getElementById('search-button').addEventListener('click', function () { if(window.featureUI)window.featureUI.open('search'); });
  document.getElementById('reload').addEventListener('click', function () { load(sourceIndex, true); });
  viewport.addEventListener('scroll', function () {
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(function () {
      scrollFrame = null;
      renderWindow();
    });
  }, { passive: true });
  window.addEventListener('resize', layoutGrid);
  document.getElementById('home-button').addEventListener('click', showHome);
  homeButtons.forEach(function (button) {
    button.addEventListener('click', function () { openHomeSection(button); });
  });
  favoriteButton.addEventListener('click', function () {
    if (!detailChannel) return;
    try{
      var saved=toggleFavorite(detailChannel);
      if(savedMode==='favorites'&&!saved)openHomeSection(homeFocus);
      else status.textContent=results.length.toLocaleString()+(results.length===1?' channel':' channels');
    }catch(error){status.textContent=error.message;}
  });
  manageButton.onclick=function(){if(detailChannel&&window.featureUI)window.featureUI.channel(detailChannel);};
  back.addEventListener('click', closePlayer);
  watchButton.addEventListener('click', function () {
    if (detailChannel) watch(detailChannel, watchButton);
  });
  search.addEventListener('input', filter);
  document.getElementById('search-form').addEventListener('submit', function (event) {
    event.preventDefault();
    focusCard(0);
  });

  function changePlayback(paused) {
    var result = channelPlayer.setPaused(paused);
    if (result === null) return;
    playStatus.textContent = result ? 'Paused' : '';
    window.uiIcons.label(document.getElementById('toggle-player'),result?'play':'pause',result?'Resume':'Pause');
    showControls();
    document.getElementById('toggle-player').focus();
  }
  document.getElementById('toggle-player').addEventListener('click', function () {
    changePlayback(!channelPlayer.isPaused());
  });
  if (window.tizen && window.tizen.tvinputdevice) {
    ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'].forEach(function (key) {
      try { window.tizen.tvinputdevice.registerKey(key); } catch (error) { console.warn('Remote key unavailable', key); }
    });
  }

  document.addEventListener('keydown', function (event) {
    if (!document.getElementById('experience').hidden) return;
    if (event.isComposing || event.keyCode === 229) return;
    var code = event.keyCode;
    if (screen.hidden && [404,405,406].indexOf(code)>=0){event.preventDefault();if(!dayGuide.hidden)closeDay();if(code===406){if(window.featureUI)window.featureUI.open('search');}else if(window.featureUI)window.featureUI.open(code===404?'timeline':'football');return;}
    if(!screen.hidden && (code===427||code===428)){event.preventDefault();if(!event.repeat)switchChannel(code===427?1:-1);return;}
    if (!dayGuide.hidden) {
      if(code===10009||code===27){event.preventDefault();closeDay();return;}
      if(code===38||code===40){event.preventDefault();var dayButtons=Array.from(dayGuide.querySelectorAll('button'));var di=dayButtons.indexOf(document.activeElement);var next=dayButtons[Math.max(0,Math.min(dayButtons.length-1,di+(code===40?1:-1)))];if(next){next.focus();next.scrollIntoView({block:'nearest'});}return;}
      return;
    }
    var mediaPlay = code === 415 || event.key === 'MediaPlay';
    var mediaPause = code === 19 || event.key === 'MediaPause';
    var mediaToggle = code === 10252 || event.key === 'MediaPlayPause';
    var mediaStop = code === 413 || event.key === 'MediaStop';
    if (mediaPlay || mediaPause || mediaToggle || mediaStop) {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (!screen.hidden) {
        if (mediaStop) closePlayer();
        else changePlayback(mediaPause || (mediaToggle && !channelPlayer.isPaused()));
      } else if (mediaPlay || mediaToggle) {
        if (!home.hidden) openHomeSection(homeButtons[0]);
        if (detailChannel) watch(detailChannel, cards.get(selectedIndex) ? cards.get(selectedIndex).firstChild : watchButton);
      }
      return;
    }
    if (!home.hidden) {
      if (code >= 37 && code <= 40) recoverHome();
      var toolButtons = Array.from(document.querySelectorAll('#home-tools button:not(:disabled):not([hidden])'));
      var toolIndex = toolButtons.indexOf(document.activeElement);
      if (toolIndex >= 0 && code >= 37 && code <= 40) {
        event.preventDefault();
        if (code === 40) toolbarReturn.focus();
        if (code === 37 || code === 39) {
          var neighbor = toolButtons[toolIndex + (code === 37 ? -1 : 1)];
          if (neighbor) neighbor.focus();
        }
        return;
      }
      if (code === 38 && toolButtons.length &&
          (document.activeElement === homeButtons[0] || document.activeElement === homeButtons[1])) {
        event.preventDefault();
        toolbarReturn = document.activeElement;
        toolButtons[0].focus();
        return;
      }
      var index = homeButtons.indexOf(document.activeElement);
      var target = index;
      var links = {
        org: { 39: 'free', 40: 'favorites' },
        free: { 37: 'org', 40: 'sports' },
        sports: { 37: 'org', 38: 'free', 40: 'recent' },
        favorites: { 38: 'org', 39: 'recent' },
        recent: { 37: 'favorites', 38: 'sports' }
      };
      var section = homeButtons[index] && homeButtons[index].dataset.home;
      var next = section && links[section][code];
      if (next) target = homeButtons.findIndex(function (button) { return button.dataset.home === next; });
      if (code >= 37 && code <= 40) {
        event.preventDefault();
        homeButtons[Math.max(0, target)].focus();
      }
      if (code === 10009 || code === 27) {
        event.preventDefault();
        if (window.tizen) window.tizen.application.getCurrentApplication().exit();
      }
      return;
    }
    if (code === 10009 || code === 27) {
      event.preventDefault();
      if (!screen.hidden) closePlayer();
      else if (document.activeElement === search) sourceButtons[sourceIndex].focus();
      else if (document.activeElement === watchButton || document.activeElement === favoriteButton || document.activeElement === scheduleButton || document.activeElement === manageButton) focusCard(selectedIndex);
      else if (document.activeElement.classList.contains('channel')) groupButtons[selectedGroup].focus();
      else if (document.activeElement.classList.contains('category')) sourceButtons[sourceIndex].focus();
      else showHome();
    } else if (!screen.hidden) {
      if (!controls.hidden && !window.tvMotion.isLeaving(controls) && (code === 37 || code === 39)) {
        event.preventDefault();
        var playerButtons=Array.from(controls.querySelectorAll('button')).filter(function(b){return !b.disabled;});var pi=playerButtons.indexOf(document.activeElement);playerButtons[(pi+(code===39?1:-1)+playerButtons.length)%playerButtons.length].focus();showControls();
      } else if ((controls.hidden || window.tvMotion.isLeaving(controls)) && (code === 13 || (code >= 37 && code <= 40))) {
        event.preventDefault();
        showControls();
      }
    } else if (((code >= 37 && code <= 40) || code === 33 || code === 34) && move(code)) {
      event.preventDefault();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if(document.hidden){flushPlaybackSaves();if(!screen.hidden)closePlayer();}
    else updateClock();
  });

  function updateClock() {
    var now = new Date();
    document.getElementById('clock').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    document.getElementById('date').textContent = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function updatePlayerSchedule(){
    if(!currentChannel)return;
    var epg=window.channelSchedule.get(currentChannel);
    setText(document.getElementById('player-programme'),epg.now?'Now · '+epg.now.title:'No current programme listing');
    setText(document.getElementById('player-next'),epg.next?'Next · '+programmeTime(epg.next)+' · '+epg.next.title:'');
  }
  function switchChannel(direction){
    var pool=results.length?results:catalog;
    var index=pool.findIndex(function(c){return currentChannel&&c.url===currentChannel.url;});
    if(index<0&&direction<0)index=0;
    for(var step=1;step<=pool.length;step++){
      var c=pool[(index+step*direction+pool.length)%pool.length];
      // Preserve the browse order while playing, but skip favorites the
      // viewer removed without leaving the player.
      if(savedMode==='favorites'&&favorites.indexOf(c)<0)continue;
      if(c===currentChannel||experience.isHidden(c)||(experience.state().hideUnavailable&&experience.health(c).status==='unavailable'))continue;
      watch(c,watchButton);
      return;
    }
  }
  function refreshLibrary(){
    var keepId=detailChannel&&window.libraryExperience.identity(detailChannel),keepScroll=viewport.scrollTop;
    if(catalogImports!==experience.state().imports){
      catalog=experience.merge(window.unifiedCatalog);catalogImports=experience.state().imports;
    sources[0].channels=catalog;sources[1].channels=catalog.filter(function(c){return c.language==='Persian';});sources[2].channels=catalog.filter(function(c){return c.language==='English';});
    favorites=window.channelLibrary.migrate(catalog,favorites);recent=window.channelLibrary.migrate(catalog,recent);
      syncCollections();
    }
    document.body.classList.toggle('reduce-motion',!experience.state().motion);
    if(!experience.state().motion)window.tvMotion.finishAll();
    var mode=savedMode;
    if(mode){syncSavedChannels();renderCategories();filter();}else{channels=sources[sourceIndex].channels.slice();renderCategories();filter();}
    var kept=results.findIndex(function(c){return window.libraryExperience.identity(c)===keepId;});
    if(kept>=0){showDetails(kept,true);viewport.scrollTop=keepScroll;layoutGrid();}
    updateHome();
  }
  window.liveApp={experience:experience,catalog:function(){return catalog;},searchQuery:function(){return search.value;},favorites:function(){return favorites.slice();},recent:function(){return recent.slice();},home:showHome,refresh:refreshLibrary,focusBrowse:function(){if(results.length)focusCard(Math.min(selectedIndex,results.length-1));else document.getElementById('search-button').focus();},
    setFavorites:function(value){var id=detailChannel&&window.libraryExperience.identity(detailChannel);saveFavorites(value);if(savedMode==='favorites'){syncSavedChannels();renderCategories();filter();var index=results.findIndex(function(c){return window.libraryExperience.identity(c)===id;});if(index>=0){showDetails(index);if(document.getElementById('experience').hidden)focusCard(index);}}},
    setCollections:setCollections,openDay:openDay,
    clearSearch:function(){
      if(!search.value)return;
      search.value='';
      if(!guide.hidden)refreshLibrary();
    },
    watch:function(c,query){home.hidden=true;guide.hidden=false;load(0,true);if(query){search.value=query;filter();}var i=results.findIndex(function(x){return x.url===c.url;});if(i>=0)showDetails(i);watch(c,watchButton);}
  };
  document.getElementById('player-retry').onclick=function(){if(currentChannel)watch(currentChannel,returnFocus||watchButton);};
  document.getElementById('player-backup').onclick=function(){channelPlayer.nextSource();};
  document.getElementById('player-prev-channel').onclick=function(){switchChannel(-1);};
  document.getElementById('player-next-channel').onclick=function(){switchChannel(1);};
  document.getElementById('player-favorite').onclick=function(){
    if(!currentChannel)return;
    try{
      var saved=toggleFavorite(currentChannel);
      window.uiIcons.label(this,saved?'check':'star',saved?'Saved':'Favorite');
    }catch(error){
      document.getElementById('player-source').textContent=error.message;
    }
    showControls();
    this.focus();
  };
  window.channelSchedule.subscribe(function(){
    if(!screen.hidden)updatePlayerSchedule();
    if(!guide.hidden)cards.forEach(function(item,index){updateCardMetadata(item,results[index]);});
  });
  [['back','channels','Channels'],['toggle-player','pause','Pause'],['player-prev-channel','previous','Previous'],['player-next-channel','next','Next'],['player-favorite','star','Favorite'],['player-retry','retry','Retry'],['player-backup','backup','Backup'],['search-button','search','Search channels']].forEach(function(x){window.uiIcons.label(document.getElementById(x[0]),x[1],x[2]);});
  updateClock();
  window.setInterval(updateClock, 30000);
  document.body.classList.toggle('reduce-motion',!experience.state().motion);
  showHome();
  var resumeChannel=recent.find(function(c){return !experience.isHidden(c)&&(!experience.state().hideUnavailable||experience.health(c).status!=='unavailable');});
  if(experience.state().resumeLast&&resumeChannel)setTimeout(function(){window.liveApp.watch(resumeChannel);},0);
}());
