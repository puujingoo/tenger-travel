// «AI туслах»-ын микрофон товч.
// Микрофонтой ажиллахын тулд хөтөч дээр JavaScript зайлшгүй хэрэгтэй.
// Энд ямар ч нууц түлхүүр байхгүй: бичлэг манай сервер (/api/transcribe) рүү явж,
// сервер нь Chimege-ээр текст болгоод буцаана.
(() => {
  const btn = document.getElementById("mic-btn");
  const input = document.querySelector('.chat-form input[name="question"]');
  const status = document.getElementById("mic-status");

  const TARGET_RATE = 16000;   // 16kHz, моно: ярианд хангалттай, хэмжээ бага
  const MIN_SECONDS = 2;       // Chimege WAV-ыг 50KB-аас багагүй байхыг шаарддаг тул чимээгүйгээр нөхнө
  const MAX_SECONDS = 60;      // 3MB-аас хэтрэхгүйн тулд

  if (!btn || !input) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return; // хуучин хөтөч: товч нуугдмал хэвээр
  btn.hidden = false;

  let recorder = null, stream = null, chunks = [], timer = null, startedAt = 0;

  function setState(state, message = "") {
    btn.dataset.state = state;
    btn.disabled = state === "busy";
    btn.setAttribute("aria-label", state === "recording" ? "Бичлэгийг зогсоох" : "Дуугаар асуух");
    btn.title = btn.getAttribute("aria-label");
    status.textContent = message;
    status.classList.toggle("is-error", state === "error");
  }

  function elapsed() {
    const s = Math.floor((Date.now() - startedAt) / 1000);
    return `0:${String(s).padStart(2, "0")}`;
  }

  async function start() {
    setState("busy", "Микрофон асааж байна…"); // зөвшөөрөл хүлээх үед давхар дарахаас сэргийлнэ
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setState("error", "Микрофонд хандах зөвшөөрөл олдсонгүй. Хөтчийн тохиргооноос зөвшөөрнө үү.");
      return;
    }
    chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = finish;
    recorder.start();
    startedAt = Date.now();
    setState("recording", "Бичиж байна… 0:00 (дахин дарж зогсооно)");
    timer = setInterval(() => {
      status.textContent = `Бичиж байна… ${elapsed()} (дахин дарж зогсооно)`;
      if (Date.now() - startedAt >= MAX_SECONDS * 1000) stop();
    }, 250);
  }

  function stop() {
    clearInterval(timer);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
  }

  async function finish() {
    setState("busy", "Текст болгож байна…");
    try {
      const blob = new Blob(chunks, { type: recorder.mimeType });
      const wav = await toWav(blob);
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "audio/wav" },
        body: wav,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.text) throw new Error(data.error || "Яриаг таньж чадсангүй. Дахин оролдоно уу.");
      input.value = data.text;
      input.focus();
      setState("idle", "Шалгаад «Илгээх» дарна уу.");
    } catch (err) {
      setState("error", err.message);
    }
  }

  // Хөтчийн бичлэгийг (webm/mp4) Chimege-ийн хүлээн авдаг WAV (16kHz, моно, 16-бит) болгоно
  async function toWav(blob) {
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close();
    const length = Math.max(Math.ceil(decoded.duration * TARGET_RATE), MIN_SECONDS * TARGET_RATE);
    const offline = new OfflineAudioContext(1, length, TARGET_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    return encodeWav(rendered.getChannelData(0), TARGET_RATE);
  }

  function encodeWav(samples, rate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const text = (offset, s) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
    text(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVE");
    text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    text(36, "data"); view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([view], { type: "audio/wav" });
  }

  btn.addEventListener("click", () => (btn.dataset.state === "recording" ? stop() : start()));
  setState("idle");

  window.TTMic = { toWav, encodeWav }; // туршилтад зориулсан
})();
