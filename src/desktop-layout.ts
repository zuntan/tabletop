import {z} from 'zod';
const panel=z.enum(['tools','inspector','search','alignment']);
const tab=z.enum(['','inspector:properties','inspector:objects','inspector:history','tools','alignment','search']);
const dock=z.object({
 edge:z.enum(['top','bottom','left','right']),
 hidden:z.boolean(),collapsed:z.boolean(),restoreFloating:z.boolean()
});
const corner=z.enum(['top-left','bottom-right']);
const layout=z.object({
 docks:z.object({
  panels:z.partialRecord(panel,dock),
  left:tab,right:tab
 }),
 groups:z.array(z.object({members:z.array(panel).min(1).max(3),activeTab:tab})).max(4),
 overview:z.object({corner,last:z.enum(['top-left','bottom-right','float']),placement:z.enum(['top-left','bottom-right','float','hidden'])})
}).refine(value=>{
 const members=value.groups.flatMap(g=>g.members);
 return new Set(members).size===members.length&&
  !value.groups.some(g=>g.members.length>1&&g.members.includes('tools'))&&
  !members.some(id=>value.docks.panels[id]?.hidden);
});
export type DesktopLayout=z.infer<typeof layout>;
export function readDesktopLayout(data:unknown){
 const parsed=layout.safeParse(data);
 return parsed.success?parsed.data:undefined;
}
