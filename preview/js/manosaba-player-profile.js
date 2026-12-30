import {bindProfileKeypad} from './manosaba-keypad.js';
import {isPhoneBrowser} from './manosaba-viewport.js';

const avatarSide = 320;
const avatarData = /^data:image\/(?:webp|jpeg|png);base64,[a-z0-9+/=]+$/i;

// Only explicitly named traits are prefilled. Free-form persona prose stays intact.
export function personaTraits(description) {
  const fields = {appearance:'',personality:'',identity:''};
  const labels = {外貌:'appearance', 外表:'appearance', 外观:'appearance', 相貌:'appearance',
    appearance:'appearance', 性格:'personality', 个性:'personality', personality:'personality',
    身份:'identity',身分:'identity',identity:'identity'};
  for (const line of description.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:[-*]\s+)?(?:\*\*)?[【\[]?([^：:\]】*]+?)(?:[】\]]\s*[:：]?|\s*[:：])(?:\*\*)?\s*(.+?)\s*$/u);
    const key = match && labels[match[1].trim().toLowerCase()];
    if (key && !fields[key]) fields[key] = match[2];
  }
  return fields;
}

async function squarePortrait(file) {
  if (!(file.type ? /^image\/(?:png|jpe?g|webp|gif|avif)$/i.test(file.type) :
    /\.(?:png|jpe?g|webp|gif|avif)$/i.test(file.name))) {
    throw new Error('请选择 JPG、PNG、WebP、GIF 或 AVIF 图片。');
  }
  if (file.size > 24 * 1024 * 1024) throw new Error('图片超过 24 MB，请换一张较小的图片。');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = avatarSide;
    const drawing = canvas.getContext('2d');
    drawing.imageSmoothingQuality = 'high';
    drawing.drawImage(image, (image.naturalWidth-side)/2, (image.naturalHeight-side)/2, side, side, 0, 0, avatarSide, avatarSide);
    // Encoding pixels discards source metadata and prevents an external URL becoming a save dependency.
    return canvas.toDataURL('image/webp', .83);
  } catch {
    throw new Error('这张图片读取失败，请换一张图片。');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A draft stays in the dialog until its backend confirms the save. */
export async function editPlayerProfile({root, initial, persona, act = 1, onSave}) {
  const fields = ['name', 'appearance', 'personality', 'description'];
  const second = act === 2;
  const hint = persona ? '登记后，酒馆会自动切换到本聊天的专属用户身份。' : '设定你在监牢中的身份。';
  const prologue = second ? '二周目从二阶堂希罗的视角开始。' : (persona ? '' : '序章将从樱羽艾玛的视角展开。');
  const personaName = typeof persona?.name === 'string' ? persona.name.trim() : '';
  if (personaName && initial && initial.name!==personaName && initial.sourcePersonaName!==personaName) initial = null;
  const sourceText = typeof persona?.description === 'string' ? persona.description : '';
  const defaults = {name:personaName, description:sourceText, ...personaTraits(sourceText)};
  const previousFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'ma-profile-dialog';
  dialog.setAttribute('aria-label', '人物设定');
  dialog.innerHTML = `
    <form class="ma-profile-form">
      <h1 class="ma-profile-title" tabindex="-1">人物设定</h1>
      <button class="ma-profile-close" type="button" aria-label="关闭人物设定"></button>
      <div class="ma-profile-photo">
        <button class="ma-profile-upload" type="button" aria-label="上传头像">
          <span class="ma-profile-preview ma-player-silhouette" aria-hidden="true"></span>
          <img class="ma-profile-preview" alt="" hidden>
          <span class="ma-profile-upload-label">上传头像</span>
        </button>
        <button class="ma-profile-clear" type="button" hidden>移除头像</button>
        <input class="ma-profile-file" type="file" aria-label="头像文件" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden>
      </div>
      <div class="ma-profile-fields">
        <p class="ma-profile-hint">${hint}${prologue}</p>
        <label><span>姓名</span><input name="name" maxlength="80" placeholder="玩家" autocomplete="off"></label>
        <label><span>外貌</span><textarea name="appearance" rows="2" maxlength="4000"></textarea></label>
        <label><span>性格</span><textarea name="personality" rows="2" maxlength="4000"></textarea></label>
        <details><summary>人设原文</summary><textarea name="description" rows="4" aria-label="人设原文"></textarea></details>
      </div>
      <footer class="ma-profile-actions">
        <button class="ma-profile-back" type="button">返回</button>
        <button class="ma-profile-replay" type="button">原作回放</button>
        <button class="ma-profile-questioning" type="button">${second ? '从一周目开始' : '直达希罗死后'}</button>
        <output class="ma-profile-status" role="status" aria-live="polite"></output>
        <button class="ma-profile-start" type="submit">${second ? '开始二周目' : '开始剧情'}</button>
      </footer>
    </form>`;
  const form = dialog.querySelector('form');
  const upload = dialog.querySelector('.ma-profile-upload');
  const fileInput = dialog.querySelector('.ma-profile-file');
  const clear = dialog.querySelector('.ma-profile-clear');
  const placeholder = upload.querySelector('.ma-player-silhouette');
  const preview = upload.querySelector('img');
  const uploadLabel = upload.querySelector('.ma-profile-upload-label');
  const status = dialog.querySelector('.ma-profile-status');
  const submit = dialog.querySelector('.ma-profile-start');
  const replay = dialog.querySelector('.ma-profile-replay');
  const questioning = dialog.querySelector('.ma-profile-questioning');
  for (const key of fields) form.elements.namedItem(key).value = initial?.[key] ?? defaults[key];
  let avatar = '';
  let pick = 0;
  let saving = false;
  let result = null;

  function showAvatar(value) {
    avatar = value;
    placeholder.hidden = Boolean(value);
    clear.hidden = preview.hidden = !value;
    if (value) preview.src = value;
    else preview.removeAttribute('src');
    uploadLabel.textContent = value ? '更换头像' : '上传头像';
    upload.setAttribute('aria-label', uploadLabel.textContent);
  }
  showAvatar(typeof initial?.avatar === 'string' && avatarData.test(initial.avatar) ? initial.avatar : '');
  upload.onclick = () => fileInput.click();
  clear.onclick = () => {
    ++pick;
    showAvatar('');
    replay.disabled = questioning.disabled = submit.disabled = false;
    status.textContent = '';
    upload.focus({preventScroll:true});
  };
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    fileInput.value = '';
    const current = ++pick;
    replay.disabled = questioning.disabled = submit.disabled = true;
    status.textContent = '正在读取头像…';
    try {
      const image = await squarePortrait(file);
      if (dialog.open && current === pick) {
        showAvatar(image);
        status.textContent = '';
      }
    } catch (error) {
      if (dialog.open && current === pick) status.textContent = error.message;
    } finally {
      if (current === pick) replay.disabled = questioning.disabled = submit.disabled = false;
    }
  };
  dialog.querySelector('.ma-profile-close').onclick =
    dialog.querySelector('.ma-profile-back').onclick = () => { if (!saving) dialog.close(); };
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  async function saveSelection(startAt = '') {
    if (saving || submit.disabled) return;
    const draft = Object.fromEntries(fields.map(key => [key, form.elements.namedItem(key).value]));
    draft.name = draft.name.trim() || '玩家';
    draft.avatar = avatar;
    saving = true;
    form.inert = true;
    dialog.setAttribute('aria-busy', 'true');
    status.textContent = persona ? '正在切换酒馆身份…' : '正在保存…';
    try {
      await onSave(personaName ? {...draft,sourcePersonaName:personaName} : draft,startAt);
      result = {...draft,replay:false,...(startAt ? {startAt} : {})};
      dialog.close();
    } catch (error) {
      status.textContent = error?.message || '保存失败，请重试。';
      saving = false;
      form.inert = false;
      dialog.removeAttribute('aria-busy');
      submit.focus({preventScroll:true});
    }
  }
  form.onsubmit = event => { event.preventDefault(); void saveSelection(second ? 'hiro' : ''); };
  replay.onclick = () => { result = {replay:true}; dialog.close(); };
  questioning.onclick = () => void saveSelection(second ? '' : 'questioning');
  root.append(dialog);
  const releaseKeypad = isPhoneBrowser() ? bindProfileKeypad(dialog) : null;
  try {
    const closed = new Promise(resolve => dialog.addEventListener('close', resolve, {once:true}));
    dialog.showModal();
    // Avoid opening the software keyboard merely by entering this page.
    dialog.querySelector('h1').focus({preventScroll:true});
    await closed;
    return result;
  } finally {
    ++pick;
    releaseKeypad?.();
    dialog.remove();
    if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
  }
}
