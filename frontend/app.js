// --- الحالة العامة ---
let selectedTutor = 'shakir'; // 'shakir' | 'fahad' | 'sara'
let selectedMode = 'Topic';
let attachedFile = null;
let currentLesson = null;
let currentStepIdx = 0;
let isPlaying = false;
let speechRate = 1.0;
let chatContext = [];

// مشغل الصوت البشري Neural Audio + ذاكرة التحميل المسبق
let activeAudioEl = new Audio();
const ttsAudioCache = new Map();
let playbackToken = 0;

// كاميرا الصبورة
let cameraX = 0;
let cameraY = 0;
let targetCameraX = 0;
let isDraggingBoard = false;
let dragStartX = 0;
let dragStartY = 0;

let renderedBoardItems = [];
let animationProgress = 1;

// --- الشخصيات الرمزية ---
const TUTOR_SVGS = {
  shakir: `
    <svg viewBox="0 0 80 80" width="100%" height="100%">
      <circle cx="40" cy="40" r="38" fill="#ffffff" />
      <path d="M23 31 C23 17, 57 17, 57 31 C54 24, 26 24, 23 31 Z" fill="#0f172a" />
      <path d="M25 31 C25 49, 32 56, 40 56 C48 56, 55 49, 55 31" fill="none" stroke="#0f172a" stroke-width="2.5" />
      <path d="M27 42 Q40 57 53 42" fill="none" stroke="#475569" stroke-width="1.8" stroke-dasharray="2 2" />
      <circle cx="33" cy="36" r="1.8" fill="#0f172a" />
      <circle cx="47" cy="36" r="1.8" fill="#0f172a" />
      <path d="M35 45 Q40 49 45 45" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round" />
      <path d="M20 74 C22 61, 58 61, 60 74" fill="none" stroke="#0f172a" stroke-width="2.5" />
    </svg>`,
  fahad: `
    <svg viewBox="0 0 80 80" width="100%" height="100%">
      <circle cx="40" cy="40" r="38" fill="#ffffff" />
      <path d="M22 33 C22 18, 58 18, 58 33 C56 26, 24 26, 22 33 Z" fill="#1e293b" />
      <path d="M24 31 C24 49, 31 56, 40 56 C49 56, 56 49, 56 31" fill="none" stroke="#1e293b" stroke-width="2.5" />
      <rect x="27" y="33" width="10" height="7" rx="2" fill="none" stroke="#1e293b" stroke-width="2" />
      <rect x="43" y="33" width="10" height="7" rx="2" fill="none" stroke="#1e293b" stroke-width="2" />
      <line x1="37" y1="36" x2="43" y2="36" stroke="#1e293b" stroke-width="2" />
      <circle cx="32" cy="36.5" r="1.5" fill="#1e293b" />
      <circle cx="48" cy="36.5" r="1.5" fill="#1e293b" />
      <path d="M35 46 Q40 50 45 46" fill="none" stroke="#1e293b" stroke-width="2" stroke-linecap="round" />
      <path d="M20 74 C22 61, 58 61, 60 74" fill="none" stroke="#1e293b" stroke-width="2.5" />
    </svg>`,
  sara: `
    <svg viewBox="0 0 80 80" width="100%" height="100%">
      <circle cx="40" cy="40" r="38" fill="#ffffff" />
      <path d="M19 46 C18 20, 62 20, 61 46 C59 30, 52 24, 40 24 C28 24, 21 30, 19 46 Z" fill="#1e293b" />
      <path d="M25 32 C25 49, 32 55, 40 55 C48 55, 55 49, 55 32" fill="none" stroke="#1e293b" stroke-width="2.5" />
      <circle cx="33" cy="37" r="1.8" fill="#1e293b" />
      <circle cx="47" cy="37" r="1.8" fill="#1e293b" />
      <path d="M35 45 Q40 49 45 45" fill="none" stroke="#1e293b" stroke-width="2" stroke-linecap="round" />
      <path d="M20 74 C22 61, 58 61, 60 74" fill="none" stroke="#1e293b" stroke-width="2.5" />
    </svg>`,
};

// تهيئة صور الشخصيات عند تحميل الصفحة
window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('preview-shakir').innerHTML = TUTOR_SVGS.shakir;
  document.getElementById('preview-fahad').innerHTML = TUTOR_SVGS.fahad;
  document.getElementById('preview-sara').innerHTML = TUTOR_SVGS.sara;
});

