export interface ChapterLike { id: string; start_message_id: string; title: string }
export interface ChapterSection<M = { id: string }> { chapter: ChapterLike | null; messages: M[]; count: number }
export declare function chapterSections<M>(messages: M[], chapters?: ChapterLike[] | null): ChapterSection<M>[];
declare const chapters: { chapterSections: typeof chapterSections };
export default chapters;
