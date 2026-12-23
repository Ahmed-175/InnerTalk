export interface ChapterLike { id: string; start_message_id: string; title?: string }
export interface MessageLike { id: string }
export declare function orderedChapters<T extends ChapterLike>(chapters: T[] | undefined | null, messages: MessageLike[] | undefined | null): T[];
export declare function chapterByStartMessage<T extends ChapterLike>(chapters: T[] | undefined | null): Map<string, T>;
export declare function markerFraction(index: number, total: number): number;
export declare function activeChapterIndex(ordered: ChapterLike[] | undefined | null, messages: MessageLike[] | undefined | null, firstVisibleIndex: number): number;
export declare function chapterPosition(chapter: ChapterLike | undefined | null, messages: MessageLike[] | undefined | null): { index: number; total: number };
declare const chapters: {
  orderedChapters: typeof orderedChapters;
  chapterByStartMessage: typeof chapterByStartMessage;
  markerFraction: typeof markerFraction;
  activeChapterIndex: typeof activeChapterIndex;
  chapterPosition: typeof chapterPosition;
};
export default chapters;
