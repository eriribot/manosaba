// SillyTavern 1.19.1: st-context.js, extensions/shared.js and world-info.js.
// Only names and IDs leave the host's Connection Manager.
// 本文件作为酒馆导演层统一对外门面，实际实现拆分为三个专职模块：
//   - director-lore.mjs    世界书防剧透与手册过滤
//   - director-writer.mjs  主笔舞台投影与各阶段场记提示词
//   - director-arrange.mjs 副导演段号编排、案件复核与回包核查
export {currentLoreProfile,makeDirectorBook,sanitizeLoreState,selectSceneFocus,writerLore} from './director-lore.mjs';
export {bondGrowthGuide,floorBaseline,publicSetting,visibleWriterContext,writerPrompt} from './director-writer.mjs';
export {arrangeFloor,floorTranscript} from './director-arrange.mjs';

export function directorProfiles(context) {
  let profiles = [];
  try {
    profiles = context.ConnectionManagerRequestService?.getSupportedProfiles().map(({id,name}) => ({id,name})) || [];
  } catch { /* The connection manager can be disabled. */ }
  const selected = context.extensionSettings?.manosabaStage?.directorProfileId;
  const profileId=profiles.some(p => p.id === selected) ? selected : '';
  return {profiles,profileId,missingProfileId:!profileId && typeof selected==='string' ? selected : ''};
}

export function selectDirector(context, profileId) {
  const {profiles} = directorProfiles(context);
  if (profileId !== '' && !profiles.some(p => p.id === profileId)) throw new Error('这个连接配置不可用。');
  (context.extensionSettings.manosabaStage ??= {}).directorProfileId = profileId;
  context.saveSettingsDebounced();
  return {profiles, profileId};
}
