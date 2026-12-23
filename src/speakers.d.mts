export interface SpeakerLike {
  id: string; name: string; name_ar?: string | null; color: string;
  is_primary?: number; isPrimary?: boolean; sort_order?: number; created_at?: string;
}
export interface MessageLike {
  sender?: string; speaker_id?: string | null; speakerId?: string | null;
}
export declare const MAX_SPEAKERS: number;
export declare const SPEAKER_PALETTE: string[];
export declare const FALLBACK_SPEAKERS: SpeakerLike[];
export declare function speakerList(speakers?: SpeakerLike[] | null): SpeakerLike[];
export declare function speakerDisplayName(speaker: SpeakerLike | null | undefined, en: boolean): string;
export declare function speakerForMessage(message: MessageLike | null | undefined, speakers?: SpeakerLike[] | null): SpeakerLike;
export declare function isPrimarySpeaker(speaker: SpeakerLike | null | undefined): boolean;
export declare function speakerTint(color: string | undefined, alpha?: string): string;
export declare function nextSpeakerColor(speakers?: SpeakerLike[] | null): string;
declare const speakers: {
  MAX_SPEAKERS: typeof MAX_SPEAKERS; SPEAKER_PALETTE: typeof SPEAKER_PALETTE; FALLBACK_SPEAKERS: typeof FALLBACK_SPEAKERS;
  speakerList: typeof speakerList; speakerDisplayName: typeof speakerDisplayName; speakerForMessage: typeof speakerForMessage;
  isPrimarySpeaker: typeof isPrimarySpeaker; speakerTint: typeof speakerTint; nextSpeakerColor: typeof nextSpeakerColor;
};
export default speakers;
