import {native} from './desktop-host';
import {MAX_DESK_BYTES,TRANSFER_CHUNK_BYTES} from './data-limits';

// File paths stay in the requesting MCP bridge. This command is scoped to an
// active, approved editor request. Both hosts enforce lengths and ordering.
export function desktopTransfer(id:number,check:()=>Promise<void>){
  const headers=(offset:number)=>({'tabletop-id':String(id),'tabletop-offset':String(offset)});
  const validate=(size:number)=>{
    if(!Number.isSafeInteger(size)||size<1||size>MAX_DESK_BYTES)throw Error('Invalid desktop transfer size');
  };
  return {
    async receive(size:number){
      validate(size);
      const bytes=new Uint8Array(size);
      for(let offset=0;offset<size;offset+=TRANSFER_CHUNK_BYTES){
        await check();
        const n=Math.min(size-offset,TRANSFER_CHUNK_BYTES);
        const part=await native().core.invoke<ArrayBuffer>('agent_transfer',{},{
          headers:{...headers(offset),'tabletop-pull':String(n)}
        });
        if(!(part instanceof ArrayBuffer)||part.byteLength!==n)throw Error('Incomplete desk file');
        bytes.set(new Uint8Array(part),offset);
      }
      await check();
      return bytes;
    },
    async send(bytes:Uint8Array){
      validate(bytes.length);
      for(let offset=0;offset<bytes.length;offset+=TRANSFER_CHUNK_BYTES){
        await check();
        await native().core.invoke('agent_transfer',bytes.subarray(offset,offset+TRANSFER_CHUNK_BYTES),{headers:headers(offset)});
      }
      await check();
    }
  };
}
