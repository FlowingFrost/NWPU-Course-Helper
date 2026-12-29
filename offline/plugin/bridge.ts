// Isolated world, top-level, and exactly one file URL. The page cannot use this
// channel to initiate extension calls. Only answer a pending background request.
export {};
declare const HTML_URL: string;
if (window===window.top && location.href===HTML_URL) {
  chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
    if(sender.id!==chrome.runtime.id || sender.tab || msg?.channel!=='course-helper-local/1') return;
    const reply='ch:response:'+crypto.randomUUID();
    const timer=window.setTimeout(()=>{
      document.removeEventListener(reply,receive);
      respond({ok:false,error:'课表未响应，请确认已更新 HTML 并刷新课表，再检查存档。'});
    },7000);
    function receive(event:Event) {
      clearTimeout(timer);
      try {respond(JSON.parse((event as CustomEvent<string>).detail));}
      catch {respond({ok:false,error:'课表响应格式有误'});}
    }
    document.addEventListener(reply,receive,{once:true});
    document.dispatchEvent(new CustomEvent('ch:request:1',{detail:JSON.stringify({reply,msg})}));
    return true;
  });
}
