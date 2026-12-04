import {build} from 'esbuild';
import {readdir} from 'node:fs/promises';

const files=new Set();
for(const directory of ['public','admin']){
  for(const name of await readdir(directory,{recursive:true})){
    if(name.endsWith('.js'))files.add('/'+name.replaceAll('\\','/'));
  }
}
await build({entryPoints:['src/monitoring/browser.ts'],bundle:true,minify:true,format:'iife',
  define:{browserFiles:JSON.stringify([...files]),'process.env.NODE_ENV':'"production"'},
  outfile:'node_modules/.cache/dudian/monitor.js'});
