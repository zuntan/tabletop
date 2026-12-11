import {MIN_DESK_ZOOM,MAX_DESK_ZOOM} from './camera-zoom';
import type { DeskObject } from './model';
import { bounds } from './geometry';
import { labelVisualBounds } from './label-description';
import {connectedObjectForView} from './connector-view';

/** Fit visual bounds without changing objects; leave room for the floating view controls. */
export function fittedCamera(objects: DeskObject[], width: number, height: number, descriptionsVisible = true, mode:'all'|'width'='all',scene:DeskObject[]=objects) {
  if (!objects.length || width <= 0 || height <= 0) return null;
  const availableWidth = Math.max(1, width - 100), availableHeight = Math.max(1, height - 130);
  function extent(zoom: number) {
    const boxes = objects.map(object => object.type === 'label' ? labelVisualBounds(object, descriptionsVisible, zoom) : bounds(mode==='width'?connectedObjectForView(object,scene,zoom):object));
    return { minX: Math.min(...boxes.map(box => box.x)), minY: Math.min(...boxes.map(box => box.y)),
      maxX: Math.max(...boxes.map(box => box.x + box.width)), maxY: Math.max(...boxes.map(box => box.y + box.height)) };
  }
  let { minX, minY, maxX, maxY } = extent(1);
  const maxZoom=mode==='width'?MAX_DESK_ZOOM:2;
  const fits=(box:ReturnType<typeof extent>,z:number)=>(box.maxX-box.minX)*z<=availableWidth&&(mode==='width'||(box.maxY-box.minY)*z<=availableHeight);
  let zoom = Math.max(MIN_DESK_ZOOM, Math.min(maxZoom, availableWidth / Math.max(1, maxX - minX), mode==='width'?Infinity:availableHeight / Math.max(1, maxY - minY)));
  if (objects.some(object => object.type === 'label')||mode==='width'&&scene.some(object=>object.type==='label')) {
    let low = MIN_DESK_ZOOM, high = maxZoom;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2, box = extent(mid);
      if (fits(box,mid)) low = mid;
      else high = mid;
    }
    const full = extent(maxZoom);
    zoom = fits(full,maxZoom) ? maxZoom : low;
    ({ minX, minY, maxX, maxY } = extent(zoom));
  }
  return {
    x: width / 2 - (minX + maxX) / 2 * zoom,
    y: mode==='width'?Math.min(50,Math.max(0,(height-30)/2))-minY*zoom:Math.max(0, (height - 30) / 2) - (minY + maxY) / 2 * zoom,
    zoom,
  };
}
