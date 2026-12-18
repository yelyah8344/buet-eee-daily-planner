import { Simulation } from "../vendor/eecircuit/eecircuit-engine.mjs";

const sim = new Simulation();
const ready = sim.start();
ready.then(() => self.postMessage({ ready: true }), error => self.postMessage({ failure: error.message }));

self.onmessage = async ({ data }) => {
  try {
    await ready;
    sim.setNetList(data);
    const result = await sim.runSim();
    self.postMessage({ result, info: sim.getInfo(), errors: sim.getError() });
  } catch (error) {
    self.postMessage({ failure: error.message });
  }
};
