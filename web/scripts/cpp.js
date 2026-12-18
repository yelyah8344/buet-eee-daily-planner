(function () {
  "use strict";
  const { cpp, el, editor, library } = window.ProgrammingLabs;
  const byId = id => document.getElementById("cpp-" + id);
  const examples = {
    "Hello world (C)": { lang: "c", code: `#include <stdio.h>

int main(void) {
    puts("Hello, world!");
    return 0;
}` },
    "Sum numbers with scanf (C)": { lang: "c", stdin: "3\n1 2 3", code: `#include <stdio.h>

int main(void) {
    int n, value, sum = 0;
    if (scanf("%d", &n) != 1 || n < 0) return 1;
    for (int i = 0; i < n; ++i) {
        if (scanf("%d", &value) != 1) return 2;
        sum += value;
    }
    printf("%d\\n", sum);
    return 0;
}` },
    "Bitwise tricks (C)": { lang: "c", code: `#include <stdio.h>

int main(void) {
    unsigned value = 0xau;
    value |= 1u << 2;    /* Set bit 2. */
    value &= ~(1u << 3); /* Clear bit 3. */
    value ^= 1u;         /* Toggle bit 0. */
    printf("value = %u, bit 1 = %u\\n", value, (value >> 1) & 1u);
}` },
    "Pointers and arrays (C)": { lang: "c", code: `#include <stdio.h>

int main(void) {
    int samples[] = {3, 5, 8, 13};
    const int *end = samples + sizeof samples / sizeof samples[0];
    for (int *p = samples; p != end; ++p) {
        *p *= 2;
        printf("%d\\n", *p);
    }
}` },
    "Constructor and destructor order (C++)": { lang: "cpp", code: `#include <iostream>

class Scope {
    const char* name;
public:
    explicit Scope(const char* label) : name(label) {
        std::cout << "Enter " << name << '\\n';
    }
    ~Scope() { std::cout << "Leave " << name << '\\n'; }
};

int main() {
    Scope outer("outer");
    { Scope inner("inner"); }
}` },
    "Vector, sort, and map (C++)": { lang: "cpp", code: `#include <algorithm>
#include <iostream>
#include <map>
#include <vector>

int main() {
    std::vector<int> measurements{3, 8, 3, 5, 8, 3};
    std::sort(measurements.begin(), measurements.end());
    std::map<int, int> counts;
    for (int value : measurements) ++counts[value];
    for (const auto& [value, count] : counts)
        std::cout << value << ": " << count << '\\n';
}` }
  };

  window.CppCodeLab = { open() {} };
  document.addEventListener("DOMContentLoaded", () => {
    const panel = byId("panel");
    if (!panel) return;
    if (document.documentElement.dataset.platform !== "web") {
      byId("desktop").hidden = false;
      byId("website").addEventListener("click", event => {
        const invoke = window.__TAURI__?.core?.invoke;
        if (!invoke) return;
        event.preventDefault();
        invoke("learn_open_link", { link: "programming" }).catch(error => { byId("desktop-status").textContent = String(error); });
      });
      return;
    }
    byId("web").hidden = false;
    const code = byId("code"), lang = byId("lang"), stdin = byId("stdin"), standard = byId("standard");
    const run = byId("run"), compile = byId("compile"), stop = byId("stop"), status = byId("status");
    const diagnostics = byId("diagnostics"), output = byId("output"), progress = byId("progress");
    const edit = editor(code, byId("lines"));
    function changeLang() {
      byId("filename").textContent = lang.value === "cpp" ? "main.cpp" : "main.c";
      const standards = lang.value === "cpp" ? [["C++17", "c++17"], ["C++20", "c++20"]] : [["C11", "c11"], ["C17", "c17"]];
      standard.replaceChildren(...standards.map(([label, value]) => new Option(label, value)));
    }
    lang.onchange = changeLang;
    library({
      store: cpp, panel: byId("web"), examples, status: text => { byId("file-status").textContent = text; },
      current: () => ({ code: code.value, lang: lang.value, stdin: stdin.value }),
      open: item => {
        code.value = item?.code ?? "";
        lang.value = item?.lang ?? "c";
        stdin.value = item?.stdin ?? "";
        changeLang(); edit.sync();
      }
    });

    let compiler, runner, timer, phase = "idle", pending, entered = false;
    let outputBytes = 0;
    const seconds = ms => (ms / 1000).toFixed(2) + " s";
    const mb = bytes => (bytes / 1e6).toFixed(1);
    function state(next, text) {
      phase = next;
      status.textContent = text;
      run.disabled = compile.disabled = ["loading", "compiling", "running"].includes(next);
      stop.disabled = !run.disabled;
      stop.textContent = next === "loading" ? "Cancel" : "Stop";
      progress.hidden = next !== "loading";
    }
    function append(text, stream) {
      if (outputBytes >= 550000) return;
      outputBytes += text.length;
      output.append(stream === "stderr" ? el("span", text, "code-lab-stderr") : document.createTextNode(text));
      output.scrollTop = output.scrollHeight;
    }
    function showDiagnostics(log) {
      diagnostics.replaceChildren();
      for (const line of log.trimEnd().split("\n").slice(0, 500)) {
        if (!line) continue;
        const hit = line.match(/(?:^|\/)main\.(?:cpp|c):(\d+):(\d+):/);
        const row = el(hit ? "button" : "div", line, hit ? "code-lab-diagnostic" : undefined);
        if (hit) {
          row.type = "button";
          row.onclick = () => edit.jump(Number(hit[1]), Number(hit[2]));
        }
        diagnostics.append(row);
      }
    }
    function shutdown(text) {
      clearTimeout(timer);
      if (phase === "running") { runner?.terminate(); runner = null; }
      else { compiler?.terminate(); compiler = null; }
      pending = null;
      state(compiler ? "ready" : "idle", text);
    }
    function runWasm(wasm, job, compileTime) {
      const current = new Worker("cpp-run-worker.js");
      runner = current;
      state("running", "Running · compiled in " + seconds(compileTime));
      timer = setTimeout(() => shutdown("Program stopped at the time limit."), job.limit * 1000);
      current.onmessage = ({ data }) => {
        if (runner !== current) return;
        if (data.type === "output") append(data.text, data.stream);
        if (data.type === "exit") shutdown("Exit code " + data.code + " · compiled in " + seconds(compileTime));
        if (data.type === "run-error") shutdown(data.message);
      };
      current.onerror = event => shutdown(event.message || "Could not run the WebAssembly program.");
      current.postMessage({ wasm, stdin: job.stdin, name: job.lang === "cpp" ? "main.cpp" : "main.c" }, [wasm.buffer]);
    }
    function start() {
      if (compiler) return;
      state("loading", "Loading … (104 MB, first time only)");
      progress.removeAttribute("value");
      const current = new Worker("cpp-compile-worker.mjs", { type: "module" });
      compiler = current;
      timer = setTimeout(() => shutdown("Clang load timed out. Try again to use any cached chunks."), 180000);
      current.onmessage = ({ data }) => {
        if (current !== compiler) return;
        if (data.type === "progress") {
          progress.max = data.total || 1; progress.value = data.bytes;
          status.textContent = "Loading … (" + mb(data.bytes) + " / " + mb(data.total) + " MB, first time only)";
          return;
        }
        clearTimeout(timer);
        if (data.type === "load-error") { shutdown(data.message); return; }
        if (data.type === "ready") {
          panel.dataset.loadMs = String(Math.round(data.elapsed));
          panel.dataset.networkBytes = String(data.networkBytes);
          state("ready", data.networkBytes ? "Clang ready in " + seconds(data.elapsed) : "Clang ready from cache in " + seconds(data.elapsed));
          if (pending) submit();
          return;
        }
        const job = pending;
        pending = null;
        showDiagnostics(data.log || "");
        panel.dataset.compileMs = String(Math.round(data.elapsed));
        if (data.type === "compile-error") state("ready", data.log ? "Compilation failed" : data.message || "Compilation failed");
        else if (data.type === "compiled" && job?.run) runWasm(data.wasm, job, data.elapsed);
        else if (data.type === "compiled") state("ready", "Compiled in " + seconds(data.elapsed));
      };
      current.onerror = event => shutdown(event.message || "Could not load the Clang worker.");
      current.postMessage({ type: "load" });
    }
    function submit() {
      state("compiling", "Compiling " + byId("filename").textContent);
      timer = setTimeout(() => shutdown("Compiler stopped at the time limit."), 60000);
      compiler.postMessage(pending);
    }
    function makeJob(runProgram) {
      if (!code.value.trim() || ["compiling", "running", "loading"].includes(phase)) return;
      diagnostics.replaceChildren(); output.replaceChildren(); outputBytes = 0;
      pending = { type: "compile", code: code.value, lang: lang.value, stdin: stdin.value,
        standard: standard.value, optimized: byId("opt").value === "O2", warnings: byId("warnings").checked,
        run: runProgram, limit: Math.min(30, Math.max(1, Number(byId("limit").value) || 5)) };
      if (compiler) submit(); else start();
    }
    compile.onclick = () => makeJob(false);
    run.onclick = () => makeJob(true);
    stop.onclick = () => shutdown("Stopped.");
    code.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        makeJob(true);
      }
    });
    window.CppCodeLab.open = () => { if (!entered) { entered = true; start(); } };
  });
})();
