<script lang="ts">
  /**
   * The electricity meter read by hand (meter.tsv, lib/meter.ts): a small form to log a reading with date and time
   * (saved through PUT /api/tables/meter.tsv, which validates first: a reading lower than an earlier one is refused),
   * and the latest readings, newest first, each with what was used since the one before. Tabeller edits or removes them.
   */
  import { saveTable } from '../lib/api';
  import { atText } from '../lib/events';
  import { addReading, meterIntervals, parseMeter } from '../lib/meter';
  import { home, notify } from '../lib/state.svelte';

  const SHOWN = 8;

  const text = $derived(home.tables?.files?.['meter.tsv'] ?? '');
  const readings = $derived(parseMeter(text));
  const intervals = $derived(meterIntervals(readings));
  /** newest first, each with the interval that ends in it */
  const rows = $derived(
    readings
      .map((r, i) => ({ r, since: i > 0 ? intervals[i - 1]! : null }))
      .reverse()
      .slice(0, SHOWN),
  );

  let open = $state(false);
  let when = $state('');
  let value = $state('');
  let note = $state('');
  let saving = $state(false);
  let errors = $state<string[]>([]);

  const n = (v: number, d = 0) => v.toLocaleString('sv-SE', { maximumFractionDigits: d, minimumFractionDigits: d });
  const whenText = (at: string) => {
    const [date, time] = at.split(' ');
    const [y, m, d] = (date ?? '').split('-').map(Number);
    return `${new Date(y!, m! - 1, d!).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' })} ${time ?? ''}`;
  };

  function start() {
    // the browser's datetime-local wants YYYY-MM-DDTHH:MM
    when = atText(new Date()).replace(' ', 'T');
    value = '';
    note = '';
    errors = [];
    open = true;
  }
  async function save() {
    const reading = Number(value.trim().replace(',', '.').replace(/\s/g, ''));
    if (!when || !value.trim() || !Number.isFinite(reading) || reading < 0) {
      errors = ['Skriv datum, tid och mätarställningen i kWh.'];
      return;
    }
    saving = true;
    errors = [];
    try {
      const res = await saveTable('meter.tsv', addReading(text, when.replace('T', ' '), reading, note), { message: `elmätaren: ${reading} kWh` });
      if (res.status === 422) errors = res.errors.map((e) => e.message);
      else if (!res.ok) errors = [`sparat, men motorn kunde inte läsa in det: ${res.reloadError ?? 'okänt fel'}`];
      else {
        open = false;
        notify('Mätarställningen är sparad.');
      }
    } catch (e) {
      errors = [(e as Error).message];
    }
    saving = false;
  }
</script>

<section class="panel" aria-labelledby="h-meter">
  <header class="head">
    <h3 id="h-meter">Elmätaren</h3>
    {#if !open}<button class="btn small" onclick={start}>Ny avläsning</button>{/if}
  </header>
  {#if open}
    <form class="add" onsubmit={(e) => (e.preventDefault(), void save())}>
      <label>Datum och tid <input type="datetime-local" bind:value={when} required /></label>
      <label>Mätarställning, kWh <input type="text" inputmode="decimal" bind:value={value} placeholder="17104" required /></label>
      <label>Anteckning <input type="text" bind:value={note} placeholder="valfri" maxlength="200" /></label>
      {#if errors.length}<p class="errors" role="alert">{errors.join(' · ')}</p>{/if}
      <div class="actions">
        <button class="btn primary" type="submit" disabled={saving}>{saving ? 'Sparar…' : 'Spara'}</button>
        <button class="btn" type="button" disabled={saving} onclick={() => (open = false)}>Avbryt</button>
      </div>
    </form>
  {/if}
  {#if rows.length}
    <table class="meter">
      <thead><tr><th>När</th><th>Mätaren</th><th>Sedan förra</th></tr></thead>
      <tbody>
        {#each rows as { r, since } (r.t)}
          <tr>
            <td>{whenText(r.at)}{#if r.note}<span class="note"> · {r.note}</span>{/if}</td>
            <td class="value">{n(r.reading, r.reading % 1 ? 1 : 0)} kWh</td>
            <td class="value">
              {#if since}
                {n(since.kwh, 1)} kWh
                <span class="sub">{n(since.days, 1)} dygn · {n(since.perDay, 1)} kWh/dygn</span>
              {:else}—{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if readings.length > SHOWN}<p class="small faint">De {SHOWN} senaste av {readings.length} avläsningar. Alla finns under Tabeller, meter.tsv.</p>{/if}
  {:else if !open}
    <p class="small faint">Inga avläsningar än. Läs av elmätaren då och då, så går det att jämföra uppskattningen ovan med vad mätaren säger.</p>
  {/if}
</section>

<style>
  .panel {
    background: var(--paper-raised);
    border: 1px solid var(--line);
    border-radius: var(--radius-panel);
    padding: var(--space-5);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-top: var(--space-5);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  h3 {
    font-size: 14px;
    font-weight: 600;
    margin: 0;
  }
  .meter {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  .meter th {
    text-align: left;
    font-family: var(--font-display);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ink-muted);
    padding: 0 var(--space-2) var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }
  .meter th:not(:first-child),
  .meter td.value {
    text-align: right;
  }
  .meter td {
    padding: var(--space-2) var(--space-2) var(--space-2) 0;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  .meter td.value {
    white-space: nowrap;
  }
  .note,
  .sub {
    color: var(--ink-muted);
  }
  .sub {
    display: block;
    font-size: 12px;
  }
  .small {
    font-size: 13px;
    line-height: 1.5;
    margin: 0;
  }
  .add {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-width: 420px;
  }
  .add label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 13px;
    color: var(--ink-muted);
  }
  .add input {
    font: inherit;
    font-size: 15px;
    color: var(--ink);
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-s);
    padding: 6px 8px;
  }
  .add input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .actions {
    display: flex;
    gap: var(--space-2);
  }
  .errors {
    color: var(--alarm);
    font-size: 13px;
    margin: 0;
  }
</style>
