import { loadSettings, type ExtSettings } from './settings';

const form = document.querySelector<HTMLFormElement>('#settings')!;
const fields = form.querySelector('fieldset')!;
const category = form.querySelector<HTMLSelectElement>('#category')!;
const showUpdateResult = form.querySelector<HTMLInputElement>('#showUpdateResult')!;
const pageLimit = form.querySelector<HTMLInputElement>('#pageLimit')!;
const pageDelay = form.querySelector<HTMLInputElement>('#pageDelay')!;
const save = form.querySelector<HTMLButtonElement>('#save')!;
const saved = form.querySelector<HTMLElement>('#saved')!;

function message(text: string, error = false) {
  saved.classList.toggle('error', error);
  saved.textContent = text;
}

async function init() {
  try {
    const settings = await loadSettings();
    category.value = settings.defaultCategory === 'required' ? 'required' : 'elective';
    showUpdateResult.checked = settings.showUpdateResult;
    pageLimit.value = String(settings.updatePageLimit);
    pageDelay.value = String(settings.updatePageDelay);
    fields.disabled = save.disabled = false;
  } catch {
    message('无法读取设置，请刷新页面重试。', true);
  }
}

form.addEventListener('input', () => message(''));
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (save.disabled || !form.reportValidity()) return;
  const settings = {
    defaultCategory: category.value as ExtSettings['defaultCategory'],
    showUpdateResult: showUpdateResult.checked,
    updatePageLimit: pageLimit.valueAsNumber,
    updatePageDelay: pageDelay.valueAsNumber,
  };
  fields.disabled = save.disabled = true;
  try {
    await chrome.storage.local.set(settings);
    message('已保存');
  } catch {
    message('保存失败，请重试。', true);
  } finally {
    fields.disabled = save.disabled = false;
  }
});
void init();
