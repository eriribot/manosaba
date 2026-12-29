import {renderAuthorName} from './manosaba-printer.js';
import {personaTraits} from './manosaba-player-profile.js';

// A display-only identity, independent of both the player's name and the native prisoners.
export const playerEntryId = '@player';
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined,{granularity:'grapheme'}) : null;

export function playerNameRuns(name,authors,language) {
  const first = graphemes?.segment(name).containing(0)?.segment ?? Array.from(name)[0];
  const rest = name.slice(first.length);
  const [accent,body] = authors.Jailer[language].runs;
  const runs = [{...accent,text:first,color:'#ee8691'}];
  if (rest) runs.push({...body,text:rest});
  return runs;
}

export function playerPicture(profile,style) {
  const frame = document.createElement('span');
  frame.className = style+' ma-identity-picture';
  frame.setAttribute('aria-hidden','true');
  const placeholder = () => {
    const silhouette = document.createElement('span');
    silhouette.className = 'ma-player-silhouette';
    frame.replaceChildren(silhouette);
  };
  if (/^data:image\/(?:webp|png|jpeg);base64,/i.test(profile.avatar || '')) {
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    image.onerror = placeholder;
    image.src = profile.avatar;
    frame.append(image);
  } else placeholder();
  return frame;
}

export function playerEntry(profile,authors,language,publicIdentity='') {
  if (!profile) return null;
  const ja = language === 'ja';
  const name = profile.name?.trim() || (ja ? 'プレイヤー' : '玩家');
  return {
    id:playerEntryId, name, role:ja ? '主人公' : '主角',
    identity:publicIdentity,
    unknownIdentity:()=>renderAuthorName('???',authors?.Unknown?.[language]?.runs?.map(run=>({...run,text:run.text.replace(/？/g,'?'),color:'currentColor',before:0}))),
    picture:style => playerPicture(profile,style),
    nameplate:() => renderAuthorName(name,playerNameRuns(name,authors,language)),
    fields() {
      const content = document.createDocumentFragment();
      const list = document.createElement('dl');
      list.className = 'ma-identity-fields';
      for (const [key,label] of [['appearance',ja?'外見':'外貌'],['personality','性格']]) {
        const value = profile[key]?.trim();
        const term = document.createElement('dt'), definition = document.createElement('dd');
        term.textContent = label;
        definition.textContent = value || (ja ? '未記入' : '未填写');
        list.append(term,definition);
      }
      content.append(list);
      if (publicIdentity && profile.description?.trim() &&
          personaTraits(profile.description).identity === publicIdentity) {
        const details = document.createElement('details'), summary = document.createElement('summary');
        details.className = 'ma-identity-source';
        summary.textContent = ja ? '人物設定の原文' : '人设原文';
        details.append(summary,profile.description);
        content.append(details);
      }
      return content;
    }
  };
}