function selectTutor(name) {
  selectedTutor = name;
  ['shakir', 'fahad', 'sara'].forEach((id) => {
    document.getElementById(`tutor-${id}`).classList.toggle('active', id === name);
  });
  document.getElementById('active-tutor-svg').innerHTML = TUTOR_SVGS[name];
}

function selectMode(mode, btn) {
  selectedMode = mode;
  document.querySelectorAll('.mode-pill').forEach((el) => el.classList.remove('active'));
  btn.classList.add('active');
}

function handleFileSelect(e) {
  const file = e.target.files[0];
  if (!file) return;
  attachedFile = file;
  document.getElementById('welcome-file-name').textContent = file.name;
  document.getElementById('welcome-file-chip').classList.remove('hidden');
}

function clearAttachedFile() {
  attachedFile = null;
  document.getElementById('study-file-input').value = '';
  document.getElementById('welcome-file-chip').classList.add('hidden');
}

function quickStart(text) {
  document.getElementById('welcome-prompt').value = text;
  startLessonFromWelcome();
}

function returnToWelcome() {
  stopSpeech();
  document.getElementById('board-screen').classList.add('hidden');
  document.getElementById('welcome-screen').classList.remove('hidden');
}

async function parseApiResponse(res) {
  const raw = await res.text();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`خطأ (${res.status}): ${raw}`);
  }
  if (!res.ok) throw new Error(data.detail || `خطأ (${res.status})`);
  return data;
}

// --- بدء الشرح النصي أو بالملف ---
async function startLessonFromWelcome() {
  const promptVal = document.getElementById('welcome-prompt').value.trim();
  if (!promptVal && !attachedFile) {
    alert('اكتب سؤالك، أو ارفع ملفاً، أو اضغط على زر "تحدث واسأل بصوتك".');
    return;
  }

  const finalPrompt =
    promptVal || 'اشرح لي محتوى هذا الملف خطوة بخطوة على الصبورة بأسلوب دكتور جامعي مبسط ثم لخصه';

  enterBoardScreen();
  await fetchAndRunTextLesson(finalPrompt, false);
}

function enterBoardScreen() {
  document.getElementById('welcome-screen').classList.add('hidden');
  document.getElementById('board-screen').classList.remove('hidden');
  document.getElementById('active-tutor-svg').innerHTML = TUTOR_SVGS[selectedTutor];
  resizeBoardCanvas();
  showSpeechBubble('أهلاً بيك! 👋 يلا نبدأ');
}

async function sendFollowupQuestion() {
  const inp = document.getElementById('followup-input');
  const text = inp.value.trim();
  if (!text) return;
  inp.value = '';
  document.getElementById('floating-chat-bar').classList.add('hidden');
  await fetchAndRunTextLesson(text, true);
}

function requestQuizOnBoard() {
  fetchAndRunTextLesson('اعطني اختباراً تفاعلياً (Quiz) من 3 أسئلة اختيار من متعدد على الصبورة حول ما شرحناه مع توضيح الإجابة الصحيحة', true);
}

async function fetchAndRunTextLesson(promptText, appendToBoard) {
  stopSpeech();
  document.getElementById('live-subtitle').textContent = 'الدكتور يراجع الموضوع ويجهز الصبورة البيضاء...';

  const preferredLang = document.getElementById('lang-select').value;
  const formData = new FormData();
  formData.append('prompt', promptText);
  formData.append('mode', selectedMode);
  formData.append('tutor', selectedTutor);
  formData.append('lang', preferredLang);
  formData.append('context', chatContext.slice(-4).join('\n'));
  if (attachedFile) formData.append('file', attachedFile);

  try {
    const res = await fetch('/api/teach', { method: 'POST', body: formData });
    const data = await parseApiResponse(res);
    applyReceivedLesson(data.lesson, promptText, appendToBoard);
  } catch (err) {
    handleLessonError(err);
  }
}

function applyReceivedLesson(newLesson, fallbackQuestion, appendToBoard) {
  const questionLabel = newLesson.recognized_question || fallbackQuestion;
  chatContext.push(`الطالب: ${questionLabel}`);
  chatContext.push(`المعلم: ${newLesson.lesson_title}`);

  document.getElementById('board-lesson-badge').textContent = newLesson.lesson_title;
  renderSummaryModal(newLesson.full_summary_markdown);

  if (appendToBoard && currentLesson) {
    const maxCol = currentLesson.steps.reduce((m, s) => Math.max(m, s.column_index || 0), 0);
    const shiftedSteps = newLesson.steps.map((s, idx) => ({
      ...s,
      step_number: currentLesson.steps.length + idx + 1,
      column_index: maxCol + 1 + (s.column_index || 0),
    }));
    const startIndex = currentLesson.steps.length;
    currentLesson.steps.push(...shiftedSteps);
    currentLesson.full_summary_markdown += `\n\n---\n\n${newLesson.full_summary_markdown}`;
    renderSummaryModal(currentLesson.full_summary_markdown);
    playStep(startIndex);
  } else {
    currentLesson = newLesson;
    cameraX = 0;
    cameraY = 0;
    targetCameraX = 0;
    playStep(0);
  }
}

