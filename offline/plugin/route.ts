import { buildAddCourseCommands, lessonsToCourses } from '../../extension/src/model';
import type { ExtMessage } from '../../extension/src/messaging';
export function schoolPage(raw:string) {
  const u=new URL(raw);
  return u.origin==='https://jwxt.nwpu.edu.cn' &&
    /^\/(student\/for-std\/(lesson-search|course-table)|course-selection\/)/.test(u.pathname);
}

export type CourseMessage=ExtMessage & {version?:string};
export function deliver(msg:CourseMessage,request:(payload:object)=>Promise<unknown>) {
  switch(msg.type) {
    case 'PING': return request({type:'PING'});
    case 'GET_SCHEDULE': return request({type:'GET_SCHEDULE'});
    case 'IMPORT_LESSONS': {
      const commands=buildAddCourseCommands(lessonsToCourses(msg.lessons,msg.category,msg.selectable));
      if(!commands.length) return {ok:false,error:'没有可导入的教学班'};
      return request({type:'ADD',commands,version:msg.version});
    }
    case 'APPLY_COMMANDS':
      if (!msg.version) return {ok:false,error:'请刷新教务页面，重新读取课表后再试。'};
      return request({type:'UPDATE',version:msg.version,commands:msg.commands});
    default: return {ok:false,error:'不支持的操作'};
  }
}
