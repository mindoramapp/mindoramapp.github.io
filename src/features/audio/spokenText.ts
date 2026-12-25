// Turns what is written on a balloon or note into something that sounds right when read aloud:
// no formatting marks, HTML, emojis or raw addresses, and symbols said in words.
import { plainText } from "@/features/editor/richText";

/** One utterance; browsers cut long ones short. */
export const MAX_UTTERANCE = 160;
/** Long texts are read in pieces of this size, so a pasted book never stalls the page. */
const MAX_INPUT = 1000;

const HTML_TAG =
  /<\/?(?:b|i|u|s|p|br|hr|div|span|strong|em|sub|sup|ul|ol|li|a|h[1-6]|code|pre)(?:\s[^<>]*)?\/?>/gi;
const URL = /\b(?:https?:\/\/|www\.)[^\s<>]+/gi;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f/gu;
const KEYCAP = /[\d#*]\ufe0f?\u20e3/gu;

const SYMBOLS: [RegExp, string][] = [
  [/\s*(?:<?[-=]+>|[→⇒←↔⇔➜])\s*/g, ", "],
  [/\s*(?:≤|<=)\s*/g, " menor ou igual a "],
  [/\s*(?:≥|>=)\s*/g, " maior ou igual a "],
  [/\s*=\s*/g, " igual a "],
  [/\s+\+\s+/g, " mais "],
  [/\s*×\s*/g, " vezes "],
  [/²/g, " ao quadrado"],
  [/³/g, " ao cubo"],
];

const ABBREVIATIONS: [RegExp, string][] = (
  [
    ["p\\. ?ex\\.", "por exemplo"],
    ["ex\\.:?", "exemplo:"],
    ["obs\\.:?", "observação:"],
    ["séc\\.", "século"],
    ["a\\. ?C\\.", "antes de Cristo"],
    ["d\\. ?C\\.", "depois de Cristo"],
    ["n[º°]", "número"],
    ["vs\\.?", "versus"],
  ] as const
).map(([short, long]) => [new RegExp(`(?<![\\p{L}\\d/])${short}(?=\\s|\\d|$)`, "giu"), long]);

const domainOf = (url: string) =>
  url
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .split(/[/?#:]/)[0]
    .replace(/[.,;)]+$/, "");

/** A text of up to MAX_INPUT as it should be said; empty when nothing in it can be read aloud. */
export function spoken(raw: string): string {
  let text = raw
    .replace(HTML_TAG, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(URL, (url) => `link para ${domainOf(url)}`);
  text = plainText(text);
  for (const [symbol, words] of SYMBOLS) text = text.replace(symbol, words);
  text = text
    .replace(KEYCAP, " ")
    .replace(EMOJI, " ")
    // Subscripts are read as plain digits: CO₂ -> CO2.
    .replace(/[₀-₉]/g, (digit) => String(digit.charCodeAt(0) - 0x2080));
  for (const [short, long] of ABBREVIATIONS) text = text.replace(short, long);
  text = text
    .replace(/^[\s\-*•▪◦–#>]+/, "")
    .replace(/[•▪◦*_~`|\\]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,:]),/g, "$1")
    .replace(/[,;:.\s]+$/, "")
    .trim();
  return /[\p{L}\d]/u.test(text) ? text : "";
}

const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d"“])/u);

/** Splits at spaces into pieces of up to `max`; a word longer than that is cut. */
function pieces(text: string, max: number): string[] {
  const found: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const space = rest.lastIndexOf(" ", max);
    const end = space > 0 ? space : max;
    found.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  return rest ? [...found, rest] : found;
}

/** `spoken` for a text of any size. */
export const spokenPassage = (raw: string) =>
  pieces(raw.trim(), MAX_INPUT).map(spoken).filter(Boolean).join(" ");

/** Closes a sentence, so the voice pauses after it. */
export const closed = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** Splits a passage into utterances: at sentence ends, then commas, then spaces, as needed. */
export function utterancesOf(text: string): string[] {
  const parts = sentencesOf(text).flatMap((sentence) =>
    sentence.length <= MAX_UTTERANCE
      ? [sentence]
      : sentence.split(/(?<=[,;:])\s+/).flatMap((part) => pieces(part, MAX_UTTERANCE)),
  );
  const utterances: string[] = [];
  for (const piece of parts) {
    const last = utterances.at(-1);
    if (last && last.length + piece.length + 1 <= MAX_UTTERANCE)
      utterances[utterances.length - 1] = `${last} ${piece}`;
    else utterances.push(piece);
  }
  return utterances;
}
