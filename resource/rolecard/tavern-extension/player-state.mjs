// Only the public player fields cross into a message or a writer prompt.
const labels={knowledge:'知识',guts:'勇气',proficiency:'灵巧',kindness:'体贴',charm:'魅力'};
export function publicPlayer(value) {
  if (!value || typeof value.room!=='string' || typeof value.status_note!=='string') return;
  const stats={};
  for (const key of Object.keys(labels)) {
    const n=value.stats?.[key];
    if (!Number.isFinite(n) || n<0 || n>100) return;
    stats[key]=n;
  }
  return {stats,room:value.room.slice(0,60),status_note:value.status_note.slice(0,140)};
}

export function playerSummary(view) {
  const state=publicPlayer(view?.stat_data?.manosaba?.player ?? view?.playerState);
  if (!state) return '';
  const stats=Object.entries(labels).map(([k,label])=>label+state.stats[k]);
  return '男主当前状态（只读） '+stats.join('、')+'。居所 '+JSON.stringify(state.room)+
    (state.status_note?'。上次记录的处境 '+JSON.stringify(state.status_note):'')+'。只按实际行动提交变化，不重写整份变量。';
}
