const encoder=new TextEncoder();
/** Native titles and filesystem basenames have byte limits, unlike card prose. */
export function utf8Label(value:string,maxBytes:number){
 if(encoder.encode(value).length<=maxBytes)return value;
 let result='',used=0;for(const char of value){const size=encoder.encode(char).length;if(used+size>maxBytes-3)break;result+=char;used+=size;}return result+'…';
}
export function previewTitle(value:string){return utf8Label(value.replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim()||'Tabletop',512);}
export function previewFilename(value:string,extension:string){
 const aliases=extension==='jpg'?['jpg','jpeg']:[extension];let name=value.replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g,'_').trim();
 for(const ext of aliases)if(name.toLowerCase().endsWith('.'+ext)){name=name.slice(0,-ext.length-1);break;}
 name=utf8Label(name,200).replace(/[. ]+$/,'')||'Tabletop';return name+'.'+extension;
}
