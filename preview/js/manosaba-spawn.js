const BASE='/resource/';
const W=1280,H=720;
const decoded=new Map();
function load(file) {
  let cached=decoded.get(file);
  if(!cached){
    const image=new Image(); image.src=BASE+file.split('/').map(encodeURIComponent).join('/');
    cached=image.decode().then(()=>image).catch(err=>{decoded.delete(file);throw err;});
  }
  decoded.delete(file);decoded.set(file,cached);
  if(decoded.size>30)decoded.delete(decoded.keys().next().value);
  return cached;
}
function surface(){
  const c=document.createElement('canvas');c.width=W;c.height=H;return c;
}

export async function spawnPlate(catalog,name,params=[],lang='zh') {
  const canvas=surface(), ctx=canvas.getContext('2d');
  const localized=f=>lang==='ja'?f.replace('@ZhHans','@Ja'):f;
  if(name==='BadEnd'){
    // System_BadEnd provides the literal localized title in Params.
    ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='54px serif';
    ctx.fillText(String(params[0]||'BAD END'),W/2,H/2);return canvas;
  }
  if(name==='Mattes'){
    const [horizontal=0,vertical=0,color='#000000']=params;
    ctx.fillStyle=color;const x=W*horizontal/100,y=H*vertical/100;
    ctx.fillRect(0,0,x,H);ctx.fillRect(W-x,0,x,H);ctx.fillRect(0,0,W,y);ctx.fillRect(0,H-y,W,y);return canvas;
  }
  if(name==='MaskingRectangle'){
    canvas.width=canvas.height=1;ctx.fillStyle='black';ctx.fillRect(0,0,1,1);return canvas;
  }
  if(name==='MaskingRectangleBorder'){
    const [width=100,height=100,,line=.3,color='#000000']=params;
    const x=Number(line)*50*(W/H)/(Number(width)/100),y=Number(line)*50/(Number(height)/100);
    ctx.fillStyle=color||'#000000';ctx.fillRect(0,0,x,H);ctx.fillRect(W-x,0,x,H);
    ctx.fillRect(0,0,W,y);ctx.fillRect(0,H-y,W,y);return canvas;
  }
  const plate=catalog.ui[name==='Clue'?'SpawnableClue':name];
  if(plate){
    const rows = plate.map(row=>{
      let file=localized(row.file);
      if(name==='Clue'&&row.name==='RawImage'){
        const ids=String(params[0]||'').split('-');
        if(ids.length!==2||ids.some(id=>!/^\d+$/.test(id)))throw Error('证物编号 '+params[0]);
        file='UI/WitchBook/Clue_'+ids.map(id=>id.padStart(3,'0')).join('_')+'.png';
      }
      return {...row,file};
    });
    const images=await Promise.all(rows.map(row=>load(row.file)));
    rows.forEach((row,i)=>ctx.drawImage(images[i],...row.rect.map(n=>n/2)));
    return canvas;
  }
  return null;
}
