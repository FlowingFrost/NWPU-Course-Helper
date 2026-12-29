import { deliver, schoolPage, type CourseMessage } from './route';
import { openCurrent } from '../store';

const url=chrome.runtime.getURL('app.html');
const channel='course-helper-app/1';
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const tabs=()=>chrome.runtime.getContexts({contextTypes:['TAB'],documentUrls:[url]});
const missing='选课助手未能打开，请点击工具栏图标重新打开。';

// Only the packaged editor can accept data. Address the tab explicitly, even
// when a duplicate is opened between identifying the editor and sending a message.
function send(tabId:number,payload:object) {
  return chrome.runtime.sendMessage({...payload,channel,tabId});
}
let launching:Promise<number>|undefined;
async function ensureEditor(active:boolean) {
  const contexts=await tabs();
  if(contexts.length>1) throw new Error('打开了多份课表，请只保留一个课表标签页。');
  const id=contexts[0]?.tabId ?? (await chrome.tabs.create({url,active})).id;
  if(id==null || id<0) throw new Error(missing);
  // Only repeat the initial handshake. An edit is always sent exactly once.
  for(let attempt=0;attempt<60;attempt++) {
    const reply=await send(id,{type:'PING'}).catch(()=>null);
    if(reply?.ok) return id;
    if(reply?.error) throw new Error(reply.error);
    await wait(75);
  }
  throw new Error(missing);
}
function editor(active=false) {
  if(!launching) launching=ensureEditor(active).finally(()=>{launching=undefined;});
  return launching;
}

async function openAssistant() {
  const existing=(await tabs())[0];
  const tab=await chrome.tabs.update(existing?.tabId ?? await editor(true),{active:true});
  if(tab) await chrome.windows.update(tab.windowId,{focused:true});
}
chrome.action.onClicked.addListener(openAssistant);

async function handle(msg:CourseMessage|{type:'PREVIEW'},sender:chrome.runtime.MessageSender) {
  if(sender.id!==chrome.runtime.id || !sender.url || !schoolPage(sender.url)) throw new Error('此页面无法使用插件');
  if(msg.type==='PREVIEW' && !launching && !(await tabs()).length) {
    // Hovering a course should not open a new tab.
    return {ok:true,schedule:(await openCurrent()).schedule};
  }
  const tabId=await editor();
  return deliver(msg.type==='PREVIEW'?{type:'GET_SCHEDULE'}:msg,payload=>send(tabId,payload));
}

chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(msg?.channel===channel || !sender.tab) return;
  handle(msg,sender).then(respond).catch(error=>respond({ok:false,error:error.message || String(error)}));
  return true;
});
