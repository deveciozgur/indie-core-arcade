/**
 * CSV formül enjeksiyonuna karşı koruma: Excel / LibreOffice, = + - @ (veya sekme / satır başı) ile başlayan
 * hücreyi formül olarak çalıştırabilir. Oyuncu adı serbest metin olduğu için ("=HYPERLINK(…)" gibi)
 * bu hücrelerin başına ' eklenir; sayılar (eksi işaretli olanlar dahil) olduğu gibi kalır.
 */
const NUMERIC = /^-?\d+([.,]\d+)?%?$/;

export function neutralizeFormula(s: string) {
  return /^[=+\-@\t\r]/.test(s) && !NUMERIC.test(s) ? `'${s}` : s;
}

/** Tek hücre: formül etkisizleştirilir, ayraç / tırnak / satır sonu varsa tırnak içine alınır */
export function csvCell(v: unknown, sep: string) {
  const raw = v === null || v === undefined ? '' : String(v);
  const s = typeof v === 'number' ? raw : neutralizeFormula(raw);
  return new RegExp(`["\\n\\r${sep === ',' ? ',;' : sep}]`).test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
