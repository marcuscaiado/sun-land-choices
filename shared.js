/* ==========================================================================
   Shared Quotes, State Management, PRNG & Smooth Value Noise
   ========================================================================== */

window.Sanctuary = (() => {
  const QUOTES = {
    hxh: {
      en: {
        lines: [
          { text: "Now, let us drink." },
          { text: "Let us drink." },
          { text: "Drink to the human race." },
          { text: "In every age, there will be good humans and bad humans.", stanza: true },
          { text: "Human life is too long to devote to reproduction, yet too short to devote to learning, in the helix of time." },
          { text: "Perhaps that is why humans succumb to desire and seek release.", stanza: true },
          { text: "Despite the fact that life is complete with the sun, the land, and the poetry." },
        ],
        meta: "Hunter × Hunter · Diego",
      },
      pt: {
        lines: [
          { text: "Agora, vamos beber." },
          { text: "Vamos beber." },
          { text: "Um brinde à raça humana." },
          { text: "Em todas as eras, haverá humanos bons e humanos maus.", stanza: true },
          { text: "A vida humana é longa demais para dedicar à reprodução, mas curta demais para dedicar ao aprendizado, na espiral do tempo." },
          { text: "Talvez seja por isso que os humanos cedem ao desejo e buscam libertação.", stanza: true },
          { text: "Apesar de a vida ser completa com o sol, a terra e a poesia." },
        ],
        meta: "Hunter × Hunter · Diego",
      },
    },
    tokyo: {
      en: {
        lines: [
          { text: "Life's simple." },
          { text: "You make choices and you don't look back." },
        ],
        meta: "Han · Tokyo Drift",
      },
      pt: {
        lines: [
          { text: "A vida é simples." },
          { text: "Você faz escolhas e não olha para trás." },
        ],
        meta: "Han · Desafio em Tóquio",
      },
    },
  };

  const UI_LABELS = {
    en: { hxh: "Sun & Land", tokyo: "Tokyo", gallery: "All 7" },
    pt: { hxh: "Sol e Terra", tokyo: "Tóquio", gallery: "Todas 7" },
  };

  // Deterministic PRNG (Mulberry32)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Smooth 1D/2D value noise for organic painterly motion & hills
  function createNoise(seed = 1337) {
    const rand = mulberry32(seed);
    const perm = new Uint8Array(512);
    const vals = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      vals[i] = rand();
      perm[i] = i;
    }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = perm[i];
      perm[i] = perm[j];
      perm[j] = tmp;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a, b, t) => a + (b - a) * t;

    function noise2D(x, y) {
      const xi = Math.floor(x) & 255;
      const yi = Math.floor(y) & 255;
      const xf = x - Math.floor(x);
      const yf = y - Math.floor(y);
      const u = fade(xf);
      const v = fade(yf);

      const aa = vals[perm[perm[xi] + yi]];
      const ba = vals[perm[perm[xi + 1] + yi]];
      const ab = vals[perm[perm[xi] + yi + 1]];
      const bb = vals[perm[perm[xi + 1] + yi + 1]];

      return lerp(lerp(aa, ba, u), lerp(ab, bb, u), v);
    }

    function fbm(x, y, octaves = 3) {
      let value = 0;
      let amp = 0.5;
      let freq = 1;
      for (let i = 0; i < octaves; i++) {
        value += amp * noise2D(x * freq, y * freq);
        freq *= 2.02;
        amp *= 0.5;
      }
      return value;
    }

    return { noise2D, fbm };
  }

  // Color helpers
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpColor(c1, c2, t) {
    return [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t),
    ];
  }

  function rgba(c, a = 1) {
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }

  function init({ versionLabel = "01", onSceneChange = null, lightText = false } = {}) {
    const state = {
      scene: localStorage.getItem("sanctuary-scene") === "tokyo" ? "tokyo" : "hxh",
      lang: localStorage.getItem("sanctuary-lang") === "pt" ? "pt" : "en",
      // Smooth numeric blend: 0 = HxH, 1 = Tokyo
      blend: localStorage.getItem("sanctuary-scene") === "tokyo" ? 1 : 0,
      targetBlend: localStorage.getItem("sanctuary-scene") === "tokyo" ? 1 : 0,
      pointer: { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, down: false },
    };

    const root = document.documentElement;
    const stage = document.querySelector(".stage");

    // Inject minimal HUD + Quote Layer if not already present
    const hudTop = document.createElement("header");
    hudTop.className = "hud-top";
    hudTop.innerHTML = `
      <div class="hud-pill">
        <a class="hud-link" href="index.html" data-i18n-gallery>All 7</a>
        <span class="hud-sep">·</span>
        <span class="hud-version-tag">${versionLabel}</span>
      </div>
      <div class="hud-pill" role="group" aria-label="Language">
        <button type="button" class="hud-btn" data-lang-btn="en">EN</button>
        <span class="hud-sep">/</span>
        <button type="button" class="hud-btn" data-lang-btn="pt">PT</button>
      </div>
    `;

    const quoteLayer = document.createElement("section");
    quoteLayer.className =
      "quote-layer " + (lightText ? "quote-layer--light-text" : "quote-layer--ink-text");
    quoteLayer.innerHTML = `
      <figure class="quote-card" id="quote-card">
        <blockquote class="quote-text" id="quote-text"></blockquote>
        <figcaption class="quote-meta" id="quote-meta">
          <span class="meta-dot" aria-hidden="true"></span>
          <span id="meta-label"></span>
        </figcaption>
      </figure>
    `;

    const hudBottom = document.createElement("nav");
    hudBottom.className = "hud-bottom";
    hudBottom.setAttribute("aria-label", "Scene");
    hudBottom.innerHTML = `
      <div class="scene-pill">
        <button type="button" class="scene-btn" data-scene-btn="hxh">
          <span class="scene-num">I</span>
          <span data-i18n-hxh>Sun &amp; Land</span>
        </button>
        <span class="scene-div" aria-hidden="true"></span>
        <button type="button" class="scene-btn" data-scene-btn="tokyo">
          <span class="scene-num">II</span>
          <span data-i18n-tokyo>Tokyo</span>
        </button>
      </div>
    `;

    stage.appendChild(hudTop);
    stage.appendChild(quoteLayer);
    stage.appendChild(hudBottom);

    const quoteCard = document.getElementById("quote-card");
    const quoteText = document.getElementById("quote-text");
    const quoteMeta = document.getElementById("quote-meta");
    const metaLabel = document.getElementById("meta-label");
    const sceneBtns = hudBottom.querySelectorAll("[data-scene-btn]");
    const langBtns = hudTop.querySelectorAll("[data-lang-btn]");
    const labelHxh = hudBottom.querySelector("[data-i18n-hxh]");
    const labelTokyo = hudBottom.querySelector("[data-i18n-tokyo]");
    const labelGallery = hudTop.querySelector("[data-i18n-gallery]");

    let timer = null;

    function renderQuote() {
      const entry = QUOTES[state.scene][state.lang];
      const stagger = state.scene === "hxh" ? 115 : 160;
      quoteText.innerHTML = "";
      entry.lines.forEach((line, i) => {
        const span = document.createElement("span");
        span.className = "quote-line" + (line.stanza ? " quote-line--stanza" : "");
        span.textContent = line.text;
        span.style.setProperty("--d", `${i * stagger}ms`);
        quoteText.appendChild(span);
      });
      metaLabel.textContent = entry.meta;
      quoteMeta.style.setProperty("--md", `${entry.lines.length * stagger + 130}ms`);
      quoteMeta.style.animation = "none";
      void quoteMeta.offsetWidth;
      quoteMeta.style.animation = "";
    }

    function syncUI() {
      root.setAttribute("data-scene", state.scene);
      root.setAttribute("data-lang", state.lang);
      root.lang = state.lang === "pt" ? "pt-BR" : "en";

      labelHxh.textContent = UI_LABELS[state.lang].hxh;
      labelTokyo.textContent = UI_LABELS[state.lang].tokyo;
      labelGallery.textContent = UI_LABELS[state.lang].gallery;

      sceneBtns.forEach((b) => {
        const active = b.dataset.sceneBtn === state.scene;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      langBtns.forEach((b) => {
        const active = b.dataset.langBtn === state.lang;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
    }

    function transition(fn) {
      clearTimeout(timer);
      quoteCard.classList.add("is-fading");
      timer = setTimeout(() => {
        fn();
        syncUI();
        renderQuote();
        quoteCard.classList.remove("is-fading");
      }, 320);
    }

    function setScene(next) {
      if (next === state.scene) return;
      localStorage.setItem("sanctuary-scene", next);
      state.targetBlend = next === "tokyo" ? 1 : 0;
      if (onSceneChange) onSceneChange(next);
      transition(() => {
        state.scene = next;
      });
    }

    function setLang(next) {
      if (next === state.lang) return;
      localStorage.setItem("sanctuary-lang", next);
      transition(() => {
        state.lang = next;
      });
    }

    sceneBtns.forEach((b) => b.addEventListener("click", () => setScene(b.dataset.sceneBtn)));
    langBtns.forEach((b) => b.addEventListener("click", () => setLang(b.dataset.langBtn)));

    window.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        setScene(state.scene === "hxh" ? "tokyo" : "hxh");
      }
    });

    window.addEventListener(
      "pointermove",
      (e) => {
        state.pointer.tx = e.clientX / Math.max(window.innerWidth, 1);
        state.pointer.ty = e.clientY / Math.max(window.innerHeight, 1);
      },
      { passive: true }
    );
    window.addEventListener("pointerdown", () => {
      state.pointer.down = true;
    });
    window.addEventListener("pointerup", () => {
      state.pointer.down = false;
    });

    // Smoothly step blend + pointer inside animation loops
    state.step = function (dt = 0.016) {
      const k = 1 - Math.exp(-2.6 * dt);
      state.blend += (state.targetBlend - state.blend) * k;
      const pk = 1 - Math.exp(-4.5 * dt);
      state.pointer.x += (state.pointer.tx - state.pointer.x) * pk;
      state.pointer.y += (state.pointer.ty - state.pointer.y) * pk;
    };

    syncUI();
    renderQuote();

    return state;
  }

  return { init, mulberry32, createNoise, lerp, lerpColor, rgba };
})();
