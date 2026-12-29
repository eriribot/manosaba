// Only bind stills and printed lines from the supplied tracks. Importing their
// jumps, variable updates or book commands would advance a different save.
export const executionScenes={
  Act01_Chapter01: {phone:'580_1', rows:[
    ['410_3','0101Adv35_Narrative028'],['410_1','0101Adv35_Hanna001'],['410_2','0101Adv35_Leia023'],
    ['410_3','0101Adv35_Narrative060'],['410_4','0101Adv36_Narrative029'],
  ]},
  Act01_Chapter02: {phone:'580_2', rows:[
    ['420_3','0102Adv27_Hanna001'],['420_1','0102Adv27_Narrative016'],['420_1','0102Adv27_Ema007'],
    ['421_1','0102Adv27_AnAn004'],['421_1','0102Adv27_AnAn005'],['421_2','0102Adv27_AnAn007'],
    ['421_3','0102Adv27_AnAn024'],['421_3','0102Adv27_Ema010'],['421_4','0102Adv27_AnAn028'],
    ['421_5','0102Adv27_AnAn030'],['421_5','0102Adv27_Hanna003'],['421_6','0102Adv27_AnAn032'],
    ['421_7','0102Adv27_Narrative041'],
    ['421_8','0102Adv27_Narrative075'],['421_9','0102Adv27_AnAn045'],['420_2','0102Adv27_Narrative078'],
    ['420_4','0102Adv27_Narrative087'],
  ]},
  Act01_Chapter03: {phone:'580_3', rows:[
    ['50_4','0103Adv27_Sherry006'],['50_4','0103Adv27_Sherry015'],['50_1','0103Adv27_Narrative050'],
    ['50_2','0103Adv27_Meruru004'],['50_3','0103Adv27_Narrative063'],
  ]},
  Act01_Chapter04: {phone:null, rows:[
    ['','0104Adv13_Warden001'],['','0104Adv13_Narrative007'],['','0104Adv13_Ema006'],
    ['','0104Adv13_Yuki001'],['','0104Adv13_Yuki002'],
  ]},
  Act02_Chapter01: {phone:'590_1', rows:[
    ['440_0','0201Adv26_Narrative010'],['440_1','0201Adv26_Narrative015'],['440_2','0201Adv26_Margo012'],
    ['440_3','0201Adv26_Narrative025'],['440_3','0201Adv26_Margo013'],['440_3','0201Adv26_Margo015'],
    ['440_4','0201Adv26_Margo017'],['440_5','0201Adv26_Margo018'],
    ['440_5','0201Adv26_Hiro009'],['440_6','0201Adv26_Margo019'],['440_7','0201Adv26_Margo022'],
    ['440_8','0201Adv26_Margo025'],['440_9','0201Adv26_Margo026'],['440_10','0201Adv26_Margo027'],
    ['440_11','0201Adv26_Narrative042'],['440_12','0201Adv26_Narrative068'],
  ]},
  Act02_Chapter02: {phone:'590_2', rows:[
    ['450_1','0202Adv19_Narrative017'],['450_2','0202Adv19_Narrative024'],['451_1','0202Adv19_Nanoka034'],
    ['451_2','0202Adv19_Narrative040'],['451_3','0202Adv19_Nanoka036'],['451_4','0202Adv19_Nanoka041'],
    ['451_5','0202Adv19_Narrative041'],['451_6','0202Adv19_Nanoka042'],['451_7','0202Adv19_Nanoka043'],
    ['450_3','0202Adv19_Narrative088'],['450_4','0202Adv19_Narrative091'],['450_5','0202Adv19_Narrative092'],
  ]},
  Act02_Chapter03: {phone:'590_3', rows:[
    ['460_1','0203Adv14_Narrative059'],['460_2','0203Adv14_Narrative072'],['460_3','0203Adv14_Hiro009'],
    ['460_4','0203Adv14_Hiro011'],['460_5','0203Adv14_Noah025'],['460_6','0203Adv14_Noah031'],
    ['460_7','0203Adv14_Narrative087'],['460_8','0203Adv14_Noah034'],['460_8','0203Adv14_Noah035'],
    ['460_9','0203Adv14_Hiro019'],['460_10','0203Adv14_Narrative094'],['460_11','0203Adv14_Narrative102'],
  ]},
  Act02_Chapter04: {phone:'590_4', rows:[
    ['470_1','0204Adv14_Narrative006'],['470_2','0204Adv14_Narrative029'],['470_3','0204Adv14_Narrative031'],
    ['470_4','0204Adv14_Hanna021'],['470_5','0204Adv14_Hanna025'],['470_6','0204Adv14_Narrative059'],
    ['470_7','0204Adv14_Hanna028'],['470_8','0204Adv14_Hanna033'],['470_9','0204Adv14_Sherry014'],
    ['470_10','0204Adv14_Narrative115'],
  ]},
};

