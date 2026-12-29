import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkSelection } from './selection-test.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const bundled=process.argv[2]==='--bundled';
const dir=resolve(process.argv[3]);
let htmlUrl=bundled?'':pathToFileURL(resolve(process.argv[2])).href;
const search='https://jwxt.nwpu.edu.cn/student/for-std/lesson-search';
const fixture=`<!doctype html><meta charset="utf-8"><body><span class="selected-items">已选1条</span><table><tbody>
<tr role="row"><td><input type="checkbox" name="model_id" checked></td>
<td><div class="course-name" data-text="模拟导入课"><a>模拟导入课</a></div>
<span data-original-title="课程代码">DEMO01</span></td>
<td><span class="lesson-code" data-text="DEMO01.01"></span>
<span data-original-title="实际/上限人数">18/30人</span></td>
<td>2</td><td><span class="course-teacher" data-text="测试老师"></span></td>
<td></td><td></td><td><span class="course-datetime-place"
data-text="1~8周 周二 第一节~第二节 长安校区 A101 测试老师"></span></td>
</tr></tbody></table></body>`;

// A fresh profile is required for unpacked extensions. Fulfil all school pages
// locally and leave the browser offline, including when a fixture changes.
const context=await chromium.launchPersistentContext('',{
  channel:'msedge',headless:true,offline:true,acceptDownloads:true,
  viewport:{width:1550,height:940},
  args:['--disable-extensions-except='+dir,'--load-extension='+dir],
});
const problems=[];
context.setDefaultTimeout(8000);
try {
  context.on('page',p=>p.on('pageerror',e=>problems.push(e.message)));
  await context.route(/^https?:/i, route=>{
    if(route.request().url()===search) return route.fulfill({contentType:'text/html; charset=utf-8',body:fixture});
    problems.push('Unexpected '+route.request().resourceType());
    return route.abort();
  });
  const worker=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  if(bundled) {
    htmlUrl=new URL('app.html',worker.url()).href;
    const manifest=await worker.evaluate(()=>chrome.runtime.getManifest());
    assert.deepEqual(manifest.permissions,['storage']);
    assert.equal(manifest.action.default_popup,undefined);
    assert.equal(manifest.host_permissions,undefined);
    assert(!JSON.stringify(manifest).includes('file:'));
  }
  const action=(twice=false)=>worker.evaluate(twice=>{
    chrome.action.onClicked.dispatch({});
    if(twice) chrome.action.onClicked.dispatch({});
  },twice);
  const popupUrl=new URL('popup.html',worker.url()).href;
  const popup=async state=>{
    const tab=await context.newPage();
    await tab.goto(popupUrl);
    await tab.locator('#status[data-state='+state+']').waitFor();
    return tab;
  };
  const call=payload=>worker.evaluate(async payload=>{
    if(chrome.runtime.getManifest().background.service_worker==='bundled-background.js') {
      const [tab]=await chrome.runtime.getContexts({contextTypes:['TAB'],documentUrls:[chrome.runtime.getURL('app.html')]});
      return chrome.runtime.sendMessage({channel:'course-helper-app/1',tabId:tab.tabId,...payload});
    }
    const url=chrome.runtime.getManifest().content_scripts[1].matches[0];
    const [tab]=await chrome.tabs.query({url});
    return chrome.tabs.sendMessage(tab.id,{channel:'course-helper-local/1',...payload},{frameId:0});
  },payload);
  const snapshot=()=>call({type:'GET_SCHEDULE'});
  const first=bundled?null:await popup('error');
  const opening=context.waitForEvent('page');
  if(bundled) await action(true);
  else await first.locator('#open').click();
  let app=await opening;
  await app.locator('.welcome').waitFor();
  assert.equal(app.url(),htmlUrl);
  if(bundled) {
    assert.equal((await snapshot()).courseCount,0);
    const other=context.pages()[0];
    await other.bringToFront();
    await action();
    await app.waitForFunction(()=>document.visibilityState==='visible');
    assert.equal(context.pages().filter(p=>p.url()===htmlUrl).length,1);
    console.log('OK toolbar action, rapid clicks, existing tab focus');
    await app.close();
  } else {
    const initial=await popup('ready');
    assert.match(await initial.locator('#summary').innerText(),/0 门课/);
    await initial.close();
  }
  const school=await context.newPage();
  await school.goto(search);
  await school.locator('.ch-row-actions').getByText('预览',{exact:true}).hover();
  await school.locator('.ch-preview').filter({hasText:'模拟导入课'}).waitFor();
  const add=school.locator('.ch-row-actions').getByText('加入候选',{exact:true});
  if(bundled) {
    assert.equal(context.pages().filter(p=>p.url()===htmlUrl).length,0);
    const fresh=context.waitForEvent('page');
    await add.click();
    app=await fresh;
    await app.locator('#archive-title').waitFor();
    assert.equal(app.url(),htmlUrl);
    console.log('OK preview with editor closed, background tab for import');
  } else await add.click();
  await school.getByText('已加入候选：导入后共 1 门课',{exact:true}).waitFor();
  const saved=()=>app.locator('.offline-status').filter({hasText:'已保存到此浏览器'}).waitFor();
  await saved();
  const data=await snapshot();
  const course=data.schedule.courses[0];
  assert.equal(course.code,'DEMO01');
  assert.equal(course.category,'elective');
  assert.equal(course.options[0].enrolled,18);
  assert.equal(course.options[0].segments[0].day,2);
  assert.equal(course.options[0].segments[0].step,2);
  await add.click();
  await school.getByText('已加入候选：导入后共 1 门课',{exact:true}).waitFor();
  await app.reload();
  await app.locator('.course-panel-wrap .panel-head > .muted').filter({hasText:/^\s*1\s*门\s*$/}).waitFor();
  if(!bundled) {
    const live=await popup('ready');
    assert.match(await live.locator('#summary').innerText(),/1 门课/);
    await live.close();
  }
  const again=await snapshot();
  assert.equal(again.schedule.courses[0].options.length,1);
  console.log('OK preview, import, deduplication, reload');

  const duplicate=await context.newPage();
  await duplicate.goto(htmlUrl);
  await duplicate.locator('#archive-title').waitFor();
  const blocked=bundled?null:await popup('duplicate');
  await school.bringToFront();
  await add.click();
  await school.getByText(/导入失败.*打开了多份课表/).waitFor();
  await duplicate.close();
  if(blocked) {
    await blocked.locator('#refresh').click();
    await blocked.locator('#status[data-state=ready]').waitFor();
    await blocked.close();
  }
  const op={op:'set_enrollment',optionId:again.schedule.courses[0].options[0].id,enrolled:21,capacity:35};
  const update=(version,...commands)=>call({type:'UPDATE',version,commands});
  assert.equal((await update(again.version,op)).ok,true);
  assert.equal((await update(again.version,{...op,enrolled:26})).ok,false);
  const latest=await snapshot();
  assert.equal(latest.schedule.courses[0].options[0].enrolled,21);
  assert.equal((await update(latest.version,{...op,enrolled:28},{op:'delete_course',courseId:course.id})).ok,false);
  assert.equal((await snapshot()).schedule.courses[0].options[0].enrolled,21);
  const downloading=app.waitForEvent('download');
  await app.locator('#archive-export').click();
  const download=await downloading;
  const archive=JSON.parse(await readFile(await download.path(),'utf8'));
  await download.delete();
  assert.equal(archive.courses[0].options[0].enrolled,21);
  console.log('OK duplicate-tab block, enrollment update, stale and invalid batch rejection, JSON export');
  archive.meta.term='另一份存档';
  await app.locator('#archive-input').setInputFiles({
    name:'second.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archive))
  });
  await app.locator('#archive-title').filter({hasText:'另一份存档'}).waitFor();
  assert.equal((await update(latest.version,{...op,enrolled:29})).ok,false);
  assert.equal((await snapshot()).schedule.courses[0].options[0].enrolled,21);
  console.log('OK switched archive rejects old update');
  await checkSelection(context,app);
  console.log('OK selected lessons sync, added missing lesson, willingness and notices');
  const books=await context.newPage();
  const origin='https://jwxt.nwpu.edu.cn';
  const table=origin+'/student/for-std/course-table';
  await books.route('**/*',route=>{
    const url=route.request().url();
    const respond=body=>route.fulfill({contentType:'text/html; charset=utf-8',body});
    if(url===table) return respond(`<!doctype html><meta charset="utf-8">
      <button id="page-back">返回</button><select id="semester"><option value="42">测试学期</option></select>
      <table><tr><td class="courseInfo" data-course="模拟导入课[DEMO01]"></td></tr></table>`);
    if(url.startsWith(search+'/semester/42/search/308509?courseCodeLike=DEMO01&'))
      return route.fulfill({json:{data:[{course:{id:123,code:'DEMO01',nameZh:'模拟导入课'}}]}});
    if(url===search+'/info/123') return respond(`<table class="textbook-table"><tbody><tr>
      <td>教材</td><td>1</td><td>合成测试教材</td><td>测试作者</td>
      <td>1111</td><td>测试出版社</td><td>1</td><td>2026</td></tr></tbody></table>`);
    return route.abort();
  });
  await books.goto(table);
  await books.getByRole('button',{name:'导出教材信息'}).click();
  await books.getByText(/导出完成.*1 门有教材信息/).waitFor();
  assert.equal((await snapshot()).schedule.textbooks[0].rows[0].name,'合成测试教材');
  const options=bundled?app:await context.newPage();
  if(bundled) await options.locator('#plugin-settings').click();
  else await options.goto(new URL('options.html',worker.url()).href);
  await options.locator('#category').selectOption('required');
  await options.locator('#pageLimit').fill('3');
  await options.locator('#save').click();
  await options.locator('#saved').filter({hasText:'已保存'}).waitFor();
  await options.reload();
  if(bundled) await options.locator('#plugin-settings').click();
  await options.locator('#save:enabled').waitFor();
  assert.equal(await options.locator('#pageLimit').inputValue(),'3');
  await school.reload();
  await school.waitForFunction(()=>document.querySelector('.ch-toolbar-controls select')?.value==='required');
  console.log('OK textbook sync, settings persistence and default category');
  assert.deepEqual(problems,[]);
} finally {
  await context.close();
}
