(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const defaults = {
    1: {
      volume: 70,
      attack: 18,
      release: 48,
      distortion: 8,
      reverb: 22,
      echo: 32,
      wave: "triangle",
    },
    2: {
      volume: 70,
      attack: 20,
      release: 50,
      distortion: 4,
      reverb: 30,
      echo: 26,
      wave: "triangle",
    },
  };

  const patterns = {
    1: [
      "D2",
      null,
      "A2",
      "D3",
      null,
      "A2",
      "G2",
      null,
      "D2",
      null,
      "A2",
      null,
      "F#2",
      "A2",
      null,
      "D3",
      "D2",
      null,
      "A2",
      "D3",
      null,
      "E3",
      "A2",
      null,
      "G2",
      "A2",
      null,
      "C3",
      "D3",
      null,
      "A2",
      "B2",
    ],
    2: [
      null,
      "A4",
      null,
      "D5",
      null,
      null,
      "F#5",
      null,
      "E5",
      null,
      "D5",
      null,
      "A4",
      null,
      "B4",
      null,
      null,
      "A4",
      "D5",
      null,
      "F#5",
      null,
      "E5",
      "A4",
      "D5",
      null,
      "A4",
      "C5",
      null,
      "D5",
      "F#5",
      null,
    ],
  };

  const colorPatterns = {
    "volume-1": [4, 34, 24],
    "attack-1": [292, 42, 42],
    "release-1": [184, 38, 31],
    "distortion-1": [42, 48, 53],
    "reverb-1": [326, 36, 37],
    "echo-1": [188, 42, 35],
    "volume-2": [205, 44, 41],
    "attack-2": [118, 40, 59],
    "release-2": [260, 46, 43],
    "distortion-2": [24, 50, 61],
    "reverb-2": [156, 42, 35],
    "echo-2": [286, 44, 39],
    tempo: [54, 32, 23],
    "wave-1": [276, 50, 67],
    "wave-2": [188, 52, 71],
    "start-1": [142, 34, 19],
    "start-2": [214, 40, 27],
    "mute-1": [330, 44, 39],
    "mute-2": [18, 42, 45],
    "stop-1": [92, 38, 33],
    "stop-2": [248, 40, 49],
    "reset-1": [28, 46, 57],
    "reset-2": [196, 46, 63],
    "global-start": [162, 36, 21],
    "global-stop": [350, 38, 51],
    randomize: [286, 48, 56],
    "reset-all": [230, 44, 65],
    "drum-kick": [145, 42, 42],
    "drum-snare": [62, 48, 48],
    "drum-hat": [188, 42, 56],
    "drum-perc": [292, 45, 54],
    "drum-start": [142, 40, 26],
    "drum-stop": [350, 42, 48],
    "drum-mute": [24, 46, 46],
    "drum-reset": [210, 42, 58],
  };
  const colorCounts = {};
  let tempo = 92;
  let audioContext = null;
  let master = null;
  let schedulerId = null;
  let spectateTimer = null;
  let spectateIndex = 0;
  let drumBus = null;
  let noiseBuffer = null;
  const drumDefaults = {
    kick: [1, 0, 0, 1, 1, 0, 0, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1],
    perc: [0, 0, 0, 1, 0, 0, 1, 0],
  };
  const drumState = {
    patterns: Object.fromEntries(
      Object.entries(drumDefaults).map(([k, v]) => [k, [...v]]),
    ),
    playing: false,
    muted: false,
    step: 0,
    nextTime: 0,
  };
  const voices = {};

  function hsl(h, s, l) {
    return `hsl(${((h % 360) + 360) % 360} ${s}% ${l}%)`;
  }
  function paintMonster(source, raw = 50) {
    const p = colorPatterns[source];
    if (!p) return;
    const count = (colorCounts[source] = (colorCounts[source] || 0) + 1);
    const value = Number(raw) || 0;
    const hue =
      p[0] + value * 0.42 + (((count * p[2] + value * 0.73) % p[1]) - p[1] / 2);
    const root = document.documentElement;

    root.style.setProperty("--page-bg", hsl(hue, 72, 30 + (count % 3) * 2));
    root.style.setProperty("--eye-outer", hsl(hue + 92, 88, 56));
    root.style.setProperty("--eye-mid", hsl(hue + 178, 90, 53));
    root.style.setProperty("--eye-inner", hsl(hue + 258, 83, 59));
    root.style.setProperty("--eye-pupil", hsl(hue + 205, 20, 12));
    root.style.setProperty("--eyelid-fill", hsl(hue + 258, 83, 59));
    root.style.setProperty("--mouth-fill", hsl(hue + 315, 86, 54));
    root.style.setProperty("--mouth-teeth", hsl(hue + 48, 96, 61));
    root.style.setProperty("--color-transition", "420ms");
  }

  function makeImpulse(ctx, seconds = 2.4, decay = 2.4) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++)
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
    return buffer;
  }

  function makeDistortionCurve(amount) {
    const n = 2048,
      curve = new Float32Array(n),
      k = amount * 5;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = amount <= 0 ? x : (x * (1 + k)) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  function createAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx)
      throw new Error(
        "Браузер не поддерживает Web Audio API. Открой проект в актуальном Chrome или Edge.",
      );
    audioContext = new AudioCtx();
    master = audioContext.createGain();
    master.gain.value = 0.78;
    master.connect(audioContext.destination);
    drumBus = audioContext.createGain();
    drumBus.gain.value = 0.72;
    drumBus.connect(master);
    noiseBuffer = audioContext.createBuffer(
      1,
      audioContext.sampleRate * 2,
      audioContext.sampleRate,
    );
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++)
      noiseData[i] = Math.random() * 2 - 1;

    [1, 2].forEach((id) => {
      const bass = id === 1;
      const input = audioContext.createGain();
      const filter = audioContext.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = bass ? 1500 : 3200;
      filter.Q.value = 0.65;
      const shaper = audioContext.createWaveShaper();
      shaper.curve = makeDistortionCurve(defaults[id].distortion / 100);
      shaper.oversample = "2x";
      const dry = audioContext.createGain();
      dry.gain.value = 0.88;
      const panner = audioContext.createStereoPanner();
      panner.pan.value = bass ? -0.2 : 0.2;
      const delay = audioContext.createDelay(1);
      delay.delayTime.value = bass ? 0.36 : 0.27;
      const feedback = audioContext.createGain();
      feedback.gain.value = 0.18;
      const delayWet = audioContext.createGain();
      delayWet.gain.value = 0.12;
      const convolver = audioContext.createConvolver();
      convolver.buffer = makeImpulse(audioContext, bass ? 1.8 : 2.8, 2.5);
      const reverbWet = audioContext.createGain();
      reverbWet.gain.value = (defaults[id].reverb / 100) * 0.3;
      input.connect(filter);
      filter.connect(shaper);
      shaper.connect(dry);
      dry.connect(panner);
      shaper.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(delayWet);
      delayWet.connect(panner);
      shaper.connect(convolver);
      convolver.connect(reverbWet);
      reverbWet.connect(panner);
      panner.connect(master);
      voices[id] = {
        input,
        filter,
        shaper,
        dry,
        panner,
        delay,
        feedback,
        delayWet,
        convolver,
        reverbWet,
        settings: { ...defaults[id] },
        muted: false,
        playing: false,
        step: 0,
        nextTime: 0,
      };
      applySettings(id);
    });
  }

  function applySettings(id) {
    const v = voices[id];
    if (!v) return;
    const s = v.settings;
    const now = audioContext ? audioContext.currentTime : 0;
    if (audioContext) {
      v.input.gain.setTargetAtTime(
        v.muted ? 0 : (s.volume / 100) * 0.86,
        now,
        0.035,
      );
      v.filter.frequency.setTargetAtTime(
        (id === 1 ? 520 : 1100) + s.volume * (id === 1 ? 18 : 28),
        now,
        0.06,
      );
      v.shaper.curve = makeDistortionCurve((s.distortion / 100) * 0.22);
      v.feedback.gain.setTargetAtTime(0.04 + (s.echo / 100) * 0.42, now, 0.06);
      v.delayWet.gain.setTargetAtTime((s.echo / 100) * 0.42, now, 0.06);
      v.reverbWet.gain.setTargetAtTime((s.reverb / 100) * 0.34, now, 0.06);
      v.delay.delayTime.setTargetAtTime(
        id === 1 ? (60 / tempo) * 0.75 : (60 / tempo) * 0.5,
        now,
        0.08,
      );
    }
    ["volume", "attack", "release", "distortion", "reverb", "echo"].forEach(
      (key) => {
        const out = $(`${key}-out-${id}`);
        if (out) out.textContent = `${s[key]}%`;
      },
    );
    ["distortion", "reverb", "echo"].forEach((key) => {
      const knob = $(`${key}-${id}`);
      if (knob)
        knob.style.setProperty("--rotation", `${-135 + s[key] * 2.7}deg`);
    });
  }

  function noteFrequency(note) {
    const match = /^([A-G])(#|b)?(\d)$/.exec(note);
    if (!match) return 220;
    const semis = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    let midi =
      (Number(match[3]) + 1) * 12 +
      semis[match[1]] +
      (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function playNote(id, note, when, velocity = 0.7, length = 0.22) {
    const v = voices[id];
    if (!note || !audioContext || v.muted) return;
    const osc = audioContext.createOscillator();
    const env = audioContext.createGain();
    const s = v.settings;
    osc.type = s.wave;
    osc.frequency.setValueAtTime(noteFrequency(note), when);
    if (id === 2) {
      osc.detune.setValueAtTime(Math.sin(v.step * 0.7) * 5, when);
    }
    const attack = 0.008 + (s.attack / 100) * 0.42;
    const release = 0.08 + (s.release / 100) * 0.9;
    const peak = velocity * (id === 1 ? 0.36 : 0.2);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(peak, when + attack);
    env.gain.setValueAtTime(
      peak * 0.78,
      when + attack + Math.max(0.02, length * 0.55),
    );
    env.gain.setTargetAtTime(0.0001, when + attack + length, release / 4);
    osc.connect(env);
    env.connect(v.input);
    osc.start(when);
    osc.stop(when + attack + length + release * 5);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  function playNoise(when, duration, frequency, gain, type = "highpass") {
    const src = audioContext.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audioContext.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, when);
    const amp = audioContext.createGain();
    amp.gain.setValueAtTime(gain, when);
    amp.gain.exponentialRampToValueAtTime(0.001, when + duration);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(drumBus);
    src.start(when);
    src.stop(when + duration + 0.01);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      amp.disconnect();
    };
  }

  function playDrum(track, when, velocity = 0.8) {
    if (!audioContext || drumState.muted) return;
    if (track === "kick") {
      const osc = audioContext.createOscillator(),
        amp = audioContext.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(125, when);
      osc.frequency.exponentialRampToValueAtTime(43, when + 0.13);
      amp.gain.setValueAtTime(0.0001, when);
      amp.gain.linearRampToValueAtTime(0.82 * velocity, when + 0.004);
      amp.gain.exponentialRampToValueAtTime(0.001, when + 0.24);
      osc.connect(amp);
      amp.connect(drumBus);
      osc.start(when);
      osc.stop(when + 0.25);
      osc.onended = () => {
        osc.disconnect();
        amp.disconnect();
      };
    } else if (track === "snare") {
      playNoise(when, 0.16, 1450, 0.34 * velocity, "highpass");
      const osc = audioContext.createOscillator(),
        amp = audioContext.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(185, when);
      amp.gain.setValueAtTime(0.2 * velocity, when);
      amp.gain.exponentialRampToValueAtTime(0.001, when + 0.11);
      osc.connect(amp);
      amp.connect(drumBus);
      osc.start(when);
      osc.stop(when + 0.12);
      osc.onended = () => {
        osc.disconnect();
        amp.disconnect();
      };
    } else if (track === "hat") {
      playNoise(when, 0.045, 7200, 0.16 * velocity, "highpass");
    } else if (track === "perc") {
      const osc = audioContext.createOscillator(),
        amp = audioContext.createGain(),
        filter = audioContext.createBiquadFilter();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, when);
      osc.frequency.exponentialRampToValueAtTime(260, when + 0.075);
      filter.type = "bandpass";
      filter.frequency.value = 850;
      filter.Q.value = 1.8;
      amp.gain.setValueAtTime(0.24 * velocity, when);
      amp.gain.exponentialRampToValueAtTime(0.001, when + 0.12);
      osc.connect(filter);
      filter.connect(amp);
      amp.connect(drumBus);
      osc.start(when);
      osc.stop(when + 0.13);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        amp.disconnect();
      };
    }
  }

  function syncDrumPads() {
    document.querySelectorAll(".drum-pad").forEach((pad) => {
      const on =
        !!drumState.patterns[pad.dataset.track][Number(pad.dataset.step)];
      pad.classList.toggle("is-on", on);
      pad.setAttribute("aria-pressed", String(on));
    });
  }

  function startDrums() {
    if (!audioContext) createAudio();
    return audioContext.resume().then(() => {
      drumState.playing = true;
      drumState.muted = false;
      drumState.step = 0;
      drumState.nextTime = audioContext.currentTime + 0.04;
      $("drum-start").classList.add("is-playing");
      $("drum-stop").classList.remove("is-stopped");
      $("drum-mute").classList.remove("is-muted");
      startScheduler();
    });
  }
  function stopDrums() {
    drumState.playing = false;
    $("drum-start").classList.remove("is-playing");
    $("drum-stop").classList.add("is-stopped");
    document
      .querySelectorAll(".drum-pad")
      .forEach((p) => p.classList.remove("is-playing"));
  }
  function resetDrums() {
    drumState.patterns = Object.fromEntries(
      Object.entries(drumDefaults).map(([k, v]) => [k, [...v]]),
    );
    drumState.muted = false;
    syncDrumPads();
    $("drum-mute").classList.remove("is-muted");
  }

  function spectatePalette(preserveCurrentBackground = false) {
    const palettes = [
      ["#f20d45", "#ffdf00", "#00e8c2", "#f22bb8", "#17164a"],
      ["#ff4a24", "#d6ff00", "#19d5f2", "#a92be8", "#20134c"],
      ["#ee27b4", "#00e4d0", "#f8f000", "#ff6b19", "#17194d"],
      ["#18d99b", "#f4e900", "#f22f66", "#3c8bff", "#191746"],
      ["#f72e38", "#b7ed16", "#24d9ef", "#d63fe4", "#191747"],
    ];
    const pal = palettes[spectateIndex++ % palettes.length];
    const root = document.documentElement;
    root.style.setProperty("--page-bg", pal[0]);
    root.style.setProperty("--eye-outer", pal[2]);
    root.style.setProperty("--eye-mid", pal[1]);
    root.style.setProperty("--eye-inner", pal[3]);
    root.style.setProperty("--eyelid-fill", pal[3]);
    root.style.setProperty("--eye-pupil", "#171717");
    root.style.setProperty("--mouth-fill", pal[3]);
    root.style.setProperty("--mouth-teeth", pal[1]);
    root.style.setProperty(
      "--color-transition",
      `${clamp(4400 - tempo * 20, 1600, 3200)}ms`,
    );
  }
  function updateSpectateScale() {
    if (!document.body.classList.contains("spectate-mode")) return;
    // Scale the complete original 1440x1660 composition as one canvas.
    // This keeps both eyes and the mouth in their original relative positions.
    const scale = Math.min(
      window.innerWidth / 1440,
      window.innerHeight / 1600,
      1,
    );
    document.documentElement.style.setProperty(
      "--spectate-scale",
      String(scale),
    );
  }
  function startSpectate() {
    document.body.classList.add("spectate-mode");
    updateSpectateScale();
    spectatePalette(true);
    if (spectateTimer) clearInterval(spectateTimer);
    const tick = () => spectatePalette();
    spectateTimer = setInterval(tick, clamp(3510 - tempo * 18.5, 1200, 2400));
  }
  function stopSpectate() {
    document.body.classList.remove("spectate-mode");
    document.documentElement.style.removeProperty("--spectate-scale");
    if (spectateTimer) clearInterval(spectateTimer);
    spectateTimer = null;
  }
  window.addEventListener("resize", updateSpectateScale);

  function scheduler() {
    if (!audioContext) return;
    const now = audioContext.currentTime;
    const horizon = now + 0.12;
    [1, 2].forEach((id) => {
      const v = voices[id];
      if (!v.playing) return;
      while (v.nextTime < horizon) {
        const note = patterns[id][v.step % patterns[id].length];
        const beat = 60 / tempo / 2;
        if (note) {
          const velocity =
            id === 1
              ? [0, 8, 16, 24].includes(v.step % 32)
                ? 0.82
                : 0.66
              : [3, 11, 19, 27].includes(v.step % 32)
                ? 0.6
                : 0.44;
          playNote(
            id,
            note,
            v.nextTime,
            velocity,
            id === 1 ? beat * 0.72 : beat * 0.52,
          );

          if (id === 2 && [7, 15, 23, 30].includes(v.step % 32))
            playNote(
              id,
              ["F#5", "A5", "E5", "A4"][[7, 15, 23, 30].indexOf(v.step % 32)],
              v.nextTime,
              0.22,
              beat * 0.35,
            );
        }
        v.step++;
        v.nextTime += beat;
      }
    });
    if (drumState.playing) {
      const drumStepDuration = 60 / tempo / 2;
      while (drumState.nextTime < horizon) {
        const step = drumState.step % 8;
        Object.keys(drumState.patterns).forEach((track) => {
          if (drumState.patterns[track][step])
            playDrum(track, drumState.nextTime, track === "hat" ? 0.72 : 0.9);
        });
        document
          .querySelectorAll(".drum-pad")
          .forEach((p) =>
            p.classList.toggle("is-playing", Number(p.dataset.step) === step),
          );
        drumState.step++;
        drumState.nextTime += drumStepDuration;
      }
    } else {
      document
        .querySelectorAll(".drum-pad.is-playing")
        .forEach((p) => p.classList.remove("is-playing"));
    }
  }

  function startScheduler() {
    if (!schedulerId) schedulerId = window.setInterval(scheduler, 25);
  }
  function setStatus(id, text, mode = "") {
    const el = $(`state-${id}`);
    if (el) {
      el.textContent = `● ${text}`;
      el.classList.toggle("playing", mode === "playing");
      el.classList.toggle("muted", mode === "muted");
    }
  }
  function startVoice(id) {
    if (!audioContext) createAudio();
    return audioContext.resume().then(() => {
      const v = voices[id];
      v.muted = false;
      v.playing = true;
      v.step = 0;
      v.nextTime = audioContext.currentTime + 0.045;
      applySettings(id);
      const panel = document.querySelector(`[data-voice="${id}"]`);
      panel.querySelector(".mute").classList.remove("is-muted");
      panel.querySelector(".start").classList.add("is-playing");
      panel.querySelector(".stop").classList.remove("is-stopped");
      setStatus(id, "PLAYING", "playing");
      startScheduler();
    });
  }
  function stopVoice(id) {
    const v = voices[id];
    if (!v) return;
    v.playing = false;
    const panel = document.querySelector(`[data-voice="${id}"]`);
    panel.querySelector(".start").classList.remove("is-playing");
    panel.querySelector(".stop").classList.add("is-stopped");
    setStatus(id, "STOPPED");
  }
  function toggleMute(id) {
    const v = voices[id];
    v.muted = !v.muted;
    applySettings(id);
    document
      .querySelector(`[data-voice="${id}"] .mute`)
      .classList.toggle("is-muted", v.muted);
    setStatus(
      id,
      v.muted ? "MUTED" : v.playing ? "PLAYING" : "READY",
      v.muted ? "muted" : v.playing ? "playing" : "",
    );
  }
  function resetVoice(id) {
    const v = voices[id];
    v.settings = { ...defaults[id] };
    v.muted = false;
    ["volume", "attack", "release"].forEach((k) => {
      $(`${k}-${id}`).value = v.settings[k];
    });
    document
      .querySelectorAll(`[data-voice="${id}"] .wave-shape`)
      .forEach((b) =>
        b.classList.toggle("selected", b.dataset.wave === v.settings.wave),
      );
    const panel = document.querySelector(`[data-voice="${id}"]`);
    panel.querySelector(".mute").classList.remove("is-muted");
    panel.querySelector(".start").classList.toggle("is-playing", v.playing);
    panel.querySelector(".stop").classList.remove("is-stopped");
    applySettings(id);
    setStatus(id, v.playing ? "PLAYING" : "READY", v.playing ? "playing" : "");
  }
  function resetAll() {
    resetVoice(1);
    resetVoice(2);
    stopDrums();
    resetDrums();
    $("tempo").value = 92;
    tempo = 92;
    $("tempo-value").textContent = "92";
    [1, 2].forEach(applySettings);
    paintMonster("reset-all", 92);
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function randomizeAll() {
    const waves = ["sine", "triangle", "square", "sawtooth"];
    [1, 2].forEach((id) => {
      const v = voices[id];
      // Volume is intentionally preserved; every other voice parameter is randomized.
      v.settings.attack = randomInt(4, 88);
      v.settings.release = randomInt(8, 92);
      v.settings.distortion = randomInt(0, 62);
      v.settings.reverb = randomInt(5, 78);
      v.settings.echo = randomInt(4, 76);
      v.settings.wave = waves[randomInt(0, waves.length - 1)];
      $("attack-" + id).value = v.settings.attack;
      $("release-" + id).value = v.settings.release;
      document
        .querySelectorAll(`[data-voice="${id}"] .wave-shape`)
        .forEach((btn) => {
          btn.classList.toggle(
            "selected",
            btn.dataset.wave === v.settings.wave,
          );
        });
      applySettings(id);
    });

    tempo = randomInt(72, 132);
    $("tempo").value = tempo;
    $("tempo-value").textContent = String(tempo);
    [1, 2].forEach(applySettings);

    // Create a varied but playable 8-step groove instead of filling every step randomly.
    const makePattern = (count, allowedSteps = [0, 1, 2, 3, 4, 5, 6, 7]) => {
      const result = Array(8).fill(0);
      const pool = [...allowedSteps];
      for (let i = 0; i < Math.min(count, pool.length); i++) {
        const index = randomInt(0, pool.length - 1);
        result[pool.splice(index, 1)[0]] = 1;
      }
      return result;
    };
    drumState.patterns.kick = makePattern(randomInt(2, 4), [0, 2, 3, 4, 6, 7]);
    drumState.patterns.snare = makePattern(randomInt(2, 3), [1, 3, 5, 7]);
    drumState.patterns.hat = makePattern(randomInt(5, 8));
    drumState.patterns.perc = makePattern(randomInt(1, 3));
    drumState.muted = false;
    $("drum-mute").classList.remove("is-muted");
    syncDrumPads();
    paintMonster("randomize", tempo);
  }

  function wire() {
    [1, 2].forEach((id) => {
      ["volume", "attack", "release"].forEach((key) => {
        $(`${key}-${id}`).addEventListener("input", (e) => {
          const value = Number(e.target.value);
          if (!voices[id]) {
            if (!audioContext) createAudio();
          }
          voices[id].settings[key] = value;
          applySettings(id);
          paintMonster(`${key}-${id}`, value);
        });
      });
      document
        .querySelectorAll(`[data-voice="${id}"] .wave-shape`)
        .forEach((btn) =>
          btn.addEventListener("click", () => {
            if (!voices[id]) createAudio();
            voices[id].settings.wave = btn.dataset.wave;
            document
              .querySelectorAll(`[data-voice="${id}"] .wave-shape`)
              .forEach((other) =>
                other.classList.toggle("selected", other === btn),
              );
            applySettings(id);
            paintMonster(
              `wave-${id}`,
              ["sine", "triangle", "square", "sawtooth"].indexOf(
                btn.dataset.wave,
              ) * 24,
            );
          }),
        );
      document
        .querySelectorAll(`[data-voice="${id}"] [data-action]`)
        .forEach((btn) =>
          btn.addEventListener("click", async () => {
            const action = btn.dataset.action;
            try {
              if (action === "start") {
                await startVoice(id);
                paintMonster(`start-${id}`, tempo);
              }
              if (action === "stop") {
                stopVoice(id);
                paintMonster(`stop-${id}`, tempo);
              }
              if (action === "mute") {
                toggleMute(id);
                paintMonster(`mute-${id}`, voices[id].muted ? 100 : 0);
              }
              if (action === "reset") {
                resetVoice(id);
                paintMonster(`reset-${id}`, tempo);
              }
            } catch (err) {
              showError(err);
            }
          }),
        );
      ["distortion", "reverb", "echo"].forEach((key) => {
        const knob = $(`${key}-${id}`);
        let lastY = null;
        knob.addEventListener("pointerdown", (e) => {
          lastY = e.clientY;
          knob.setPointerCapture(e.pointerId);
          e.preventDefault();
        });
        knob.addEventListener("pointermove", (e) => {
          if (lastY === null) return;
          if (!voices[id]) createAudio();
          const delta = (lastY - e.clientY) * 0.65;
          lastY = e.clientY;
          voices[id].settings[key] = clamp(
            Math.round(voices[id].settings[key] + delta),
            0,
            100,
          );
          applySettings(id);
          paintMonster(`${key}-${id}`, voices[id].settings[key]);
        });
        const end = () => {
          lastY = null;
        };
        knob.addEventListener("pointerup", end);
        knob.addEventListener("pointercancel", end);
        knob.addEventListener("lostpointercapture", end);
        knob.addEventListener("dblclick", () => {
          if (!voices[id]) createAudio();
          voices[id].settings[key] = defaults[id][key];
          applySettings(id);
          paintMonster(`${key}-${id}`, voices[id].settings[key]);
        });
      });
    });

    $("tempo").addEventListener("input", (e) => {
      tempo = Number(e.target.value);
      $("tempo-value").textContent = String(tempo);
      if (audioContext) [1, 2].forEach(applySettings);
      if (document.body.classList.contains("spectate-mode")) startSpectate();
    });
    $("global-start").addEventListener("click", async () => {
      try {
        await startVoice(1);
        await startVoice(2);
        paintMonster("global-start", tempo);
      } catch (err) {
        showError(err);
      }
    });
    $("global-stop").addEventListener("click", () => {
      stopVoice(1);
      stopVoice(2);
      paintMonster("global-stop", tempo);
    });
    $("global-randomize").addEventListener("click", randomizeAll);
    $("reset-all").addEventListener("click", resetAll);

    document.querySelectorAll(".drum-pad").forEach((pad) =>
      pad.addEventListener("click", () => {
        const track = pad.dataset.track,
          step = Number(pad.dataset.step);
        drumState.patterns[track][step] = drumState.patterns[track][step]
          ? 0
          : 1;
        syncDrumPads();
        paintMonster(`drum-${track}`, step * 12);
      }),
    );
    $("drum-start").addEventListener("click", async () => {
      try {
        await startDrums();
        paintMonster("drum-start", tempo);
      } catch (e) {
        showError(e);
      }
    });
    $("drum-stop").addEventListener("click", () => {
      stopDrums();
      paintMonster("drum-stop", tempo);
    });
    $("drum-mute").addEventListener("click", () => {
      drumState.muted = !drumState.muted;
      $("drum-mute").classList.toggle("is-muted", drumState.muted);
      paintMonster("drum-mute", drumState.muted ? 100 : 0);
    });
    $("drum-reset").addEventListener("click", () => {
      resetDrums();
      paintMonster("drum-reset", 50);
    });
    $("drum-kit-toggle").addEventListener("click", () => {
      $("drum-kit").classList.toggle("is-collapsed");
      $("drum-kit-toggle").classList.toggle(
        "is-active",
        !$("drum-kit").classList.contains("is-collapsed"),
      );
      paintMonster(
        "drum-perc",
        $("drum-kit").classList.contains("is-collapsed") ? 20 : 80,
      );
    });
    $("spectate-toggle").addEventListener("click", () => {
      if (document.body.classList.contains("spectate-mode")) stopSpectate();
      else startSpectate();
    });
    $("spectate-exit").addEventListener("click", stopSpectate);
    syncDrumPads();
  }

  function showError(err) {
    console.error("SYNTHMM audio error:", err);
    let el = $("synth-error");
    if (!el) {
      el = document.createElement("div");
      el.id = "synth-error";
      el.setAttribute("role", "alert");
      document.body.appendChild(el);
    }
    el.textContent = `Audio error: ${err && err.message ? err.message : err}`;
    el.style.cssText =
      "position:fixed;left:12px;bottom:12px;z-index:9999;max-width:min(620px,90vw);padding:12px 16px;background:#fff;color:#a00030;border:2px solid #a00030;font:14px/1.4 monospace;";
  }

  document.addEventListener("DOMContentLoaded", () => {
    try {
      createAudio();
      wire();
    } catch (err) {
      showError(err);
    }
  });
})();
