export const KEYER_COPY = Object.freeze({
  ready: 'KEY UP',
  active: 'KEY DOWN',
  empty: 'NO MESSAGE YET',
  pending: 'AWAITING SIGNAL',
  playing: 'PLAYING',
  idle: 'READY',
  stopped: 'PLAYBACK ENDED',
  audioError: 'AUDIO UNAVAILABLE',
  dropped: count => `${count} UNSUPPORTED ${count === 1 ? 'CHARACTER' : 'CHARACTERS'} DROPPED`,
});
