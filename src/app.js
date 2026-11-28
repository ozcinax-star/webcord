import { generateRoomCode, normalizeRoomCode, validateNick } from './logic.js';
import { getMic, watchSpeaking, audioContext } from './audio.js';
import { joinRoom } from './room.js';

const $ = (id) => document.getElementById(id);
const MAX_COMFORTABLE = 6;

// {room, stream, stops: Map<id, fn>, audios: Map<id, el>, speaking: Set, peers, nick,
//  rows: Map<id, {li, name}>, volumes: Map<id, 0-100>}
let session = null;

const params = new URLSearchParams(location.search);
if (params.get('oda')) $('code').value = params.get('oda');

$('btn-create').onclick = () => {
  $('code').value = generateRoomCode();
  join();
};
$('btn-join').onclick = join;
$('btn-leave').onclick = leave;
window.addEventListener('pagehide', () => session?.room.leave());

async function join() {
  if (session) return;
  const nick = validateNick($('nick').value);
  const code = normalizeRoomCode($('code').value);
  if (!nick) return ($('join-error').textContent = 'Takma ad 1-20 karakter olmalı.');
  if (!code) return ($('join-error').textContent = 'Oda kodu 6 harf/rakam olmalı.');
  $('join-error').textContent = '';

  audioContext(); // created inside the click, so it starts running rather than suspended
  const stream = await getMic();
  $('mic-warning').hidden = !!stream;
  $('btn-mic').hidden = !stream;

  const s = (session = {
    nick, code, stream, peers: [], speaking: new Set(),
    stops: new Map(), audios: new Map(), micOn: true, screenState: 'off', appliedFps: 30,
    rows: new Map(), volumes: new Map(),
  });
  s.room = joinRoom({
    code, nick, stream,
    handlers: {
      onPeers(list) { s.peers = list; renderPeers(); },
      onStream(id, remote) {
        if (s !== session) return;
        dropAudio(s, id); // a peer's mic can arrive again (reconnect): never play it twice
        const audio = document.createElement('audio');
        audio.autoplay = true;
        audio.srcObject = remote;
        audio.volume = (s.volumes.get(id) ?? 100) / 100;
        $('audio-sink').append(audio);
        s.audios.set(id, audio);
        playAudio(audio);
        s.stops.set(id, watchSpeaking(remote, (on) => setSpeaking(id, on)));
      },
      onPeerLeave(id) {
        dropAudio(s, id);
        s.speaking.delete(id);
        removeScreen(id);
        renderPeers();
      },
      onScreen(id, remote) {
        removeScreen(id);
        const fig = document.createElement('figure');
        fig.dataset.peer = id;
        const cap = document.createElement('figcaption');
        cap.textContent = `${s.peers.find((p) => p.id === id)?.name ?? 'Biri'} ekranını paylaşıyor`;
        const video = document.createElement('video');
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
        video.controls = true;
        video.srcObject = remote;
        fig.append(cap, video);
        $('screens').append(fig);
      },
      onScreenStop: removeScreen,
      onScreenState(state) {
        if (s !== session) return; // a picker from a room we already left
        s.screenState = state;
        const btn = $('btn-screen');
        btn.disabled = state === 'starting';
        btn.textContent = { off: 'Ekran paylaş', starting: 'Ekran seçiliyor…', on: 'Paylaşımı durdur' }[state];
        if (state === 'on') applyFps(); // the FPS may have changed while the picker was open
      },
      onMessage: addMessage,
    },
  });
  if (stream) s.stops.set('self', watchSpeaking(stream, (on) => s.micOn && setSpeaking('self', on)));

  $('room-code').textContent = code;
  $('chat-log').textContent = '';
  $('screen-join').hidden = true;
  $('screen-room').hidden = false;
  renderPeers();
}

function dropAudio(s, id) {
  s.stops.get(id)?.(); s.stops.delete(id);
  s.audios.get(id)?.remove(); s.audios.delete(id);
}

// Browsers may refuse to start audio that wasn't triggered by a click (Safari, iOS, some Chrome
// setups). Then one click on "Sesi aç" starts every waiting peer at once.
function playAudio(audio) {
  audio.play()?.catch(() => ($('btn-unmute').hidden = false));
}
$('btn-unmute').onclick = () => {
  audioContext();
  session?.audios.forEach((a) => a.play().catch(() => {}));
  $('btn-unmute').hidden = true;
};

