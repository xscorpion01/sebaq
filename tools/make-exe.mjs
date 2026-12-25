// packs the built game into a stand-alone app
//   node tools/make-exe.mjs           -> release/win64/Sebaq-win64.zip     (run Sebaq/Sebaq.exe)
//   node tools/make-exe.mjs linux     -> release/linux64/Sebaq-linux64.zip (used for testing)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ResEdit from 'resedit';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const platform=process.argv[2]||'win32';
const ELECTRON='45.8.2';
const SHA256={
  win32:'995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3',
  linux:'fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3',
};
if(!SHA256[platform]) throw new Error('platform must be win32 or linux');

const cache=process.env.ELECTRON_CACHE||join(root,'.cache');
const name=`electron-v${ELECTRON}-${platform}-x64.zip`, zip=join(cache,name);
mkdirSync(cache,{recursive:true});
if(!existsSync(zip)) execFileSync('curl',['-fsSL','-o',zip,`https://github.com/electron/electron/releases/download/v${ELECTRON}/${name}`],{stdio:'inherit'});
const hash=createHash('sha256');
for await(const chunk of createReadStream(zip)) hash.update(chunk);
if(hash.digest('hex')!==SHA256[platform]){ rmSync(zip); throw new Error('checksum mismatch for '+name+' (deleted, run again)'); }

const release=join(root,'release'), folder=join(release,platform==='win32'?'win64':'linux64'), out=join(folder,'Sebaq');
rmSync(out,{recursive:true,force:true}); mkdirSync(out,{recursive:true});
execFileSync('unzip',['-q',zip,'-d',out],{stdio:'inherit'});

// trim what the game never uses
for(const f of readdirSync(join(out,'locales'))) if(!['en-US.pak','ar.pak'].includes(f)) rmSync(join(out,'locales',f));
rmSync(join(out,'resources','default_app.asar'),{force:true});

const app=join(out,'resources','app');
mkdirSync(app,{recursive:true});
const {version}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
cpSync(join(root,'dist','sebaq.html'),join(app,'sebaq.html'));
for(const f of ['main.js','icon.png']) cpSync(join(root,'desktop',f),join(app,f));
writeFileSync(join(app,'package.json'),JSON.stringify({name:'sebaq',productName:'Sebaq',version,main:'main.js'}));
writeFileSync(join(out,'CREDITS.txt'),['Sebaq',
  readFileSync(join(root,'src','assets','car','CREDITS.md'),'utf8'),
  readFileSync(join(root,'src','assets','CREDITS.md'),'utf8'),
  '# Libraries\nthree.js (MIT), PeerJS (MIT). The app shell is Electron (see LICENSE and LICENSES.chromium.html).'].join('\n\n').replace(/\n/g,'\r\n'));

if(platform==='win32'){
  const exePath=join(out,'Sebaq.exe');
  renameSync(join(out,'electron.exe'),exePath);
  const exe=ResEdit.NtExecutable.from(readFileSync(exePath),{ignoreCert:true});
  const res=ResEdit.NtExecutableResource.from(exe);
  const icon=ResEdit.Data.IconFile.from(readFileSync(join(root,'desktop','icon.ico')));
  const [group]=ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,icon.icons.map(i=>i.data));
  const [info]=ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const [language]=info.getAllLanguagesForStringValues();
  const [major,minor,patch]=version.split('.').map(Number);
  info.setFileVersion(major,minor,patch,0); info.setProductVersion(major,minor,patch,0);
  info.setStringValues(language,{ProductName:'Sebaq',FileDescription:'Sebaq',InternalName:'Sebaq',OriginalFilename:'Sebaq.exe',CompanyName:'Sebaq'});
  info.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  writeFileSync(exePath,Buffer.from(exe.generate()));
} else renameSync(join(out,'electron'),join(out,'sebaq'));

const target=join(folder,`Sebaq-${platform==='win32'?'win64':'linux64'}.zip`);
rmSync(target,{force:true});
execFileSync('zip',['-qry9',target,'Sebaq'],{cwd:folder,stdio:'inherit'});
console.log(target,(statSync(target).size/1048576).toFixed(1)+' MB');
