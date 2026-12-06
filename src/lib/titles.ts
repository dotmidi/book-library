/**
 * Title clean-up for new books.
 *
 * Some sources give a parallel title: "ソードアート・オンラインabec画集 = SWORD ART ONLINE abec Art Works".
 * The library keeps the original-language part; a dangling "Horimiya =" just loses the " =".
 * (There is no automatic translation: an English title is only ever typed by hand.)
 */
const CJK_KANA = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;
const LATIN_LETTER = /[A-Za-z]/;

export function splitParallelTitle(title: string): { title: string; english: string } {
  const m = /^(.*?)\s+=\s*(.*)$/.exec(title.trim());
  if (!m) return { title: title.trim(), english: '' };
  const [, first, second] = m;
  if (!second) return { title: first.trim(), english: '' };
  if (!LATIN_LETTER.test(first) || (CJK_KANA.test(first) && !CJK_KANA.test(second))) {
    if (!CJK_KANA.test(second) && LATIN_LETTER.test(second)) return { title: first.trim(), english: second.trim() };
  }
  return { title: title.trim(), english: '' };
}
