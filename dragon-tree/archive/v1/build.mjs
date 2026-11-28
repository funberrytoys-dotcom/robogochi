import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const types={'.mp3':'audio/mpeg','.woff2':'font/woff2','.webp':'image/webp'};
const files={};
function collect(dir){
  for(const entry of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
    const name=dir+'/'+entry.name;
    if(entry.isDirectory()){collect(name);continue;}
    const type=types[path.extname(name)];
    if(type)files[name]=[type,fs.readFileSync(path.join(root,name)).toString('base64')];
  }
}
collect('assets');
const out=path.join(root,'release');
fs.mkdirSync(out,{recursive:true});
let page=read('index.html');
const styles=[...page.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m=>read(m[1])).join('\n');
page=page.replace(/<link rel="stylesheet" href="[^"]+">/g,'');
const bootstrap=`window.GROVE_FILES={};
for(const [name,[mime,b64]] of Object.entries(${JSON.stringify(files)})){
  const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  window.GROVE_FILES[name]=URL.createObjectURL(new Blob([bytes],{type:mime}));
}
const groveStyle=document.createElement('style');
groveStyle.textContent=${JSON.stringify(styles)}.replace(/url\\("([^"]+)"\\)/g,(match,name)=>window.GROVE_FILES[name]?'url("'+window.GROVE_FILES[name]+'")':match);
document.head.append(groveStyle);
`;
page=page.replace('</head>',()=>'<script>'+bootstrap+'</script></head>');
page=page.replace(/(src|href)="(assets\/[^"]+)"/g,(_,attr,file)=>'data-packed-'+attr+'="'+file+'"');
const hydrate="for(const attr of ['src','href'])for(const el of document.querySelectorAll('[data-packed-'+attr+']'))el.setAttribute(attr,GROVE_FILES[el.getAttribute('data-packed-'+attr)]);";
page=page.replace('<script src="icons.js"></script>',()=>'<script>'+hydrate+'</script><script src="icons.js"></script>');
page=page.replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>'<script>'+read(name).replace(/<\/script/gi,'<\\/script')+'</script>');
const notices=read('assets/fonts/OFL.txt')+'\n\njsQR\n'+read('vendor/jsQR-LICENSE.txt');
page=page.replace('</body>',()=>'<script type="text/plain" id="third-party-notices">'+notices+'</script></body>');
fs.writeFileSync(path.join(out,'Древо драконов.html'),page);
fs.writeFileSync(path.join(out,'Заселённое древо.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><title>Заселённое древо</title><a href="Древо драконов.html?showcase=grove">Открыть заселённое древо</a><script>location.replace(document.querySelector("a").href);</script></html>');
console.log('Offline HTML:',Buffer.byteLength(page),'bytes');
