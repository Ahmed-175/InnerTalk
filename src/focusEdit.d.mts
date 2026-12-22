export interface FocusItem {
  key: string; ar: string; en: string; hints: string;
  kind: 'prefix' | 'prefix-lines' | 'prefix-lines-numbered' | 'wrap' | 'insert';
  text?: string; before?: string; after?: string; placeholder?: string; caretOffset?: number;
}
export interface SlashState { query: string; start: number }
export interface EditResult { text: string; caret: number; selEnd?: number }
export declare const FOCUS_ITEMS: FocusItem[];
export declare function detectSlash(text: string, caret: number): SlashState | null;
export declare function filterFocusItems(query: string): FocusItem[];
export declare function applyFocusItem(text: string, selStart: number, selEnd: number, key: string): EditResult;
export declare function applySlash(text: string, caretPos: number, slash: SlashState, key: string): EditResult;
declare const focusEdit: {
  FOCUS_ITEMS: typeof FOCUS_ITEMS; detectSlash: typeof detectSlash;
  filterFocusItems: typeof filterFocusItems; applyFocusItem: typeof applyFocusItem; applySlash: typeof applySlash;
};
export default focusEdit;
