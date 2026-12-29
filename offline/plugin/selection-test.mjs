import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

function lesson(code, name, willing) {
  return `<tr class="el-table__row">
    <td><div class="course-name"><a>${name}</a></div><span class="el-tooltip">${code}</span> 1.5 学分</td>
    <td><span class="lesson-code">${code}.01</span><div class="lesson-name">一班</div></td>
    <td class="course-teacher"><span class="normal-teachers">模拟教师</span></td>
    <td class="dateTimePlace"><span class="normal-dateTimePlace">3,6周 周四 第三节~第四节 长安校区 A203</span></td>
    <td>18 / 30</td><td><div class="cell"><span>${willing}</span></div></td>
    <td><span class="drop-label">已选中</span></td>
  </tr>`;
}

const fixture = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
  <link rel="icon" href="data:,"><title>模拟选课</title>
  <button>我的选课状态</button>
  <button id="tab-allLesson" class="el-tabs__item is-active">全部课程</button>
  <button id="tab-selectedLesson" class="el-tabs__item">已选课程</button>
  <table id="all-lesson"><tbody>${lesson('DEMO99', '未选课程', 0)}</tbody></table>
  <section id="selected-lesson" hidden>
    <table class="el-table__header"><thead><tr>
      <th>课程信息</th><th>教学班</th><th>授课教师</th><th>时间地点</th><th>人数</th><th>意愿值</th><th>选课状态</th>
    </tr></thead></table>
    <table class="el-table__body"><tbody>
      ${lesson('DEMO01', '模拟导入课', 37)}
      ${lesson('DEMO02', '模拟新增课', 0)}
    </tbody></table>
  </section>
  <script>
    document.getElementById('tab-selectedLesson').onclick = function () {
      document.getElementById('tab-allLesson').classList.remove('is-active');
      document.getElementById('all-lesson').hidden = true;
      this.classList.add('is-active');
      document.getElementById('selected-lesson').hidden = false;
    };
  </script></html>`;

export async function checkSelection(context, app) {
  const page = await context.newPage();
  const url = 'https://jwxt.nwpu.edu.cn/course-selection/offline-test';
  try {
    // Only the synthetic main document is served. Never fall through to a real request.
    await page.route('**/*', route => {
      const request = route.request();
      if (request.url() !== url || request.resourceType() !== 'document' || request.method() !== 'GET')
        return route.abort();
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fixture });
    });
    await page.goto(url);
    await page.getByRole('button', { name: '更新已选课程', exact: true }).click();
    await page.locator('#selected-lesson').waitFor({ state: 'visible' });
    await page.getByText(/^更新完成：同步已选 2 门 \/ 2 个教学班/).waitFor();
    await app.locator('.offline-status').filter({ hasText: '已保存到此浏览器' }).waitFor();
    const [download] = await Promise.all([app.waitForEvent('download'), app.locator('#archive-export').click()]);
    try {
      const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
      assert.deepEqual(saved.actualSelection.courseCodes, ['DEMO01', 'DEMO02']);
      assert.deepEqual(saved.actualSelection.lessonCodes, ['DEMO01.01', 'DEMO02.01']);
      assert.deepEqual(saved.courses.map(c => c.code).sort(), ['DEMO01', 'DEMO02']);
      const existing = saved.courses.find(c => c.code === 'DEMO01');
      assert.equal(existing.category, 'elective');
      assert.equal(existing.willingOverride, 37);
      assert.deepEqual(existing.options.map(o => o.label), ['DEMO01.01']);
      const added = saved.courses.find(c => c.code === 'DEMO02');
      assert.equal(added.category, 'builtin');
      assert.equal(added.credit, 1.5);
      const [group] = added.options;
      assert.equal(group.selected, true);
      assert.equal(group.label, 'DEMO02.01');
      assert.deepEqual(group.segments, [3, 6].map(week => ({
        day: 4, startNode: 3, step: 2, startWeek: week, endWeek: week, room: 'A203', teacher: '模拟教师',
      })));
      assert.equal(saved.notices.at(-1).source, 'selectedCourses');
    } finally {
      await download.delete();
    }
  } finally {
    await page.close();
  }
}