function handleLessonError(err) {
  const msg =
    err instanceof TypeError
      ? 'تعذر الاتصال بالسيرفر المحلي — تأكد أن uvicorn يعمل على http://127.0.0.1:8000'
      : `حدث خطأ: ${err.message}`;
  document.getElementById('live-subtitle').textContent = msg;
}

// =========================================================================
// نظام التحدث بالميكروفون المباشر (يعمل 100% في شاشة البداية وعلى الصبورة)
// =========================================================================
let voiceMediaRecorder = null;
let voiceChunks = [];
let isRecordingVoice = false;
let voiceSourceScreen = 'welcome'; // 'welcome' | 'board'
let audioCtx = null;
let silenceTimer = null;
let monitorRaf = null;

async function toggleVoiceCapture(source) {
  if (isRecordingVoice) {
    finishVoiceRecording();
    return;
  }

  voiceSourceScreen = source;
  stopSpeech();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    alert('المتصفح لا يدعم الوصول للميكروفون. افتح الموقع عبر http://127.0.0.1:8000');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    voiceMediaRecorder = new MediaRecorder(stream);
    voiceChunks = [];
    isRecordingVoice = true;

    updateMicUIState(true);

    voiceMediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) voiceChunks.push(e.data);
    };

    voiceMediaRecorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      cleanupAudioMonitor();
      const audioBlob = new Blob(voiceChunks, { type: 'audio/webm' });
      if (audioBlob.size < 400) return;
      await sendVoiceQuestionToTutor(audioBlob);
    };

    voiceMediaRecorder.start();
    startSilenceDetection(stream);
  } catch (err) {
    isRecordingVoice = false;
    updateMicUIState(false);
    alert('لم يتم السماح باستخدام الميكروفون أو لا يوجد ميكروفون متصل. فعّل إذن الميكروفون من شريط العنوان في المتصفح.');
  }
}

function finishVoiceRecording() {
  if (!isRecordingVoice) return;
  isRecordingVoice = false;
  updateMicUIState(false);
  if (voiceMediaRecorder && voiceMediaRecorder.state !== 'inactive') {
    voiceMediaRecorder.stop();
  }
}

function updateMicUIState(recording) {
  const welcomeBar = document.getElementById('welcome-voice-bar');
  const welcomeBtn = document.getElementById('welcome-mic-btn');
  const boardBtn = document.getElementById('board-mic-btn');
  const boardToast = document.getElementById('board-mic-toast');

  if (recording) {
    if (voiceSourceScreen === 'welcome') {
      welcomeBar.classList.remove('hidden');
      welcomeBtn.classList.add('recording');
      welcomeBtn.textContent = '⏹ إيقاف وإرسال';
    } else {
      boardBtn.classList.add('listening');
      boardToast.classList.remove('hidden');
      document.getElementById('live-subtitle').textContent = '🎤 الدكتور يستمع لسؤالك... تحدث الآن';
    }
  } else {
    welcomeBar.classList.add('hidden');
    welcomeBtn.classList.remove('recording');
    welcomeBtn.textContent = '🎤 تحدث واسأل بصوتك';
    boardBtn.classList.remove('listening');
    boardToast.classList.add('hidden');
  }
}

function startSilenceDetection(stream) {
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    let hasSpoken = false;
    let silenceStart = null;

    function checkVolume() {
      if (!isRecordingVoice) return;
      analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
      const avg = sum / dataArray.length;

      if (avg > 14) {
        hasSpoken = true;
        silenceStart = null;
      } else if (hasSpoken) {
        if (!silenceStart) silenceStart = Date.now();
        else if (Date.now() - silenceStart > 2200) {
          // توقف المستخدم عن الكلام لمدة 2.2 ثانية -> إرسال تلقائي!
          finishVoiceRecording();
          return;
        }
      }
      monitorRaf = requestAnimationFrame(checkVolume);
    }
    monitorRaf = requestAnimationFrame(checkVolume);
  } catch {
    // في حال عدم دعم AudioContext يستمر التسجيل حتى يضغط المستخدم إرسال
  }
}

