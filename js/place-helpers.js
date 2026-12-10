const number = "([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))";
const pair = number+"\\s*,\\s*"+number;
const patterns = [
  new RegExp("^\\s*"+pair+"\\s*$"),
  new RegExp("!3d"+number+"!4d"+number,"i"),
  new RegExp("[?&](?:q|query)="+pair+"(?=[&#]|$)","i"),
  new RegExp("@"+pair+"(?=[,/?&#]|$)")
];

export function readCoordinates(value) {
  let text=value.trim();
  try { text=decodeURIComponent(text); } catch { /* Keep the original text. */ }
  for (const pattern of patterns) {
    const match=text.match(pattern);
    if (!match) continue;
    const lat=Number(match[1]), lng=Number(match[2]);
    if (Math.abs(lat)<=90 && Math.abs(lng)<=180) return {lat,lng};
  }
  return null;
}

export async function encodePhoto(file,{width=1200,height=1600,quality=.8,targetBytes=Infinity}={}) {
  const image=await createImageBitmap(file).catch(() => { throw new Error("IMAGE_ENCODING"); });
  const scale=Math.min(1,width/image.width,height/image.height);
  const canvas=document.createElement("canvas");
  const context=canvas.getContext("2d");
  const encode=(type,q) => new Promise(resolve => canvas.toBlob(resolve,type,q));
  try {
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    context.drawImage(image,0,0,canvas.width,canvas.height);
    let blob=await encode("image/webp",quality);
    const type=blob?.type==="image/webp" ? "image/webp" : "image/jpeg";
    if (type==="image/jpeg") {
      context.globalCompositeOperation="destination-over";
      context.fillStyle="#fff";
      context.fillRect(0,0,canvas.width,canvas.height);
      blob=await encode(type,quality);
    }
    for (const q of [quality-.07,quality-.14,quality-.21]) {
      if (!blob || blob.size<=targetBytes) break;
      blob=await encode(type,q);
    }
    // Very detailed images may still be large at lower quality.
    for (let attempt=0; blob && blob.size>targetBytes*1.1 && attempt<2; attempt++) {
      const ratio=Math.max(.55,Math.min(.85,Math.sqrt(targetBytes/blob.size)));
      canvas.width=Math.max(1,Math.floor(canvas.width*ratio));
      canvas.height=Math.max(1,Math.floor(canvas.height*ratio));
      if (type==="image/jpeg") {
        context.fillStyle="#fff";
        context.fillRect(0,0,canvas.width,canvas.height);
      }
      context.drawImage(image,0,0,canvas.width,canvas.height);
      blob=await encode(type,quality-.12);
    }
    if (!blob || blob.type!==type) throw new Error("IMAGE_ENCODING");
    return blob;
  } finally { image.close(); }
}
