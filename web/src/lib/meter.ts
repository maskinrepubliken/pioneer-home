/**
 * The electricity meter read by hand (meter.tsv): date and time, the meter's kWh and a note. Kept to compare the
 * estimate in Kostnader with what the meter says, now and later. Pure functions.
 */
import { parseTsv, serialiseTsv } from './tsv';

export interface MeterReading {
  /** epoch seconds, local time as written */
  t: number;
  /** as written: YYYY-MM-DD HH:MM */
  at: string;
  /** kWh on the meter */
  reading: number;
  note: string;
}

/** Between two readings: the kWh used, over how many days, and per day. */
export interface MeterInterval {
  from: MeterReading;
  to: MeterReading;
  kwh: number;
  days: number;
  perDay: number;
}

const AT = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/;

/** The readings of meter.tsv, oldest first; rows that do not parse are left out (the engine refuses them anyway). */
export function parseMeter(text: string): MeterReading[] {
  const tb = parseTsv(text);
  const col = (c: string) => tb.header.indexOf(c);
  const [ia, ir, inote] = [col('at'), col('reading'), col('note')];
  if (ia < 0 || ir < 0) return [];
  const out: MeterReading[] = [];
  for (const r of tb.rows) {
    const at = (r[ia] ?? '').trim();
    const m = AT.exec(at);
    const reading = Number((r[ir] ?? '').trim().replace(',', '.'));
    if (!m || !Number.isFinite(reading) || (r[ir] ?? '').trim() === '') continue;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
    out.push({ t: d.getTime() / 1000, at, reading, note: inote >= 0 ? (r[inote] ?? '') : '' });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Each reading against the one before it. */
export function meterIntervals(readings: MeterReading[]): MeterInterval[] {
  const out: MeterInterval[] = [];
  for (let i = 1; i < readings.length; i++) {
    const from = readings[i - 1]!;
    const to = readings[i]!;
    const days = (to.t - from.t) / 86400;
    const kwh = to.reading - from.reading;
    out.push({ from, to, kwh, days, perDay: days > 0 ? kwh / days : 0 });
  }
  return out;
}

/** meter.tsv with one more reading (header and comments kept; a new table gets a header and a comment). */
export function addReading(text: string, at: string, reading: number, note: string): string {
  const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();
  const row = [clean(at), String(reading), clean(note)];
  const tb = parseTsv(text);
  if (!tb.header.length) {
    return `# Elmätaren avläst för hand: datum och tid, mätarställning i kWh. För att jämföra uppskattningen med vad mätaren säger.\nat\treading\tnote\n${row.join('\t')}\n`;
  }
  tb.rows.push(tb.header.map((h) => (h === 'at' ? row[0]! : h === 'reading' ? row[1]! : h === 'note' ? row[2]! : '')));
  return serialiseTsv(tb);
}
