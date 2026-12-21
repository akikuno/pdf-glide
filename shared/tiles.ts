export const TILE_SIZE=1024;
export const BLEED=64;
export const MAX_EDGE=16384;
export type Tile={fullWidth:number;fullHeight:number;col:number;row:number};

// Render a small overlap to let the image sampler read across tile boundaries.
export function tileBounds({fullWidth,fullHeight,col,row}:Tile){
  const left=col*TILE_SIZE,top=row*TILE_SIZE;
  const x=Math.max(0,left-BLEED),y=Math.max(0,top-BLEED);
  if(![fullWidth,fullHeight,col,row].every(Number.isInteger)||fullWidth>MAX_EDGE||fullHeight>MAX_EDGE||
    col<0||row<0||left>=fullWidth||top>=fullHeight)throw Error("Invalid PDF tile");
  return {x,y,fullWidth,fullHeight,left,top,
    width:Math.min(fullWidth,left+TILE_SIZE+BLEED)-x,height:Math.min(fullHeight,top+TILE_SIZE+BLEED)-y};
}