function cleanupAudioMonitor() {
  if (monitorRaf) cancelAnimationFrame(monitorRaf);
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}

async function sendVoiceQuestionToTutor(audioBlob) {
  const isFromWelcome = voiceSourceScreen === 'welcome';
  if (isFromWelcome) {
    enterBoardScreen();
  }

  document.getElementById('live-subtitle').textContent = '🎧 جاري الاستماع لسؤالك وتجهيز الشرح على الصبورة...';

  const preferredLang = document.getElementById('lang-select').value;
  const fd = new FormData();
  fd.append('audio', audioBlob, 'student_question.webm');
  fd.append('mode', selectedMode);
  fd.append('tutor', selectedTutor);
  fd.append('lang', preferredLang);
  fd.append('context', chatContext.slice(-4).join('\n'));
  if (attachedFile) fd.append('file', attachedFile);

  try {
    const res = await fetch('/api/voice-teach', { method: 'POST', body: fd });
    const data = await parseApiResponse(res);
    const lesson = data.lesson;
    if (lesson.recognized_question) {
      showSpeechBubble(`سؤالك: ${lesson.recognized_question.slice(0, 28)}...`);
    }
    applyReceivedLesson(lesson, lesson.recognized_question || 'سؤال صوتي', !isFromWelcome);
  } catch (err) {
    handleLessonError(err);
  }
}

// =========================================================================
// تشغيل الخطوات بالصوت البشري الطبيعي (Neural Audio + Pre-fetching)
// =========================================================================
async function fetchStepAudioUrl(stepText, lessonLang) {
  const preferredLang = document.getElementById('lang-select').value;
  const effectiveLang = preferredLang !== 'auto' ? preferredLang : (lessonLang || 'auto');
  const cacheKey = `${selectedTutor}|${effectiveLang}|${speechRate}|${stepText}`;

  if (ttsAudioCache.has(cacheKey)) {
    return ttsAudioCache.get(cacheKey);
  }

  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: stepText,
      tutor: selectedTutor,
      lang: effectiveLang,
      rate: speechRate,
    }),
  });

  if (!res.ok) throw new Error('TTS failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  ttsAudioCache.set(cacheKey, url);
  return url;
}

async function playStep(index) {
  if (!currentLesson || !currentLesson.steps?.length) return;

  if (index >= currentLesson.steps.length) {
    stopSpeech();
    showSpeechBubble('واضحة الفكرة؟ ✨');
    document.getElementById('live-subtitle').textContent =
      'انتهى الشرح والملخص مكتوب على الصبورة! اضغط على 🎤 واسألني بصوتك في أي نقطة.';
    return;
  }

  currentStepIdx = index;
  const step = currentLesson.steps[index];

  computeBoardLayoutUpTo(index);
  const colWidth = 430;
  targetCameraX = Math.max(0, (step.column_index || 0) * colWidth - 60);

  animationProgress = 0;
  animateBoardWriting();

  document.getElementById('live-subtitle').textContent = step.spoken_text;

  // تحميل الخطوة التالية مسبقاً في الخلفية لانتقال فوري بدون انتظار
  if (index + 1 < currentLesson.steps.length) {
    fetchStepAudioUrl(currentLesson.steps[index + 1].spoken_text, currentLesson.language).catch(() => {});
  }

  await speakWithHumanNeuralVoice(step.spoken_text, currentLesson.language);
}

async function speakWithHumanNeuralVoice(text, lessonLang) {
  const myToken = ++playbackToken;
  activeAudioEl.pause();
  if (window.speechSynthesis) window.speechSynthesis.cancel();

  isPlaying = true;
  document.getElementById('pause-resume-btn').textContent = '⏸';
  document.getElementById('tutor-avatar-container').classList.add('speaking');

  try {
    const audioUrl = await fetchStepAudioUrl(text, lessonLang);
    if (myToken !== playbackToken || !isPlaying) return;

    activeAudioEl.src = audioUrl;
    activeAudioEl.onended = () => {
      if (myToken !== playbackToken) return;
      document.getElementById('tutor-avatar-container').classList.remove('speaking');
      if (isPlaying) {
        setTimeout(() => {
          if (isPlaying && myToken === playbackToken) {
            playStep(currentStepIdx + 1);
          }
        }, 450);
      }
    };
    activeAudioEl.onerror = () => {
      fallbackBrowserSpeech(text, myToken);
    };

    await activeAudioEl.play();
  } catch {
    // مسار احتياطي تلقائي إذا تعذر الوصول للصوت السحابي
    fallbackBrowserSpeech(text, myToken);
  }
}