function removeScreen(id) {
  document.querySelector(`#screens [data-peer="${CSS.escape(id)}"]`)?.remove();
}

function setSpeaking(id, on) {
  if (!session) return;
  on ? session.speaking.add(id) : session.speaking.delete(id);
  renderPeers();
}

function renderPeers() {
  if (!session) return;
  const all = [{ id: 'self', name: `${session.nick} (sen)` }, ...session.peers];
  $('size-warning').hidden = all.length <= MAX_COMFORTABLE;
  // Rows are kept per peer and only re-ordered when the list changes, so a volume slider
  // being dragged isn't rebuilt every time someone starts or stops speaking.
  const ids = new Set(all.map((p) => p.id));
  for (const id of session.rows.keys()) if (!ids.has(id)) session.rows.delete(id);
  const lis = all.map((p) => {
    let row = session.rows.get(p.id);
    if (!row) session.rows.set(p.id, (row = makeRow(p.id)));
    row.name.textContent = p.name;
    if (row.slider) row.slider.setAttribute('aria-label', `${p.name} ses seviyesi`);
    row.li.classList.toggle('speaking', session.speaking.has(p.id));
    return row.li;
  });
  const list = $('peer-list');
  const same = lis.length === list.children.length && lis.every((li, i) => list.children[i] === li);
  if (!same) list.replaceChildren(...lis);
}

function makeRow(id) {
  const li = document.createElement('li');
  const name = document.createElement('span');
  li.append(name);
  let slider = null;
  if (id !== 'self') {
    slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.value = String(session.volumes.get(id) ?? 100);
    slider.title = 'Ses seviyesi';
    slider.oninput = () => {
      const v = Number(slider.value);
      session.volumes.set(id, v);
      const audio = session.audios.get(id);
      if (audio) audio.volume = v / 100;
      li.classList.toggle('muted-peer', v === 0);
    };
    li.append(slider);
  }
  return { li, name, slider };
}

function addMessage(name, text) {
  const p = document.createElement('p');
  const b = document.createElement('b');
  b.textContent = name + ': ';
  p.append(b, document.createTextNode(text));
  const log = $('chat-log');
  log.append(p);
  log.scrollTop = log.scrollHeight;
}

$('chat-form').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chat-input').value;
  if (!text.trim() || !session) return;
  session.room.send(text);
  addMessage(session.nick, text.trim().slice(0, 300));
  $('chat-input').value = '';
};

$('btn-mic').onclick = () => {
  session.micOn = !session.micOn;
  session.room.setMic(session.micOn);
  $('btn-mic').textContent = session.micOn ? 'Mikrofonu kapat' : 'Mikrofonu aç';
  if (!session.micOn) setSpeaking('self', false);
};

const canShare = !!navigator.mediaDevices?.getDisplayMedia;
$('btn-screen').hidden = $('screen-fps').hidden = !canShare;
const fps = () => Number($('screen-fps').value);

async function applyFps() {
  const s = session;
  const want = fps();
  if (want === s.appliedFps) return;
  if (await s.room.setScreenFps(want)) s.appliedFps = want;
  else if (s === session) $('screen-fps').value = String(s.appliedFps); // show what is really in effect
}

$('screen-fps').onchange = () => session?.screenState === 'on' && applyFps();
$('btn-screen').onclick = () => {
  if (session.screenState === 'on') return session.room.stopScreen();
  if (session.screenState === 'off') {
    session.appliedFps = fps();
    session.room.startScreen(session.appliedFps);
  }
};

$('btn-copy').onclick = async () => {
  const url = `${location.origin}${location.pathname}?oda=${session.code}`;
  try { await navigator.clipboard.writeText(url); $('btn-copy').textContent = 'Kopyalandı'; }
  catch { prompt('Linki kopyala:', url); }
  setTimeout(() => ($('btn-copy').textContent = 'Linki kopyala'), 1500);
};

function leave() {
  if (!session) return;
  session.stops.forEach((stop) => stop());
  session.audios.forEach((a) => a.remove());
  session.stream?.getTracks().forEach((t) => t.stop());
  session.room.leave();
  session = null;
  $('peer-list').replaceChildren();
  $('btn-unmute').hidden = true;
  $('screens').replaceChildren();
  $('btn-screen').textContent = 'Ekran paylaş';
  $('btn-screen').disabled = false;
  $('btn-mic').textContent = 'Mikrofonu kapat';
  $('screen-room').hidden = true;
  $('screen-join').hidden = false;
}
