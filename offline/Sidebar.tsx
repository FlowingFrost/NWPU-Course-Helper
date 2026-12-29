import { TOP_TABS, type PanelId, type TopTabId } from '../src/lib/nav';
const paths = {
  home:'M4 5h16v15H4zM4 10h16M9 10v10m6-10v10M8 3v4m8-4v4',
  goals:'M18.5 9a8 8 0 1 1-4-4M16 12a4 4 0 1 1-4-4m0 4 8-9m-4 4V3m0 4h5',
  selection:'M19 12v8H4V5h10M8 11l4 4 9-10',
  details:'M4 20V10h3v10zM11 20V4h3v16zM18 20v-7h3v7z',
  notices:'M5 16c2-3 0-6 2-9 2-4 8-4 10 0 2 3 0 6 2 9v1H5zM10 20q2 2 4 0M12 3V2',
  textbooks:'M12 6Q8 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1v14',
  saves:'M3 4h18v4H3zM5 8v12h14V8m-9 4h4',
  settings:'M4 7h7m5 0h4M4 17h4m5 0h7M16 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0m-3 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  import:'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
  export:'M12 3v12m-5-5 5 5 5-5M4 14v6h16v-6',
  add:'M5 12h14M12 5v14', down:'m6 9 6 6 6-6'
};
export function Glyph({name}:{name:keyof typeof paths}) {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor"
    strokeLinejoin="round" strokeLinecap="round" strokeWidth="1.75"><path d={paths[name]}/></svg>;
}
const labels = {home:'主页',goals:'目标',selection:'选课',details:'详情',notices:'通知',textbooks:'教材',saves:'存档',settings:'设置'};
const titles = {...labels,goals:'目标清单',selection:'选课情况',details:'课表详情',textbooks:'教材信息'};
export default function Sidebar({activePanel,previewTab,onSelect}:{
  activePanel:PanelId;previewTab:TopTabId|null;onSelect:(id:PanelId)=>void;
}) {
  function item(id:keyof typeof labels) {
    const active=(previewTab??activePanel)===id;
    return <button key={id} title={titles[id]} onClick={()=>onSelect(id)}
      className={'sidebar-btn'+(active?' active':'')+(id===previewTab?' alt':'')}>
      <Glyph name={id}/><span className="s-label">{labels[id]}</span>
    </button>;
  }
  return <nav className="sidebar">
    <div className="sidebar-brand" title="翱翔选课助手"><img alt="" width="34" height="34" src={document.querySelector<HTMLLinkElement>('link[rel=icon]')?.href}/></div>
    <div className="sidebar-group">{TOP_TABS.map(item)}</div>
    <div className="sidebar-group bottom">{item('saves')}{item('settings')}</div>
  </nav>;
}
