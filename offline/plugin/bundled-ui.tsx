import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Glyph } from '../Sidebar';
import { loadSettings, type ExtSettings } from './settings';
import './bundled-ui.css';

function PluginDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState<ExtSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useLayoutEffect(() => {
    dialog.current!.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    loadSettings().then(
      value => { if (active) setSettings(value); },
      () => { if (active) setError('无法读取设置，请关闭后重试。'); },
    );
    return () => { active = false; };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || saving) return;
    const data = new FormData(event.currentTarget);
    const next: ExtSettings = {
      defaultCategory: data.get('category') === 'required' ? 'required' : 'elective',
      showUpdateResult: data.has('showUpdateResult'),
      updatePageLimit: Number(data.get('pageLimit')),
      updatePageDelay: Number(data.get('pageDelay')),
    };
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await chrome.storage.local.set(next);
      setSaved(true);
    } catch {
      setError('保存失败，请重试。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="plugin-dialog" aria-labelledby="plugin-title"
      onClose={onClose} onCancel={event => { if (saving) event.preventDefault(); }}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => { if (!saving && event.target === event.currentTarget) event.currentTarget.close(); }}>
      <form onSubmit={save} onInput={() => { setSaved(false); setError(''); }}>
        <header>
          <h2 id="plugin-title"><Glyph name="settings"/>插件设置</h2>
          <button className="plugin-close" type="button" aria-label="关闭" title="关闭"
            disabled={saving} onClick={() => dialog.current?.close()}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M6 18L18 6"/></svg>
          </button>
        </header>
        <div className="plugin-body">
          {settings ? <fieldset disabled={saving}>
            <label htmlFor="category">加入候选时的默认类别</label>
            <select id="category" name="category" defaultValue={settings.defaultCategory}>
              <option value="elective">非必修（可选零门或多门）</option>
              <option value="required">必修（必选其一）</option>
            </select>
            <label className="plugin-toggle">
              <span>更新课程信息后展示结果<small>详细记录可在「通知」中查看。</small></span>
              <input type="checkbox" id="showUpdateResult" name="showUpdateResult" defaultChecked={settings.showUpdateResult}/>
            </label>
            <div className="plugin-paging">
              <label>翻页上限
                <input type="number" id="pageLimit" name="pageLimit" required min="1" max="20" step="1"
                  defaultValue={settings.updatePageLimit}/>
                <small>每门课 1 至 20 页</small>
              </label>
              <label>翻页间隔（毫秒）
                <input type="number" id="pageDelay" name="pageDelay" required min="200" max="5000" step="100"
                  defaultValue={settings.updatePageDelay}/>
                <small>200 至 5000 毫秒</small>
              </label>
            </div>
          </fieldset> : !error && <p>正在读取设置…</p>}
          <p className="plugin-backup"><Glyph name="export"/>卸载插件前，请导出 JSON 备份课表。</p>
        </div>
        <footer>
          <span id="saved" role="status" className={error ? 'plugin-error' : ''}>
            {error || (saved ? '已保存' : '')}
          </span>
          <button type="submit" id="save" disabled={!settings || saving}>{saving ? '保存中…' : '保存'}</button>
        </footer>
      </form>
    </dialog>
  );
}

export function PluginControls() {
  const [open, setOpen] = useState(false);
  return <>
    <button id="plugin-settings" type="button" title="插件设置" aria-label="插件设置"
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Glyph name="settings"/><span>插件设置</span>
    </button>
    {open && createPortal(<PluginDialog onClose={() => setOpen(false)}/>, document.body)}
  </>;
}
