import type { fromExtension } from '../session';

export async function connectEditor(receive:typeof fromExtension) {
  const tab=await chrome.tabs.getCurrent();
  if(tab?.id===undefined) throw new Error('请通过插件图标打开选课助手。');
  chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
    if(sender.id!==chrome.runtime.id || sender.tab || msg?.channel!=='course-helper-app/1' || msg.tabId!==tab.id) return;
    receive(msg).then(respond).catch(error=>respond({ok:false,error:error.message||String(error)}));
    return true;
  });
}
