import {readFile} from 'node:fs/promises';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {registerCommonDeskTools,compatibleRequest} from './common-desk-tools';
import {desktopConnections,desktopRequestFactory} from './desktop-connection';
import {registerAssetTools} from './asset-tools';
import {registerDeskFileTools} from './desk-file-tools';
import {registerPdfTools} from './pdf-tools';
import {registerHelpTools} from './help-tools';
import {registerStampTools} from './stamp-tools';
import {registerPropTools} from './prop-tools';

const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const mcp=new McpServer({name:'tabletop-desktop',version},{instructions:'Desktop Edition prototype. Open the desktop application independently. Use desk_connections and pass its exact deskId. Tools for desk contents share Browser Edition schemas and implementation. Browser launch, pairing, LAN, bell and sharing tools are not exposed in this prototype. Stopping this adapter never closes the application or discards its desk.'});
const forDesk=desktopRequestFactory();
mcp.registerTool('desk_connections',{description:'List the desk in the running Desktop Edition. No manual URL or pairing is needed. Start the application first.',inputSchema:{},annotations:{readOnlyHint:true,openWorldHint:false}},async()=>({content:[{type:'text',text:JSON.stringify(await desktopConnections())}]}));
registerCommonDeskTools(mcp,forDesk);
registerHelpTools(mcp);registerStampTools(mcp);registerPropTools(mcp);
registerAssetTools(mcp,id=>{const request=forDesk(id);return payload=>compatibleRequest(request,payload);});
registerDeskFileTools(mcp,forDesk);
registerPdfTools(mcp,id=>{const request=forDesk(id);return payload=>compatibleRequest(request,payload);});
await mcp.connect(new StdioServerTransport());
let closing=false;
async function shutdown(){if(closing)return;closing=true;await mcp.close();}
process.stdin.on('end',()=>void shutdown());process.on('SIGINT',()=>void shutdown());process.on('SIGTERM',()=>void shutdown());
