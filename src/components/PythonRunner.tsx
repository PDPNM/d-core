"use client";

import React from "react";

/** Runs Python (Pyodide) inside a sandboxed frame: no access to Leander, its storage or the login. */
export default function PythonRunner({ code }: { code: string }) {
  const data = JSON.stringify(code).replace(/</g, "\\u003c");
  const doc = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:10px;background:#050811;color:#edf4ff;font:12px monospace;white-space:pre-wrap"><div id="o">Loading Python...</div><script src="https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js"></script><script>
(async function(){
  const out = document.getElementById("o"); const say = (t) => { out.textContent += t + "\\n"; };
  try {
    const py = await loadPyodide({ stdout: say, stderr: say });
    await py.loadPackagesFromImports(${data});
    out.textContent = "";
    const r = await py.runPythonAsync(${data});
    if (r !== undefined) say(String(r));
    if (!out.textContent) say("(finished with no output)");
  } catch (e) { say(String(e)); }
})();
</script>`;
  return <iframe title="Python output" sandbox="allow-scripts" srcDoc={doc} className="w-full h-44 border-0 border-t border-white/10" />;
}
