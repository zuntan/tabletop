/** Preserve UTF-16 pairs when limiting a preview without changing its source. */
export function textPrefix(text:string,end:number){
 const cut=Math.max(0,Math.min(text.length,end));
 return text.slice(0,cut>0&&/[\uD800-\uDBFF]/.test(text[cut-1])&&/[\uDC00-\uDFFF]/.test(text[cut]??'')?cut-1:cut);
}
