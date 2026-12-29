import type { Command } from '../../shared/commands';
import type { NoticeItem, Schedule, Segment, TextbookEntry } from '../../shared/types';

const text = (value: unknown): value is string => typeof value === 'string';
const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
const positive = (value: number, max: number) => Number.isInteger(value) && value > 0 && value <= max;
const strings = (values: string[]) => Array.isArray(values) && values.every(text);

// Match the archive's supported range, even when a newly opened term is shorter.
function segments(rows: Segment[]) {
  return Array.isArray(rows) && rows.every(s => s && positive(s.day, 7) &&
    positive(s.startNode, 100) && positive(s.step, 100) && s.startNode + s.step - 1 <= 100 &&
    positive(s.startWeek, 104) && positive(s.endWeek, 104) && s.startWeek <= s.endWeek &&
    text(s.teacher) && text(s.room));
}

function course(c: Extract<Command, { op: 'add_course' }>) {
  if (!text(c.name) || (c.code !== undefined && !text(c.code)) || !(c.name.trim() || c.code?.trim()) ||
      !['builtin', 'required', 'elective'].includes(c.category) ||
      (c.credit !== undefined && (!Number.isFinite(c.credit) || c.credit < 0)) ||
      c.color !== undefined || c.participating !== undefined) return false;
  // A teaching group can have no assigned times yet, or several disjoint week ranges.
  if (c.options === undefined) return c.segments === undefined || segments(c.segments);
  return Array.isArray(c.options) && c.options.length > 0 && c.options.every(o =>
    o && typeof o === 'object' && !Array.isArray(o) &&
    (o.label === undefined || text(o.label)) &&
    (o.rating === undefined || (Number.isFinite(o.rating) && o.rating >= 0 && o.rating <= 5)) &&
    (o.enrolled === undefined || count(o.enrolled)) && (o.capacity === undefined || count(o.capacity)) &&
    (o.selectable === undefined || typeof o.selectable === 'boolean') &&
    (o.segments === undefined || segments(o.segments)));
}

function notice(item: NoticeItem) {
  return item && ['enrolled', 'capacity', 'time', 'room', 'teacher', 'summary'].includes(item.kind) &&
    [item.courseName, item.label, item.oldText, item.newText].every(text);
}

function textbook(entry: TextbookEntry) {
  return entry && text(entry.courseCode) && text(entry.courseName) && Array.isArray(entry.rows) &&
    entry.rows.every(r => r && [r.type, r.index, r.name, r.author, r.isbn, r.publisher, r.edition, r.pubDate].every(text));
}

// Validate the complete batch before applying any of it. The shared command API also
// supports unrelated edits (including deleting courses) that the extension never sends.
export function validate(commands: Command[], schedule: Schedule): void {
  if (!Array.isArray(commands)) throw new Error('插件指令格式错误');
  const courses = new Set(schedule.courses.map(c => c.id));
  const options = new Set(schedule.courses.flatMap(c => c.options.map(o => o.id)));
  for (const cmd of commands) {
    switch (cmd?.op) {
      case 'add_course':
        if (!course(cmd)) throw new Error('课程或教学班资料有误');
        break;
      case 'set_enrollment':
        if (!options.has(cmd.optionId)) throw new Error('教学班已变化，请重新同步');
        if (!count(cmd.enrolled) || !count(cmd.capacity)) throw new Error('教学班人数有误');
        break;
      case 'update_option': {
        if (!options.has(cmd.optionId)) throw new Error('教学班已变化，请重新同步');
        const patch = cmd.patch;
        const keys = Object.keys(patch ?? {});
        if (!keys.length || !keys.every(key => key === 'selectable' ? typeof patch.selectable === 'boolean'
          : key === 'segments' && !!patch.segments?.length && segments(patch.segments)))
          throw new Error('教学班更新内容有误');
        break;
      }
      case 'set_willing':
        if (!courses.has(cmd.courseId)) throw new Error('课程已变化，请重新同步');
        if (cmd.willingOverride === null || !Number.isFinite(cmd.willingOverride) || cmd.willingOverride < 0)
          throw new Error('意愿值有误');
        break;
      case 'set_actual_selection':
        if (!strings(cmd.lessonCodes) || !strings(cmd.courseCodes)) throw new Error('已选课程编号有误');
        break;
      case 'add_notices':
        if (!['courseData', 'selectedCourses'].includes(cmd.source) ||
            !Array.isArray(cmd.items) || !cmd.items.every(notice)) throw new Error('课程通知有误');
        break;
      case 'set_textbooks':
        if (!Array.isArray(cmd.entries) || !cmd.entries.length || !cmd.entries.every(textbook))
          throw new Error('教材信息有误');
        break;
      default:
        throw new Error('插件不支持此操作');
    }
  }
}
