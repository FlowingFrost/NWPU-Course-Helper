import type { Schedule } from '../shared/types';

const integer = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max;
const string = (value: unknown) => typeof value === 'string';

export async function readArchive(file: File): Promise<Schedule> {
  if (file.size > 10 * 1024 * 1024) throw new Error(file.name+' 超过 10 MB');
  let s: Schedule;
  try { s=JSON.parse((await file.text()).replace(/^\uFEFF/,'')); }
  catch { throw new Error('无法读取 '+file.name+'，请选择 JSON 存档。'); }
  const m=s?.meta;
  if (!m || !string(m.term) || !string(m.school) || !string(m.startDate) || !integer(m.nodesPerDay, 100) ||
      !integer(m.totalWeeks, 104) || !integer(m.daysPerWeek,7) ||
      !Array.isArray(s.nodeTimes) || !Array.isArray(s.courses) || !Array.isArray(s.teacherRatings) ||
      s.nodeTimes.length !== m.nodesPerDay || s.nodeTimes.some(t=>!t || !string(t.start) || !string(t.end)) ||
      [s.goals,s.notices,s.textbooks,m.dividerNodes].some(v=>v!=null && !Array.isArray(v))) {
    throw new Error(file.name+' 不是完整的选课助手存档。请使用原版导出的 JSON。');
  }
  for (const c of s.courses) {
    if (!c || !string(c.id) || !string(c.name) || !string(c.code) || !Array.isArray(c.options)
        || !['required','elective','builtin'].includes(c.category) || !Number.isFinite(c.credit))
      throw new Error('课程资料不完整，未导入 '+file.name);
    for (const o of c.options) {
      if (!o || !string(o.id) || !Array.isArray(o.segments) || !string(o.label) ||
          o.segments.some(t => !t || !integer(t.day,7) || !integer(t.startNode,100) ||
            !integer(t.step,100) || !integer(t.startWeek,104) || !integer(t.endWeek,104) ||
            t.startWeek > t.endWeek || !string(t.room) || !string(t.teacher)))
        throw new Error('请检查「'+c.name+'」的教学班和上课时间。');
    }
  }
  return s;
}

export function download(s: Schedule) {
  const link=document.createElement('a');
  const title=(s.meta.term||'课表').replace(/[\\/:*?"<>|]/g,'_');
  link.download=`schedule-${title}-${Date.now()}.json`;
  link.href=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
