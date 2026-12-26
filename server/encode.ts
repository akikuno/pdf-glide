// This function also runs inside the PDFium worker. Inject the encoders explicitly
// so it does not depend on the host bundle's module scope.
export function encodeRaster(data: Buffer, width: number, height: number, MAX_IMAGE_BYTES: number,
  encodeLosslessPng: typeof import("./png").encodeLosslessPng,
  encodeJpeg: typeof import("jpeg-js").encode, detail=false) {
  // Sample nearby pixels rather than run a full image analysis. Photos tend to have
  // gradual tonal variation across large regions, unlike white paper and sharp glyphs.
  function imageHeavy(data:Buffer,width:number,height:number) {
    let transitions=0,samples=0,sharp=0,paper=0,color=false;
    for(let y=4;y<height;y+=13)for(let x=4;x<width-1;x+=13){
      const p=(y*width+x)*4;
      const delta=Math.abs(data[p]-data[p+4])+Math.abs(data[p+1]-data[p+5])+Math.abs(data[p+2]-data[p+6]);
      if(delta>=5&&delta<=95)transitions++;
      if(delta>300)sharp++;
      if(data[p]!==data[p+1]||data[p]!==data[p+2])color=true;
      if(data[p]===255&&data[p+1]===255&&data[p+2]===255)paper++;
      samples++;
    }
    // Dense antialiased type also has gradual transitions. Prefer lossless
    // encoding when sharp edges dominate on a mostly white page.
    if(transitions<=samples*.04)return false;
    // RGB PNG can be much larger than JPEG. Only override the old decision
    // when the whole page qualifies for single-channel PNG.
    if(!color&&paper>samples*.65&&sharp>transitions){
      for(let i=0;i<width*height*4;i+=4){
        if(data[i]!==data[i+1]||data[i]!==data[i+2]||data[i+3]!==255)return true;
      }
      return false;
    }
    return true;
  }
  // Skip the costly second encoding for photographic content. Keep simple
  // text/line-art lossless, using JPEG only for large lossless payloads.
  let mimeType: "image/jpeg" | "image/png" = "image/png";
  let image:Buffer;
  // Small detail regions can contain both photos and fine print. Try PNG first.
  if(!detail&&imageHeavy(data,width,height)) {
    image=encodeJpeg({width,height,data},86).data;
    mimeType="image/jpeg";
  } else {
    image=encodeLosslessPng(data,width,height);
    if(image.length>MAX_IMAGE_BYTES){
      const jpeg=encodeJpeg({width,height,data},detail?94:86).data;
      if(jpeg.length<image.length){image=jpeg;mimeType="image/jpeg";}
    }
  }
  return {mimeType, length:image.length, data:image.length<=MAX_IMAGE_BYTES ? image.toString("base64") : ""};
}
