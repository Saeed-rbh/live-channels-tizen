(function(){
 'use strict';
 var app=window.liveApp,model=app.experience,lib=window.libraryExperience,modal=document.getElementById('experience'),content=document.getElementById('feature-content'),title=document.getElementById('feature-title'),message=document.getElementById('feature-message'),returnFocus=null,view='',programmeReturn='timeline',day=0,slot=0,page=0,pending=null,searchQuery='',searchPage=0,lastDrawView=null,managedChannel=null,hiddenPage=0;
 var programmeFocus=null;
 function listingButton(node,c,p){
   node.dataset.listing=JSON.stringify([lib.identity(c),p.start,p.title]);
   return node;
 }
 function restoreListing(key){
   var node=Array.from(content.querySelectorAll('[data-listing]')).find(function(n){return n.dataset.listing===key;});
   if(node)node.focus();
   else focusControl('[data-guide-day][aria-pressed="true"]');
 }
 function backToListings(){
   if(programmeReturn==='day'){
     close(false);
     app.openDay(programmeFocus);
     return;
   }
   view=programmeReturn;
   draw();
   restoreListing(programmeFocus);
 }
 function el(tag,text,cls){var n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
 function button(text,fn,cls){var n=el('button',text,cls);n.type='button';n.onclick=fn;return n;}
 function time(ms){return new Date(ms).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
 function date(){var d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()+day);return d;}
 function feedback(text,error){message.textContent=text;message.className=error?'feature-message error':'feature-message';if(error)message.focus();}
 function safe(fn){try{return fn();}catch(e){feedback(e.message||'Could not save changes.',true);}}
 function showModal(name){
   if(modal.hidden){returnFocus=document.activeElement;lastDrawView=null;day=0;page=0;slot=Math.floor(new Date().getHours()/3);}
   modal.hidden=false;
   document.body.classList.add('feature-open');
   view=name;
 }
 function open(name){
   showModal(name);
   if(name==='search'){searchQuery=app.searchQuery()||searchQuery;searchPage=0;}
   draw();
   (name==='search'?document.getElementById('feature-search-input'):document.getElementById('feature-close')).focus();
 }
 function close(restore){window.tvMotion.cancel(content);if(pending){pending.abort();pending=null;}modal.hidden=true;document.body.classList.remove('feature-open');syncNotifications();if(returnFocus&&returnFocus.isConnected&&returnFocus.getClientRects().length)returnFocus.focus();else if(!document.getElementById('guide').hidden)app.focusBrowse();else app.home();if(restore!==false){var target=!document.getElementById('home').hidden?document.querySelector('#home .dashboard'):!document.getElementById('guide').hidden?document.getElementById('channel-scroll'):null;if(target)window.tvMotion.enter(target);}}
 function watch(c){var query=view==='search'?searchQuery:'';if(query)safe(function(){model.rememberSearch(query);});if(!modal.hidden)close(false);app.watch(c,query);}
 function focusControl(selector){var n=content.querySelector(selector);if(n&&!n.disabled){n.focus({preventScroll:true});n.scrollIntoView({block:'nearest',inline:'nearest'});}else document.getElementById('feature-close').focus();}
 function iconButton(text,icon,fn,cls){var b=button(text,fn,cls);window.uiIcons.label(b,icon,text);return b;}
 function toolbar(parent){var bar=el('nav',undefined,'guide-days');bar.setAttribute('aria-label','Choose guide day');for(var offset=-1;offset<=6;offset++){(function(value){var d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()+value);var name=value===-1?'Yesterday':value===0?'Today':value===1?'Tomorrow':d.toLocaleDateString([],{weekday:'short'});var b=button('',function(){day=value;page=0;draw();focusControl('[data-guide-day="'+value+'"]');},'guide-day');b.dataset.guideDay=value;b.appendChild(el('strong',name));b.appendChild(el('span',d.toLocaleDateString([],{month:'short',day:'numeric'})));b.setAttribute('aria-pressed',String(day===value));b.setAttribute('aria-label',d.toLocaleDateString([],{weekday:'long',month:'long',day:'numeric'}));bar.appendChild(b);}(offset));}(parent||content).appendChild(bar);}
 function schedule(c){return window.channelSchedule.get(c);}
 function visible(){return app.catalog().filter(function(c){return !model.isHidden(c)&&(!model.state().hideUnavailable||model.health(c).status!=='unavailable');});}
 function draw(){var changed=lastDrawView!==view;if(pending){pending.abort();pending=null;}lastDrawView=view;content.textContent='';feedback('');title.textContent={football:'Football',timeline:'TV guide',settings:'Your library',sources:'Sources',backup:'Backup & restore',favorites:'Arrange favorites',categories:'Categories',hidden:'Hidden channels',channel:'Channel options',help:'Remote & playback',search:'Search'}[view]||'Programme';
  if(view==='football')football();else if(view==='timeline')timeline();else if(view==='settings')settings();else if(view==='sources')sources();else if(view==='backup')backup();else if(view==='favorites')favorites();else if(view==='categories')categories();else if(view==='help')help();else if(view==='search')searchScreen();else if(view==='channel')channelOptions();else if(view==='hidden')hiddenChannels();
  if(document.activeElement===document.body)focusControl('.feature-tabs [aria-pressed="true"]');
  if(changed)window.tvMotion.enter(content);
 }
 function heading(text,sub){content.appendChild(el('h3',text));if(sub)content.appendChild(el('p',sub,'feature-muted'));}
 function nav(){var n=el('nav',undefined,'feature-tabs');[['settings','Preferences'],['favorites','Favorites'],['categories','Categories'],['hidden','Hidden channels'],['sources','Sources'],['backup','Backup'],['help','Remote']].forEach(function(x){var b=button(x[1],function(){view=x[0];draw();});b.setAttribute('aria-pressed',String(view===x[0]));n.appendChild(b);});content.appendChild(n);}
 function badge(c){var h=model.health(c),n=el('span',h.status==='unknown'?'Not checked':h.status.charAt(0).toUpperCase()+h.status.slice(1),'health-badge health-'+h.status);n.title=h.evidence+(h.checkedDate?' · '+h.checkedDate:(h.at?' · '+new Date(h.at).toLocaleString():''));return n;}
 function football(){toolbar();heading('On the football schedule','Programme listings · Local time');var events=lib.events(visible(),schedule,date().getTime(),Date.now()),grid=el('div',undefined,'feature-grid');
  if(!events.length)grid.appendChild(el('p','No football listings for this day. Schedule coverage varies by channel.','feature-empty'));
  events.forEach(function(e){var card=el('article',undefined,'event-card');card.appendChild(el('span',(e.start<=Date.now()&&e.end>Date.now()?'ON NOW · ':'')+time(e.start)+' – '+time(e.end),'event-time'));card.appendChild(el('h3',e.title));card.appendChild(el('p','Listed in channel schedule','feature-muted'));e.channels.forEach(function(c,i){var p=e.listings[i];var b=button(c.name,function(){programme(c,p);});b.appendChild(badge(c));card.appendChild(listingButton(b,c,p));});grid.appendChild(card);});content.appendChild(grid);
  heading('More football channels','Potential coverage · Check programme listings for each match.');var potentials=visible().filter(function(c){return c.group.split(';').indexOf('Football')>=0;});var pages=Math.max(1,Math.ceil(potentials.length/24));page=Math.min(page,pages-1);var paging=el('div',undefined,'feature-toolbar');var prev=button('Previous channels',function(){page--;draw();focusControl('.feature-toolbar button:not(:disabled)');});prev.disabled=page===0;paging.appendChild(prev);paging.appendChild(el('span',(page+1)+' / '+pages));var next=button('More channels',function(){page++;draw();focusControl(page>=pages-1?'.feature-toolbar button:first-child':'.feature-toolbar button:last-child');});next.disabled=page>=pages-1;paging.appendChild(next);content.appendChild(paging);var channels=el('div',undefined,'coverage-grid');potentials.slice(page*24,page*24+24).forEach(function(c){var b=button(c.name,function(){watch(c);});b.appendChild(badge(c));channels.appendChild(b);});content.appendChild(channels);
 }
 function timeline(){var controls=el('div',undefined,'guide-controls');content.appendChild(controls);toolbar(controls);var bar=el('div',undefined,'guide-timebar'),range=window.channelSchedule.windowFor(date(),slot),start=range.start,end=range.end;
  var earlier=iconButton('3 hours','left',function(){slot--;draw();focusControl(slot===0?'#guide-later':'#guide-earlier');},'guide-time-step');earlier.id='guide-earlier';earlier.setAttribute('aria-label','Earlier by three hours');earlier.disabled=slot===0;
  var windowLabel=el('div',undefined,'guide-window');windowLabel.appendChild(el('span','SHOWING · LOCAL TIME'));windowLabel.appendChild(el('strong',time(start)+' – '+time(end)));
  var later=iconButton('3 hours','right',function(){slot++;draw();focusControl(slot===7?'#guide-earlier':'#guide-later');},'guide-time-step');later.id='guide-later';later.setAttribute('aria-label','Later by three hours');later.disabled=slot===7;
  var group=el('div',undefined,'guide-time-group');group.appendChild(earlier);group.appendChild(windowLabel);group.appendChild(later);bar.appendChild(group);
  var jump=iconButton('Jump to now','now',function(){day=0;slot=Math.floor(new Date().getHours()/3);page=0;draw();focusControl('#guide-now');},'guide-jump');jump.id='guide-now';bar.appendChild(jump);controls.appendChild(bar);
  var channels=visible().filter(function(c){return schedule(c).programmes.some(function(p){return p.start<end&&p.end>start;});});var pages=Math.max(1,Math.ceil(channels.length/16));page=Math.min(page,pages-1);content.appendChild(el('p','Select a programme to watch or set a reminder.','guide-hint'));var track=el('div',undefined,'timeline'),labels=el('div',undefined,'timeline-labels');labels.appendChild(el('span','Channel'));var ticks=Math.ceil((end-start)/1800000);
  labels.style.gridTemplateColumns='22% repeat('+ticks+',minmax(0,1fr))';
  for(var i=0;i<ticks;i++)labels.appendChild(el('span',time(start+i*1800000)));track.appendChild(labels);
  channels.slice(page*16,page*16+16).forEach(function(c){var row=el('div',undefined,'timeline-row');var name=button(c.name,function(){watch(c);},'timeline-channel');name.appendChild(badge(c));row.appendChild(name);var line=el('div',undefined,'timeline-track');line.style.backgroundSize=(600/ticks)+'% 100%';schedule(c).programmes.filter(function(p){return p.start<end&&p.end>start;}).forEach(function(p){var b=button(time(p.start)+' · '+p.title,function(){programme(c,p);},'timeline-programme'+(p.start<=Date.now()&&p.end>Date.now()?' on-now':''));b.style.left=(Math.max(0,p.start-start)/(end-start)*100)+'%';b.style.width=((Math.min(end,p.end)-Math.max(start,p.start))/(end-start)*100)+'%';line.appendChild(listingButton(b,c,p));});if(day===0&&Date.now()>=start&&Date.now()<end){var cursor=el('i',undefined,'timeline-now');cursor.style.left=((Date.now()-start)/(end-start)*100)+'%';cursor.setAttribute('aria-hidden','true');line.appendChild(cursor);}row.appendChild(line);track.appendChild(row);});content.appendChild(track);
  if(!channels.length)content.appendChild(el('p','No listings in this window. Try another time or day.','feature-empty'));
  var pagesBar=el('div',undefined,'guide-pages'),prev=iconButton('Previous page','left',function(){page--;draw();focusControl('#guide-page-next');}),next=iconButton('Next page','right',function(){page++;draw();focusControl('#guide-page-prev');});prev.id='guide-page-prev';next.id='guide-page-next';prev.disabled=page===0;next.disabled=page>=pages-1;pagesBar.appendChild(prev);pagesBar.appendChild(el('span',channels.length?'Channels '+(page*16+1)+'–'+Math.min(channels.length,(page+1)*16)+' of '+channels.length:'No channels with listings'));pagesBar.appendChild(next);content.appendChild(pagesBar);
 }
 // A guide can be opened before either schedule request finishes. Refresh
 // only the open listing view, keeping the remote on the same control.
 window.channelSchedule.subscribe(function(){
   if(modal.hidden||(view!=='timeline'&&view!=='football'))return;
   var active=document.activeElement,scroll=content.scrollTop;
   var key=active.dataset.listing,id=active.id,offset=active.dataset.guideDay;
   var index=Array.from(content.querySelectorAll('button')).indexOf(active);
   draw();
   content.scrollTop=scroll;
   if(key){restoreListing(key);return;}
   if(offset!==undefined){focusControl('[data-guide-day="'+offset+'"]');return;}
   var next=id?document.getElementById(id):content.querySelectorAll('button')[index];
   if(next&&!next.disabled)next.focus({preventScroll:true});
   else focusControl('[data-guide-day][aria-pressed="true"]');
 });
 function programme(c,p){var changed=view!=='programme';lastDrawView='programme';if(changed){programmeReturn=view;programmeFocus=JSON.stringify([lib.identity(c),p.start,p.title]);}view='programme';content.textContent='';title.textContent=p.title;feedback('');content.appendChild(button('Back',backToListings));heading(c.name,time(p.start)+' – '+time(p.end)+' · '+new Date(p.start).toLocaleDateString());if(p.description||p.desc)content.appendChild(el('p',p.description||p.desc));content.appendChild(badge(c));content.appendChild(button('Watch channel',function(){watch(c);},'primary-action'));var exists=model.state().reminders.some(function(r){return lib.sameReminder(r,c,p);});var remind=button(exists?'Remove reminder':'Remind me',function(){safe(function(){model.reminder(c,p);programme(c,p);feedback('Reminder updated. Alerts appear while the app is open.');});});remind.disabled=p.end<=Date.now();content.appendChild(remind);content.appendChild(el('p','Reminders alert five minutes before the listed programme, while Live Channels is open. They cannot wake a sleeping TV.','feature-muted'));content.querySelector('button').focus();if(changed)window.tvMotion.enter(content);}
 function searchScreen(){
  var layout=el('div',undefined,'search-layout'),left=el('div',undefined,'search-query-panel'),right=el('div',undefined,'search-results-panel');
  var form=el('form',undefined,'search-page-form'),label=el('label','Search your whole library');label.htmlFor='feature-search-input';var field=el('input');field.type='search';field.id='feature-search-input';field.dir='auto';field.maxLength=100;field.autocomplete='off';field.placeholder='Channel, language or category';field.value=searchQuery;form.appendChild(label);var box=el('div',undefined,'search-page-box');box.appendChild(window.uiIcons.icon('search'));box.appendChild(field);form.appendChild(box);
  var actions=el('div',undefined,'search-query-actions');actions.appendChild(iconButton('Search','search',function(){submit();}));actions.appendChild(iconButton('Clear','clear',function(){searchQuery='';searchPage=0;field.value='';app.clearSearch();results();field.focus();}));form.appendChild(actions);form.onsubmit=function(e){e.preventDefault();submit();};field.oninput=function(){searchQuery=field.value.slice(0,100);searchPage=0;results();};
  function submit(){
    safe(function(){model.rememberSearch(searchQuery);});
    renderRecent();
    results();
    var first=right.querySelector('.search-result');
    (first||field).focus();
  }
  left.appendChild(form);
  var history=el('div');
  left.appendChild(history);
  function renderRecent(){
    history.textContent='';
    var recent=model.state().recentSearches;
    if(!recent.length)return;
    history.appendChild(el('h3','Recent searches'));
    recent.forEach(function(q){
      var entry=button(q,function(){searchQuery=q;searchPage=0;field.value=q;submit();},'recent-search');
      entry.dir='auto';
      history.appendChild(entry);
    });
  }
  renderRecent();
  layout.appendChild(left);layout.appendChild(right);content.appendChild(layout);
  function results(){right.textContent='';var query=lib.searchText(searchQuery),match=lib.searchMatcher(query),matches=visible().filter(function(c){return match(c);});
   right.appendChild(el('h3',query?matches.length+' results':'Browse channels'));var rows=el('div',undefined,'search-result-grid');matches.slice(searchPage*12,searchPage*12+12).forEach(function(c){var b=button('',function(){watch(c);},'search-result'),art=el('span',c.name.slice(0,2).toUpperCase(),'search-result-art');if(c.logo){var img=el('img');img.alt='';img.src=c.logo;img.onerror=function(){img.remove();art.textContent=c.name.slice(0,2).toUpperCase();};art.textContent='';art.appendChild(img);}b.appendChild(art);var copy=el('span',undefined,'search-result-copy');var channelName=el('strong',c.name);channelName.dir='auto';copy.appendChild(channelName);copy.appendChild(el('span',[c.language,c.group.split(';')[0]].filter(Boolean).join(' · ')));b.appendChild(copy);rows.appendChild(b);});right.appendChild(rows);if(!matches.length)right.appendChild(el('p','No channels found. Try a shorter name or a different spelling.','feature-empty'));
   var nav=el('div',undefined,'search-pagination'),pages=Math.max(1,Math.ceil(matches.length/12)),prev=iconButton('Previous','left',function(){searchPage--;results();var first=right.querySelector('.search-result');if(first)first.focus();}),next=iconButton('Next','right',function(){searchPage++;results();var first=right.querySelector('.search-result');if(first)first.focus();});prev.disabled=searchPage===0;next.disabled=searchPage>=pages-1;nav.appendChild(prev);nav.appendChild(el('span',(searchPage+1)+' / '+pages));nav.appendChild(next);right.appendChild(nav);
  }results();
 }
 function toggle(label,key){var row=el('label',undefined,'setting-row'),input=el('input');input.type='checkbox';input.checked=model.state()[key];input.onchange=function(){safe(function(){model.setting(key,input.checked);app.refresh();});input.checked=model.state()[key];};row.appendChild(el('span',label));row.appendChild(input);content.appendChild(row);}
 function settings(){nav();heading('Make it yours');toggle('Hide unavailable channels', 'hideUnavailable');toggle('Resume the last successfully watched channel on launch','resumeLast');toggle('Subtle animations','motion');heading('Reminder queue','Alerts appear only while the app is open.');var rs=model.state().reminders.filter(function(r){return r.end>Date.now();});if(!rs.length)content.appendChild(el('p','No reminders set. Select a programme in TV guide or Football.','feature-muted'));rs.forEach(function(r){var c=app.catalog().find(function(c){return lib.identity(c)===r.channelId;});content.appendChild(button(time(r.start)+' · '+r.title+' · Remove',function(){safe(function(){model.reminder(c||{id:r.channelId},r);syncNotifications();draw();});}));});}
 function focusFavorite(index,action){
   var rows=content.querySelectorAll('.favorite-row');
   if(!rows.length)return;
   var row=rows[Math.min(index,rows.length-1)],target=row.querySelectorAll('button')[action];
   (target.disabled?row.querySelector('button:not(:disabled)'):target).focus();
 }
 function favorites(){nav();heading('Arrange favorites','Use Move up and Move down. The order is also used in Favorites on the home screen.');var all=app.favorites();if(!all.length)content.appendChild(el('p','Save a channel from its details to build your favorites.','feature-empty'));all.forEach(function(c,i){var row=el('div',undefined,'favorite-row');row.appendChild(el('strong',(i+1)+'. '+c.name));var up=button('Move up',function(){var next=all.slice();next.splice(i-1,0,next.splice(i,1)[0]);safe(function(){app.setFavorites(next);draw();focusFavorite(i-1,0);});});up.disabled=i===0;var down=button('Move down',function(){var next=all.slice();next.splice(i+1,0,next.splice(i,1)[0]);safe(function(){app.setFavorites(next);draw();focusFavorite(i+1,1);});});down.disabled=i===all.length-1;row.appendChild(up);row.appendChild(down);row.appendChild(button('Remove',function(){safe(function(){app.setFavorites(all.filter(function(x){return lib.identity(x)!==lib.identity(c);}));draw();focusFavorite(i,2);});}));content.appendChild(row);});}
 function categories(){nav();heading('Visible categories','Hidden categories disappear from the sidebar. Their channels remain searchable in All Channels.');var names=new Set();app.catalog().forEach(function(c){c.group.split(';').forEach(function(g){if(g)names.add(g);});});names.add('Persian');var grid=el('div',undefined,'coverage-grid');Array.from(names).sort().forEach(function(name){var label=el('label',undefined,'setting-row'),input=el('input');input.type='checkbox';input.checked=model.state().hiddenCategories.indexOf(name)<0;input.onchange=function(){safe(function(){var hidden=model.state().hiddenCategories.filter(function(x){return x!==name;});if(!input.checked)hidden.push(name);model.setting('hiddenCategories',hidden);app.refresh();});input.checked=model.state().hiddenCategories.indexOf(name)<0;};label.appendChild(el('span',name));label.appendChild(input);grid.appendChild(label);});content.appendChild(grid);}
 function channelOptions(){
  var c=managedChannel;if(!c){close();return;}
  heading(c.name,'Changes apply on this TV.');
  var all=app.favorites(),id=lib.identity(c),index=all.findIndex(function(x){return lib.identity(x)===id;}),actions=el('div',undefined,'channel-option-actions');
  function refresh(selector){draw();var target=content.querySelector(selector);focusControl(target&&!target.disabled?selector:'[data-channel-action="favorite"]');}
  var favorite=iconButton(index<0?'Add to favorites':'Remove from favorites','star',function(){safe(function(){app.setFavorites(index<0?all.concat([c]):all.filter(function(x){return lib.identity(x)!==id;}));refresh('[data-channel-action="favorite"]');});});favorite.dataset.channelAction='favorite';actions.appendChild(favorite);
  if(index>=0){
   [['Move favorite up',-1],['Move favorite down',1]].forEach(function(x){var b=button(x[0],function(){safe(function(){var next=all.slice();next.splice(index+x[1],0,next.splice(index,1)[0]);app.setFavorites(next);refresh('[data-channel-action="'+(x[1]<0?'up':'down')+'"]');feedback('Favorite order updated.');});});b.dataset.channelAction=x[1]<0?'up':'down';b.disabled=index+x[1]<0||index+x[1]>=all.length;actions.appendChild(b);});
  }
  actions.appendChild(button('Hide channel',function(){safe(function(){model.hideChannel(c,true);app.refresh();close();});}));
  var report=button('Report broken stream',function(){safe(function(){model.reportBroken(c);app.refresh();feedback('Marked as unstable on this TV. No report is sent. A successful playback clears this report.');focusControl('[data-channel-action="report"]');});});report.dataset.channelAction='report';actions.appendChild(report);content.appendChild(actions);
  content.appendChild(el('p','Hidden channels disappear from browsing, search and the guide. Restore them in Settings → Hidden channels.','feature-muted'));
 }
 function hiddenChannels(){
  nav();heading('Hidden channels','Restore a channel to show it in browsing, search and the guide again. Unavailable channels may also be filtered by your preference.');
  var all=app.catalog().filter(function(c){return model.isHidden(c);}),pages=Math.max(1,Math.ceil(all.length/12));hiddenPage=Math.min(hiddenPage,pages-1);
  if(!model.state().hiddenChannels.length){content.appendChild(el('p','No hidden channels. Open Channel options beside Watch now to hide one.','feature-empty'));return;}
  content.appendChild(button('Restore all hidden channels',function(){safe(function(){model.setting('hiddenChannels',[]);app.refresh();draw();focusControl('.feature-tabs button');});}));
  all.slice(hiddenPage*12,hiddenPage*12+12).forEach(function(c){var row=el('div',undefined,'favorite-row');row.appendChild(el('strong',c.name));row.appendChild(button('Restore channel',function(){safe(function(){model.hideChannel(c,false);app.refresh();draw();focusControl('.favorite-row button');});}));content.appendChild(row);});
  if(!all.length)content.appendChild(el('p','Your hidden channels are currently absent from the library. Restore all clears these saved choices.','feature-muted'));
  if(pages>1){var previous=button('Previous',function(){hiddenPage--;draw();focusControl('[data-hidden-page="previous"]');}),next=button('Next',function(){hiddenPage++;draw();focusControl('[data-hidden-page="next"]');});previous.dataset.hiddenPage='previous';next.dataset.hiddenPage='next';previous.disabled=hiddenPage===0;next.disabled=hiddenPage>=pages-1;content.appendChild(previous);content.appendChild(el('span',(hiddenPage+1)+' / '+pages));content.appendChild(next);}
 }
 function field(parent,label,type){var wrap=el('label',undefined,'feature-field');wrap.appendChild(el('span',label));var input=el(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type||'text';input.autocomplete='off';wrap.appendChild(input);parent.appendChild(wrap);return input;}
 function request(url,done){if(pending)pending.abort();var xhr=new XMLHttpRequest();pending=xhr;xhr.open('GET',url,true);xhr.timeout=25000;xhr.onprogress=function(e){if(e.loaded>4000000&&pending===xhr){pending=null;xhr.abort();feedback('Maximum playlist size is 4 MB.',true);}};xhr.onload=function(){if(pending!==xhr)return;pending=null;if(xhr.status<200||xhr.status>=300){feedback('Source returned HTTP '+xhr.status+'. Check your access and playlist URL.',true);return;}done(xhr.responseText,xhr.responseURL||url);};xhr.onerror=xhr.ontimeout=function(){if(pending!==xhr)return;pending=null;feedback('Could not fetch this source. Check the URL and network. If the provider blocks browser access, import its M3U file instead.',true);};feedback('Loading playlist…');try{xhr.send();}catch(e){pending=null;feedback('Could not request this URL.',true);}}
 function sources(){nav();heading('Your sources','Add a playlist URL, an M3U file, or a compatible provider account. Imported sources stay on this device. Credentials are sent only to your chosen provider and are not included in settings exports.');var form=el('form',undefined,'source-form'),name=field(form,'Source name'),url=field(form,'M3U playlist URL','url'),raw=field(form,'Or paste an M3U playlist','textarea'),file=field(form,'Or choose an M3U file','file');file.accept='.m3u,.m3u8,text/plain';file.onchange=function(){var f=file.files[0];if(!f)return;if(f.size>4000000){feedback('Maximum playlist size is 4 MB.',true);return;}var reader=new FileReader();reader.onload=function(){raw.value=reader.result;feedback('File loaded. Choose Add playlist.');};reader.readAsText(f);};
  function add(text,base,id,sourceName,refreshUrl){safe(function(){if(text.length>4000000)throw Error('Maximum playlist size is 4 MB.');var channels=window.parsePlaylist(text,base||'https://playlist.local/');if(!base&&channels.some(function(c){return c.url.indexOf('https://playlist.local/')===0;}))throw Error('Relative stream URLs require the original playlist URL.');var known=new Map();window.unifiedCatalog.forEach(function(c){c.group.split(';').forEach(function(g){known.set(g.toLowerCase(),g);});});channels.forEach(function(c){var preserved=c.group.split(';').map(function(g){return known.get(g.trim().toLowerCase());}).filter(Boolean);if(preserved.length)c.group=preserved.join(';');else if(window.classifyImportedChannel)c.group=window.classifyImportedChannel(c);if(window.importedFootballCandidate&&window.importedFootballCandidate(c))c.group=Array.from(new Set(c.group.split(';').concat(['Sports','Football']))).join(';');if(/^(en|eng|english)$/i.test(c.language))c.language='English';if(/^(fa|fas|per|persian|farsi)$/i.test(c.language))c.language='Persian';if(/^(ar|ara|arabic)$/i.test(c.language))c.language='Arabic';});var count=model.addSource(sourceName||name.value.trim()||'My playlist',refreshUrl===undefined?(base||''):refreshUrl,channels,id);app.refresh();draw();feedback(count+' channels imported. Duplicate URLs and matching channel IDs were merged.');});}
  form.appendChild(button('Add playlist',function(){var original=url.value.trim(),sourceName=name.value.trim()||'My playlist';
    if(raw.value.trim()){
      if(original&&!lib.http(original)){feedback('Enter a valid HTTP(S) base URL for relative streams.',true);return;}
      add(raw.value,original,undefined,sourceName,'');
    }else if(lib.http(original))request(original,function(text,base){add(text,base,undefined,sourceName,original);});else feedback('Enter a valid HTTP(S) playlist URL, choose a file, or paste an M3U playlist.',true);},'primary-action'));form.onsubmit=function(e){e.preventDefault();};content.appendChild(form);
  var provider=el('div',undefined,'source-form');provider.appendChild(el('h3','Compatible provider account'));var host=field(provider,'Provider server URL','url'),user=field(provider,'Username'),pass=field(provider,'Password','password');provider.appendChild(button('Import provider channels',function(){safe(function(){if(!lib.http(host.value.trim())||!user.value||!pass.value)throw Error('Enter the provider URL, username, and password.');var u=new URL(host.value.trim());
    u.pathname=u.pathname.replace(/\/?(?:get\.php)?$/i,'/get.php');
    u.search='';u.hash='';u.searchParams.set('username',user.value);u.searchParams.set('password',pass.value);u.searchParams.set('type','m3u_plus');u.searchParams.set('output','m3u8');var sourceName=name.value.trim()||'My provider';request(u.href,function(text,base){add(text,base,undefined,sourceName,u.href);});});}));content.appendChild(provider);
  heading('Imported sources');if(!model.state().imports.length)content.appendChild(el('p','No imported sources.','feature-muted'));model.state().imports.forEach(function(s){var row=el('div',undefined,'favorite-row');row.appendChild(el('strong',s.name+' · '+s.channels.length+' channels'));var refresh=button('Refresh',function(){request(s.url,function(text,base){add(text,base,s.id,s.name,s.url);});});refresh.disabled=!s.url;row.appendChild(refresh);row.appendChild(button('Remove source',function(){safe(function(){model.removeSource(s.id);app.refresh();draw();});}));content.appendChild(row);});
 }
 function backup(){
   nav();
   heading('Backup & restore','Backups include favorite order, hidden channel choices, recent channel IDs, preferences, and reminders. Provider credentials, source URLs, and playlists are excluded. Re-import custom sources before restoring their favorites.');
   var out=field(content,'Settings backup','textarea');
   out.value=model.backup(app.favorites(),app.recent());
   out.readOnly=true;
   content.appendChild(button('Select backup text',function(){out.focus();out.select();}));
   content.appendChild(button('Download backup',function(){safe(function(){
     var blob=new Blob([out.value],{type:'application/json'}),u=URL.createObjectURL(blob),a=el('a');
     a.href=u;a.download='live-channels-settings.json';
     document.body.appendChild(a);a.click();a.remove();
     setTimeout(function(){URL.revokeObjectURL(u);},1000);
     feedback('Download requested. If your TV does not support downloads, select and copy the backup text.');
   });}));
   var input=field(content,'Paste a settings backup','textarea'),file=field(content,'Or choose a settings backup file','file');
   var review=el('div'),restore=button('Restore settings',function(){apply(false);},'primary-action');
   review.id='restore-review';
   review.hidden=true;
   file.accept='.json,application/json';
   function resetReview(){
     review.textContent='';
     review.hidden=true;
     restore.hidden=false;
     feedback('');
   }
   input.oninput=resetReview;
   file.onchange=function(){
     resetReview();
     var f=file.files[0];
     if(!f||f.size>1000000){feedback('Choose a settings file smaller than 1 MB.',true);return;}
     var r=new FileReader();
     r.onload=function(){
       if(!input.isConnected||file.files[0]!==f)return;
       resetReview();
       input.value=r.result;
     };
     r.onerror=function(){if(input.isConnected)feedback('Could not read the settings file.',true);};
     r.readAsText(f);
   };
   function counts(favorites,recent){
     return favorites+(favorites===1?' favorite':' favorites')+' and '+recent+(recent===1?' recent channel':' recent channels');
   }
   function warn(error){
     var checked=input.value;
     restore.hidden=true;
     review.textContent='';
     review.hidden=false;
     review.appendChild(el('h3','Some channels are missing'));
     review.appendChild(el('p','Restoring now will replace your lists with '+counts(error.matchedFavorites,error.matchedRecent)+'. You would skip '+counts(error.missingFavorites,error.missingRecent)+'. Import their playlists first to keep them.','feature-muted'));
     var cancel=button('Cancel',function(){resetReview();restore.focus();});
     review.appendChild(cancel);
     review.appendChild(button('Restore available channels',function(){apply(input.value===checked);}));
     cancel.focus();
     review.scrollIntoView({block:'nearest'});
   }
   function apply(allowPartial){
     safe(function(){
       if(input.value.length>1000000)throw Error('Settings file is too large.');
       var result;
       try{result=model.restore(input.value,app.catalog(),app.setCollections,allowPartial);}
       catch(error){
         if(error.code==='MISSING_CHANNELS'){warn(error);return;}
         throw error;
       }
       app.refresh();
       draw();
       feedback('Settings restored with '+counts(result.favorites.length,result.recent.length)+'.');
     });
   }
   content.appendChild(restore);
   content.appendChild(review);
 }
 function help(){nav();heading('Remote controls');[['OK / Play','Start the highlighted channel.'],['Play / Pause','Pause or resume while watching.'],['Channel up / down','Switch through the current channel list while watching.'],['Left / Right','Move between player controls.'],['Return','Close an overlay, return to channels, then Home.'],['Blue button','Open search in the channel guide.'],['Green button','Open the timeline guide.'],['Yellow button','Open Football.']].forEach(function(x){var row=el('div',undefined,'setting-row');row.appendChild(el('strong',x[0]));row.appendChild(el('span',x[1]));content.appendChild(row);});heading('Playback recovery','The app remembers the last successful source for seven days and automatically tries backups after sustained buffering. Try backup skips a failed source; Retry starts a fresh attempt. No source can guarantee a match will be carried.');}
 document.getElementById('feature-close').onclick=close;
 document.querySelectorAll('[data-feature]').forEach(function(b){b.onclick=function(){day=0;page=0;slot=Math.floor(new Date().getHours()/3);open(b.dataset.feature);};});
 function focusable(){return Array.from(modal.querySelectorAll('button,input,textarea,select,[tabindex="0"]')).filter(function(n){return !n.disabled&&n.getClientRects().length;});}
 document.addEventListener('keydown',function(e){
   if(modal.hidden||e.isComposing||e.keyCode===229)return;
   var code=e.keyCode,active=document.activeElement;
   e.stopImmediatePropagation();
   if(code===27||code===10009){
     e.preventDefault();
     if(view==='programme'){backToListings();return;}
     if(/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))document.getElementById('feature-close').focus();
     else close();
     return;
   }
   if(active.tagName==='INPUT'&&active.type==='checkbox'&&code===13){
     e.preventDefault();
     active.checked=!active.checked;
     active.dispatchEvent(new Event('change'));
     return;
   }
   if(code!==9&&(code<37||code>40))return;
   var nodes=focusable(),at=nodes.indexOf(active);
   if(code===9){
     e.preventDefault();
     nodes[(at+(e.shiftKey?-1:1)+nodes.length)%nodes.length].focus();
     return;
   }
   if(active.id==='feature-search-input'&&code===40){
     e.preventDefault();
     var result=content.querySelector('.search-result');
     if(result)result.focus();
     else focusControl('.search-query-actions button');
     return;
   }
   if(active.tagName==='TEXTAREA'||(active.tagName==='INPUT'&&active.type!=='checkbox')){
     if(code!==38&&code!==40)return;
     // Keep native caret movement until the user reaches a text boundary.
     if(active.tagName==='TEXTAREA'&&!active.readOnly&&
        (code===38?active.selectionStart>0:active.selectionEnd<active.value.length))return;
     e.preventDefault();
     (nodes[at+(code===40?1:-1)]||document.getElementById('feature-close')).focus();
     return;
   }
   if(active.tagName==='SELECT')return;
   e.preventDefault();
   // Only the closest target is needed. Measure each candidate once per press.
   var a=active.getBoundingClientRect(),x=a.left+a.width/2,y=a.top+a.height/2;
   var best=null,bestScore=Infinity;
   nodes.forEach(function(n){
     if(n===active)return;
     var r=n.getBoundingClientRect(),dx=r.left+r.width/2-x,dy=r.top+r.height/2-y;
     if(!(code===37?dx<-5:code===39?dx>5:code===38?dy<-5:dy>5))return;
     var score=code===37||code===39?Math.abs(dx)+Math.abs(dy)*4:Math.abs(dy)+Math.abs(dx)*2;
     if(score<bestScore){best=n;bestScore=score;}
   });
   if(best){best.focus();best.scrollIntoView({block:'nearest'});}
 },true);
 var reminderQueue=[],toastFocus=null,toast=document.getElementById('reminder-toast');
 var displayedReminder=null,displayedChannel=null;
 function restoreToastFocus(){
   if(toastFocus&&toastFocus.isConnected&&toastFocus.getClientRects().length)toastFocus.focus();
   toastFocus=null;
 }
 function syncNotifications(){
   var now=Date.now(),saved=model.state().reminders;
   reminderQueue=reminderQueue.filter(function(r){
     return r.end>now&&saved.some(function(x){return x.notified&&lib.sameReminder(x,{id:r.channelId},r);});
   });
   var c=null,r;
   while(reminderQueue.length){
     r=reminderQueue[0];
     c=app.catalog().find(function(item){return lib.identity(item)===r.channelId;});
     if(c&&!model.isHidden(c))break;
     reminderQueue.shift();
     c=null;
   }
   if(displayedReminder===reminderQueue[0]&&displayedChannel===c)return;
   var focused=toast.contains(document.activeElement);
   displayedReminder=reminderQueue[0];
   displayedChannel=c;
   toast.textContent='';
   toast.hidden=!c;
   if(!c){if(focused)restoreToastFocus();return;}
   toast.appendChild(el('strong',r.title));
   toast.appendChild(el('span',c.name+' · '+time(r.start)+' · Red button for reminder'));
   toast.appendChild(button('Watch',function(){
     syncNotifications();
     if(displayedReminder!==r||displayedChannel!==c)return;
     reminderQueue.shift();
     toastFocus=null;
     syncNotifications();
     if(!modal.hidden)close(false);
     app.watch(c);
   }));
   toast.appendChild(button('Dismiss',dismissReminder));
   if(focused)toast.querySelector('button').focus();
 }
 function dismissReminder(){
   reminderQueue.shift();
   syncNotifications();
   restoreToastFocus();
 }
 function reminders(){
   if(document.hidden)return;
   safe(function(){reminderQueue=reminderQueue.concat(model.due(Date.now()));});
   syncNotifications();
 }
 document.addEventListener('visibilitychange',reminders);
 document.addEventListener('keydown',function(e){
   if(toast.hidden||!modal.hidden)return;
   var active=document.activeElement;
   if(e.keyCode===403){
     e.preventDefault();e.stopImmediatePropagation();
     if(!toast.contains(active))toastFocus=active;
     toast.querySelector('button').focus();
   }else if(toast.contains(active)){
     if(e.keyCode===27||e.keyCode===10009){e.preventDefault();e.stopImmediatePropagation();dismissReminder();}
     else if(e.keyCode>=37&&e.keyCode<=40){
       e.preventDefault();e.stopImmediatePropagation();
       var nodes=Array.from(toast.querySelectorAll('button'));
       nodes[(nodes.indexOf(active)+1)%nodes.length].focus();
     }
   }
 },true);
 setInterval(reminders,30000);setTimeout(reminders,1000);window.featureUI={open:open,close:close,channel:function(c){managedChannel=c;open('channel');focusControl('[data-channel-action="favorite"]');},programme:function(c,p){showModal('day');programme(c,p);}};
}());
