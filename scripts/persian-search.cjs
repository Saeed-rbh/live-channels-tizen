// Search-only spellings. Keep channel IDs, URLs and regional variants intact.
const labels=require('./persian-search.json');
function addSearchNames(catalog,metadata){
  for(const channel of catalog){
    if(channel.language!=='Persian')continue;
    // Keep the legacy ID of this feed so settings backups still resolve.
    if(channel.name==='iFilm 2 group-title="فیلم و موسیقی"')channel.name='iFilm 2 (presstv.ir)';
    const channelId=(channel.tvgId||'').split('@')[0];
    const entry=metadata.get(channelId);
    const aliases=new Set(channel.aliases);
    for(const name of entry?.alt_names||[])if(/[\u0600-\u06ff]/.test(name))aliases.add(name.replace('شبکه یرد','شبکه یزد').replace('Iran National Televisionسیمای آزادی','سیمای آزادی'));
    const name=channel.name.replace(/ \(presstv\.ir\)$/,'');
    const plus=name.startsWith('GEM ')&&/ (?:Plus|\+)$/.test(name);
    const base=plus?name.replace(/ (?:Plus|\+)$/,''):name.replace(/ TV$/i,'');
    for(const alias of labels[name]||labels[base]||[])aliases.add(plus?alias+' پلاس':alias);
    const numbered=/^IRIB TV([1-5])( \+)?(?: \(Tehran\))?$/.exec(name);
    if(numbered){
      const n=numbered[1],suffix=numbered[2]?' پلاس':'';
      aliases.add('شبکه '+['','یک','دو','سه','چهار','پنج'][n]+suffix);
      aliases.add('شبکه '+n+suffix);
      aliases.add('IRIB '+n+(numbered[2]||''));
      aliases.add('IRIB TV '+n+(numbered[2]||''));
    }
    const sports=/^Persiana Sports(?: (\d+))?$/.exec(name);
    if(sports){
      const n=sports[1]||'1';
      aliases.add('پرشیانا اسپورت '+n);
      aliases.add('پرشیانا ورزش '+n);
    }
    const telewebion=/^Telewebion Sport (\d+)$/.exec(name);
    if(telewebion)aliases.add('تلوبیون ورزش '+telewebion[1]);
    channel.aliases=Array.from(aliases);
  }
}
module.exports={addSearchNames};
