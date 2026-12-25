# tiny-broca

`tiny-broca.onnx` (v1.1) is the Brazilian Portuguese voice of "Ouvir resumo", by brenorb:
https://huggingface.co/brenorb/tiny-broca — Apache-2.0
(https://www.apache.org/licenses/LICENSE-2.0). The model file is unchanged.

`letters.ts` and `words.json` are a shortened TypeScript version of its `text.py` (same license):
the word tables, syllables and stress are the same; of the text normaliser, only what shows up in
study maps was kept (numbers, percentages, roman numerals, dates, times, acronyms, loanwords).
