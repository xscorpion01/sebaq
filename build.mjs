import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const r=await build({entryPoints:['src/main.js'],bundle:true,minify:true,format:'iife',write:false,legalComments:'inline',loader:{'.hdr':'binary','.glb':'binary','.jpg':'dataurl','.webp':'dataurl'}});
const js=r.outputFiles[0].text.replaceAll('</script','<\\/script');
writeFileSync('dist/sebaq.html',readFileSync('src/index.html','utf8').replace('/*BUNDLE*/',()=>js));
