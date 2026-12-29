// Run node offline/build.mjs from the source package. No server or package needed at runtime.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(process.env.COURSEHELPER_ROOT || join(here,'..'));
const require=createRequire(join(root,'package.json'));
const {build}=require('esbuild');

export async function buildPage(destination,bundled=false) {
  const output=await build({
    absWorkingDir:root, entryPoints:[join(here,'main.tsx')], bundle:true, write:false,
    outfile:'offline.js', platform:'browser',format:'iife',target:'es2022',charset:'utf8',
    nodePaths:[join(root,'node_modules')], jsx:'automatic',minify:true,legalComments:'inline',
    define:{'process.env.NODE_ENV':'"production"',BUNDLED:String(bundled)},
    plugins:[{name:'offline-entry',setup(ctx){
      if(!bundled) ctx.onLoad({filter:/[\\/]bundled-ui\.tsx$/},()=>({contents:'export const PluginControls=()=>null',loader:'js'}));
      // Reuse the existing React pages and parser without changing the tray/server build.
      ctx.onResolve({filter:/^\.\/hooks\/useSchedule$/},()=>({path:join(here,'session.ts')}));
      ctx.onResolve({filter:/^\.\/components\/Sidebar$/},()=>({path:join(here,'Sidebar.tsx')}));
      ctx.onResolve({filter:/^\.\.\/(src|shared)\//},args=>{
        if(args.resolveDir!==here) return;
        return ctx.resolve(args.path,{kind:args.kind,resolveDir:join(root,'src')});
      });
      ctx.onResolve({filter:/^offline-session$/},()=>({path:join(here,'session.ts')}));
      ctx.onLoad({filter:/[\\/](SavePicker|ParseInput|SettingsPanel)\.tsx$/},async ({path})=>{
        let contents=await readFile(path,'utf8');
        if(basename(path)==='SettingsPanel.tsx') {
          // Both import controls add new saves, never overwrite an existing course list.
          const start=contents.indexOf('  const importJson =');
          const end=contents.indexOf('  const coInfo =',start);
          if(start<0 || end<0) throw Error('请检查设置页导入接口');
          contents="import { loadFiles } from 'offline-session';\n"+contents.slice(0,start)+
            '  const importJson = (file: File) => loadFiles([file]);\n'+contents.slice(end);
        } else {
          contents="import { localRequest as fetch } from 'offline-session';\n"+contents;
        }
        return {contents,loader:'tsx'};
      });
    }}]
  });
  const code=ext=>output.outputFiles.find(f=>f.path.endsWith(ext)).text;
  if(bundled) {
    // Manifest V3 only runs packaged scripts. Keep the editor and its CSS external.
    await writeFile(join(dirname(destination),'app.js'),code('.js'));
    await writeFile(join(dirname(destination),'app.css'),code('.css'));
    await writeFile(destination,`<!doctype html>
  <html lang="zh-CN">
  <head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>翱翔选课助手</title>
  <link rel="icon" href="favicon.png">
  <link rel="stylesheet" href="app.css">
  <script src="app.js" defer></script>
  </head>
  <body><div id="root"><div class="offline-error">正在打开本地课表…</div></div></body>
  </html>`);
    return;
  }
  const icon=(await readFile(join(root,'favicon.png'))).toString('base64');
  const html=`<!doctype html>
  <html lang="zh-CN">
  <head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
  <title>翱翔选课助手</title>
  <link rel="icon" href="data:image/png;base64,${icon}">
  <style>${code('.css').replace(/<\/style/gi,'<\\/style')}</style>
  </head>
  <body><div id="root"><div class="offline-error">正在打开本地课表…</div></div>
  <noscript>请使用开启 JavaScript 的浏览器打开。</noscript>
  <script>${code('.js').replace(/<\/script/gi,'<\\/script')}</script>
  </body></html>`;
  await writeFile(destination,html);
  console.log(destination,Buffer.byteLength(html),'bytes');
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  await buildPage(resolve(process.argv[2] || join(root,'翱翔选课助手.html')));
}
