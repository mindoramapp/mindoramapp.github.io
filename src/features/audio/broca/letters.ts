// What the tiny-broca voice reads: letters and the stressed syllable of each word, after writing
// numbers, acronyms and foreign words the way a Brazilian says them. See README.md.
import words from "./words.json";

const LOANWORDS: Record<string, string> = words.loanwords;
const ACRONYMS: Record<string, string> = words.acronyms;
const FEMININE = new Set(words.feminine);
const MASCULINE_A = new Set(words.masculineA);

const SYMBOLS = [
  ...["<pad>", "<bos>", "<eos>", "<sp>", "<unk>"],
  ...[",", ".", "?", "!", ";", ":", '"', "'", "(", ")", "—", "…", "-"],
  ..."abcdefghijklmnopqrstuvwxyzàáâãçéêíóôõúüũ",
];
const ID = new Map(SYMBOLS.map((symbol, index) => [symbol, index]));
const isLetter = (c: string) => /[a-zàáâãçéêíóôõúüũ]/.test(c);

// Numbers ------------------------------------------------------------------------------------

const UNITS =
  "zero um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove".split(
    " ",
  );
const TENS = " dez vinte trinta quarenta cinquenta sessenta setenta oitenta noventa".split(" ");
const HUNDREDS =
  " cento duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos".split(
    " ",
  );
const SCALES: [number, string, string][] = [
  [1e12, "trilhão", "trilhões"],
  [1e9, "bilhão", "bilhões"],
  [1e6, "milhão", "milhões"],
  [1e3, "mil", "mil"],
];
const ORDINAL_UNITS = " primeiro segundo terceiro quarto quinto sexto sétimo oitavo nono".split(
  " ",
);
const ORDINAL_TENS =
  " décimo vigésimo trigésimo quadragésimo quinquagésimo sexagésimo septuagésimo octogésimo nonagésimo".split(
    " ",
  );
const MONTHS =
  "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro".split(
    " ",
  );

function belowThousand(n: number): string {
  if (n === 100) return "cem";
  const parts: string[] = [];
  if (n >= 100) parts.push(HUNDREDS[Math.floor(n / 100)]);
  const rest = n % 100;
  if (rest >= 20) {
    parts.push(TENS[Math.floor(rest / 10)]);
    if (rest % 10) parts.push(UNITS[rest % 10]);
  } else if (rest) parts.push(UNITS[rest]);
  return parts.join(" e ");
}

function feminine(text: string): string {
  const parts = text.split(" ");
  const last = parts.map((word) => /^(m|b|tr)ilh(ão|ões)$/.test(word)).lastIndexOf(true);
  return parts
    .map((word, index) => {
      if (index <= last) return word;
      if (word === "um") return "uma";
      return word === "dois" ? "duas" : word.replace(/entos$/, "entas");
    })
    .join(" ");
}

export function numberWords(value: number, isFeminine = false): string {
  let n = value;
  if (n < 1000)
    return isFeminine ? feminine(belowThousand(n) || "zero") : belowThousand(n) || UNITS[0];
  const parts: string[] = [];
  for (const [scale, one, many] of SCALES) {
    if (n < scale) continue;
    const count = Math.floor(n / scale);
    n %= scale;
    if (scale === 1000 && count === 1) parts.push("mil");
    else parts.push(`${numberWords(count)} ${count === 1 ? one : many}`);
    let group = n;
    while (group && group % 1000 === 0) group /= 1000;
    if (n && (group < 100 || (group < 1000 && group % 100 === 0))) parts.push("e");
  }
  if (n) parts.push(belowThousand(n));
  const text = parts.join(" ");
  return isFeminine ? feminine(text) : text;
}

function ordinalWords(n: number, isFeminine: boolean): string {
  if (n >= 100) return numberWords(n, isFeminine);
  const parts = [ORDINAL_TENS[Math.floor(n / 10)], ORDINAL_UNITS[n % 10]].filter(Boolean);
  return parts.map((word) => (isFeminine ? word.replace(/o$/, "a") : word)).join(" ");
}

