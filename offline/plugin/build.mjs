import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(process.env.COURSEHELPER_ROOT || join(here,'../..'));
const {build}=createRequire(join(root,'package.json'))('esbuild');
const bundled=process.argv[2]==='--bundled';
const html=bundled?null:resolve(process.argv[2] || join(root,'../翱翔选课助手.html'));
const target=bundled?null:pathToFileURL(html).href;
const dest=resolve(process.argv[3] || (bundled?join(root,'releases/browser-extension'):join(dirname(html),'教务插件-HTML版')));
const source=join(root,'extension/src');
await mkdir(dest,{recursive:true});
const original=JSON.parse(await readFile(join(root,'extension/manifest.json'),'utf8'));
const manifest=bundled?{
  manifest_version:3,version:'0.9.0',minimum_chrome_version:'116',
  name:'翱翔选课助手',
  description:'点击图标打开课表，可从教务系统预览、导入和同步课程。课表与备份保存在本机。',
  // Stable extension ID across builds and directory names. Public key only.
  key:'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwoFYD0h1wDITcqave6qhaE45PMOHRitpaOQVDpS9Z+3D/aWdqBgqLm3raK1c48mv5+QX4nNO8ranFivE4pMEULD9RS2l7xG0S00q73ugfp3VBdAUlr0m5AprV/z+6Gla6rL9hR6iKhUahoEkiw557oC1LHhmVnvZ/bajb9PrAmBX+Ao35/HKWVWEza/Re9ugxr3JPbOvzpzEl/6RMmQ+ph8DLfHuaC/XXBCeMGufDR3WlUnXmGvEuH+63zpQIxEGpsE/vVixkqXPqK99omyrLkuYM01AEyKUVsEaCXBzsTVNLZ/Snh0dBtARJK1upQ3KdZHO33UcBT2Xr+htiPqJNQIDAQAB',
  permissions:['storage'],icons:{32:'favicon.png'},
  background:{service_worker:'bundled-background.js'},action:{default_title:'打开翱翔选课助手',default_icon:'favicon.png'},
  content_scripts:original.content_scripts,
  content_security_policy:{extension_pages:"script-src 'self'; object-src 'none'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'"},
}:{

  manifest_version:3, version:'0.8.0',minimum_chrome_version:'105',
  name:'翱翔选课助手 · HTML 版',
  description:'将教务页面选中的课程直接导入本机 HTML 课表，支持课表预览和教务信息更新。',
  permissions:['storage','tabs'],
  icons:{32:'favicon.png'},
  background:original.background,action:{default_popup:'popup.html',default_title:'翱翔选课助手'},
  options_ui:original.options_ui,
  content_scripts:[...original.content_scripts,{matches:[target],js:['bridge.js'],run_at:'document_idle'}]
};

// Keep the original web-service extension intact. Attach a fresh schedule
// revision to each long-running teaching-office update in the HTML variant.
function adaptContent(original) {
  let text=original.replace(/\r\n/g,'\n');
  function replace(from,to,count=1) {
    if(text.split(from).length!==count+1) throw Error('原教务插件接口有变化，请核对 '+from);
    text=text.replaceAll(from,()=>to);
  }
  replace('async function send(msg: ExtMessage): Promise<ExtResponse>', 'async function send(msg: ExtMessage & {version?:string}): Promise<ExtResponse & {version?:string}>');
  // Slow course lookups must not be imported into a newly switched archive.
  replace('async function importLessons(lessons: RawLesson[], category: Category)', 'async function importLessons(lessons: RawLesson[], category: Category, version?: string)');
  replace("type: 'IMPORT_LESSONS', lessons, category, selectable", "type: 'IMPORT_LESSONS', lessons, category, selectable, version");
  replace("toast('静默查询中…');", "const {version,error}=await send({type:'GET_SCHEDULE'});\n    if(!version){toast(error || '请先打开课表',true);return;}\n    toast('静默查询中…');");
  replace("await importLessons(lessons, 'elective');","await importLessons(lessons, 'elective', version);");
  replace("  const schedule = await getSchedule();\n  if (!schedule) {",
    "  const {schedule,version,error}=await send({type:'GET_SCHEDULE'});\n  if(!schedule || !version) {\n    if(error){toast(error,true);return;}",2);
  replace("send({ type: 'APPLY_COMMANDS', commands })","send({ type: 'APPLY_COMMANDS', commands, version })",2);
  replace('async function exportTextbooks() {', "async function exportTextbooks() {\n  const {version,error}=await send({type:'GET_SCHEDULE'});\n  if(!version){toast(error || '请先打开课表',true);return;}");
  replace("send({ type: 'APPLY_COMMANDS', commands:", "send({ type: 'APPLY_COMMANDS', version, commands:");
  replace('（选课助手服务是否已启动？）','');
  replace('无法获取选课助手存档（服务是否已启动？）','请打开 HTML 课表，并在扩展弹窗中检查连接。',3);
  replace('if (scheduleCache && Date.now() - scheduleCacheAt < 5000) return scheduleCache;', '');
  replace("joinBtn.addEventListener('click', (e) => {","joinBtn.addEventListener('click', async (e) => {");
  replace('importLessons([r.lesson], r.category);',"importLessons([r.lesson], r.category==='elective'?(await loadSettings()).defaultCategory:r.category);");
  replace('const importBtn = document.createElement', "loadSettings().then(s=>{if(sel.selectedIndex===0) sel.value=s.defaultCategory;});\n  const importBtn = document.createElement");
  replace('toast(notices.length ?', "if(!settings.showUpdateResult) {toast('更新完成');return;}\n  toast(notices.length ?");
  replace('toast(`更新完成：${summaryItems', "if(!(await loadSettings()).showUpdateResult) {toast('更新完成');return;}\n  toast(`更新完成：${summaryItems");
  if(bundled) {
    replace('请打开 HTML 课表，并在扩展弹窗中检查连接。','请点击插件图标打开选课助手，关闭重复页面后再试。',3);
    replace("const resp = await send({ type: 'GET_SCHEDULE' });","const resp = await send({ type: 'PREVIEW' } as any);");
  }
  return text;
}
await build({
  entryPoints:[join(source,'content.ts'), ...(bundled?['bundled-background']:['bridge','background','popup','options']).map(s=>join(here,s+'.ts'))],
  bundle:true, platform:'browser', target:bundled?'chrome116':'chrome105', format:'iife', outdir:dest,entryNames:'[name]',
  charset:'utf8',legalComments:'inline',minify:bundled,keepNames:bundled,define:{HTML_URL:JSON.stringify(target)},
  plugins:[{name:'offline-plugin',setup(ctx){
    ctx.onResolve({filter:/^\.\/messaging$/},()=>({path:join(here,'settings.ts')}));
    ctx.onResolve({filter:/^\.\.\/\.\.\/extension\/src\//},args=>({path:join(root,args.path.slice(6)+'.ts')}));
    ctx.onLoad({filter:/[\\/]content\.ts$/},async args=>({
      contents:adaptContent(await readFile(args.path,'utf8')),loader:'ts'
    }));
  }}]
});
if(bundled) {
  const {buildPage}=await import('../build.mjs');
  await buildPage(join(dest,'app.html'),true);
} else for (const file of ['options.html','popup.html']) await copyFile(join(here,file),join(dest,file));
await copyFile(join(root,'favicon.png'),join(dest,'favicon.png'));
await writeFile(join(dest,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(bundled?dest:dest+' → '+html);
