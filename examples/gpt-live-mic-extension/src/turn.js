export const TAIL_SAMPLES = 9600;
export const IDLE_MS = 1000;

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
 * }} deps
 */
export function createTurn(deps) {
  const { live, openPlay, resampleUp, resampleDown, schedule, clearTimer, onPlayError, log = () => {} } = deps;
  let state = "idle";
  let buttonDown = false;
  let started = false;
  /** @type {null | { write: (samples: ArrayLike<number>) => void, finish: () => Promise<{ status: number, preempted: boolean }> }} */
  let play = null;
  /** @type {unknown} */
  let timer = null;
  /** @type {Int16Array[]} */
  let queued = [];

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

  function watch(resultPromise) {
    resultPromise.then((result) => {
      if (result.preempted || result.status === 200) return;
      onPlayError?.(result);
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
      watch(current.finish());
    }, IDLE_MS);
  }

  /** @param {Int16Array} samples */
  function playSamples(samples) {
    const pcm = resampleDown(samples);
    if (!pcm.length) return;
    if (!play) {
      log(`speak samples=${pcm.length}`);
      play = openPlay();
      state = "speak";
    }
    play.write(pcm);
    armIdle();
  }

  return {
    down() {
      buttonDown = true;
      ensureStarted();
      if (play) {
        clearIdle();
        const current = play;
        play = null;
        watch(current.finish());
      }
      queued = [];
      state = "listen";
      log("listen");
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
      if (buttonDown || state === "listen") {
        queued.push(pcm);
        log(`reply queued samples=${pcm.length}`);
        return;
      }
      playSamples(pcm);
    },
  };
}
