import { KEYER_COPY } from '../lib/copy.js';
import { outputBus } from '../lib/output/bus.js';
import { editWireNickname, loadWireIdentity } from '../lib/wire/nickname.js';
import { postWireMessage, WIRE_BODY_LIMIT } from '../lib/wire/post.js';
import { WIRE_CHANNELS } from '../lib/wire/seeds.js';
import { clearWireMessages, getWireAnchor, loadWireMessages, mergeWireMessages, paginateWireMessages } from '../lib/wire/store.js';

export function mountWirePage({ playWireMorse, stopWireMorse }) {
  const wireElement = id => document.getElementById(`wire-${id}`);
  const channels = Object.keys(WIRE_CHANNELS);
  const tabs = channels.map(channel => wireElement(`tab-${channel}`));
  const panels = channels.map(channel => wireElement(`panel-${channel}`));
  const draft = wireElement('draft');
  const field = wireElement('nickname');
  const status = wireElement('status');
  const older = wireElement('older');
  let firstOpenedAt = Date.now();
  let selected = 0;
  let offset = 0;
  let ownMessages = [];
  let identity;
  let playing = false;

  try {
    identity = loadWireIdentity();
    ownMessages = loadWireMessages();
    firstOpenedAt = getWireAnchor();
  } catch {
    status.textContent = 'LOCAL STORAGE UNAVAILABLE STOP';
  }

  function showNickname() {
    wireElement('callsign').textContent = identity?.nickname ?? '';
    field.value = identity?.nickname ?? '';
  }

  function showCount() {
    wireElement('count').textContent = `${draft.value.length} / ${WIRE_BODY_LIMIT}`;
  }

  function makeRow(message) {
    const row = document.createElement('li');
    const header = document.createElement('div');
    header.className = 'wire-meta';
    const nickname = document.createElement('strong');
    nickname.textContent = message.nickname;
    const time = document.createElement('time');
    time.dateTime = message.createdAt;
    const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(message.createdAt)) / 60_000));
    const age = minutes < 1 ? 'JUST NOW' : minutes < 60 ? `${minutes} MIN AGO` : `${Math.floor(minutes / 60)} HR AGO`;
    time.textContent = `${WIRE_CHANNELS[message.channel]} · ${age}`;
    header.append(nickname, time);

    const body = document.createElement('p');
    body.className = 'wire-body';
    body.textContent = message.body;
    const morse = document.createElement('p');
    morse.className = 'wire-morse';
    morse.textContent = message.morse || 'NO MORSE AVAILABLE';
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = 'PLAY';
    control.setAttribute('aria-label', `Play message from ${message.nickname}`);
    control.disabled = !message.morse;
    const progress = document.createElement('p');
    progress.className = 'wire-progress';
    progress.setAttribute('aria-hidden', 'true');
    const playbackNotice = document.createElement('span');
    playbackNotice.className = 'notice';
    playbackNotice.setAttribute('role', 'status');
    control.addEventListener('click', () => {
      progress.replaceChildren();
      playWireMorse(message.morse, progress, result => {
        playing = false;
        progress.replaceChildren();
        playbackNotice.textContent = result === KEYER_COPY.audioError ? result : '';
      });
      playing = true;
      playbackNotice.textContent = KEYER_COPY.playing;
    });
    const controls = document.createElement('div');
    controls.className = 'actions';
    controls.append(control, playbackNotice);
    row.append(header, body, morse, controls, progress);
    return row;
  }

  const currentList = () => panels[selected].firstElementChild;
  const merged = () => mergeWireMessages(channels[selected], firstOpenedAt, ownMessages);

  function loadOlder() {
    const batch = paginateWireMessages(merged(), offset);
    const rows = batch.messages.map(makeRow);
    currentList().append(...rows);
    offset += batch.messages.length;
    if (!batch.hasMore && document.activeElement === older) {
      const next = rows[0]?.querySelector('button:not(:disabled)') ?? panels[selected];
      next.focus();
    }
    older.hidden = !batch.hasMore;
  }

  function resetList() {
    if (playing) stopWireMorse();
    offset = 0;
    currentList().replaceChildren();
    loadOlder();
  }

  function selectTab(index) {
    selected = index;
    tabs.forEach((tab, position) => {
      const active = position === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[position].hidden = !active;
      if (!active) panels[position].firstElementChild.replaceChildren();
    });
    resetList();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index));
    tab.addEventListener('keydown', event => {
      const destination = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      tabs[destination].focus();
      selectTab(destination);
    });
  });

  wireElement('nickname-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const edited = editWireNickname(identity ?? loadWireIdentity(), field.value);
      if (!edited) {
        status.textContent = 'NICKNAME MUST BE 1–24 CHARACTERS STOP';
        return;
      }
      identity = edited;
      showNickname();
      status.textContent = 'NICKNAME SAVED STOP';
    } catch {
      status.textContent = 'LOCAL SAVE FAILED STOP';
    }
  });

  wireElement('composer').addEventListener('submit', event => {
    event.preventDefault();
    let result;
    try {
      identity ??= loadWireIdentity();
      result = postWireMessage({ channel: channels[selected], identity, body: draft.value });
    } catch {
      status.textContent = 'LOCAL SAVE FAILED STOP';
      return;
    }
    if (!result.ok) {
      status.textContent = result.message;
      return;
    }
    ownMessages.push(result.record);
    currentList().prepend(makeRow(result.record));
    offset++;
    draft.value = '';
    showCount();
    const confirmation = document.createElement('span');
    confirmation.textContent = `POSTED TO ${WIRE_CHANNELS[channels[selected]].toUpperCase()} STOP`;
    status.replaceChildren(confirmation);
  });

  older.addEventListener('click', loadOlder);
  wireElement('clear').addEventListener('click', () => {
    try {
      clearWireMessages(undefined, identity?.clientToken);
      ownMessages = [];
      resetList();
      status.textContent = 'YOUR MESSAGES CLEARED STOP';
    } catch {
      status.textContent = 'LOCAL CLEAR FAILED STOP';
    }
  });

  draft.addEventListener('input', showCount);
  outputBus.subscribe(({ text, source }) => {
    if (source !== 'keyer' && source !== 'scan') return;
    draft.value = text;
    showCount();
    status.textContent = `DRAFT READY IN ${WIRE_CHANNELS[channels[selected]].toUpperCase()} STOP`;
  });

  showNickname();
  showCount();
  resetList();
}
