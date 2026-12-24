(function(root){
  'use strict';
  function storageSession(host,onTemporary){
    // The storage getter itself can throw. If a read fails, do not let
    // migration or a later playback write replace an unreadable library.
    var memory=null;
    return {
      getItem:function(key){
        if(!memory){
          try{return host.localStorage.getItem(key);}
          catch(error){
            memory=new Map();
            if(onTemporary)onTemporary();
          }
        }
        return memory.has(key)?memory.get(key):null;
      },
      setItem:function(key,value){
        if(memory)memory.set(key,String(value));
        else host.localStorage.setItem(key,value);
      },
      removeItem:function(key){
        if(memory)memory.delete(key);
        else host.localStorage.removeItem(key);
      }
    };
  }
  function lookup(catalog) {
    var ids=new Map(),urls=new Map();
    catalog.forEach(function(c){if(c.id)ids.set(c.id,c);urls.set(c.url,c);});
    catalog.forEach(function(c){(c.alternativeUrls||[]).concat(c.legacyUrls||[]).forEach(function(url){if(!urls.has(url))urls.set(url,c);});});
    return function(saved){return (saved.id&&ids.get(saved.id))||urls.get(saved.url)||null;};
  }
  function migrate(catalog,saved) {
    var resolve=lookup(catalog),seen=new Set();
    return saved.map(resolve).filter(function(c){if(!c)return false;var id=c.id||c.url;if(seen.has(id))return false;seen.add(id);return true;});
  }
  var api={lookup:lookup,migrate:migrate,storageSession:storageSession};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.channelLibrary=api;
}(this));