function isFeminineNoun(noun: string): boolean {
  const word = noun.toLowerCase();
  if (FEMININE.has(word)) return true;
  if (MASCULINE_A.has(word)) return false;
  return /([çs]ão|[çs]ões|dades?|gens?|gem|ices?|ezas?|uras?|[âê]ncias?|ises?|tudes?|triz(es)?|as?|ãs?)$/.test(
    word,
  );
}

const NUMBER = "\\d{1,3}(?:\\.\\d{3})+|\\d+";
const valueOf = (digits: string) => Number(digits.replace(/\./g, ""));
/** Too long to be a quantity (a code, a phone number): said digit by digit. */
const integer = (digits: string, isFeminine = false) =>
  digits.length > 15 || /^0\d/.test(digits)
    ? [...digits.replace(/\D/g, "")].map((digit) => UNITS[Number(digit)]).join(" ")
    : numberWords(valueOf(digits), isFeminine);

function decimal(whole: string, fraction: string): string {
  const zeros = /^0*/.exec(fraction)![0].length;
  const rest = fraction.slice(zeros);
  return [
    integer(whole),
    "vírgula",
    ...Array(zeros).fill("zero"),
    rest && numberWords(Number(rest)),
  ]
    .filter(Boolean)
    .join(" ");
}

const LETTER_NAMES: Record<string, string> = Object.fromEntries(
  "a:á b:bê c:cê d:dê e:é f:éfe g:gê h:agá i:i j:jota k:cá l:éle m:eme n:ene o:ó p:pê q:quê r:érre s:ésse t:tê u:u v:vê w:dáblio x:xis y:ípsilon z:zê"
    .split(" ")
    .map((pair) => pair.split(":")),
);

// Roman numerals -----------------------------------------------------------------------------

const ROMAN =
  /(?<![\p{L}\d])(?=[MDCLXVI])M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})(?![\p{L}\d])/gu;
const ROMAN_VALUES: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
const ROMAN_CARDINAL =
  /(?:^|[^\p{L}])(?:séculos?|capítulos?|volume|parte|ato|livro|tomo|fase|título|anexo|nível|classe|seção|bloco|módulo|temporada|edição|cap|vol|sec|séc)\.?\s+$/iu;
const QUEENS =
  /(?:^|[^\p{L}])(?:Isabel|Elizabeth|Elisabete|Maria|Vitória|Catarina|Cristina|Leonor|Beatriz|Joana|Teresa|Carlota|Ana|Margarida)\s+$/u;
const KINGS =
  /(?:^|[^\p{L}])(?:Pedro|João|Paulo|Bento|Pio|Leão|Lu[ií][sz]|Henrique|Carlos|Fernando|Fel?ipe|Filipe|Afonso|Mano?uel|Manoel|Jorge|Eduardo|Guilherme|Napoleão|Ricardo|Gregório|Inocêncio|Clemente|Urbano|Alexandre|Constantino|Frederico|Francisco|José|Sisto|Nicolau|Bonifácio)\s+$/u;

function roman(text: string): string {
  return text.replace(ROMAN, (numeral, offset: number) => {
    if (!numeral) return numeral;
    const digits = [...numeral].map((c) => ROMAN_VALUES[c]);
    const value = digits.reduce((sum, d, i) => sum + (digits[i + 1] > d ? -d : d), 0);
    const before = text.slice(0, offset);
    const queen = QUEENS.test(before);
    if (ROMAN_CARDINAL.test(before)) return numberWords(value);
    if ((queen || KINGS.test(before)) && value <= 30)
      return value <= 10 ? ordinalWords(value, queen) : numberWords(value);
    const after = /^\s+(\p{Lu}\p{L}*)/u.exec(text.slice(offset + numeral.length));
    if (after && numeral.length > 1 && value <= 100)
      return ordinalWords(value, isFeminineNoun(after[1]));
    return numeral;
  });
}

// Acronyms and foreign words -----------------------------------------------------------------

const ONSETS = /^(?:[pbtdcgfv]r|[pbcgf]l|[cln]h)$/;
const spell = (word: string) => [...word.toLowerCase()].map((c) => LETTER_NAMES[c] ?? "").join(" ");

