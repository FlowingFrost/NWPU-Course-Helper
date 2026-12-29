import { useSyncExternalStore } from 'react';
import type { Schedule } from '../shared/types';
import { applyCommands } from '../shared/commands';
import { parseCommands } from '../shared/parser';
import { readArchive } from './archive';
import { openCurrent, importSchedules, saveRequest, writeCurrent } from './store';
import type { Command } from '../shared/commands';
import { validate } from './plugin/validate';
import { connectEditor } from './plugin/bundled-page';
declare const BUNDLED:boolean;

type Active = {id:string; schedule:Schedule};
type State = Active & {saving:boolean; failure:string; notice:string};
let state: State;
let version=crypto.randomUUID();
let changing=0;
const listeners = new Set<()=>void>();
function subscribe(fn:()=>void) {
  listeners.add(fn);
  return ()=>{listeners.delete(fn);};
}
const snapshot=()=>state;
export const useSession=()=>useSyncExternalStore(subscribe,snapshot);
function publish(patch: Partial<State>) {
  if (patch.schedule) version=crypto.randomUUID();
  state={...state,...patch};
  listeners.forEach(fn=>fn());
}
let pending=Promise.resolve();
let revision=0;
let noticeTimer:number;
export function notify(notice:string) {
  clearTimeout(noticeTimer);
  publish({notice});
  noticeTimer=window.setTimeout(()=>publish({notice:''}),5000);
}
export async function boot() {
  state={...await openCurrent(),saving:false,failure:'',notice:''};
  if (BUNDLED) {
    await connectEditor(fromExtension);
  } else if (location.protocol==='file:' && window===window.top) {
    document.addEventListener('ch:request:1',onExtension);
  }
  window.addEventListener('beforeunload',e=>{
    if (state.saving || state.failure) {e.preventDefault(); e.returnValue='';}
  });
}

// Capture the id together with the data. Never write a delayed edit to a newly selected save.
function setAndSave(schedule:Schedule) {
  const id=state.id, seq=++revision;
  publish({schedule,saving:true,failure:''});
  pending=pending.then(()=>writeCurrent(id,schedule)).then(()=>{
    if (seq===revision) publish({saving:false});
  }).catch(e=>{
    if (seq===revision) publish({saving:false,failure:'保存失败，请先导出 JSON。'+String(e)});
  });
}
export function retrySave() {setAndSave(state.schedule);}
async function flush() {
  while(state.saving) await pending;
  if(state.failure) throw new Error(state.failure);
}
export async function loadFiles(files: File[]) {
  if (!files.length) return;
  changing++;
  try {
    const incoming=await Promise.all(files.map(readArchive));
    await flush();
    const opened=await importSchedules(incoming);
    publish(opened);
    notify('已新建 '+files.length+' 份存档，原有课表已保留。');
  } catch(e) {notify(e instanceof Error ? e.message : String(e));}
  finally {changing--;}
}
const update=(change:(s:Schedule)=>Schedule)=>setAndSave(change(structuredClone(state.schedule)));
const replace=(schedule:Schedule)=>publish({schedule});
export function useSchedule() {
  const {schedule,saving,failure}=useSession();
  return {schedule, saving:saving || !!failure, error:null, update, setAndSave, replace};
}

// These two components retain the original response contract. No HTTP requests leave this file.
export async function localRequest(path:string,init?:RequestInit):Promise<Response> {
  const mutating=init?.method && init.method!=='GET';
  if (mutating) changing++;
  try {
    await flush();
    if(path==='/api/parse') {
      const {message}=JSON.parse(String(init?.body));
      const commands=parseCommands(state.schedule,message);
      const schedule=applyCommands(structuredClone(state.schedule),commands);
      if(commands.length) { setAndSave(schedule); await flush(); }
      return Response.json({ok:true,schedule,applied:commands.length,
        reply:commands.length?'已应用':'未识别到课程内容或指令。'});
    }
    const response=await saveRequest(path,init);
    if(response.ok && init?.method) {
      const result=await response.clone().json();
      if(result.schedule && result.currentId) publish({id:result.currentId,schedule:result.schedule});
    }
    if(!response.ok) notify((await response.clone().json()).error || '无法操作此存档');
    return response;
  } catch(e) {
    const error=String(e);
    notify(error);
    return Response.json({ok:false,error},{status:400});
  } finally {if (mutating) changing--;}
}

interface PluginMessage {
  channel: string;
  type: 'PING'|'GET_SCHEDULE'|'UPDATE'|'ADD';
  version?: string;
  commands?: Command[];
}

export async function fromExtension(msg:PluginMessage) {
  await flush();
  if(changing) throw new Error('正在切换或更新课表，请稍后重试。');
  const current=state.schedule;
  const info={ok:true,term:current.meta.term,courseCount:current.courses.length};
  if(msg.type==='PING') return info;
  if(msg.type==='GET_SCHEDULE') return {...info,version,schedule:current};
  if(msg.type!=='ADD' && msg.type!=='UPDATE') throw new Error('未知操作');
  if((msg.type==='UPDATE' || msg.version!==undefined) && msg.version!==version)
    throw new Error('同步期间已切换或编辑课表。本次未写入，请重新更新。');
  const commands=msg.commands;
  if(!commands || !commands.length) throw new Error('没有可写入的课程信息');
  validate(commands,current);
  if(msg.type==='ADD' && commands.some(cmd=>cmd.op!=='add_course')) throw new Error('无效的导入操作');
  const locked=new Set(current.courses.flatMap(c=>c.options.filter(o=>o.locked).map(o=>o.id)));
  const allowed=commands.filter(cmd=>cmd.op!=='update_option'||!cmd.patch.segments||!locked.has(cmd.optionId));
  const next=applyCommands(structuredClone(current),allowed);
  setAndSave(next);
  await flush();
  notify('已同步教务数据至「'+next.meta.term+'」');
  return {ok:true,applied:allowed.length,courseCount:next.courses.length};
}

function onExtension(event:Event) {
  let envelope:{reply:string;msg:PluginMessage};
  try {envelope=JSON.parse((event as CustomEvent<string>).detail);} catch {return;}
  if(!/^ch:response:[a-f0-9-]{36}$/.test(envelope?.reply) || envelope.msg?.channel!=='course-helper-local/1') return;
  function reply(data:unknown) {
    document.dispatchEvent(new CustomEvent(envelope.reply,{detail:JSON.stringify(data)}));
  }
  fromExtension(envelope.msg).then(reply).catch(error=>reply({ok:false,error:String(error.message||error)}));
}
