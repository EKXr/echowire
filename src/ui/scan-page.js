import { outputBus } from '../lib/output/bus.js';
import { Composer, applyScanItem } from '../lib/scan/composer.js';
import { CONTROL_ROW, LETTER_ROWS, SCAN_ROWS } from '../lib/scan/layout.js';
import { ScanController } from '../lib/scan/scanner.js';
import { loadScanSettings, normalizeScanSettings, saveScanSettings } from '../lib/scan/settings.js';

function scanItemLabel(item) {
  return item === 'PLAY' ? 'PLAY AS MORSE' : item;
}

export function mountScanPage({ player, playText, getKeyerSettings }) {
  const scanElement = id => document.getElementById(`scan-${id}`);
  const surface = scanElement('surface');
  const toggle = scanElement('toggle');
  const grid = scanElement('grid');
  const live = scanElement('announcements');
  const status = scanElement('status');
  const result = scanElement('result');
  let scanSettings = loadScanSettings();
  let armed = false;

  const rows = SCAN_ROWS.map(items => {
    const row = document.createElement('div');
    row.className = 'scan-row';
    if (items.length === 1) row.classList.add('scan-play-row');
    if (items === CONTROL_ROW) row.classList.add('scan-control-row');
    const cells = items.map(item => {
      const cell = document.createElement('span');
      cell.textContent = scanItemLabel(item);
      row.append(cell);
      return cell;
    });
    grid.append(row);
    return { row, cells };
  });
  const flatCells = rows.flatMap(({ cells }) => cells);

  function announceScan(message) {
    const entry = document.createElement('span');
    entry.textContent = message;
    live.append(entry);
    if (live.childElementCount > 24) live.firstElementChild.remove();
  }

  const composer = new Composer({
    onChange(text) {
      scanElement('text').textContent = text || 'NO MESSAGE YET';
    },
  });

  let highlighted;
  const scanner = new ScanController({
    getSettings: () => scanSettings,
    onChange({ state, mode, rowIndex, itemIndex }) {
      const row = rows[rowIndex];
      const next = mode === 'linear'
        ? flatCells[itemIndex]
        : itemIndex === null ? row?.row : row?.cells[itemIndex];
      if (next !== highlighted) {
        highlighted?.classList.remove('scan-highlight');
        next?.classList.add('scan-highlight');
        highlighted = next;
      }

      scanElement('resume').hidden = state !== 'PAUSED';
      const phase = {
        IDLE: 'READY',
        ROW_SCAN: mode === 'linear' ? 'SCANNING ITEMS' : 'SCANNING ROWS',
        ITEM_SCAN: 'SCANNING SELECTED ROW',
        PAUSED: 'PAUSED STOP PRESS SWITCH TO RESUME',
      }[state];
      if (status.textContent !== phase) status.textContent = phase;
    },
    onHighlight({ state, mode, rowIndex, highlightedItem }, { afterSelection }) {
      if (!afterSelection && scanSettings.tickSound) void player.playBlip(getKeyerSettings().toneHz, 35);
      if (mode === 'linear') {
        announceScan(scanItemLabel(highlightedItem));
      } else if (state === 'ROW_SCAN') {
        if (rowIndex < LETTER_ROWS.length - 1) announceScan(`Row ${rowIndex + 1}`);
        else if (rowIndex === LETTER_ROWS.length - 1) announceScan('Punctuation row');
        else announceScan(SCAN_ROWS[rowIndex] === CONTROL_ROW ? 'Controls' : 'Play as Morse row');
      }
    },
    onApply(item) {
      const startsPlayback = item === 'PLAY' && composer.text.trim();
      const selection = applyScanItem(item, composer, outputBus, playText);
      // Morse playback supplies its own audible feedback.
      if (!startsPlayback && scanSettings.selectSound) void player.playBlip(getKeyerSettings().toneHz * 1.5, 75);
      result.textContent = selection === 'DRAFT SENT TO THE WIRE STOP' ? selection : '';
      announceScan(scanItemLabel(selection));
    },
  });

  function armScan(value) {
    armed = value;
    toggle.setAttribute('aria-pressed', String(armed));
    if (!armed) scanner.reset();
  }

  function pressScanSwitch() {
    if (!armed) armScan(true);
    scanner.switchPress();
  }

  toggle.addEventListener('click', () => {
    if (armed) {
      armScan(false);
      return;
    }
    surface.focus();
    pressScanSwitch();
  });
  surface.addEventListener('click', () => {
    surface.focus({ preventScroll: true });
    pressScanSwitch();
  });
  surface.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
      (event.code !== 'Space' && event.key !== ' ' && event.key !== 'Enter')) return;
    event.preventDefault();
    if (!event.repeat) pressScanSwitch();
  });
  window.addEventListener('pagehide', () => armScan(false));

  const scanFields = {
    intervalMs: scanElement('interval'),
    linear: scanElement('linear'),
    tickSound: scanElement('tick'),
    selectSound: scanElement('select'),
  };
  for (const [name, field] of Object.entries(scanFields)) {
    const property = name === 'intervalMs' ? 'value' : 'checked';
    field[property] = scanSettings[name];
    field.addEventListener('change', () => {
      const value = name === 'intervalMs' ? field.valueAsNumber : field.checked;
      scanSettings = normalizeScanSettings({ ...scanSettings, [name]: value });
      field[property] = scanSettings[name];
      saveScanSettings(scanSettings);
      if (name === 'linear') armScan(false);
    });
  }
}