function fallbackBrowserSpeech(text, token) {
  if (!window.speechSynthesis || token !== playbackToken) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-SA' : 'en-US';
  utter.rate = speechRate;
  utter.onend = () => {
    document.getElementById('tutor-avatar-container').classList.remove('speaking');
    if (isPlaying && token === playbackToken) playStep(currentStepIdx + 1);
  };
  window.speechSynthesis.speak(utter);
}

function togglePlayPause() {
  if (!currentLesson) return;
  if (isPlaying) {
    isPlaying = false;
    activeAudioEl.pause();
    if (window.speechSynthesis) window.speechSynthesis.pause();
    document.getElementById('pause-resume-btn').textContent = '▶';
    document.getElementById('tutor-avatar-container').classList.remove('speaking');
  } else {
    isPlaying = true;
    document.getElementById('pause-resume-btn').textContent = '⏸';
    document.getElementById('tutor-avatar-container').classList.add('speaking');
    if (activeAudioEl.src && activeAudioEl.paused && activeAudioEl.currentTime > 0 && !activeAudioEl.ended) {
      activeAudioEl.play();
    } else {
      playStep(currentStepIdx);
    }
  }
}

function stopSpeech() {
  playbackToken++;
  isPlaying = false;
  activeAudioEl.pause();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  const btn = document.getElementById('pause-resume-btn');
  if (btn) btn.textContent = '▶';
  const box = document.getElementById('tutor-avatar-container');
  if (box) box.classList.remove('speaking');
}

function skipToNextStep() {
  playStep(currentStepIdx + 1);
}

function replayStep() {
  playStep(currentStepIdx);
}

function cycleRate() {
  const rates = [1.0, 1.2, 1.4, 0.85];
  speechRate = rates[(rates.indexOf(speechRate) + 1) % rates.length];
  document.getElementById('rate-pill').textContent = `${speechRate}x`;
  if (isPlaying) playStep(currentStepIdx);
}

function toggleTextInputBar() {
  const bar = document.getElementById('floating-chat-bar');
  bar.classList.toggle('hidden');
  if (!bar.classList.contains('hidden')) {
    document.getElementById('followup-input').focus();
  }
}

function showSpeechBubble(text) {
  const bubble = document.getElementById('speech-bubble');
  bubble.textContent = text;
  bubble.classList.remove('hidden');
  setTimeout(() => bubble.classList.add('hidden'), 3400);
}

// =========================================================================
// محرك تخطيط الصبورة البيضاء والرسم الحي بدون أي تداخل
// =========================================================================
const canvas = document.getElementById('studdy-canvas');
const ctx = canvas.getContext('2d');

function resizeBoardCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  drawBoardFrame();
}
window.addEventListener('resize', resizeBoardCanvas);

canvas.addEventListener('mousedown', (e) => {
  isDraggingBoard = true;
  dragStartX = e.clientX + cameraX;
  dragStartY = e.clientY + cameraY;
});
window.addEventListener('mouseup', () => {
  isDraggingBoard = false;
});
window.addEventListener('mousemove', (e) => {
  if (!isDraggingBoard) return;
  cameraX = Math.max(0, dragStartX - e.clientX);
  cameraY = Math.max(0, dragStartY - e.clientY);
  targetCameraX = cameraX;
  drawBoardFrame();
});
canvas.addEventListener('wheel', (e) => {
  cameraX = Math.max(0, cameraX + e.deltaX + (e.shiftKey ? e.deltaY : 0));
  cameraY = Math.max(0, cameraY + (!e.shiftKey ? e.deltaY * 0.5 : 0));
  targetCameraX = cameraX;
  drawBoardFrame();
});

