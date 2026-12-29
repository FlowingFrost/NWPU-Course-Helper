import { useEffect, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import App from '../src/App';
import { boot, loadFiles, retrySave, useSession } from './session';
import { download } from './archive';
import { Glyph } from './Sidebar';
import '../src/index.css';
import './offline.css';
import { PluginControls } from './plugin/bundled-ui';
declare const BUNDLED:boolean;

function pick() {document.getElementById('archive-input')?.click();}
function manage() {document.querySelector<HTMLButtonElement>('.sidebar-btn[title="存档"]')?.click();}
function startCourse() {
  const input=document.querySelector<HTMLInputElement>('.add-row input');
  input?.scrollIntoView({block:'center'});
  input?.focus({preventScroll:true});
}

function EmptySheet() {
  const [target,setTarget]=useState<HTMLElement|null>(null);
  useLayoutEffect(()=>setTarget(document.querySelector<HTMLElement>('.app > .main')),[]);
  if(!target) return null;
  return createPortal(<section className="welcome">
    <svg aria-hidden="true" width="112" height="82" viewBox="0 0 112 82" fill="none">
      <g transform="rotate(-12 51 45)"><rect x="19" y="12" width="70" height="57" rx="10" fill="#d8e4ff"/></g>
      <rect x="24" y="14" width="70" height="58" rx="9" fill="#fff" stroke="#b9caf6" strokeWidth="1.6"/>
      <path d="M24 24q0-10 10-10h50q10 0 10 10v6H24" fill="#416ee7"/>
      <path d="M40 10v9m38-9v9" stroke="#254a99" strokeWidth="4" strokeLinecap="round"/>
      <path d="M47 35v31m24-31v31M30 50h58" stroke="#dce6fc" strokeWidth="1.5"/>
      <rect x="31" y="36" width="12" height="10" rx="2.5" fill="#95c9ff"/>
      <rect x="52" y="54" width="14" height="11" rx="2.5" fill="#a4e3d4"/>
      <rect x="75" y="36" width="12" height="10" rx="2.5" fill="#f5ba68"/>
      <circle cx="92" cy="62" r="13" fill="#345ee4" stroke="#fff" strokeWidth="3"/>
      <path d="M92 57v10m-5-5h10" stroke="#fff" strokeWidth="2.3" strokeLinecap="round"/>
    </svg>
    <h2>开始安排课程</h2>
    <p>将选课助手的 JSON 存档拖到这里，或手动添加第一门课。</p>
    <div className="welcome-actions">
      <button className="action-blue" onClick={pick}><Glyph name="import"/>导入存档</button>
      <button onClick={startCourse}><Glyph name="add"/>新建课程</button>
    </div>
  </section>,target);
}

function Desktop() {
  const {id,schedule,saving,failure,notice}=useSession();
  const [drag,setDrag]=useState(false);
  const {term,school}=schedule.meta;
  useEffect(()=>{document.title=(term||'未命名课表')+' · 翱翔选课助手';},[term]);
  useEffect(()=>{
    const over=(e:DragEvent)=>{
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault(); e.dataTransfer.dropEffect='copy'; setDrag(true);
    };
    const leave=(e:DragEvent)=>{if (!e.relatedTarget) setDrag(false);};
    const drop=(e:DragEvent)=>{
      if(!e.dataTransfer?.files.length) return;
      e.preventDefault(); setDrag(false);
      void loadFiles(Array.from(e.dataTransfer.files));
    };
    const guard=(e:KeyboardEvent)=>{
      if(e.target instanceof HTMLElement && e.target.matches('input,textarea,select,[contenteditable]') &&
          ['d','r'].includes(e.key.toLowerCase())) e.stopPropagation();
    };
    window.addEventListener('dragover',over);
    window.addEventListener('dragleave',leave);
    window.addEventListener('drop',drop);
    document.addEventListener('keydown',guard);
    return ()=>{
      window.removeEventListener('dragover',over);
      window.removeEventListener('dragleave',leave);
      window.removeEventListener('drop',drop);
      document.removeEventListener('keydown',guard);
    };
  },[]);
  return <>
    <div className="offline-bar">
      <h1>翱翔选课助手</h1>
      <button id="archive-title" onClick={manage} title={(school||'')+' · 切换课表'}><span>{term || '未命名课表'}</span><Glyph name="down"/></button>
      <small className="offline-status" title="数据仅保存在当前浏览器。换设备、清除浏览数据前请先导出 JSON。">
        <i className={failure?'bad':saving?'busy':''}/>{failure?'未保存':saving?'正在保存':'已保存到此浏览器'}
      </small>
      <input id="archive-input" type="file" hidden accept=".json,application/json" multiple
        onChange={e=>{const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value='';void loadFiles(files);}}/>
      {BUNDLED && <PluginControls/>}
      <button id="archive-export" onClick={()=>download(schedule)} title="导出可供手机课程表导入的 JSON"><Glyph name="export"/>导出 JSON</button>
      <button className="action-blue" onClick={pick} title="导入为新存档，保留当前课表"><Glyph name="import"/>导入存档</button>
    </div>
    <App key={id}/>
    {!schedule.courses.length && <EmptySheet key={'blank-'+id}/>}
    {drag && <div className="file-drop"><b>松开以导入为新存档</b></div>}
    {(failure || notice) && <div role="alert" className="offline-notice">{failure||notice}
      {failure && <button onClick={retrySave}>重试保存</button>}</div>}
  </>;
}

const root=createRoot(document.getElementById('root')!);
boot().then(()=>root.render(<Desktop/>)).catch(error=>{
  root.render(<div className="offline-error" role="alert">
    <h2>无法打开本地存档</h2><p>{BUNDLED?'请在普通浏览器窗口中点击扩展图标，重新打开选课助手。':'请使用普通浏览器窗口打开这个 HTML，并允许本地存储。'}</p>
    <p>{String(error)}</p><button onClick={()=>location.reload()}>重试</button>
  </div>);
});
