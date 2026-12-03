import {z} from 'zod';

export const TEXT_LIST_LIMIT=200;
export const TEXT_LIST_COUNT=3;
const listNumber=z.number().int().min(1).max(TEXT_LIST_COUNT);
export const textListGetFields={listNumber:listNumber.optional()};
export const textListGetSchema=z.object(textListGetFields).strict();
export type TextListGetInput=z.infer<typeof textListGetSchema>;
export const textListReadFields={ids:z.array(z.string().min(1).max(100)).min(1).max(TEXT_LIST_LIMIT)};
export const textListSetFields={
  action:z.enum(['set','clear']),
  listNumber,
  title:z.string().trim().min(1).max(200).optional(),
  items:z.array(z.object({id:z.string().min(1).max(100),start:z.number().int().nonnegative(),
    end:z.number().int().nonnegative(),contentToken:z.string().uuid()}).strict()).max(TEXT_LIST_LIMIT).optional(),
};
export const textListSetSchema=z.object(textListSetFields).strict().superRefine((value,ctx)=>{
  const fail=(message:string)=>ctx.addIssue({code:'custom',message});
  if(value.action==='clear'){if(value.title!==undefined||value.items!==undefined)fail('clear accepts no title or items');}
  else{
    if(value.title===undefined||value.items===undefined)fail('set requires title and items');
    if(value.items?.some(item=>item.end<=item.start))fail('ranges must be nonempty with start < end');
  }
});
export type TextListInput=z.infer<typeof textListSetSchema>;