function wrapLines(text, maxWidth, font) {
  ctx.font = font;
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function getFontForText(text, size, bold = false) {
  const isArabic = /[\u0600-\u06FF]/.test(text);
  return isArabic
    ? `${bold ? '700' : '600'} ${size}px 'Cairo', sans-serif`
    : `${bold ? '700' : '600'} ${size + 3}px 'Patrick Hand', 'Caveat', cursive`;
}

function computeBoardLayoutUpTo(stepIndex) {
  renderedBoardItems = [];
  if (!currentLesson || !currentLesson.steps) return;

  const colWidth = 410;
  const colGap = 45;
  const startX = 48;
  const colYTracker = {};

  for (let sIdx = 0; sIdx <= stepIndex; sIdx++) {
    const step = currentLesson.steps[sIdx];
    const col = step.column_index || 0;
    const x = startX + col * (colWidth + colGap);
    if (colYTracker[col] === undefined) colYTracker[col] = 74;

    const isCurrent = sIdx === stepIndex;

    (step.elements || []).forEach((el) => {
      const y = colYTracker[col];
      let blockHeight = 36;

      if (el.kind === 'heading') {
        const font = getFontForText(el.text, 22, true);
        const lines = wrapLines(el.text, colWidth - 16, font);
        blockHeight = lines.length * 32 + 14;
        renderedBoardItems.push({ ...el, x, y, w: colWidth, h: blockHeight, lines, font, isCurrent });
      } else if (el.kind === 'bullet') {
        const font = getFontForText(el.text, 17, false);
        const lines = wrapLines(`• ${el.text}`, colWidth - 20, font);
        blockHeight = lines.length * 26 + 10;
        renderedBoardItems.push({ ...el, x, y, w: colWidth, h: blockHeight, lines, font, isCurrent });
      } else if (el.kind === 'equation') {
        const font = getFontForText(el.text, 20, true);
        const lines = wrapLines(el.text, colWidth - 30, font);
        blockHeight = lines.length * 30 + 22;
        renderedBoardItems.push({ ...el, x, y, w: colWidth, h: blockHeight, lines, font, isCurrent });
      } else if (el.kind === 'diagram') {
        blockHeight = 225;
        renderedBoardItems.push({ ...el, x, y, w: colWidth, h: blockHeight, isCurrent });
      } else if (el.kind === 'table') {
        const rowsCount = (el.table_rows?.length || 0) + 1;
        blockHeight = Math.max(90, rowsCount * 36 + 20);
        renderedBoardItems.push({ ...el, x, y, w: colWidth, h: blockHeight, isCurrent });
      } else if (el.kind === 'quiz') {
        const qFont = getFontForText(el.text, 17, true);
        const qLines = wrapLines(el.text, colWidth - 16, qFont);
        const optsCount = el.quiz_options?.length || 4;
        blockHeight = qLines.length * 25 + optsCount * 28 + 24;
        renderedBoardItems.push({ ...el, x, y, w: colWidth, h: blockHeight, lines: qLines, font: qFont, isCurrent });
      }

      colYTracker[col] += blockHeight + 10;
    });
  }
}

function animateBoardWriting() {
  function tick() {
    let needsMore = false;
    if (animationProgress < 1) {
      animationProgress = Math.min(1, animationProgress + 0.032);
      needsMore = true;
    }
    if (Math.abs(targetCameraX - cameraX) > 1) {
      cameraX += (targetCameraX - cameraX) * 0.12;
      needsMore = true;
    }
    drawBoardFrame();
    if (needsMore) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function drawBoardFrame() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(-cameraX, -cameraY);

  renderedBoardItems.forEach((item) => {
    const progress = item.isCurrent ? animationProgress : 1;
    ctx.save();
    ctx.globalAlpha = Math.min(1, progress * 1.4);

    if (item.kind === 'heading') {
      if (item.highlight !== 'none') {
        const hlColors = { yellow: '#fef08a', blue: '#bae6fd', pink: '#fbcfe8' };
        ctx.fillStyle = hlColors[item.highlight] || '#fef08a';
        const textW = Math.min(item.w - 10, ctx.measureText(item.lines[0] || '').width + 24);
        ctx.fillRect(item.x - 4, item.y + 4, textW * progress, 24);
      }
      ctx.fillStyle = '#0f172a';
      ctx.font = item.font;
      item.lines.forEach((line, idx) => {
        const visibleChars = Math.ceil(line.length * progress);
        ctx.fillText(line.slice(0, visibleChars), item.x, item.y + 22 + idx * 30);
      });
    } else if (item.kind === 'bullet') {
      ctx.fillStyle = '#1e293b';
      ctx.font = item.font;
      item.lines.forEach((line, idx) => {
        const visibleChars = Math.ceil(line.length * progress);
        ctx.fillText(line.slice(0, visibleChars), item.x + 6, item.y + 20 + idx * 25);
      });
    } else if (item.kind === 'equation') {
      ctx.fillStyle = '#1d4ed8';
      ctx.font = item.font;
      const line = item.lines[0] || item.text;
      const visibleChars = Math.ceil(line.length * progress);
      ctx.fillText(line.slice(0, visibleChars), item.x + 14, item.y + 26);

      if ((item.highlight === 'circle_red' || item.highlight === 'circle_blue') && progress > 0.6) {
        const eqW = Math.min(item.w - 20, ctx.measureText(line).width + 32);
        ctx.strokeStyle = item.highlight === 'circle_red' ? '#ef4444' : '#3b82f6';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(
          item.x + 14 + eqW / 2 - 12,
          item.y + 20,
          eqW / 2 + 6,
          20,
          -0.02,
          0,
          Math.PI * 2 * Math.min(1, (progress - 0.6) / 0.4)
        );
        ctx.stroke();
      }
    } else if (item.kind === 'diagram') {
      drawStructuredDiagram(item, progress);
    } else if (item.kind === 'table') {
      drawBoardTable(item);
    } else if (item.kind === 'quiz') {
      drawBoardQuiz(item, progress);
    }

    ctx.restore();
  });

  ctx.restore();
}

function drawStructuredDiagram(item, progress) {
  const nodes = item.nodes || [];
  const edges = item.edges || [];
  const boxX = item.x;
  const boxY = item.y + 6;
  const boxW = item.w;

  ctx.fillStyle = '#334155';
  ctx.font = getFontForText(item.text, 15, true);
  ctx.fillText(item.text, boxX, boxY + 14);

  if (item.diagram_type === 'pie_chart' && nodes.length) {
    const cx = boxX + 105;
    const cy = boxY + 118;
    const r = 68;
    const total = nodes.reduce((s, n) => s + (n.value || 1), 0);
    let startAngle = -Math.PI / 2;
    const palette = ['#3b82f6', '#ec4899', '#f59e0b', '#10b981', '#8b5cf6'];

    nodes.forEach((n, i) => {
      const slice = ((n.value || 1) / total) * Math.PI * 2 * progress;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, startAngle, startAngle + slice);
      ctx.closePath();
      ctx.fillStyle = (n.color || palette[i % palette.length]) + '33';
      ctx.fill();
      ctx.strokeStyle = n.color || palette[i % palette.length];
      ctx.lineWidth = 2;
      ctx.stroke();

      const legX = boxX + 195;
      const legY = boxY + 55 + i * 28;
      ctx.fillStyle = n.color || palette[i % palette.length];
      ctx.fillRect(legX, legY, 12, 12);
      ctx.fillStyle = '#0f172a';
      ctx.font = getFontForText(n.label, 14, false);
      ctx.fillText(`${n.label}${n.value != null ? ` (${n.value}%)` : ''}`, legX + 18, legY + 11);

      startAngle += slice;
    });
    return;
  }

  const count = Math.max(1, nodes.length);
  const stepX = (boxW - 20) / count;
  const nodePositions = {};

  nodes.forEach((n, idx) => {
    const nw = Math.min(115, stepX - 18);
    const nh = 54;
    const nx = boxX + 10 + idx * stepX;
    const ny = boxY + 75;
    nodePositions[n.id] = { x: nx, y: ny, w: nw, h: nh };

    ctx.strokeStyle = n.color || '#2563eb';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 2.2;

    if (n.shape === 'circle') {
      const r = Math.min(nw, nh) / 2;
      ctx.beginPath();
      ctx.arc(nx + nw / 2, ny + nh / 2, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(nx, ny, nw, nh);
      ctx.strokeRect(nx, ny, nw, nh);
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = getFontForText(n.label, 13, true);
    const lines = wrapLines(n.label, nw - 10, ctx.font);
    lines.slice(0, 2).forEach((ln, li) => {
      ctx.fillText(ln, nx + 6, ny + 22 + li * 16);
    });
  });

  edges.forEach((edge) => {
    const a = nodePositions[edge.from_id];
    const b = nodePositions[edge.to_id];
    if (!a || !b) return;

    const sx = a.x + a.w;
    const sy = a.y + a.h / 2;
    const tx = b.x;
    const ty = b.y + b.h / 2;

    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - 7, ty - 5);
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - 7, ty + 5);
    ctx.stroke();

    if (edge.label) {
      ctx.fillStyle = '#475569';
      ctx.font = getFontForText(edge.label, 12, false);
      ctx.fillText(edge.label, (sx + tx) / 2 - 14, sy - 8);
    }
  });
}

function drawBoardTable(item) {
  const headers = item.table_headers || ['Concept', 'Summary'];
  const rows = item.table_rows || [];
  const cols = headers.length;
  const colW = (item.w - 10) / cols;
  const rowH = 34;
  const x = item.x;
  const y = item.y + 8;

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.8;

  ctx.fillStyle = '#fef08a';
  ctx.fillRect(x, y, item.w - 10, rowH);
  ctx.strokeRect(x, y, item.w - 10, rowH);

  headers.forEach((h, ci) => {
    if (ci > 0) {
      ctx.beginPath();
      ctx.moveTo(x + ci * colW, y);
      ctx.lineTo(x + ci * colW, y + rowH * (rows.length + 1));
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    ctx.font = getFontForText(h, 14, true);
    ctx.fillText(String(h).slice(0, 22), x + ci * colW + 8, y + 22);
  });

  rows.forEach((row, ri) => {
    const ry = y + (ri + 1) * rowH;
    ctx.strokeRect(x, ry, item.w - 10, rowH);
    row.forEach((cell, ci) => {
      ctx.fillStyle = '#1e293b';
      ctx.font = getFontForText(cell, 13, false);
      ctx.fillText(String(cell).slice(0, 26), x + ci * colW + 8, ry + 22);
    });
  });
}

function drawBoardQuiz(item, progress) {
  ctx.fillStyle = '#0f172a';
  ctx.font = item.font;
  item.lines.forEach((ln, idx) => {
    ctx.fillText(ln, item.x, item.y + 20 + idx * 24);
  });

  const startY = item.y + 24 + item.lines.length * 24;
  const letters = ['A', 'B', 'C', 'D'];
  (item.quiz_options || []).forEach((opt, oi) => {
    const oy = startY + oi * 27;
    const isCorrect = oi === item.quiz_answer_index && progress > 0.85;
    if (isCorrect) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(item.x + 12, oy - 5, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = isCorrect ? '#dc2626' : '#334155';
    ctx.font = getFontForText(opt, 15, isCorrect);
    ctx.fillText(`${letters[oi] || oi + 1}) ${opt}`, item.x + 6, oy);
  });
}

function downloadBoardImage() {
  const link = document.createElement('a');
  link.download = 'studdy_whiteboard.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// --- نافذة الملخص والمحاضرات الصوتية ---
function renderSummaryModal(mdText) {
  const el = document.getElementById('summary-markdown-body');
  el.innerHTML = window.marked ? marked.parse(mdText || '') : mdText || '';
  if (window.renderMathInElement) {
    renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
      ],
      throwOnError: false,
    });
  }
}

function openSummaryDrawer() {
  document.getElementById('summary-modal').classList.remove('hidden');
}
function closeSummaryDrawer() {
  document.getElementById('summary-modal').classList.add('hidden');
}

function openLectureModal() {
  document.getElementById('lecture-modal').classList.remove('hidden');
}
function closeLectureModal() {
  document.getElementById('lecture-modal').classList.add('hidden');
}

let lecRecorder, lecChunks = [], lecTimer, lecSecs = 0;

async function toggleLectureRecording() {
  const btn = document.getElementById('lec-record-btn');
  const out = document.getElementById('lec-summary-result');

  if (!lecRecorder || lecRecorder.state === 'inactive') {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    lecRecorder = new MediaRecorder(stream);
    lecChunks = [];
    lecRecorder.ondataavailable = (e) => lecChunks.push(e.data);
    lecRecorder.onstop = async () => {
      const blob = new Blob(lecChunks, { type: 'audio/webm' });
      await sendLectureAudio(blob, 'lecture.webm');
    };
    lecRecorder.start();
    btn.textContent = 'إيقاف وتلخيص المحاضرة';
    lecSecs = 0;
    lecTimer = setInterval(() => {
      lecSecs++;
      const m = String(Math.floor(lecSecs / 60)).padStart(2, '0');
      const s = String(lecSecs % 60).padStart(2, '0');
      document.getElementById('lec-timer').textContent = `${m}:${s}`;
    }, 1000);
  } else {
    lecRecorder.stop();
    clearInterval(lecTimer);
    btn.textContent = 'بدء تسجيل المحاضرة';
    out.textContent = 'جاري تلخيص المحاضرة...';
  }
}

async function uploadLectureAudioFile() {
  const inp = document.getElementById('lec-audio-file');
  if (!inp.files.length) return alert('اختر ملفاً صوتياً أولاً.');
  document.getElementById('lec-summary-result').textContent = 'جاري تلخيص الملف الصوتي...';
  await sendLectureAudio(inp.files[0], inp.files[0].name);
}

async function sendLectureAudio(blob, name) {
  const fd = new FormData();
  fd.append('audio', blob, name);
  try {
    const res = await fetch('/api/summarize-lecture', { method: 'POST', body: fd });
    const data = await parseApiResponse(res);
    const out = document.getElementById('lec-summary-result');
    out.innerHTML = window.marked ? marked.parse(data.summary) : data.summary;
  } catch (err) {
    document.getElementById('lec-summary-result').textContent = `حدث خطأ: ${err.message}`;
  }
}