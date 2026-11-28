// Matchmaking runs over public Nostr relays. Every announce there reaches everyone in the room,
// so a 5-person room forms its full mesh within seconds. The torrent trackers used before sent
// each announce to one random peer per round (up to 2 min apart), and in 5-tab tests some pairs
// didn't connect within a minute: those two people couldn't hear each other.
import { joinRoom as trysteroJoin, selfId } from 'https://cdn.jsdelivr.net/npm/@trystero-p2p/nostr@0.26.0/+esm';
import { uniqueNicks, cleanMessage, screenBitrate } from './logic.js';
import { TURN_SERVERS } from './config.js';

const APP_ID = 'webcord-v1';

export function joinRoom({ code, nick, stream, handlers }) {
  const room = trysteroJoin({ appId: APP_ID, turnConfig: TURN_SERVERS }, code);
  const nicks = new Map([[selfId, nick]]); // peerId -> nick; self first, then join order
  const nickAction = room.makeAction('nick');
  const chatAction = room.makeAction('chat');

  const publishPeers = () => {
    const names = uniqueNicks([...nicks].map(([id, n]) => ({ id, nick: n })));
    handlers.onPeers([...names].filter(([id]) => id !== selfId).map(([id, name]) => ({ id, name })));
  };

  nickAction.onMessage = (data, { peerId }) => {
    const n = String(data ?? '').slice(0, 20);
    if (!n) return;
    nicks.set(peerId, n);
    publishPeers();
  };
  chatAction.onMessage = (data, { peerId }) => {
    const text = cleanMessage(data);
    if (!text) return;
    const names = uniqueNicks([...nicks].map(([id, n]) => ({ id, nick: n })));
    handlers.onMessage(names.get(peerId) ?? 'Biri', text);
  };

  const screenAction = room.makeAction('screen');
  let screen = null;

  // Cap each viewer's copy of the screen so the sharer's upload is split, not saturated.
  // Called whenever the viewer count changes. Before negotiation the sender may have no
  // encodings yet (Firefox); then it retries shortly instead of editing the array.
  const capScreen = (attempt = 0) => {
    const track = screen?.getVideoTracks()[0];
    if (!track) return;
    const pcs = Object.values(room.getPeers());
    const maxBitrate = screenBitrate(pcs.length);
    let pending = false;
    for (const pc of pcs) {
      const sender = pc.getSenders().find((x) => x.track === track);
      if (!sender) { pending = true; continue; }
      const params = sender.getParameters();
      if (!params.encodings?.length) { pending = true; continue; }
      if (params.encodings.every((e) => e.maxBitrate === maxBitrate)) continue;
      params.encodings.forEach((e) => (e.maxBitrate = maxBitrate));
      sender.setParameters(params).catch(() => {});
    }
    if (pending && attempt < 10) setTimeout(() => capScreen(attempt + 1), 1000);
  };

  screenAction.onMessage = (data, { peerId }) => {
    if (data === 'off') handlers.onScreenStop(peerId);
  };

  // addStream only reaches peers connected right now, so late joiners get both streams here.
  room.onPeerJoin = (peerId) => {
    nickAction.send(nick, { target: peerId });
    if (stream) room.addStream(stream, { target: peerId, metadata: { type: 'mic' } });
    if (screen) {
      room.addStream(screen, { target: peerId, metadata: { type: 'screen' } });
      capScreen(); // one more viewer: everyone's share shrinks
    }
  };
  room.onPeerLeave = (peerId) => {
    if (screen) setTimeout(() => capScreen(), 0); // one fewer viewer
    nicks.delete(peerId);
    publishPeers();
    handlers.onPeerLeave(peerId);
  };
  room.onPeerStream = (s, peerId, meta) => {
    if (meta?.type === 'screen') handlers.onScreen(peerId, s);
    else handlers.onStream(peerId, s);
  };

  const fpsConstraint = (fps) => ({ frameRate: { ideal: fps, max: fps } });
  // Under load the encoder gives up either sharpness or smoothness. Below 60 fps the screen is
  // mostly text, so keep it sharp ('detail'); at 60 fps the user asked for smooth motion.
  const setHint = (track, fps) => {
    if ('contentHint' in track) track.contentHint = fps >= 60 ? 'motion' : 'detail';
  };
  let screenState = 'off'; // 'off' | 'starting' | 'on'; the single source of truth for sharing
  let left = false;
  const setScreenState = (state) => {
    screenState = state;
    handlers.onScreenState(state);
  };

  const stopScreen = () => {
    if (screenState !== 'on') return;
    const s = screen;
    screen = null;
    room.removeStream(s);
    s.getTracks().forEach((t) => t.stop());
    screenAction.send('off');
    setScreenState('off');
  };

  return {
    selfId,
    send(text) {
      const t = cleanMessage(text);
      if (t) chatAction.send(t);
    },
    setMic(enabled) {
      stream?.getAudioTracks().forEach((t) => (t.enabled = enabled));
    },
    async startScreen(fps) {
      if (screenState !== 'off' || left) return;
      setScreenState('starting');
      let captured;
      try {
        captured = await navigator.mediaDevices.getDisplayMedia({ video: fpsConstraint(fps), audio: false });
      } catch {
        if (!left) setScreenState('off');
        return;
      }
      if (left) {
        // The room was left while the picker was open: release the capture immediately.
        captured.getTracks().forEach((t) => t.stop());
        return;
      }
      screen = captured;
      const track = screen.getVideoTracks()[0];
      track.onended = stopScreen;
      setHint(track, fps);
      room.addStream(screen, { metadata: { type: 'screen' } });
      capScreen();
      setScreenState('on');
    },
    async setScreenFps(fps) {
      const track = screen?.getVideoTracks()[0];
      if (!track) return false;
      try {
        await track.applyConstraints(fpsConstraint(fps));
        setHint(track, fps);
        return true;
      } catch {
        return false;
      }
    },
    stopScreen,
    leave() {
      stopScreen();
      left = true;
      room.leave();
    },
  };
}
