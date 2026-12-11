import { describe, expect, it } from 'vitest';
import { csvCell } from './csv';
import { buildReportCSV } from './report';
import { fairSettings, makeLog } from '../test/fixtures';

describe('CSV formül koruması', () => {
  it('formül gibi başlayan metinler etkisizleşir', () => {
    expect(csvCell('=HYPERLINK("http://x","tıkla")', ';')).toBe(`"'=HYPERLINK(""http://x"",""tıkla"")"`);
    expect(csvCell('+90 555', ';')).toBe("'+90 555");
    expect(csvCell('@SUM(A1)', ',')).toBe("'@SUM(A1)");
    expect(csvCell('-2+3', ',')).toBe("'-2+3");
    expect(csvCell('\tx', ';')).toBe("'\tx");
  });

  it('sayılar ve sıradan metinler değişmez', () => {
    expect(csvCell(-5, ';')).toBe('-5');
    expect(csvCell('-12,5', ';')).toBe('-12,5');
    expect(csvCell('Ayşe', ';')).toBe('Ayşe');
    expect(csvCell(null, ';')).toBe('');
  });

  it('ayraç içeren hücre tırnaklanır', () => {
    expect(csvCell('a;b', ';')).toBe('"a;b"');
    expect(csvCell('a,b', ',')).toBe('"a,b"');
    expect(csvCell('a,b', ';')).toBe('a,b');
  });

  it('etkinlik raporunda oyuncu adı formül olarak kalmaz', () => {
    const csv = buildReportCSV([makeLog({ player: '=cmd|calc', prizeStage: 1 })], fairSettings());
    expect(csv).toContain("'=cmd|calc");
    expect(csv).not.toMatch(/(^|;)=cmd/m);
  });
});