/** Whether an acronym is said as a word (NASA) instead of letter by letter (CPF). */
function pronounceable(word: string): boolean {
  if (word.length <= 2 || !/[aeiou]/.test(word)) return false;
  for (const { 0: cluster, index } of word.matchAll(/[^aeiou]+/g)) {
    const fine =
      index === 0
        ? cluster.length === 1 || ONSETS.test(cluster)
        : index + cluster.length === word.length
          ? /^[srlnmxz]$/.test(cluster)
          : cluster.length === 1 ||
            ONSETS.test(cluster) ||
            /^[srlnmxz].$/.test(cluster) ||
            (/^[srlnmxz]/.test(cluster) && ONSETS.test(cluster.slice(1)));
    if (!fine) return false;
  }
  return true;
}

function acronym(token: string): string {
  if (ACRONYMS[token]) return ACRONYMS[token];
  const core = /[A-Z]s$/.test(token) ? token.slice(0, -1) : token;
  const plural = core === token ? "" : "s";
  if (ACRONYMS[core]) return ACRONYMS[core] + plural;
  const said = /\d/.test(core)
    ? core
        .match(/[A-Z]+|\d+/g)!
        .map((part) => (/\d/.test(part) ? integer(part) : spell(part)))
        .join(" ")
    : pronounceable(core.toLowerCase())
      ? core.toLowerCase()
      : spell(core);
  return said + plural;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LOANWORD = new RegExp(
  `(?<![\\p{L}\\d_'-])(${Object.keys(LOANWORDS)
    .sort((a, b) => b.length - a.length)
    .map(escaped)
    .join("|")})(s)?(?![\\p{L}\\d_-])(?!'\\p{L})`,
  "giu",
);

function isShouted(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  const capitals = letters.filter((c) => c !== c.toLowerCase());
  return capitals.length / letters.length > 0.6 && text.split(/\s+/).length >= 3;
}

// Text to letters ----------------------------------------------------------------------------

const re = (source: string, flags = "gu") => new RegExp(source, flags);
const START = "(?<![\\p{L}\\d_.,])";
const ORDINAL = re(`${START}(\\d{1,4})\\s?\\.?\\s?([ºª°])(?=\\s|$|[,.;:!?)])`);
const DATE = re(`${START}(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])`);
const TIME = re(`${START}(\\d{1,2})(?::(\\d{2})(?:\\s?h)?|\\s?h\\s?(\\d{2})?)(?![\\p{L}\\d:])`);
const MONEY = re(`(R\\$|US\\$|\\$|€)\\s?(${NUMBER})(?:,(\\d{2}))?(?!\\d)`);
const PERCENT = re(`${START}(${NUMBER})(?:,(\\d+))?\\s?%`);
const DEGREES = re(`${START}(${NUMBER})(?:,(\\d+))?\\s?°\\s?([CF])?(?!\\p{L})`);
const DECIMAL = re(`${START}(${NUMBER}),(\\d{1,6})(?!\\d)`);
const RANGE = re(`(?<![\\d.,/:-])(\\d{1,4})\\s?[-–—]\\s?(\\d{1,4})(?![\\d/:-])`);
const NEGATIVE = re(`(?<![\\p{L}\\d_])[-−](?=\\d)`);
const INTEGER = re(NUMBER);
const CURRENCY: Record<string, [string, string]> = {
  R$: ["real", "reais"],
  US$: ["dólar", "dólares"],
  $: ["dólar", "dólares"],
  "€": ["euro", "euros"],
};

/** The words said for a text, in lower case. */
export function spokenWords(raw: string): string {
  let text = raw
    .replace(ORDINAL, (_, n: string, sign: string) => ` ${ordinalWords(Number(n), sign === "ª")} `)
    .replace(/²/g, " ao quadrado")
    .normalize("NFKC")
    .replace(/[‘’‚‛`´]/g, "'")
    .replace(/[“”„‟«»]/g, '"')
    .replace(/[–―‒]/g, "—")
    .replace(/[‐‑]/g, "-")
    .replace(/\.{3}/g, "…");
  text = roman(text);
  const shouted = isShouted(text);
  text = text
    .replace(MONEY, (_, sign: string, whole: string, cents?: string) => {
      const value = valueOf(whole);
      const said = `${integer(whole)} ${CURRENCY[sign][value === 1 ? 0 : 1]}`;
      return ` ${said}${Number(cents) ? ` e ${numberWords(Number(cents))} centavos` : ""} `;
    })
    .replace(/(?<![\p{L}\d_'])[A-Z][A-Z0-9]{1,9}s?(?![\p{L}\d_'])/gu, (token) =>
      shouted && !ACRONYMS[token] ? token : ` ${acronym(token)} `,
    )
    .replace(DATE, (match, day: string, month: string, year?: string) => {
      const [d, m] = [Number(day), Number(month)];
      if (d < 1 || d > 31 || m < 1 || m > 12 || (!year && day.length + month.length < 4))
        return year ? match : ` ${integer(day)} barra ${integer(month)} `;
      const said = `${d === 1 ? "primeiro" : numberWords(d)} de ${MONTHS[m - 1]}`;
      return ` ${said}${year ? ` de ${integer(String(Number(year)))}` : ""} `;
    })
    .replace(TIME, (match, hour: string, a?: string, b?: string) => {
      const [h, minute] = [Number(hour), Number(a ?? b ?? 0)];
      if (h > 24 || minute > 59) return match;
      const hours = `${numberWords(h, true)} ${h === 1 ? "hora" : "horas"}`;
      return ` ${hours}${minute ? ` e ${numberWords(minute)}` : ""} `;
    })
    .replace(PERCENT, (_, whole: string, fraction?: string) => {
      return ` ${fraction ? decimal(whole, fraction) : integer(whole)} por cento `;
    })
    .replace(DEGREES, (_, whole: string, fraction?: string, scale?: string) => {
      const said = fraction ? decimal(whole, fraction) : integer(whole);
      const name = { C: " célsius", F: " fahrenheit" }[scale ?? ""] ?? "";
      return ` ${said} ${valueOf(whole) === 1 && !fraction ? "grau" : "graus"}${name} `;
    })
    .replace(RANGE, "$1 a $2")
    .replace(NEGATIVE, " menos ")
    .replace(DECIMAL, (_, whole: string, fraction: string) => ` ${decimal(whole, fraction)} `)
    .replace(INTEGER, (digits: string, offset: number, all: string) => {
      const noun = /^\s+(?:mil\s+)?(\p{L}+)/u.exec(all.slice(offset + digits.length))?.[1];
      const counts = noun && !/^(?:a|as|à|às|da|das|na|nas|para|era|foi|toda|cada)$/i.test(noun);
      return ` ${integer(digits, Boolean(counts) && isFeminineNoun(noun!))} `;
    })
    .replace(
      /(?<!\p{L})(classe|vitamina|letra|plano|tipo|grupo|fator|hepatite|bloco|item) ([AEIOU])(?!\p{L})/giu,
      (_, noun: string, letter: string) => `${noun} ${LETTER_NAMES[letter.toLowerCase()]}`,
    )
    .replace(/&/g, " e ")
    .replace(/(?<=\p{L})\s?\/\s?(?=\p{L})/gu, " ou ")
    .replace(/\+/g, " mais ")
    .replace(/=/g, " igual a ")
    .replace(/</g, " menor que ")
    .replace(/>/g, " maior que ")
    .replace(LOANWORD, (_, word: string, plural?: string) => {
      const said = LOANWORDS[word.toLowerCase()];
      return said + (plural && !said.endsWith("s") ? "s" : "");
    })
    .replace(/(?<![\p{L}'.])([B-DF-HJ-NP-TV-Z])(?![\p{L}'])/gu, (c) => ` ${spell(c)} `)
    .replace(/(?<![\p{L}'])[bcdfghjklmnpqrstvwxz]{2,6}(?![\p{L}'])/giu, (c) => ` ${spell(c)} `)
    .toLowerCase();
  return [...text]
    .map((c) => {
      if (ID.has(c) || c === " ") return c;
      if (/[[{]/.test(c)) return "(";
      if (/[\]}]/.test(c)) return ")";
      if (/[|•·]/.test(c)) return ",";
      const base = c.normalize("NFKD").replace(/\p{M}/gu, "");
      return [...base].every(isLetter) ? base : " ";
    })
    .join("")
    .replace(/y/g, "i")
    .replace(/([?!])[?!]+/g, "$1")
    .replace(/([,;:])[,;:]+/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.?!;:…)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .trim();
}

// Syllables and stress -----------------------------------------------------------------------

const VOWEL = /[aeiouyáàâãéêíóôõúüũ]/;
const CLITICS = new Set(
  "o a os as e de do da dos das em no na nos nas ao aos à às que se me te lhe lhes por pra pro pras pros com sem mas ou nem num numa".split(
    " ",
  ),
);
const CLUSTER = /^(?:[pbtdcgfvk]r|[pbcgftk]l|[cln]h|[qg][uü])$/;

/** Whether the vowel at `j` belongs to the syllable of the one before it. */
function isDiphthong(word: string, nucleus: boolean[], j: number): boolean {
  const [first, second, rest] = [word[j - 1], word[j], word.slice(j + 1)];
  if (/[ãõũ]/.test(first) && /[eo]/.test(second)) return true;
  if (!/[iuy]/.test(second) || first === second || rest.startsWith("nh")) return false;
  if (/^(?:rr|ss)/.test(rest)) return true;
  return !(/^[lmnrz]/.test(rest) && (rest.length === 1 || !nucleus[j + 2]));
}

function syllables(word: string): [number, number][] {
  const nucleus = [...word].map((c, i) => {
    if (!VOWEL.test(c)) return false;
    const beforeVowel = VOWEL.test(word[i + 1] ?? "");
    if (/[uü]/.test(c) && /[qg]/.test(word[i - 1] ?? "") && beforeVowel) return false;
    return !(c === "y" && i === 0 && beforeVowel);
  });
  const nuclei: [number, number][] = [];
  for (let i = 0; i < word.length;) {
    if (!nucleus[i]) {
      i += 1;
      continue;
    }
    const end = nucleus[i + 1] && isDiphthong(word, nucleus, i + 1) ? i + 2 : i + 1;
    nuclei.push([i, end]);
    i = end;
  }
  const starts = [0];
  for (let i = 1; i < nuclei.length; i += 1) {
    const start = nuclei[i][0];
    const consonants = start - nuclei[i - 1][1];
    const pair = consonants > 1 && CLUSTER.test(word.slice(start - 2, start));
    starts.push(start - (pair ? 2 : Math.min(consonants, 1)));
  }
  return starts.map((start, i) => [start, starts[i + 1] ?? word.length]);
}

function stressedSyllable(word: string): [number, number] {
  const spans = syllables(word);
  const last = spans[spans.length - 1];
  if (spans.length === 1 || word === "porque" || word === "porquê") return last;
  for (const mark of [/[áéíóúâêô]/, /[ãõũ]/]) {
    const marked = spans.find(([start, end]) => mark.test(word.slice(start, end)));
    if (marked) return marked;
  }
  return /(?:[rlzxiuy]|[iuo]m|[iuy]s|[iuo]ns|ims)$/.test(word) ? last : spans[spans.length - 2];
}

export interface Letters {
  ids: number[];
  /** 1 on the letters of the stressed syllable. */
  stress: number[];
}

export function toLetters(raw: string): Letters {
  const ids = [ID.get("<bos>")!];
  const stress = [0];
  const push = (symbol: string, stressed = false) => {
    ids.push(ID.get(symbol) ?? ID.get("<unk>")!);
    stress.push(stressed ? 1 : 0);
  };
  for (const [piece] of spokenWords(raw).matchAll(/[a-zàáâãçéêíóôõúüũ']+|\s+|./gu)) {
    if (/^\s/.test(piece)) push("<sp>");
    else if (!/[^']/.test(piece) || !isLetter(piece.replace(/'/g, "")[0]))
      [...piece].forEach((c) => push(c));
    else {
      const [start, end] = CLITICS.has(piece)
        ? [-1, -1]
        : stressedSyllable(piece.replace(/'/g, ""));
      let position = 0;
      for (const c of piece) {
        push(c, c !== "'" && position >= start && position < end);
        if (c !== "'") position += 1;
      }
    }
  }
  ids.push(ID.get("<eos>")!);
  stress.push(0);
  return { ids, stress };
}
