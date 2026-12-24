(function(){
 'use strict';
 var paths={search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>',pause:'<path d="M8 5v14M16 5v14"/>',play:'<path d="m8 5 11 7-11 7z"/>',channels:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 4v16M11 9h7M11 14h7"/>',previous:'<path d="M5 5v14m14-14L9 12l10 7z"/>',next:'<path d="M19 5v14M5 5l10 7-10 7z"/>',star:'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3L3.2 9.7l6.4-.9z"/>',check:'<path d="m5 12 4 4L19 6"/>',retry:'<path d="M4 9a8 8 0 1 1 0 6M4 3v6h6"/>',backup:'<path d="m16 3 4 4-4 4M4 7h16M8 13l-4 4 4 4m12-4H4"/>',now:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',clear:'<path d="m6 6 12 12M6 18 18 6"/>'};
 function icon(name){var n=document.createElementNS('http://www.w3.org/2000/svg','svg');n.setAttribute('viewBox','0 0 24 24');n.setAttribute('class','ui-icon');n.setAttribute('aria-hidden','true');n.setAttribute('focusable','false');n.innerHTML=paths[name]||paths.channels;return n;}
 function label(node,name,text){node.textContent='';node.appendChild(icon(name));var span=document.createElement('span');span.textContent=text;node.appendChild(span);node.setAttribute('aria-label',text);}
 window.uiIcons={icon:icon,label:label};
}());
