(function (root) {
  "use strict";

  function addControl(math, model, api) {
    const { is, flat, shape, scalar, array, vector, column, limits, tagged } = model;
    const { simple, define, multi, roots, horner, invoke, conv, currentFigure } = api;

    const trim = values => {
      let first = 0;
      while (first < values.length - 1 && values[first] === 0) first++;
      return values.slice(first);
    };
    function transfer(num, den) {
      const numerator = trim(flat(num)), denominator = trim(flat(den));
      if (![num, den].every(v => shape(v).includes(1)) || !numerator.length || !denominator.length ||
          denominator[0] === 0 || !numerator.every(Number.isFinite) || !denominator.every(Number.isFinite))
        throw new Error("Transfer functions require finite real coefficient vectors and a nonzero denominator");
      return tagged("tf", { num: numerator, den: denominator });
    }
    function system(value) {
      return is(value, "tf") ? value.data : transfer(scalar(value), 1).data;
    }
    const multiply = (p, q) => flat(conv(vector(p), vector(q)));
    function add(p, q, factor = 1) {
      const length = Math.max(p.length, q.length);
      return Array.from({ length }, (_, i) => (p[i - length + p.length] ?? 0) + factor * (q[i - length + q.length] ?? 0));
    }
    const combine = (num, den) => transfer(vector(num), vector(den));
    const poles = den => flat(roots(vector(den)));
    function frequencies(b, a, w) {
      return w.map(f => {
        const s = math.complex(0, f);
        return math.divide(horner(b, s), horner(a, s));
      });
    }
    const linspace = (lo, hi, n = 201) => Array.from({ length: n }, (_, i) => i === n - 1 ? hi : lo + (hi - lo) * i / (n - 1));
    const logspace = (lo, hi, n) => linspace(lo, hi, n).map(a => 10 ** a);
    const defaultFrequencies = (b, a) => {
      const rates = poles(a).concat(poles(b)).map(x => math.abs(x)).filter(x => x > 0 && Number.isFinite(x)).map(Math.log10);
      if (!rates.length) return logspace(-2, 2);
      return logspace(Math.floor(Math.min(...rates) - 1), Math.ceil(Math.max(...rates) + 1));
    };
    function frequencyVector(b, a, w) {
      const values = w === undefined ? defaultFrequencies(b, a) : flat(w);
      if (!values.length || values.some(x => !Number.isFinite(x) || x < 0)) throw new Error("Frequencies must be finite and nonnegative");
      return values;
    }
    function timesFor(den, time) {
      if (time === undefined) {
        const rates = poles(den).map(p => Math.abs(math.re(p))).filter(rate => rate > 0 && Number.isFinite(rate));
        return linspace(0, rates.length ? 7 / Math.min(...rates) : 10);
      }
      const requested = flat(time);
      if (!requested.length || requested.some((t, i) => !Number.isFinite(t) || t < 0 || i && t <= requested[i - 1]))
        throw new Error("Sample times must be finite, nonnegative, and strictly increasing");
      return requested.length === 1 ? requested[0] === 0 ? [0] : linspace(0, requested[0]) : requested;
    }
    function response(sys, time, kind, input) {
      const { num, den } = system(sys);
      const n = den.length - 1;
      if (num.length > den.length) throw new Error("Time response requires a proper transfer function");
      const t = kind === "lsim" ? flat(time) : timesFor(den, time);
      if (!t.length || t.some((x, i) => !Number.isFinite(x) || x < 0 || i && x <= t[i - 1])) throw new Error("Invalid time vector");
      const u = kind === "lsim" ? flat(input) : t.map(() => Number(kind === "step"));
      if (t.length !== u.length || !u.every(Number.isFinite)) throw new Error("Input values must be finite and match the time vector");
      limits(t.length, n);
      limits(n + 2, n + 2);
      const a = den.map(x => x / den[0]), b = Array(den.length - num.length).fill(0).concat(num.map(x => x / den[0]));
      const direct = b[0];
      const c = a.slice(1).map((x, i) => b[i + 1] - x * direct);
      let x = Array.from({ length: n }, (_, i) => Number(kind === "impulse" && i === 0));
      // Controllable companion form. Two augmented states hold a linear input and its slope.
      const block = Array.from({ length: n + 2 }, (_, i) => Array.from({ length: n + 2 }, (_, j) => {
        if (i === 0 && n) return j < n ? -a[j + 1] : Number(j === n);
        if (i < n) return Number(j === i - 1);
        return Number(i === n && j === n + 1);
      }));
      let cachedStep = 0, transition;
      function advance(h, start, slope) {
        if (!n || !h) return;
        if (!transition || Math.abs(cachedStep - h) > 8 * Number.EPSILON * h) {
          transition = math.expm(block.map(row => row.map(v => h * v))).toArray();
          cachedStep = h;
        }
        x = math.multiply(transition, x.concat(start, slope)).slice(0, n);
      }
      const states = [];
      if (kind !== "lsim") advance(t[0], u[0], 0);
      const y = t.map((time, i) => {
        if (i) {
          const h = time - t[i - 1];
          advance(h, u[i - 1], (u[i] - u[i - 1]) / h);
        }
        if (kind === "lsim") states.push(x.slice());
        return c.reduce((sum, value, j) => sum + value * x[j], direct * u[i]);
      });
      return [column(y), column(t), array(states)];
    }
    function timePlot(label, y, t) {
      invoke("plot", [t, y]);
      invoke("title", [label]);
      invoke("xlabel", ["Time (s)"]);
      invoke("ylabel", ["Amplitude"]);
      invoke("grid", ["on"]);
    }
    simple({
      tf: transfer,
      series: (g, h) => {
        const a = system(g), b = system(h);
        return combine(multiply(a.num, b.num), multiply(a.den, b.den));
      },
      parallel: (g, h) => {
        const a = system(g), b = system(h);
        return combine(add(multiply(a.num, b.den), multiply(b.num, a.den)), multiply(a.den, b.den));
      },
      feedback: (g, h = 1, sign = -1) => {
        const a = system(g), b = system(h);
        if (sign !== 1 && sign !== -1) throw new Error("Feedback sign must be +1 or -1");
        return combine(multiply(a.num, b.den), add(multiply(a.den, b.den), multiply(a.num, b.num), -sign));
      },
      pole: sys => roots(vector(system(sys).den)),
      zero: sys => roots(vector(system(sys).num)),
      dcgain: sys => {
        let { num, den } = system(sys);
        while (num.length > 1 && den.length > 1 && num.at(-1) === 0 && den.at(-1) === 0) {
          num = num.slice(0, -1);
          den = den.slice(0, -1);
        }
        if (num.every(x => x === 0)) return 0;
        return num.at(-1) / den.at(-1);
      }
    });
    for (const kind of ["step", "impulse", "lsim"]) define(kind, ([sys, timeOrInput, time], count) => {
      const data = response(sys, kind === "lsim" ? time : timeOrInput, kind, timeOrInput);
      if (count) return multi(count, kind === "lsim" ? data : data.slice(0, 2));
      timePlot({ step: "Step response", impulse: "Impulse response", lsim: "Simulated response" }[kind], ...data);
    });
    define("bode", ([sys, w], count) => {
      const { num, den } = system(sys), f = frequencyVector(num, den, w), h = frequencies(num, den, f);
      const mag = h.map(x => math.abs(x));
      let previous, correction = 0;
      const phase = h.map(x => {
        const angle = math.arg(x) * 180 / Math.PI;
        if (previous !== undefined && Math.abs(angle - previous) > 180) correction -= 360 * Math.sign(angle - previous);
        previous = angle;
        return angle + correction;
      });
      if (count) return multi(count, [column(mag), column(phase), column(f)]);
      const fig = currentFigure();
      const axes = fig.axes[fig.active];
      const custom = fig.grid[0] * fig.grid[1] > 1 || !!(axes && (axes.series.length || axes.title || axes.hold));
      if (custom) {
        invoke("semilogx", [column(f), column(mag.map(x => 20 * Math.log10(x)))]);
        if (!axes || !axes.title) invoke("title", ["Bode response"]);
        invoke("xlabel", ["Frequency (rad/s)"]);
        invoke("ylabel", ["Magnitude (dB)"]);
        invoke("grid", ["on"]);
        return;
      }
      invoke("subplot", [2, 1, 1]);
      invoke("semilogx", [column(f), column(mag.map(x => 20 * Math.log10(x)))]);
      invoke("title", ["Bode response"]);
      invoke("ylabel", ["Magnitude (dB)"]);
      invoke("grid", ["on"]);
      invoke("subplot", [2, 1, 2]);
      invoke("semilogx", [column(f), column(phase)]);
      invoke("xlabel", ["Frequency (rad/s)"]);
      invoke("ylabel", ["Phase (deg)"]);
      invoke("grid", ["on"]);
    });
    define("freqs", ([b, a, w], count) => {
      const sys = transfer(b, a);
      const { num, den } = sys.data;
      const f = typeof w === "number" && Number.isSafeInteger(w) && w > 1
        ? (() => { limits(1, w); const ends = defaultFrequencies(num, den); return logspace(Math.log10(ends[0]), Math.log10(ends.at(-1)), w); })()
        : frequencyVector(num, den, w);
      if (!count) return invoke("bode", [sys, vector(f)]);
      const h = frequencies(num, den, f);
      const preserveRow = w !== undefined && shape(w)[0] === 1 && flat(w).length > 1;
      const result = preserveRow ? vector : column;
      return multi(count, [result(h), result(f)]);
    });
  }

  if (typeof module === "object" && module.exports) module.exports = addControl;
  else root.NumLabControl = addControl;
})(globalThis);
