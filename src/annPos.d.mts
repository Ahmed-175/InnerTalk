export interface AnchorRect { top: number; bottom: number; left: number; right: number }
export interface AnnMenuPosition {
  top: number; left: number; width: number; maxHeight: number;
  placement: 'below' | 'above';
}
export declare function computeAnnotationMenuPosition(
  rect: AnchorRect,
  viewport: { width: number; height: number },
  rtl: boolean,
  menuWidth?: number,
  preferredHeight?: number,
): AnnMenuPosition;
declare const annPos: { computeAnnotationMenuPosition: typeof computeAnnotationMenuPosition };
export default annPos;
