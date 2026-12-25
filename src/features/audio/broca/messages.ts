export interface VoiceRequest {
  text: string;
  male: boolean;
  rate: number;
}

export type VoiceAnswer =
  | { type: "progress"; part: number }
  | { type: "ready" }
  | { type: "samples"; samples: Float32Array<ArrayBuffer> }
  | { type: "failed"; reason: string };
