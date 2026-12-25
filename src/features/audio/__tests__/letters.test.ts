import { describe, expect, it } from "vitest";
import { numberWords, spokenWords, toLetters } from "../broca/letters";

describe("texto da voz do Mindora", () => {
  it.each([
    ["O mapa tem 2 fases e 21 ramos.", "o mapa tem duas fases e vinte e um ramos."],
    ["Século XVI, Luís XVI e Elizabeth II", "século dezesseis, luís dezesseis e elizabeth segunda"],
    [
      "II Guerra, de 1939 a 1945",
      "segunda guerra, de mil novecentos e trinta e nove a mil novecentos e quarenta e cinco",
    ],
    [
      "Subiu 12,5% com o CPF e a NASA",
      "subiu doze vírgula cinco por cento com o cê pê éfe e a nasa",
    ],
    [
      "R$ 1.234,50 em 01/05/2025",
      "mil duzentos e trinta e quatro reais e cinquenta centavos em primeiro de maio de dois mil e vinte e cinco",
    ],
    ["Vitamina C e classe A", "vitamina cê e classe á"],
  ])("%s", (written, said) => expect(spokenWords(written)).toBe(said));

  it("escreve números grandes", () => {
    expect(numberWords(203_000_000)).toBe("duzentos e três milhões");
    expect(numberWords(1_500_000)).toBe("um milhão e quinhentos mil");
    expect(numberWords(0)).toBe("zero");
  });

  it("marca a sílaba tônica e aceita qualquer caractere", () => {
    const stressed = (word: string) =>
      toLetters(word)
        .stress.slice(1, -1)
        .map((on, i) => (on ? word[i] : ""))
        .join("");
    expect(["causas", "nação", "rainha", "raiz", "país", "quilo", "de"].map(stressed)).toEqual([
      "cau",
      "ção",
      "i",
      "iz",
      "ís",
      "qui",
      "",
    ]);
    for (const odd of ["", " ", "日本語 😀", "'", "(((", "ʁ ß Ø"]) {
      const { ids, stress } = toLetters(odd);
      expect(ids).toHaveLength(stress.length);
      expect(ids.every((id) => id >= 0 && id < 58)).toBe(true);
    }
  });
});
