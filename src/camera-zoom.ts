/** Shared limits for the desk view (image/doodle editors have independent zoom). */
export const MIN_DESK_ZOOM = 0.01;
export const MAX_DESK_ZOOM = 8;
export const clampDeskZoom = (zoom:number) => Math.max(MIN_DESK_ZOOM,Math.min(MAX_DESK_ZOOM,zoom));
export function zoomCaption(zoom:number){
 const percent=Math.round(zoom*1000)/10;
 return `${percent<10?percent.toFixed(1):Math.round(percent)}%`;
}
