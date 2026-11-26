# ONNX Runtime Web 1.31.1 (vendored, unmodified)

The runtime the AI edition (`dist/VoiceFX-AI.html`) runs its models with, on the graphics card (WebGPU) or the
processor (WebAssembly). MIT licence (`LICENSE`), Microsoft Corporation.

| File | From | SHA-256 |
|---|---|---|
| `ort.webgpu.bundle.min.mjs` | npm `onnxruntime-web@1.31.1`, `dist/` | `c90275ffcd0e74e8...` (first 16 hex digits) |
| `ort-wasm-simd-threaded.asyncify.wasm` | npm `onnxruntime-web@1.31.1`, `dist/` | `ca319e9539cd0f1e...` |

The npm package has no licence file of its own (its `package.json` says MIT); `LICENSE` is the MIT licence of the
ONNX Runtime repository (github.com/microsoft/onnxruntime).

`build.js` puts the module in the built file as inert text (`<script type="text/plain" id="vfx-ort-runtime">`, its
source map comment left out) and the WebAssembly deflated and base64-encoded (`#vfx-ort-wasm`). The AI worker imports
the module from a `blob:` URL it makes itself (a page opened from disk can import a module only that way, and only
inside the worker that made the URL) and hands ONNX Runtime the WebAssembly bytes (`env.wasm.wasmBinary`), so
nothing is fetched. One thread (`numThreads = 1`): a page opened from disk is not cross-origin isolated.

To update: take `dist/ort.webgpu.bundle.min.mjs` and the `.wasm` it names (`grep -o "ort-wasm[a-z.-]*wasm"`) from
the new npm package, replace both files here, and update the table and `AI_RUNTIME` in `build.js`.
