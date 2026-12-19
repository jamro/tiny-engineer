export const TAIL_SAMPLES = 9600;
export const IDLE_MS = 1000;
/** Reply frames are about 100 ms apart. A longer hole is a new utterance. */
export const DROP_GAP_MS = 300;
/** Live speech sits well below the test WAV. 5 is about +14 dB. */
export const PLAY_GAIN = 5;
/** Gained peak. A raw sample of 1 stays silence; 1000 is speech. */
export const SPEECH_PEAK = 400;

/**
 * @param {Int16Array} samples
 * @returns {Int16Array}
 */
function amplify(samples) {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    let value = Math.round(samples[i] * PLAY_GAIN);
    if (value > 32767) value = 32767;
    if (value < -32768) value = -32768;
    out[i] = value;
  }
  return out;
}

/** @param {Int16Array} samples */
function peakOf(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i] < 0 ? -samples[i] : samples[i];
    if (value > peak) peak = value;
  }
  return peak;
}

/**
 * @param {Int16Array[]} chunks
 */
function concat(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Int16Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Half-duplex turn loop. LISTEN and the silence tail never open play.
 * @param {{
 *   live: { start: () => void, append: (samples: ArrayLike<number>) => void, mute: () => void, unmute: () => void },
 *   openPlay: () => { write: (samples: ArrayLike<number>) => void, finish: () => Promise<{ status: number, preempted: boolean }> },
 *   resampleUp: (samples: ArrayLike<number>) => Int16Array,
 *   resampleDown: (samples: ArrayLike<number>) => Int16Array,
 *   schedule: (fn: () => void, ms: number) => unknown,
 *   clearTimer: (timer: unknown) => void,
 *   onPlayError?: (result: { status: number, error?: string | null, preempted: boolean }) => void,
 *   log?: (line: string) => void,
 *   now?: () => number,
 * }} deps
 */
export function createTurn(deps) {
  const {
    live,
    openPlay,
    resampleUp,
    resampleDown,
    schedule,
    clearTimer,
    onPlayError,
    log = () => {},
    now = () => performance.now(),
  } = deps;
  let state = "idle";
  let buttonDown = false;
  let started = false;
  /** @type {null | { write: (samples: ArrayLike<number>) => void, finish: () => Promise<{ status: number, preempted: boolean }> }} */
  let play = null;
  /** @type {unknown} */
  let timer = null;
  /** @type {Int16Array[]} */
  let queued = [];
  /** @type {number | null} */
  let downAt = null;
  /** @type {number | null} */
  let upAt = null;
  let heard = false;
  let spoke = false;
  let dropping = false;
  /** @type {unknown} */
  let dropTimer = null;
  /** Quiet lead-in never opens play, but it is still this reply. */
  let replyPending = false;
  /** @type {unknown} */
  let pendingTimer = null;
  let draining = false;
  /** A release happened while this drain was still in flight. */
  let releasedDuringDrain = false;
  /** @type {Int16Array[]} */
  let parked = [];

  function clearDrop() {
    if (dropTimer === null) return;
    clearTimer(dropTimer);
    dropTimer = null;
  }

  function armDrop() {
    clearDrop();
    dropTimer = schedule(() => {
      dropTimer = null;
      dropping = false;
      log("reply drop ended");
    }, DROP_GAP_MS);
  }

  function stopDrop() {
    dropping = false;
    clearDrop();
  }

  function clearReplyPending() {
    replyPending = false;
    if (pendingTimer === null) return;
    clearTimer(pendingTimer);
    pendingTimer = null;
  }

  function armReplyPending() {
    clearReplyPending();
    replyPending = true;
    pendingTimer = schedule(() => {
      pendingTimer = null;
      replyPending = false;
    }, DROP_GAP_MS);
  }

  function noteReply() {
    if (heard || downAt === null) return;
    heard = true;
    log(`latency reply ${Math.max(0, Math.round(now() - downAt))}ms after down`);
  }

  function noteSpeak() {
    if (spoke || upAt === null) return;
    spoke = true;
    log(`latency speak ${Math.max(0, Math.round(now() - upAt))}ms after up`);
  }

  function ensureStarted() {
    if (started) return;
    live.start();
    started = true;
  }

  function clearIdle() {
    if (timer === null) return;
    clearTimer(timer);
    timer = null;
  }

  function clearParked() {
    parked = [];
  }

  function watch(resultPromise) {
    resultPromise.then((result) => {
      if (result.preempted || result.status === 200) return;
      onPlayError?.(result);
    }).catch((err) => {
      onPlayError?.({
        status: 0,
        error: err instanceof Error ? err.message : String(err),
        preempted: false,
      });
    });
  }

  /**
   * The speaker stays busy until finish resolves. PCM that arrives in that
   * window waits here; a second socket would be rejected as busy.
   * A release during this drain keeps the parked reply, even if the clip
   * was preempted or failed. With no release, that result drops the tail.
   * @param {Promise<{ status: number, preempted: boolean }>} resultPromise
   */
  function releaseDrain(resultPromise) {
    draining = true;
    releasedDuringDrain = false;
    const settle = (result) => {
      draining = false;
      if (!result.preempted && result.status !== 200) onPlayError?.(result);
      const succeeded = result.status === 200 && !result.preempted;
      if (buttonDown || (!succeeded && !releasedDuringDrain)) {
        clearParked();
        return;
      }
      if (parked.length === 0) return;
      const pending = concat(parked);
      parked = [];
      emitPlay(pending);
    };
    resultPromise.then(settle).catch(() => {
      settle({ status: 0, error: "play failed", preempted: false });
    });
  }

  function armIdle() {
    clearIdle();
    timer = schedule(() => {
      timer = null;
      if (!play) return;
      const current = play;
      play = null;
      state = "idle";
      log("play idle");
      releaseDrain(current.finish());
    }, IDLE_MS);
  }

  /** @param {Int16Array} pcm */
  function emitPlay(pcm) {
    if (!pcm.length) return;
    const audible = peakOf(pcm) >= SPEECH_PEAK;
    if (!play) {
      if (!audible) {
        log(`reply silent samples=${pcm.length}`);
        armReplyPending();
        return;
      }
      log(`speak samples=${pcm.length}`);
      noteSpeak();
      clearReplyPending();
      play = openPlay();
      state = "speak";
    }
    play.write(pcm);
    if (audible) armIdle();
  }

  /** @param {Int16Array} samples */
  function playSamples(samples) {
    const pcm = amplify(resampleDown(samples));
    if (!pcm.length) return;
    if (draining) {
      parked.push(pcm);
      return;
    }
    emitPlay(pcm);
  }

  return {
    down() {
      buttonDown = true;
      ensureStarted();
      const interrupted = play !== null || draining || replyPending;
      clearReplyPending();
      if (play) {
        clearIdle();
        const current = play;
        play = null;
        watch(current.finish());
      }
      queued = [];
      clearParked();
      state = "listen";
      downAt = now();
      upAt = null;
      heard = false;
      spoke = false;
      if (interrupted) {
        dropping = true;
        armDrop();
      } else {
        stopDrop();
      }
      log("listen");
      if (interrupted) log("reply drop");
      live.unmute();
    },
    /** @param {ArrayLike<number>} samples */
    audio(samples) {
      if (!buttonDown || state !== "listen") return;
      const up = resampleUp(samples);
      if (up.length) live.append(up);
    },
    up() {
      buttonDown = false;
      if (state !== "listen") return;
      if (draining) releasedDuringDrain = true;
      // The interrupted utterance ends here. Later PCM is the new reply.
      stopDrop();
      upAt = now();
      live.append(new Int16Array(TAIL_SAMPLES));
      live.mute();
      state = "idle";
      if (queued.length === 0) return;
      const pending = concat(queued);
      queued = [];
      playSamples(pending);
    },
    /** @param {ArrayLike<number>} samples */
    reply(samples) {
      const pcm = Int16Array.from(samples);
      if (dropping) {
        armDrop();
        return;
      }
      noteReply();
      if (buttonDown || state === "listen") {
        queued.push(pcm);
        log(`reply queued samples=${pcm.length}`);
        return;
      }
      playSamples(pcm);
    },
  };
}
