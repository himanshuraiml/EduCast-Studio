import JSZip from "jszip";
import type { ChapterMarker, CaptionLine, QuizCheckpoint } from "../types";
import { buildVTT } from "./scorm";

export interface InteractiveWebOptions {
  title: string;
  videoFilename: string;
  chapters?: ChapterMarker[];
  captions?: CaptionLine[];
  quizCheckpoints?: QuizCheckpoint[];
}

function escapeXml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Generate standalone HTML5 player page with chapters sidebar and interactive quiz overlays */
export function buildInteractiveWebHTML(opts: InteractiveWebOptions): string {
  const { title, videoFilename, chapters = [], quizCheckpoints = [] } = opts;
  const quizzesJson = JSON.stringify(quizCheckpoints);
  const chaptersJson = JSON.stringify(chapters);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${escapeXml(title)} - Interactive Lecture</title>
<style>
  :root {
    --bg: #09090b;
    --surface: #18181b;
    --surface-hover: #27272a;
    --border: #27272a;
    --primary: #6366f1;
    --primary-hover: #4f46e5;
    --success: #10b981;
    --danger: #ef4444;
    --text: #f4f4f5;
    --text-muted: #a1a1aa;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  header {
    height: 52px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 20px;
    flex-shrink: 0;
  }
  .brand { display: flex; align-items: center; gap: 10px; }
  .logo-badge {
    width: 28px;
    height: 28px;
    background: linear-gradient(135deg, #6366f1, #a855f7);
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: bold;
    color: #fff;
  }
  .title { font-size: 15px; font-weight: 600; color: #fafafa; }

  .main-layout {
    flex: 1;
    display: flex;
    overflow: hidden;
  }

  /* Video Stage */
  .stage-wrap {
    flex: 1;
    position: relative;
    background: #000;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  video {
    width: 100%;
    height: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  /* Sidebar */
  aside {
    width: 320px;
    background: var(--surface);
    border-left: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
  }
  .aside-head {
    padding: 14px 16px;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .aside-content {
    flex: 1;
    overflow-y: auto;
    padding: 8px;
  }
  .nav-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 13px;
    color: var(--text);
    transition: all 0.15s;
    margin-bottom: 4px;
  }
  .nav-item:hover { background: var(--surface-hover); }
  .nav-item.active { background: rgba(99, 102, 241, 0.15); color: #a5b4fc; font-weight: 600; }
  .nav-time { font-family: monospace; font-size: 11px; color: var(--text-muted); }

  /* Quiz Overlay Modal */
  .quiz-overlay {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.8);
    backdrop-filter: blur(6px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 20px;
    z-index: 50;
  }
  .quiz-overlay.active { display: flex; }

  .quiz-card {
    background: var(--surface);
    border: 1px solid rgba(99, 102, 241, 0.4);
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.6);
    border-radius: 20px;
    width: 100%;
    max-width: 500px;
    padding: 26px;
    animation: popIn 0.2s ease-out;
  }
  @keyframes popIn {
    from { opacity: 0; transform: scale(0.95); }
    to { opacity: 1; transform: scale(1); }
  }
  .quiz-tag {
    font-size: 11px;
    text-transform: uppercase;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: #a5b4fc;
    background: #312e81;
    display: inline-block;
    padding: 3px 10px;
    border-radius: 6px;
    margin-bottom: 12px;
  }
  .quiz-question {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 18px;
    line-height: 1.45;
  }
  .quiz-options { display: flex; flex-direction: column; gap: 10px; margin-bottom: 18px; }
  .quiz-option {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    border-radius: 12px;
    background: var(--surface-hover);
    border: 1px solid #3f3f46;
    color: #e4e4e7;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.15s;
  }
  .quiz-option:hover { border-color: var(--primary); background: #2e2e38; }
  .quiz-option.selected { border-color: var(--primary); background: #312e81; color: #fff; }
  .quiz-option.correct { border-color: var(--success); background: #064e3b; color: #a7f3d0; }
  .quiz-option.incorrect { border-color: var(--danger); background: #7f1d1d; color: #fecaca; }
  .quiz-option input { cursor: pointer; accent-color: var(--primary); }

  .quiz-feedback {
    background: #27272a;
    border-radius: 10px;
    padding: 12px 14px;
    font-size: 12.5px;
    color: #d4d4d8;
    margin-bottom: 18px;
    display: none;
    line-height: 1.4;
  }
  .quiz-feedback.show { display: block; }

  .quiz-actions {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
  }
  .btn {
    padding: 10px 20px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
    border: none;
    cursor: pointer;
    transition: all 0.15s;
  }
  .btn-primary { background: var(--primary); color: #fff; }
  .btn-primary:hover { background: var(--primary-hover); }
  .btn-success { background: var(--success); color: #fff; }
  .btn-success:hover { background: #059669; }
</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="logo-badge">E</div>
    <div class="title">${escapeXml(title)}</div>
  </div>
  <div style="font-size: 12px; color: var(--text-muted);">Interactive Educational Player</div>
</header>

<div class="main-layout">
  <div class="stage-wrap">
    <video id="player" controls playsinline crossOrigin="anonymous">
      <source src="${videoFilename}" type="video/mp4"/>
      <track kind="subtitles" src="captions.vtt" srclang="en" label="English" default/>
    </video>

    <!-- Quiz Overlay -->
    <div id="quizOverlay" class="quiz-overlay">
      <div class="quiz-card">
        <div id="quizTag" class="quiz-tag">Knowledge Check</div>
        <div id="quizQuestion" class="quiz-question"></div>
        <div id="quizOptions" class="quiz-options"></div>
        <div id="quizFeedback" class="quiz-feedback"></div>
        <div class="quiz-actions">
          <button id="quizSubmitBtn" class="btn btn-primary">Check Answer</button>
          <button id="quizContinueBtn" class="btn btn-success" style="display: none;">Continue Video ▶</button>
        </div>
      </div>
    </div>
  </div>

  <aside>
    <div class="aside-head">
      <span>Chapters & Checkpoints</span>
      <span id="quizCountBadge"></span>
    </div>
    <div id="navContent" class="aside-content">
      <!-- Chapters list rendered via JS -->
    </div>
  </aside>
</div>

<script>
(function() {
  var checkpoints = ${quizzesJson};
  var chapters = ${chaptersJson};
  var video = document.getElementById('player');
  var overlay = document.getElementById('quizOverlay');
  var tagEl = document.getElementById('quizTag');
  var questionEl = document.getElementById('quizQuestion');
  var optionsEl = document.getElementById('quizOptions');
  var feedbackEl = document.getElementById('quizFeedback');
  var submitBtn = document.getElementById('quizSubmitBtn');
  var continueBtn = document.getElementById('quizContinueBtn');
  var navContent = document.getElementById('navContent');
  var quizCountBadge = document.getElementById('quizCountBadge');

  if (quizCountBadge && checkpoints.length > 0) {
    quizCountBadge.textContent = checkpoints.length + ' quizzes';
  }

  // Render chapters and quizzes in sidebar
  var allItems = [];
  chapters.forEach(function(c) {
    allItems.push({ type: 'chapter', title: c.label, timestamp: c.timestamp });
  });
  checkpoints.forEach(function(q) {
    allItems.push({ type: 'quiz', title: q.title || 'Quiz: ' + q.question, timestamp: q.timestampMs, data: q });
  });

  allItems.sort(function(a, b) { return a.timestamp - b.timestamp; });

  allItems.forEach(function(item) {
    var el = document.createElement('div');
    el.className = 'nav-item';
    var icon = item.type === 'quiz' ? '❓' : '📑';
    el.innerHTML = '<span>' + icon + ' ' + escapeHtml(item.title) + '</span><span class="nav-time">' + fmtSec(item.timestamp) + '</span>';
    el.addEventListener('click', function() {
      video.currentTime = item.timestamp / 1000;
      video.play();
    });
    navContent.appendChild(el);
  });

  var answeredCheckpoints = {};
  var currentQuiz = null;
  var selectedOptionId = null;

  video.addEventListener('timeupdate', function() {
    var currentTimeMs = video.currentTime * 1000;
    
    for (var i = 0; i < checkpoints.length; i++) {
      var cp = checkpoints[i];
      if (!answeredCheckpoints[cp.id] && currentTimeMs >= cp.timestampMs && currentTimeMs < cp.timestampMs + 800) {
        showQuiz(cp);
        break;
      }
    }
  });

  function showQuiz(cp) {
    currentQuiz = cp;
    video.pause();
    tagEl.textContent = cp.title || 'Knowledge Check';
    questionEl.textContent = cp.question;
    optionsEl.innerHTML = '';
    feedbackEl.className = 'quiz-feedback';
    feedbackEl.textContent = '';
    submitBtn.style.display = 'inline-block';
    continueBtn.style.display = 'none';
    selectedOptionId = null;

    cp.options.forEach(function(opt) {
      var label = document.createElement('label');
      label.className = 'quiz-option';
      label.innerHTML = '<input type="radio" name="web_quiz_opt" value="' + opt.id + '"/> <span>' + escapeHtml(opt.text) + '</span>';
      label.querySelector('input').addEventListener('change', function() {
        selectedOptionId = opt.id;
        var all = optionsEl.querySelectorAll('.quiz-option');
        all.forEach(function(el) { el.classList.remove('selected'); });
        label.classList.add('selected');
      });
      optionsEl.appendChild(label);
    });

    overlay.classList.add('active');
  }

  submitBtn.addEventListener('click', function() {
    if (!selectedOptionId || !currentQuiz) return;

    var selectedOpt = currentQuiz.options.find(function(o) { return o.id === selectedOptionId; });
    var isCorrect = selectedOpt ? selectedOpt.isCorrect : false;

    var optionLabels = optionsEl.querySelectorAll('.quiz-option');
    currentQuiz.options.forEach(function(opt, idx) {
      var el = optionLabels[idx];
      if (opt.isCorrect) {
        el.classList.add('correct');
      } else if (opt.id === selectedOptionId) {
        el.classList.add('incorrect');
      }
    });

    if (currentQuiz.explanation) {
      feedbackEl.textContent = currentQuiz.explanation;
      feedbackEl.classList.add('show');
    }

    if (isCorrect || !currentQuiz.requireCorrect) {
      answeredCheckpoints[currentQuiz.id] = true;
      submitBtn.style.display = 'none';
      continueBtn.style.display = 'inline-block';
    } else {
      if (currentQuiz.allowRetry) {
        submitBtn.textContent = 'Retry Question';
        selectedOptionId = null;
      }
    }
  });

  continueBtn.addEventListener('click', function() {
    overlay.classList.remove('active');
    currentQuiz = null;
    video.play();
  });

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function fmtSec(ms) {
    var s = Math.floor(ms / 1000);
    var m = Math.floor(s / 60);
    var remS = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (remS < 10 ? '0' : '') + remS;
  }
})();
</script>
</body>
</html>`;
}

/** Build standalone interactive web package files */
export function buildInteractiveWebPackage(opts: InteractiveWebOptions): Map<string, string> {
  const files = new Map<string, string>();
  files.set("index.html", buildInteractiveWebHTML(opts));
  files.set("captions.vtt", buildVTT(opts.captions ?? []));
  return files;
}

/** Generate a complete standalone interactive web ZIP package */
export async function generateInteractiveWebZip(opts: InteractiveWebOptions, videoBlob?: Blob): Promise<Blob> {
  const zip = new JSZip();
  const textFiles = buildInteractiveWebPackage(opts);

  textFiles.forEach((content, filename) => {
    zip.file(filename, content);
  });

  if (videoBlob) {
    zip.file(opts.videoFilename, videoBlob);
  }

  return await zip.generateAsync({ type: "blob" });
}

/** Download the standalone interactive web ZIP package directly to user's computer */
export async function downloadInteractiveWebPackage(opts: InteractiveWebOptions, videoBlob?: Blob): Promise<void> {
  const zipBlob = await generateInteractiveWebZip(opts, videoBlob);
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${opts.title.toLowerCase().replace(/[^a-z0-9]/g, "_")}_interactive_web.zip`;
  a.click();
  URL.revokeObjectURL(url);
}
