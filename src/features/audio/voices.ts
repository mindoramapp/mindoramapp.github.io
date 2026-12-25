// Which voice reads the summary: Mindora's own (naturalVoice.ts) or one of the browser's. Browsers
// say little about theirs, so how natural one sounds and whether it is a woman or a man come from
// the names in use.
export type Gender = "female" | "male";

export interface VoicePreference {
  gender: Gender;
  /** Use the device's voice, which needs no download. */
  device: boolean;
}

const KEY = "mindora-audio-voice";

export function loadVoicePreference(): VoicePreference {
  // Someone saving mobile data doesn't get the download unless they ask for it.
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const initial: VoicePreference = { gender: "female", device: saving === true };
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    return {
      gender: saved?.gender === "male" ? "male" : "female",
      device: typeof saved?.device === "boolean" ? saved.device : initial.device,
    };
  } catch {
    return initial;
  }
}

export function saveVoicePreference(preference: VoicePreference) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(preference));
  } catch {
    // Storage blocked: the choice lasts while the player is open.
  }
}

const natural = (name: string): SpeechSynthesisVoice => ({
  name,
  lang: "pt-BR",
  localService: true,
  default: false,
  voiceURI: name,
});
export const NATURAL_VOICES: Record<Gender, SpeechSynthesisVoice> = {
  female: natural("Mindora mulher"),
  male: natural("Mindora homem"),
};
export const isNatural = (voice: SpeechSynthesisVoice | null) =>
  voice === NATURAL_VOICES.female || voice === NATURAL_VOICES.male;

const FEMALE =
  /(?<!\p{L})(female\d*|feminin[ao]|mulher|francisca|maria|helo[ií]sa|thalita|let[ií]cia|manuela|giovanna|brenda|elza|leila|yara|camila|vit[oó]ria|luciana|fernanda|joana|catarina|raquel|in[eê]s|flo|sandy|shelley|grandma)(?!\p{L})/iu;
const MALE =
  /(?<!\p{L})(male\d*|masculin[ao]|homem|ant[oô]nio|daniel|felipe|f[aá]bio|humberto|j[uú]lio|nicolau|val[eé]rio|donato|h[eé]lio|duarte|joaquim|ricardo|crist[iî]ano|eddy|reed|rocko|grandpa)(?!\p{L})/iu;

const isEspeak = (name: string) => /espeak/i.test(name);

export function genderOf(voice: SpeechSynthesisVoice): Gender | null {
  const { name } = voice;
  // eSpeak lists a hundred variants with people's names that all sound like its (male) base voice.
  if (isEspeak(name)) return /\+female\d/i.test(name) ? "female" : "male";
  if (FEMALE.test(name)) return "female";
  return MALE.test(name) ? "male" : null;
}

function naturalness(voice: SpeechSynthesisVoice): number {
  const { name } = voice;
  if (isEspeak(name)) return /\+/.test(name) ? 1 : 2;
  // Apple's old synthetic voices.
  if (/\b(eddy|flo|sandy|shelley|reed|rocko|grandma|grandpa)\b/i.test(name)) return 3;
  return /natural|neural|premium|enhanced|aprimorad|siri/i.test(name) ? 5 : 4;
}

/** Some Android versions report "pt_BR". */
export const languageOf = (voice: SpeechSynthesisVoice) =>
  voice.lang.replace("_", "-").toLowerCase();
/** Effects and people's names over eSpeak; only its base and "female" variants are of use. */
const isNoise = (voice: SpeechSynthesisVoice) =>
  isEspeak(voice.name) && /\+/.test(voice.name) && !/\+female\d/i.test(voice.name);

/** The device's own voices in Portuguese; those that send the text to a server stay out. */
export function deviceVoices(voices: SpeechSynthesisVoice[]) {
  const found = voices.filter(
    (voice) =>
      voice.localService === true &&
      !isNatural(voice) &&
      /^pt(-|$)/.test(languageOf(voice)) &&
      !isNoise(voice),
  );
  const brazilian = found.filter((voice) => languageOf(voice) === "pt-br");
  return brazilian.length ? brazilian : found;
}

/** Mindora's voice of that gender, or the device's most natural (of that gender, if there is). */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  { gender, device }: VoicePreference = { gender: "female", device: false },
): SpeechSynthesisVoice | null {
  const own = NATURAL_VOICES[gender];
  if (!device && voices.includes(own)) return own;
  const usable = deviceVoices(voices);
  const wanted = usable.filter((voice) => genderOf(voice) === gender);
  const score = (voice: SpeechSynthesisVoice) => naturalness(voice) + (voice.default ? 0.5 : 0);
  return (wanted.length ? wanted : usable).sort((a, b) => score(b) - score(a))[0] ?? null;
}
