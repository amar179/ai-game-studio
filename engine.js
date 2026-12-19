// Babylon.js Runtime, Asset Inspector, Screenshot & Error Capture
window.GameStudioEngine = (function () {
  let engine = null;
  let scene = null;
  let canvas = null;
  let runtimeErrors = [];
  const assetBlobs = new Map(); // filename -> { file, url, manifest }

  function init(canvasEl) {
    canvas = canvasEl;
    if (!window.BABYLON) {
      recordError("Babylon.js CDN load nahi hua. Internet check karein.");
      return;
    }
    engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    window.addEventListener("resize", () => engine && engine.resize());
    runStarterScene();
  }

  function recordError(msg) {
    runtimeErrors.push(String(msg));
    if (runtimeErrors.length > 20) runtimeErrors.shift();
    updateErrorBadge();
  }

  function clearErrors() {
    runtimeErrors = [];
    updateErrorBadge();
  }

  function getErrors() {
    return runtimeErrors.slice();
  }

  function updateErrorBadge() {
    const badge = document.getElementById("error-badge");
    if (!badge) return;
    if (runtimeErrors.length === 0) {
      badge.classList.add("hidden");
    } else {
      badge.textContent = `${runtimeErrors.length} Error${runtimeErrors.length > 1 ? "s" : ""}`;
      badge.classList.remove("hidden");
    }
  }

  function getDefaultCode() {
    return `// Default Babylon.js Scene
const scene = new BABYLON.Scene(engine);
scene.clearColor = new BABYLON.Color4(0.08, 0.12, 0.22, 1);

const camera = new BABYLON.ArcRotateCamera("cam", -Math.PI / 2, Math.PI / 2.6, 12, BABYLON.Vector3.Zero(), scene);
camera.attachControl(canvas, true);

const light = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
light.intensity = 1.0;

const ground = BABYLON.MeshBuilder.CreateGround("ground", { width: 16, height: 16 }, scene);
const gMat = new BABYLON.StandardMaterial("gMat", scene);
gMat.diffuseColor = new BABYLON.Color3(0.14, 0.2, 0.28);
ground.material = gMat;

const box = BABYLON.MeshBuilder.CreateBox("heroBox", { size: 2 }, scene);
box.position.y = 1.5;
const bMat = new BABYLON.StandardMaterial("bMat", scene);
bMat.diffuseColor = new BABYLON.Color3(0.49, 0.23, 0.93);
box.material = bMat;

scene.onBeforeRenderObservable.add(() => {
  box.rotation.y += 0.015;
});
return scene;`;
  }

  function runStarterScene() {
    runCode(getDefaultCode());
  }

  function runCode(userCode) {
    if (!engine) return;
    clearErrors();
    if (scene) {
      engine.stopRenderLoop();
      scene.dispose();
      scene = null;
    }

    // Helper exposed to AI-generated code to load uploaded .glb models by filename
    const getAssetUrl = (filename) => {
      const entry = assetBlobs.get(filename);
      return entry ? entry.url : null;
    };

    try {
      const fn = new Function("BABYLON", "engine", "canvas", "getAssetUrl", userCode);
      const createdScene = fn(BABYLON, engine, canvas, getAssetUrl);
      if (createdScene && typeof createdScene.render === "function") {
        scene = createdScene;
        engine.runRenderLoop(() => {
          try {
            if (scene) scene.render();
          } catch (err) {
            recordError(err.message || err);
          }
        });
      } else {
        recordError("Code ne valid Babylon.js scene return nahi kiya.");
      }
    } catch (err) {
      recordError(err.message || err);
    }
  }

  function resize() {
    if (engine) engine.resize();
  }

  function captureScreenshotBase64() {
    if (!canvas) return null;
    try {
      return canvas.toDataURL("image/png").split(",")[1];
    } catch (err) {
      recordError("Screenshot capture failed: " + err.message);
      return null;
    }
  }

  async function inspectModelFile(file) {
    const url = URL.createObjectURL(file);
    const manifest = {
      fileName: file.name,
      meshes: [],
      animations: [],
      size: null,
    };

    if (window.BABYLON && engine) {
      try {
        const tempScene = new BABYLON.Scene(engine);
        const result = await BABYLON.SceneLoader.ImportMeshAsync("", url, "", tempScene, null, "." + file.name.split(".").pop());
        manifest.meshes = result.meshes.map((m) => m.name).slice(0, 25);
        manifest.animations = (result.animationGroups || []).map((a) => a.name);
        if (result.meshes.length > 0) {
          const bInfo = result.meshes[0].getHierarchyBoundingVectors(true);
          const s = bInfo.max.subtract(bInfo.min);
          manifest.size = { x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2) };
        }
        tempScene.dispose();
      } catch (e) {
        manifest.note = "Could not auto-inspect, but file is ready to load.";
      }
    }

    assetBlobs.set(file.name, { file, url, manifest });
    return manifest;
  }

  function getAssets() {
    return Array.from(assetBlobs.values());
  }

  function getAssetManifest() {
    return getAssets().map((a) => a.manifest);
  }

  function clearAssets() {
    assetBlobs.forEach((a) => URL.revokeObjectURL(a.url));
    assetBlobs.clear();
  }

  // Capture global errors
  window.addEventListener("error", (e) => recordError(e.message));
  const origErr = console.error.bind(console);
  console.error = function (...args) {
    recordError(args.map(String).join(" "));
    origErr(...args);
  };

  return {
    init,
    runCode,
    getDefaultCode,
    resize,
    captureScreenshotBase64,
    inspectModelFile,
    getAssets,
    getAssetManifest,
    clearAssets,
    getErrors,
    recordError,
  };
})();
