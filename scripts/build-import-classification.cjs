const fs=require('fs');
let output='/* Generated from the same classification rules used by the bundled catalog. */\n';
for(const [file,key] of [['classify-channel.cjs','classifyImportedChannel'],['football-candidates.cjs','importedFootballCandidate']])output+='(function(){var module={exports:{}};\n'+fs.readFileSync('scripts/'+file,'utf8')+'\nwindow.'+key+'=module.exports;}());\n';
fs.writeFileSync('LiveChannels/import-classification.js',output);
