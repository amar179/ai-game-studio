 // App State, Project Hub, Gemini AI Integration & Export
(function () {
  const STORAGE_KEY = "ai_game_studio_projects_v1";
  const API_KEY_STORAGE = "ai_game_studio_gemini_key";

  let projects = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  let activeProject = null;

  // Elements
  const hubScreen = document.getElementById("hub-screen");
  const editorScreen = document.getElementById("editor-screen");
  const projectGrid = document.getElementById("project-grid");
  const activeTitle = document.getElementById("active-project-title");
  const previewFrame = document.getElementById("preview-frame");
  const apiKeyInput = document.getElementById("gemini-api-key");
  const promptInput = document.getElementById("ai-prompt");
  const aiLog = document.getElementById("ai-log");
  const assetList = document.getElementById("asset-list");
  const assetTray = document.getElementById("asset-tray");

  // Modals
  const modalCreate = document.getElementById("modal-create");
  const modalExport = document.getElementById("modal-export");

  // Load saved API key
  apiKeyInput.value = localStorage.getItem(API_KEY_STORAGE) || "";
  apiKeyInput.addEventListener("input", () => {
    localStorage.setItem(API_KEY_STORAGE, apiKeyInput.value.trim());
  });

  function saveProjects() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  }

  function addLog(text, type = "system") {
    const div = document.createElement("div");
    div.className = `msg ${type}`;
    div.textContent = text;
    aiLog.appendChild(div);
    aiLog.scrollTop = aiLog.scrollHeight;
  }

  function renderHub() {
    projectGrid.innerHTML = "";
    if (projects.length === 0) {
      projectGrid.innerHTML = `<div class="asset-empty">Abhi koi project nahi hai. Upar "+ Create Your Project" button dabayein.</div>`;
      return;
    }
    projects.forEach((p) => {
      const card = document.createElement("div");
      card.className = "project-card";
      card.innerHTML = `
        <h3>${p.name}</h3>
        <p>Updated: ${new Date(p.updatedAt).toLocaleDateString()}</p>
        <div class="card-actions">
          <button class="btn small secondary">Open</button>
        </div>
      `;
      card.addEventListener("click", () => openProject(p.id));
      projectGrid.appendChild(card);
    });
  }

  function openProject(id) {
    activeProject = projects.find((p) => p.id === id);
    if (!activeProject) return;
    activeTitle.textContent = activeProject.name;
    hubScreen.classList.remove("active");
    editorScreen.classList.add("active");

    GameStudioEngine.clearAssets();
    renderAssets();
    GameStudioEngine.init(document.getElementById("renderCanvas"));
    GameStudioEngine.runCode(activeProject.code || GameStudioEngine.getDefaultCode());
  }

  function renderAssets() {
    const assets = GameStudioEngine.getAssets();
    assetList.innerHTML = "";
    if (assets.length === 0) {
      assetList.innerHTML = `<div class="asset-empty">Yahan apni free .glb / .gltf files drag-and-drop ya upload karein.</div>`;
      return;
    }
    assets.forEach(({ manifest }) => {
      const chip = document.createElement("div");
      chip.className = "asset-chip";
      chip.innerHTML = `
        <strong>${manifest.fileName}</strong>
        <span>Meshes: ${manifest.meshes.length} | Anims: ${manifest.animations.length}</span>
      `;
      assetList.appendChild(chip);
    });
  }

  async function handleFiles(fileList) {
    for (const file of fileList) {
      if (!/\.(glb|gltf)$/i.test(file.name)) continue;
      addLog(`Scanning 3D model: ${file.name}...`, "system");
      const m = await GameStudioEngine.inspectModelFile(file);
      addLog(`Ready: ${m.fileName} (Anims: ${m.animations.join(", ") || "none"})`, "ai");
    }
    renderAssets();
  }

  // Extract pure JS code from Gemini response
  function extractCode(text) {
    const match = text.match(/```(?:javascript|js)?\s*([\s\S]*?)```/i);
    return match ? match[1].trim() : text.trim();
  }

  async function callGemini({ prompt, includeScreenshot = false }) {
    const apiKey = apiKeyInput.value.trim();
    if (!apiKey) {
      addLog("Pehle upar apni Gemini API Key daalein!", "err");
      return;
    }

    const manifest = GameStudioEngine.getAssetManifest();
    const errors = GameStudioEngine.getErrors();
    const systemText = `You are an expert Babylon.js 3D game developer inside an AI Game Studio.
Return ONLY runnable JavaScript code inside a single \`\`\`javascript ... \`\`\` block that creates and returns a BABYLON.Scene.
Available globals: BABYLON, engine, canvas, getAssetUrl(filename).
Use procedural effects (ParticleSystem for smoke/fire, lighting, shadows, Sky/clouds, WASD + touch controls) combined with any uploaded models below.
Uploaded .glb/.gltf assetManifest: ${JSON.stringify(manifest)}
Captured runtime errors: ${JSON.stringify(errors)}
Current code:
${activeProject.code || GameStudioEngine.getDefaultCode()}`;

    const parts = [{ text: `${systemText}\n\nUser Request: ${prompt}` }];
    if (includeScreenshot) {
      const b64 = GameStudioEngine.captureScreenshotBase64();
      if (b64) {
        parts.push({ inlineData: { mimeType: "image/png", data: b64 } });
      }
    }

    addLog(includeScreenshot ? "AI screenshot aur errors check kar raha hai..." : "AI code generate kar raha hai...", "system");

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts }] }),
        }
      );
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        addLog("AI response empty ya API error: " + JSON.stringify(data.error || data), "err");
        return;
      }
      const code = extractCode(rawText);
      activeProject.code = code;
      activeProject.updatedAt = Date.now();
      saveProjects();
      GameStudioEngine.runCode(code);
      addLog("Game update ho gaya aur live preview mein chal raha hai!", "ai");
    } catch (err) {
      addLog("Network error: " + err.message, "err");
    }
  }

  function getSdkSnippet(platform, gameId) {
    if (platform === "gamemonetize") {
      return `<script type="text/javascript">
  window.SDK_OPTIONS = {
    gameId: "${gameId || "YOUR_GAME_ID"}",
    onEvent: function (a) {}
  };
  (function (a, b, c) {
    var d = a.getElementsByTagName(b)[0];
    a.getElementById(c) || (a = a.createElement(b), a.id = c, a.src = "https://api.gamemonetize.com/sdk.js", d.parentNode.insertBefore(a, d))
  })(document, "script", "gamemonetize-sdk");
</script>`;
    }
    if (platform === "playgama") {
      return `<script src="https://bridge.playgama.com/v1/stable/playgama-bridge.js"></script>
<script>window.PLAYGAMA_GAME_ID = "${gameId || "YOUR_GAME_ID"}";</script>`;
    }
    return "";
  }

  async function exportZip() {
    if (!activeProject || !window.JSZip) return;
    const platform = document.getElementById("sdk-platform").value;
    const gameId = document.getElementById("sdk-game-id").value.trim();
    const sdk = getSdkSnippet(platform, gameId);

    const exportHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${activeProject.name}</title>
  <style>html,body,#renderCanvas{width:100%;height:100%;margin:0;overflow:hidden;background:#000;}</style>
  <script src="https://cdn.babylonjs.com/babylon.js"></script>
  <script src="https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js"></script>
  ${sdk}
</head>
<body>
  <canvas id="renderCanvas"></canvas>
  <script>
    const canvas = document.getElementById("renderCanvas");
    const engine = new BABYLON.Engine(canvas, true);
    const getAssetUrl = (name) => "assets/" + name;
    const scene = (function(BABYLON, engine, canvas, getAssetUrl) {
      ${activeProject.code}
    })(BABYLON, engine, canvas, getAssetUrl);
    engine.runRenderLoop(() => scene.render());
    window.addEventListener("resize", () => engine.resize());
  </script>
</body>
</html>`;

    const zip = new JSZip();
    zip.file("index.html", exportHtml);
    const assetsFolder = zip.folder("assets");
    GameStudioEngine.getAssets().forEach(({ file }) => {
      assetsFolder.file(file.name, file);
    });
    const blob = await zip.generateAsync({ type: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${activeProject.name.toLowerCase().replace(/\s+/g, "-")}.zip`;
    a.click();
    modalExport.classList.add("hidden");
  }

  // Event Listeners
  document.getElementById("btn-open-create").onclick = () => {
    document.getElementById("new-project-name").value = "";
    modalCreate.classList.remove("hidden");
  };
  document.getElementById("btn-cancel-create").onclick = () => modalCreate.classList.add("hidden");
  document.getElementById("btn-confirm-create").onclick = () => {
    const name = document.getElementById("new-project-name").value.trim() || "Untitled Game";
    const proj = { id: "p_" + Date.now(), name, code: GameStudioEngine.getDefaultCode(), updatedAt: Date.now() };
    projects.unshift(proj);
    saveProjects();
    modalCreate.classList.add("hidden");
    renderHub();
    openProject(proj.id);
  };

  document.getElementById("btn-back-hub").onclick = () => {
    editorScreen.classList.remove("active");
    hubScreen.classList.add("active");
    renderHub();
  };

  document.getElementById("btn-view-desktop").onclick = (e) => {
    previewFrame.className = "preview-frame desktop";
    e.target.classList.add("active");
    document.getElementById("btn-view-mobile").classList.remove("active");
    setTimeout(() => GameStudioEngine.resize(), 220);
  };
  document.getElementById("btn-view-mobile").onclick = (e) => {
    previewFrame.className = "preview-frame mobile";
    e.target.classList.add("active");
    document.getElementById("btn-view-desktop").classList.remove("active");
    setTimeout(() => GameStudioEngine.resize(), 220);
  };

  document.getElementById("btn-run-code").onclick = () => {
    if (activeProject) GameStudioEngine.runCode(activeProject.code);
  };

  document.getElementById("asset-file-input").onchange = (e) => handleFiles(e.target.files);
  assetTray.addEventListener("dragover", (e) => { e.preventDefault(); assetTray.classList.add("dragover"); });
  assetTray.addEventListener("dragleave", () => assetTray.classList.remove("dragover"));
  assetTray.addEventListener("drop", (e) => {
    e.preventDefault();
    assetTray.classList.remove("dragover");
    handleFiles(e.dataTransfer.files);
  });

  document.getElementById("btn-generate-ai").onclick = () => {
    const prompt = promptInput.value.trim();
    if (!prompt) return;
    addLog(prompt, "user");
    promptInput.value = "";
    callGemini({ prompt, includeScreenshot: false });
  };
  document.getElementById("btn-autofix-ai").onclick = () => {
    callGemini({
      prompt: "Inspect the attached canvas screenshot and runtime errors. Fix any visual bugs, missing models, camera issues, or JavaScript errors.",
      includeScreenshot: true,
    });
  };

  document.getElementById("btn-open-export").onclick = () => modalExport.classList.remove("hidden");
  document.getElementById("btn-cancel-export").onclick = () => modalExport.classList.add("hidden");
  document.getElementById("btn-confirm-export").onclick = exportZip;

  renderHub();
})();
