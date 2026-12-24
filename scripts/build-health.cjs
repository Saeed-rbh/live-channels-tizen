const fs=require('fs'),vm=require('vm');
function write(catalog){
  const audit=require('./channel-health.json'),good=new Set(audit.availableUrls),bad=new Set(audit.unavailableUrls),out={};
  for(const c of catalog){const urls=[c.url,...c.alternativeUrls||[]];out[c.id]={status:urls.some(u=>good.has(u))?'working':urls.every(u=>bad.has(u))?'unavailable':urls.some(u=>bad.has(u))?'unstable':'unknown',at:Date.parse(audit.checkedAt+'T00:00:00Z'),checkedDate:audit.checkedAt};}
  fs.writeFileSync('LiveChannels/health.js','window.catalogHealth = '+JSON.stringify(out)+';\n');
}
if(require.main===module){const context={window:{}};vm.runInNewContext(fs.readFileSync('LiveChannels/catalog.js','utf8'),context);write(context.window.unifiedCatalog);}else module.exports=write;
