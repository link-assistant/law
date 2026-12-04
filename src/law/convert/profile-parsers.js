// Generic parsing operations used by data/profiles.lino.
import { vocabulary } from '../vocabulary.js';
import { cleanLine, fromRoman } from '../text.js';
const ojClass = (name) => new RegExp(`(?:^|\\s)(?:oj-)?${name}(?:\\s|$)`, 'u');

const toLatin = (text) => text.replace(/Ι/gu, 'I').replace(/Χ/gu, 'X');

// Inserted provisions: "62a", "62 a", "62.a", "62.o-A", "62 bis", "62 ter".
const latinOrdinals = vocabulary.profileParsing.latinOrdinals;
// Bulgarian and Greek texts letter them in their own alphabet ("62б", "62β").
const alphabets = vocabulary.profileParsing.alphabets;
const suffix = `(?:${latinOrdinals.join('|')}|\\p{L})(?!\\p{L})`;
const suffixLetter = (value) => {
  if (!value) {
    return '';
  }
  const letter = value.toLowerCase();
  const ordinal = latinOrdinals.indexOf(letter);
  const at =
    ordinal >= 0
      ? ordinal
      : alphabets.map((list) => list.indexOf(letter)).find((i) => i >= 0);
  return at >= 0 ? alphabets[0][at] : letter;
};
const separateOrdinal = new RegExp(
  `\\s+(${latinOrdinals.join('|')})(?=\\s|$)`,
  'gu'
);
const headingNumeral = new RegExp(
  `^(?<value>\\d+|(?=[IVXLCDM])M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))(?:[.-]?(?<suffix>${suffix}))?\\.?$`,
  'u'
);

/** "IV", "4.", "IV.a", "ΙV": the number as written in ids ("4a"), or null. */
function numeralOf(word) {
  const match = toLatin(word).match(headingNumeral);
  if (!match) {
    return null;
  }
  const { value } = match.groups;
  const number = /^\d+$/u.test(value) ? value : String(fromRoman(value));
  return `${number}${suffixLetter(match.groups.suffix)}`;
}

/** How often each word starts or ends an OJ section heading of a document. */
function headingWords(blocks) {
  const counts = new Map();
  for (const block of blocks) {
    if (ojClass('ti-section-1').test(block.className ?? '')) {
      for (const word of cleanLine(block.text).toUpperCase().split(' ')) {
        counts.set(word, (counts.get(word) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/**
 * Split an OJ section heading into label and number in any language:
 * "CHAPTER I", "I. FEJEZET", "III ANTRAŠTINĖ DALIS", "GLAVA IV.a". Ordinal
 * words ("PART ONE", "ERSTER TEIL", "PARTEA A DOUA") carry no numeral; there
 * the label is the edge word repeated by more headings of the document.
 */
function ojHeading(text, counts) {
  const words = text.replace(separateOrdinal, '$1').split(' ');
  if (words.length < 2) {
    return null;
  }
  const last = words.length - 1;
  const at = [0, last].find((index) => numeralOf(words[index]) !== null);
  if (at !== undefined) {
    return {
      label: words.filter((_, index) => index !== at).join(' '),
      num: numeralOf(words[at]),
    };
  }
  // The label is the first or the last word, whichever more headings share.
  const count = (word) => counts?.get(word.toUpperCase()) ?? 0;
  return count(words[last]) > count(words[0])
    ? { label: words[last], num: words.slice(0, last).join(' ') }
    : { label: words[0], num: words.slice(1).join(' ') };
}

// The number may come first ("1 artikla", "1. cikk"), carry an ordinal mark
// ("Artigo 1.o"), a footnote reference ("Article 23a (1)") or the former
// number ("Article 37 (ex Article 38)").
const ojArticleTitle = new RegExp(
  `^(?:\\p{L}+\\s*)?(?<num>\\d+|premier)\\.?[oº°]?\\s*[-–]?\\s*(?<suffix>${suffix})?\\.?(?:\\s+\\p{L}+)?(?:\\s*\\([^)]*\\))?$`,
  'u'
);

function ojArticle(text) {
  const match = text.match(ojArticleTitle);
  return match
    ? { num: `${match.groups.num}${suffixLetter(match.groups.suffix)}` }
    : null;
}

export const parsers = { ojHeading, ojArticle, headingWords };
