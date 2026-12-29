// Profile revisions refer to the current timeline in resource/manosaba-witchbook.json.
// Later profiles also recount earlier deaths. Those recollections are not current casualties.
const revisions = {
  Ema:    {last:8, dead:[6,7]},
  Hiro:   {last:4, dead:[1], warning:[3], witch:[4]},
  AnAn:   {last:10, dead:[6,7], executed:[3], witch:[3,9,10]},
  Noah:   {last:13, dead:[5,6], executed:[11], witch:[12,13]},
  Leia:   {last:9, dead:[5,6], executed:[2], witch:[2,7,8,9]},
  Miria:  {last:10, dead:[3,4], witch:[10]},
  Margo:  {last:7, executed:[5], witch:[5,6,7]},
  Nanoka: {last:11, dead:[3,4], executed:[7], witch:[7,8,9,10,11]},
  Alisa:  {last:11, dead:[3,4], warning:[7,8], witch:[9,10,11]},
  Sherry: {last:9, dead:[4], executed:[4,7], witch:[9]},
  Hanna:  {last:11, dead:[3,4], executed:[8], witch:[10,11]},
  Coco:   {last:10, dead:[6,7], witch:[9,10]},
  Meruru: {last:10, dead:[6,7], exposed:[3,6,7,8,9,10], witch:[9,10]}
};

export function profileRevision(id, version) {
  const facts = revisions[id];
  if (!facts || !Number.isInteger(version) || version < 1 || version > facts.last) return null;
  const has = field => facts[field]?.includes(version) === true;
  const dead = has('dead'), executed = has('executed');
  const sequestered = ({AnAn:3,Leia:2,Margo:5,Nanoka:7})[id]===version;
  return {dead,executed,sequestered,missing:executed && !dead && !sequestered,
    witchFloor:has('witch') ? 80 : has('warning') ? 50 : 0, meruruExposed:has('exposed')};
}
