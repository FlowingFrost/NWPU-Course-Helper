// node offline/test.mjs <standalone.html>  (optional COURSEHELPER_SAMPLE=<14-course JSON>)
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
assert(process.argv[2], 'Pass the standalone HTML file as the first argument');
const bundled = process.argv[2] === '--bundled';
let appUrl = bundled ? '' : pathToFileURL(resolve(process.argv[2])).href;

function example(blank) {
  const archive = structuredClone(blank);
  archive.meta.term = '离线导入测试';
  archive.courses = Array.from({ length: 14 }, (_, i) => ({
    id: 'course-' + i, code: 'C' + i, name: '课程 ' + (i + 1), category: 'builtin',
    credit: 2, willingOverride: null, color: '#475cca',
    options: [{
      id: 'option-' + i, label: 'C' + i + '.01', rating: 3, selected: true,
      enrolled: 8, capacity: 30,
      segments: [{
        day: 1 + i % 7, startNode: i < 7 ? 1 : 3, step: 2,
        startWeek: 1, endWeek: 12, room: 'A101', teacher: '测试老师',
      }],
    }],
  }));
  return archive;
}

const dir=bundled ? resolve(process.argv[3]) : '';
const browser = bundled ? await chromium.launchPersistentContext('',{
  channel:'msedge',headless:true,offline:true,acceptDownloads:true,
  viewport:{width:1600,height:960},
  args:['--disable-extensions-except='+dir,'--load-extension='+dir]
}) : await chromium.launch({ channel: 'msedge', headless: true });
try {
  // Never attach to the user's browser or save downloads to their Downloads folder.
  const context = bundled ? browser : await browser.newContext({
    offline: true, serviceWorkers: 'block', acceptDownloads: true,
    viewport: { width: 1600, height: 960 },
  });
  if(bundled) {
    const worker=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:8000});
    appUrl=new URL('app.html',worker.url()).href;
  }
  const problems = [];
  await context.route(/^https?:/i, route => {
    problems.push('Unexpected network request: ' + route.request().resourceType());
    return route.abort();
  });
  await context.routeWebSocket(/^wss?:/i, socket => {
    problems.push('Unexpected WebSocket');
    return socket.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => problems.push('Uncaught ' + error.name));
  let deletingBackup = false;
  page.on('dialog', async dialog => {
    if (deletingBackup && dialog.type() === 'confirm' && dialog.message().includes('删除该备份')) {
      deletingBackup = false;
      await dialog.accept();
    } else {
      problems.push('Unexpected ' + dialog.type() + ' dialog');
      await dialog.dismiss();
    }
  });

  const panel = page.locator('.save-panel');
  const saves = panel.locator('.save-item:not(.backup-item)');
  const backups = panel.locator('.backup-item');
  const saved = () => page.locator('.offline-status').filter({hasText:'已保存到此浏览器'}).waitFor();
  const showSchedule = async (term, count) => {
    await page.locator('.topbar').waitFor();
    await page.locator('#archive-title').filter({ hasText: term }).waitFor();
    await page.locator('.course-panel-wrap .panel-head > .muted')
      .filter({ hasText: new RegExp('^\\s*' + count + '\\s*门\\s*$') }).waitFor();
    await saved();
  };
  const openSaves = async () => {
    await saved();
    await page.locator('.sidebar-btn[title="存档"]').click();
    await panel.getByRole('heading', { name: '存档与备份' }).waitFor();
    await panel.locator('.save-item.current').waitFor();
  };
  const switchTo = async (term, count) => {
    await openSaves();
    await saves.filter({ has: page.getByText(term, { exact: true }) })
      .filter({ hasText: count + ' 门' }).locator('.save-item-term').click();
    await panel.waitFor({ state: 'hidden' });
    await showSchedule(term, count);
  };
  const selectJson = (name, buffer) => page.locator('#archive-input').setInputFiles({
    name, mimeType: 'application/json', buffer,
  });
  const exportJson = async () => {
    await saved();
    const pending = page.waitForEvent('download');
    await page.locator('#archive-export').click();
    const download = await pending;
    try {
      assert.match(download.suggestedFilename(), /\.json$/i);
      return JSON.parse(await readFile(await download.path(), 'utf8'));
    } finally {
      await download.delete();
    }
  };

  await page.goto(appUrl);
  await showSchedule('我的课表', 0);
  await page.locator('.welcome').getByRole('button',{name:'新建课程'}).click();
  assert.equal(await page.locator('.add-row input').evaluate(node=>document.activeElement===node),true);
  await page.evaluate(()=>window.scrollTo(0,0));
  const blank = await exportJson();
  assert.equal(blank.courses.length, 0);
  const source = process.env.COURSEHELPER_SAMPLE
    ? await readFile(process.env.COURSEHELPER_SAMPLE)
    : Buffer.from(JSON.stringify(example(blank)));
  const archive = JSON.parse(source.toString('utf8').replace(/^\uFEFF/, ''));
  const term = archive.meta.term;
  assert.equal(archive.courses.length, 14, 'Expected the 14-course fixture');
  await selectJson('schedule.json', source);
  await showSchedule(term, 14);
  assert(isDeepStrictEqual(await exportJson(), archive), 'Import/export changed the archive');

  // A broken import must leave both the current schedule and the number of saves intact.
  await selectJson('broken.json', Buffer.from('{"meta":'));
  await page.locator('[role=alert]').filter({ hasText: /JSON|存档/ }).waitFor();
  await showSchedule(term, 14);
  await page.reload();
  await showSchedule(term, 14);
  assert(isDeepStrictEqual(await exportJson(), archive), 'Invalid import changed saved data');
  await openSaves();
  assert.equal(await saves.count(), 2);
  await panel.getByRole('button', { name: /新建备份/ }).click();
  const backupInput = panel.getByPlaceholder('备份名', { exact: false });
  await backupInput.fill('测试备份');
  await backupInput.press('Enter');
  const backup = backups.filter({ hasText: '测试备份' });
  await backup.locator('.save-item-meta').filter({ hasText: '14 门' }).waitFor();
  await backup.getByTitle('更名').click();
  await panel.locator('.backup-rename-input').fill('更名后的备份');
  await panel.locator('.backup-ok').click();
  await backups.filter({ hasText: '更名后的备份' }).waitFor();
  await page.reload();
  await showSchedule(term, 14);
  await openSaves();
  const renamed = backups.filter({ hasText: '更名后的备份' });
  await renamed.waitFor();
  deletingBackup = true;
  await renamed.getByTitle('删除备份').click();
  await panel.getByText('暂无备份').waitFor();
  assert.equal(deletingBackup, false);

  const second = '独立存档测试';
  await panel.getByRole('button', { name: /新建存档/ }).click();
  const newSave = panel.getByPlaceholder('存档名', { exact: true });
  await newSave.fill(second);
  await newSave.press('Enter');
  await showSchedule(second, 0);
  await page.locator('.topbar .parse-textarea').fill('添加课程 测试 2学分');
  await page.locator('.topbar [title="解析并录入"]').click();
  await showSchedule(second, 1);
  await page.reload();
  await showSchedule(second, 1);
  const parsed = await exportJson();
  assert.equal(parsed.courses.length, 1);
  assert.equal(parsed.courses[0].name, '测试');
  assert.equal(parsed.courses[0].credit, 2);

  await switchTo(term, 14);
  await page.reload();
  await showSchedule(term, 14);
  assert(isDeepStrictEqual(await exportJson(), archive), 'Editing another save changed the imported archive');
  await switchTo(second, 1);
  assert(isDeepStrictEqual(await exportJson(), parsed), 'Course was lost after switching saves');
  await switchTo(blank.meta.term, 0);
  await switchTo(term, 14);
  await openSaves();
  assert.equal(await saves.count(), 3);
  assert.equal(await backups.count(), 0);
  await page.reload();
  await showSchedule(term,14);
  const batch=example(blank);
  batch.meta.term='拖放导入';
  await page.evaluate(schedule=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File([JSON.stringify(schedule)],'first.json',{type:'application/json'}));
    schedule.meta.term='批量导入';
    transfer.items.add(new File([JSON.stringify(schedule)],'second.json',{type:'application/json'}));
    window.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,cancelable:true}));
  },batch);
  await showSchedule('拖放导入',14);
  await switchTo('批量导入',14);
  await page.getByRole('button',{name:'双课表 (D)',exact:true}).click();
  await saved();
  await page.reload();
  await page.locator('.dual').waitFor();
  await switchTo(term,14);
  assert(isDeepStrictEqual(await exportJson(),archive),'A different import changed the original');
  assert.deepEqual(problems, []);
  console.log('Offline Edge checks passed: blank startup, JSON round trip, invalid import, backups, parsing and independent saves.');
} finally {
  await browser.close();
}
