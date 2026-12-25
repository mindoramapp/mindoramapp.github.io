// Which of the browser's voices reads the summary. Browsers say little about a voice, so how
// natural it sounds and whether it is a woman or a man come from the names in use.
export type Gender = "female" | "male";

export interface VoicePreference {
  gender: Gender | null;
  /**
   * Voices the browser runs on a server (Google's in Chrome, Microsoft's in Edge). They are free
   * and sound better, but the text leaves the device, so the person has to turn them on.
   */
  online: boolean;
}

const KEY = "mindora-audio-voice";
const DEFAULT: VoicePreference = { gender: null, online: false };

export function loadVoicePreference(): VoicePreference {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    return {
      gender: saved?.gender === "female" || saved?.gender === "male" ? saved.gender : null,
      online: saved?.online === true,
    };
  } catch {
    return DEFAULT;
  }
}

export function saveVoicePreference(preference: VoicePreference) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(preference));
  } catch {
    // Storage blocked: the choice lasts while the player is open.
  }
}

const FEMALE =
  /\b(female\d*|feminin[ao]|mulher|google portugu[eê]s|francisca|maria|helo[ií]sa|thalita|let[ií]cia|manuela|giovanna|brenda|elza|leila|yara|camila|vit[oó]ria|luciana|fernanda|joana|catarina|raquel|in[eê]s|flo|sandy|shelley|grandma)\b/i;
const MALE =
  /\b(male\d*|masculin[ao]|homem|ant[oô]nio|daniel|felipe|f[aá]bio|humberto|j[uú]lio|nicolau|val[eé]rio|donato|h[eé]lio|duarte|joaquim|ricardo|crist[iî]ano|eddy|reed|rocko|grandpa)\b/i;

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
  if (/natural|neural|premium/i.test(name)) return 7;
  if (/enhanced|aprimorad|siri/i.test(name)) return 6;
  return voice.localService ? 4 : 5;
}

/** Some Android versions report "pt_BR". */
export const languageOf = (voice: SpeechSynthesisVoice) =>
  voice.lang.replace("_", "-").toLowerCase();
const isPortuguese = (voice: SpeechSynthesisVoice) => /^pt(-|$)/.test(languageOf(voice));
const isBrazilian = (voice: SpeechSynthesisVoice) => languageOf(voice) === "pt-br";
/** Effects and people's names over eSpeak; only its base and "female" variants are of use. */
const isNoise = (voice: SpeechSynthesisVoice) =>
  isEspeak(voice.name) && /\+/.test(voice.name) && !/\+female\d/i.test(voice.name);

export function usableVoices(voices: SpeechSynthesisVoice[], online: boolean) {
  const found = voices.filter(
    (voice) => (voice.localService === true || online) && isPortuguese(voice) && !isNoise(voice),
  );
  const brazilian = found.filter(isBrazilian);
  return brazilian.length ? brazilian : found;
}

/** The most natural voice for the preference; without one of that gender, the most natural. */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  preference: VoicePreference = DEFAULT,
): SpeechSynthesisVoice | null {
  const usable = usableVoices(voices, preference.online);
  const wanted = usable.filter((voice) => genderOf(voice) === preference.gender);
  const score = (voice: SpeechSynthesisVoice) => naturalness(voice) + (voice.default ? 0.5 : 0);
  return (
    [...(preference.gender && wanted.length ? wanted : usable)].sort(
      (a, b) => score(b) - score(a),
    )[0] ?? null
  );
}

/** What there is to choose from on this device. */
export interface VoiceOffer {
  female: boolean;
  male: boolean;
  /** Whether the browser has a Portuguese voice on a server, on or off. */
  online: boolean;
}

export function voiceOffer(voices: SpeechSynthesisVoice[], online: boolean): VoiceOffer {
  const genders = usableVoices(voices, online).map(genderOf);
  return {
    female: genders.includes("female"),
    male: genders.includes("male"),
    online: voices.some((voice) => !voice.localService && isPortuguese(voice)),
  };
}
