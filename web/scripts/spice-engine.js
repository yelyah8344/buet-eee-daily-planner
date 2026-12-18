/* Lazy module worker. Termination also interrupts ngspice when it is busy. */
(function () {
  "use strict";
  const url = typeof document === "undefined" ? null : new URL("spice-worker.mjs", document.currentScript.src);
  let worker, loading, pending;

  function normalize(result) {
    if (!result?.data?.length || !result.numPoints) throw new Error("The simulator returned no results.");
    const kind = /Plotname:\s*([^\r\n]+)/i.exec(result.header)?.[1];
    const analysis = { "Operating Point": "op", "AC Analysis": "ac", "DC transfer characteristic": "dc",
      "Transient Analysis": "tran" };
    return { kind: analysis[kind] || (result.dataType === "complex" ? "ac" : "dc"),
      vectors: result.data.map(({ name, type, values }) => ({
        name: name.toLowerCase(), type,
        values: result.dataType === "complex" ? values.map(v => ({ re: v.real, im: v.img })) : values,
      })) };
  }

  function settle(job, method, value) {
    if (!job) return;
    clearTimeout(job.timer);
    job[method](value);
  }

  function cancel(reason = "Simulation cancelled.") {
    worker?.terminate();
    worker = null;
    settle(loading, "reject", new Error(reason));
    settle(pending, "reject", new Error(reason));
    loading = pending = null;
  }

  function preload() {
    if (worker) return loading?.promise || Promise.resolve();
    const promise = new Promise((resolve, reject) => {
      const instance = new Worker(url, { type: "module" });
      worker = instance;
      loading = { resolve, reject, timer: setTimeout(() => cancel("Simulator loading timed out."), 45000) };
      instance.onerror = e => {
        if (worker !== instance) return;
        e.preventDefault();
        cancel(e.message || "Could not load the simulator.");
      };
      instance.onmessageerror = () => cancel("Could not read the simulator response.");
      instance.onmessage = ({ data }) => {
        if (worker !== instance) return;
        if (data.ready) {
          settle(loading, "resolve");
          loading = null;
        } else if (data.failure) {
          cancel(data.failure);
        } else if (pending) {
          const job = pending;
          pending = null;
          try {
            const result = normalize(data.result);
            settle(job, "resolve", { ...result, info: data.info || "", errors: data.errors || [] });
          } catch (error) {
            settle(job, "reject", new Error([...data.errors || [], data.info].filter(Boolean).join("\n") || error.message));
          }
        }
      };
    });
    if (loading) loading.promise = promise;
    return promise;
  }

  async function run(netlist) {
    // Imported SPICE is data. File and command directives are only preserved for export.
    if (/^\s*\.(?:control|endc|include|inc|lib|hdl|osdi|load|csparam)\b/im.test(netlist)) {
      throw new Error("Remove file or command directives before running this netlist.");
    }
    const ready = preload(), instance = worker;
    await ready;
    if (instance !== worker) throw new Error("Simulation cancelled.");
    if (pending) throw new Error("A simulation is already running.");
    return new Promise((resolve, reject) => {
      pending = { resolve, reject, timer: setTimeout(() => cancel("Simulation timed out."), 20000) };
      instance.postMessage(netlist);
    });
  }

  window.SpiceEngine = Object.freeze({ preload, run, cancel, normalize });
})();
