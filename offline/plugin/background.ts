import { deliver, schoolPage, type CourseMessage } from './route';
declare const HTML_URL: string;
const missing='请在同一浏览器中打开翱翔选课助手.html，已打开时请刷新课表页。';
const unauthorized={ok:false, needsAccess:true, error:'请在扩展详情中开启「允许访问文件网址」，再刷新课表。'};
async function handle(msg: CourseMessage,sender:chrome.runtime.MessageSender) {
  if(sender.id!==chrome.runtime.id || !sender.url) throw new Error('无效的消息来源');
  const popup = sender.url===chrome.runtime.getURL('popup.html');
  if(popup ? !['PING','OPEN_APP'].includes(msg.type) : !schoolPage(sender.url)) throw new Error('此页面无法使用插件');
  if(!await chrome.extension.isAllowedFileSchemeAccess()) return unauthorized;
  // Limit both the tab lookup and the file content script to the installed HTML.
  const matches=await chrome.tabs.query({url:HTML_URL});
  if(matches.length>1) return {ok:false,duplicate:true,error:'打开了多份课表，请只保留一个课表标签页。'};
  const tab=matches[0];
  if(msg.type==='OPEN_APP' && popup) {
    if(tab?.id) {
      await chrome.tabs.update(tab.id,{active:true});
      await chrome.windows.update(tab.windowId,{focused:true});
    } else await chrome.tabs.create({url:HTML_URL});
    return {ok:true};
  }
  if(!tab?.id || tab.url!==HTML_URL) return {ok:false,error:missing};
  const request=async (payload:object)=>{
    try {
      const answer=await chrome.tabs.sendMessage(tab.id!,{channel:'course-helper-local/1',...payload},{frameId:0});
      return answer ?? {ok:false,error:missing};
    } catch { return {ok:false,error:missing}; }
  };
  return deliver(msg,request);
}

chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  handle(msg,sender).then(respond).catch(error=>respond({ok:false,error:String(error)}));
  return true;
});