// Additional past scenes in the later verdicts. Only new recordings and
// isolated replays opt in. The original row ordinals remain valid in old saves.
export const verdictMemories={
  Act01_Chapter03:{actor:'Sherry',after:'0103Adv27_Sherry006',bridge:['Sherry013','Sherry014','Narrative024','Narrative025']},
  Act02_Chapter01:{actor:'Margo',after:'0201Adv26_Narrative042'},
  Act02_Chapter02:{actor:'Nanoka',after:'0202Adv19_Nanoka043',bridge:['Nanoka044','Narrative049','Narrative050']},
  Act02_Chapter03:{actor:'Noah',beforePhone:true},
  Act02_Chapter04:{actor:'Hanna',after:'0204Adv14_Narrative059',bridge:['Narrative060','Narrative061','Narrative062','Narrative063']},
};

// Localized print IDs only. Neither the original scenario jumps nor the
// memories' private narration are evidence, testimony or relationship events.
function pages(still,prefix,first,last=first){
  return Array.from({length:last-first+1},(_,i)=>[still,prefix+String(first+i).padStart(3,'0')]);
}
const leia='0101Adv36_Narrative',anan='0102Adv27_';
export const leiaChildhood=[
  ...pages('200_1',leia,1,9),...pages('200_2',leia,10,14),
  ...pages('200_3',leia,15,17),...pages('200_4',leia,18),
];
// Keep the original carriage of the camera across the family portrait.
export const familyShots={
  '0102Adv27_Narrative045':[3,80,40],
  '0102Adv27_Narrative050':[3,20,80],
  '0102Adv27_Narrative059':[2,0,80],
  '0102Adv27_Narrative065':[1,50,50],
};

export function executionRows(chapter,version,deduction){
  const {rows}=executionScenes[chapter];
  // Old nodes store page ordinals, including beats pinned by later branches.
  if(version!==1)return rows;
  if(chapter==='Act01_Chapter01')return [...rows.slice(0,-1),...leiaChildhood,...rows.slice(-1)];
  if(chapter!=='Act01_Chapter02')return rows;
  const narrative=anan+'Narrative';
  return [
    ...rows.slice(0,rows.findIndex(([,id])=>id===narrative+'041')),
    ...pages('421_6',anan+'AnAn',33,37),...pages('421_6',anan+'Margo',4,7),
    ...pages('421_7',narrative,41,44),...pages('421_7',anan+'AnAn',41,42),
    ...pages('190_1',narrative,45,66),...pages('',narrative,67,74),
    ...pages('421_8',narrative,75),...pages('421_8',anan+'AnAn',43,44),
    ...pages('421_9',narrative,76),...pages('421_9',anan+'AnAn',45),
    ...pages('420_2',narrative,77,79),...pages('420_2',anan+'Margo',8,9),
    ...pages('420_2',narrative,80,81),...pages('420_2',anan+'Ema',14,16),
    ...pages('420_2',narrative,83,84),...pages('420_2',anan+'Ema',17),
    ...pages('420_2',narrative,85,86),...pages('420_4',narrative,87),
    // The two-phone deduction already announces confinement on its own page.
    ...(!deduction ? pages('420_4',anan+'Warden',4) : []),
  ];
}

// Adv09 takes place after the retrial in Adv06. It has no handset.
export const kilnScene=[
  ['430_1','0105Adv09_Narrative110'],['430_2','0105Adv09_Narrative120'],['430_3','0105Adv09_Narrative121'],
];

export function sourceActor(id) {
  // The track deliberately conceals this voice even in the first playthrough.
  if(id.startsWith('0104Adv13_Yuki'))return 'Unknown';
  const actor=id.split('_')[1].replace(/\d+$/u,'');
  return actor==='Narrative'?'':actor;
}

// Match the floor's existing, deterministic page IDs. This keeps bookmarks,
// rewind and the server's reached beat independent of localization or voice.
export async function bindExecutionText(compiled,loadScene) {
  const rows=compiled.lines.filter(row=>(row.execution || row.memory) && row.sourceId && !row.native);
  if(!rows.length)return;
  const {track}=compiled;
  await Promise.all(rows.map(async row=>{
    const id=row.sourceId,chapter='Act'+id.slice(0,2)+'_Chapter'+id.slice(2,4);
    const scene=await loadScene(chapter+'/'+chapter+'_'+id.slice(4,id.indexOf('_')));
    const text=scene.text.get(id)?.zh || scene.track.textMap[id];
    if(!text)throw new Error('缺少处刑分镜对白 '+id);
    row.text=track.textMap[row.id]=text;
  }));
}
