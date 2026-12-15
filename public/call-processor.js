// Captures 20 ms packets. All sample clocks and the low-pass history span render quanta.
// The output bus is deliberately silent so the caller never hears a delayed local echo.
const RATE = 16000, LENGTH = RATE / 50, TAPS = 48, PHASES = 64;

function makeFilters(sourceRate) {
  const cutoff = 0.45 * Math.min(1, RATE / sourceRate);
  const table = new Float32Array(TAPS * PHASES);
  for (let p = 0; p < PHASES; ++p) {
    const start = p * TAPS;
    let total = 0;
    for (let i = 0; i < TAPS; ++i) {
      const x = i - (TAPS - 1) / 2 - p / PHASES;
      const a = 2 * Math.PI * i / (TAPS - 1);
      const window = 0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a);
      const weight = window * (x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x));
      table[start + i] = weight;
      total += weight;
    }
    for (let i = 0; i < TAPS; ++i) table[start + i] /= total;
  }
  return table;
}

class CallCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.filters = makeFilters(sampleRate);
    this.history = new Float32Array(TAPS);
    this.active = false;
    this.port.onmessage = ({ data }) => {
      // Discard even the partial frame when muting or disconnecting.
      this.active = data.active === true;
      this.epoch = data.epoch;
      this.history.fill(0);
      this.pos = this.clock = this.index = this.energy = 0;
      this.frame = new DataView(new ArrayBuffer(LENGTH * 2));
    };
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!this.active || !samples) return true;
    for (let n = 0; n < samples.length; ++n) {
      this.history[this.pos] = samples[n];
      this.clock += RATE;
      while (this.clock >= sampleRate) {
        this.clock -= sampleRate;
        const start = Math.floor(this.clock * PHASES / RATE) * TAPS;
        let out = 0, at = this.pos;
        for (let k = 0; k < TAPS; ++k) {
          out += this.filters[start + k] * this.history[at];
          if (--at < 0) at = TAPS - 1;
        }
        out = Math.min(1, Math.max(-1, out));
        this.frame.setInt16(this.index++ * 2, Math.round(out * (out < 0 ? 32768 : 32767)), true);
        this.energy += out * out;
        if (this.index === LENGTH) {
          const pcm = this.frame.buffer;
          const level = Math.min(1, Math.sqrt(this.energy / LENGTH) * 5);
          this.port.postMessage({ pcm, level, epoch: this.epoch }, [pcm]);
          this.frame = new DataView(new ArrayBuffer(LENGTH * 2));
          this.index = this.energy = 0;
        }
      }
      if (++this.pos === TAPS) this.pos = 0;
    }
    return true;
  }
}

registerProcessor("hosino-call-capture", CallCapture);
