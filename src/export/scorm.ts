import JSZip from "jszip";
import type { ChapterMarker, CaptionLine, QuizCheckpoint } from "../types";

export interface SCORMOptions {
  title: string;
  version: "1.2" | "2004";
  videoFilename: string;
  chapters?: ChapterMarker[];
  captions?: CaptionLine[];
  quizCheckpoints?: QuizCheckpoint[];
}

/** Build imsmanifest.xml for SCORM 1.2 or 2004 */
export function buildManifest(opts: SCORMOptions): string {
  const { title, version, videoFilename } = opts;
  const resourceId = "res_educast_video";

  if (version === "2004") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="com.educast.studio" version="1.0"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
  xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>2004 4th Edition</schemaversion>
  </metadata>
  <organizations default="org">
    <organization identifier="org">
      <title>${escapeXml(title)}</title>
      <item identifier="item1" identifierref="${resourceId}">
        <title>${escapeXml(title)}</title>
        <imsss:sequencing>
          <imsss:completionThreshold completionByMeasure="true" minProgressMeasure="1.0"/>
        </imsss:sequencing>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="${resourceId}" type="webcontent" adlcp:scormType="sco" href="index.html">
      <file href="index.html"/>
      <file href="${videoFilename}"/>
      <file href="captions.vtt"/>
      <file href="scorm-api.js"/>
    </resource>
  </resources>
</manifest>`;
  }

  // SCORM 1.2
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="com.educast.studio" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="org">
    <organization identifier="org">
      <title>${escapeXml(title)}</title>
      <item identifier="item1" identifierref="${resourceId}" parameters="?version=1.2">
        <title>${escapeXml(title)}</title>
        <adlcp:masteryscore>80</adlcp:masteryscore>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="${resourceId}" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html"/>
      <file href="${videoFilename}"/>
      <file href="captions.vtt"/>
      <file href="scorm-api.js"/>
    </resource>
  </resources>
</manifest>`;
}

/** Build WebVTT content from CaptionLines */
export function buildVTT(captions: CaptionLine[] = []): string {
  let vtt = "WEBVTT\n\n";
  captions.forEach((c, idx) => {
    const start = formatVTTTime(c.startMs);
    const end = formatVTTTime(c.endMs ?? c.startMs + 3000);
    vtt += `${idx + 1}\n${start} --> ${end}\n${c.text}\n\n`;
  });
  return vtt;
}

function formatVTTTime(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = (totalSec % 60).toFixed(3);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s.padStart(6, "0")}`;
}

/** Generate the SCO player HTML that wraps the video, interactive quizzes, and calls SCORM API */
export function buildPlayerHTML(opts: SCORMOptions): string {
  const { title, videoFilename, version, quizCheckpoints = [] } = opts;
  const completionStatus = version === "2004" ? "cmi.completion_status" : "cmi.core.lesson_status";
  const completeValue = version === "2004" ? "completed" : "passed";
  const quizzesJson = JSON.stringify(quizCheckpoints);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${escapeXml(title)}</title>
<script src="scorm-api.js"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    background: #09090b;
    color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
  }
  header {
    background: #18181b;
    border-bottom: 1px solid #27272a;
    padding: 10px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }
  .title { font-size: 14px; font-weight: 600; color: #fafafa; }
  .status-badge {
    font-size: 11px;
    font-family: monospace;
    padding: 3px 8px;
    border-radius: 6px;
    background: #27272a;
    color: #a1a1aa;
  }
  .status-badge.connected { background: #064e3b; color: #34d399; }
  .status-badge.completed { background: #1e1b4b; color: #a5b4fc; }

  .player-wrap {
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

  /* Quiz Overlay Modal */
  .quiz-overlay {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.78);
    backdrop-filter: blur(4px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 16px;
    z-index: 50;
  }
  .quiz-overlay.active { display: flex; }

  .quiz-card {
    background: #18181b;
    border: 1px solid #6366f1;
    box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5);
    border-radius: 16px;
    width: 100%;
    max-width: 480px;
    padding: 24px;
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
    color: #818cf8;
    background: #312e81;
    display: inline-block;
    padding: 2px 8px;
    border-radius: 4px;
    margin-bottom: 8px;
  }
  .quiz-question {
    font-size: 15px;
    font-weight: 600;
    color: #fafafa;
    margin-bottom: 16px;
    line-height: 1.4;
  }
  .quiz-options { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
  .quiz-option {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-radius: 10px;
    background: #27272a;
    border: 1px solid #3f3f46;
    color: #e4e4e7;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.15s;
  }
  .quiz-option:hover { border-color: #6366f1; background: #2e2e38; }
  .quiz-option.selected { border-color: #6366f1; background: #312e81; color: #fff; }
  .quiz-option.correct { border-color: #10b981; background: #064e3b; color: #a7f3d0; }
  .quiz-option.incorrect { border-color: #ef4444; background: #7f1d1d; color: #fecaca; }
  .quiz-option input { cursor: pointer; accent-color: #6366f1; }

  .quiz-feedback {
    background: #27272a;
    border-radius: 8px;
    padding: 10px 12px;
    font-size: 12px;
    color: #d4d4d8;
    margin-bottom: 16px;
    display: none;
  }
  .quiz-feedback.show { display: block; }

  .quiz-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }
  .btn {
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    border: none;
    cursor: pointer;
    transition: all 0.15s;
  }
  .btn-primary { background: #6366f1; color: #fff; }
  .btn-primary:hover { background: #4f46e5; }
  .btn-success { background: #10b981; color: #fff; }
  .btn-success:hover { background: #059669; }
</style>
</head>
<body>
<header>
  <div class="title">${escapeXml(title)}</div>
  <div id="status" class="status-badge">Connecting to LMS…</div>
</header>

<div class="player-wrap">
  <video id="player" controls playsinline crossOrigin="anonymous">
    <source src="${videoFilename}" type="video/mp4"/>
    <track kind="subtitles" src="captions.vtt" srclang="en" label="English" default/>
  </video>

  <!-- Interactive Quiz Overlay -->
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

<script>
(function() {
  var checkpoints = ${quizzesJson};
  var api = window.API_1484_11 || window.API;
  var isScorm2004 = '${version}' === '2004';
  var statusEl = document.getElementById('status');
  var video = document.getElementById('player');
  var overlay = document.getElementById('quizOverlay');
  var tagEl = document.getElementById('quizTag');
  var questionEl = document.getElementById('quizQuestion');
  var optionsEl = document.getElementById('quizOptions');
  var feedbackEl = document.getElementById('quizFeedback');
  var submitBtn = document.getElementById('quizSubmitBtn');
  var continueBtn = document.getElementById('quizContinueBtn');

  if (api) {
    api.Initialize('');
    api.SetValue('cmi.session_time', 'PT0S');
    statusEl.textContent = 'LMS Connected';
    statusEl.className = 'status-badge connected';
  } else {
    statusEl.textContent = 'Standalone Mode';
  }

  var answeredCheckpoints = {};
  var currentQuiz = null;
  var selectedOptionId = null;
  var scorePoints = 0;
  var totalPoints = checkpoints.length || 1;

  video.addEventListener('timeupdate', function() {
    var currentTimeMs = video.currentTime * 1000;
    
    // Check for triggered quizzes
    for (var i = 0; i < checkpoints.length; i++) {
      var cp = checkpoints[i];
      if (!answeredCheckpoints[cp.id] && currentTimeMs >= cp.timestampMs && currentTimeMs < cp.timestampMs + 800) {
        showQuiz(cp);
        break;
      }
    }

    // Completion check
    if (video.duration && video.currentTime / video.duration > 0.95) {
      if (api) {
        api.SetValue('${completionStatus}', '${completeValue}');
        if (isScorm2004) {
          api.SetValue('cmi.score.scaled', (scorePoints / totalPoints).toFixed(2));
          api.SetValue('cmi.score.raw', scorePoints.toString());
        } else {
          var scaled100 = Math.round((scorePoints / totalPoints) * 100);
          api.SetValue('cmi.core.score.raw', scaled100.toString());
          api.SetValue('cmi.core.score.min', '0');
          api.SetValue('cmi.core.score.max', '100');
        }
        api.Commit('');
      }
      statusEl.textContent = 'Completed ✓';
      statusEl.className = 'status-badge completed';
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
      label.innerHTML = '<input type="radio" name="scorm_quiz_opt" value="' + opt.id + '"/> <span>' + escapeHtml(opt.text) + '</span>';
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

    // Highlight options
    var optionLabels = optionsEl.querySelectorAll('.quiz-option');
    currentQuiz.options.forEach(function(opt, idx) {
      var el = optionLabels[idx];
      if (opt.isCorrect) {
        el.classList.add('correct');
      } else if (opt.id === selectedOptionId) {
        el.classList.add('incorrect');
      }
    });

    if (isCorrect) {
      scorePoints++;
    }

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

    // Report interaction to SCORM if available
    if (api) {
      try {
        var idx = Object.keys(answeredCheckpoints).length - 1;
        var prefix = isScorm2004 ? 'cmi.interactions.' + idx : 'cmi.interactions.' + idx;
        api.SetValue(prefix + '.id', currentQuiz.id);
        api.SetValue(prefix + '.result', isCorrect ? 'correct' : 'wrong');
        api.Commit('');
      } catch(e) {}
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

  window.addEventListener('beforeunload', function() {
    if (api) {
      api.SetValue('cmi.session_time', toISO8601(video.currentTime));
      api.Terminate('');
    }
  });

  function toISO8601(seconds) {
    var h = Math.floor(seconds / 3600);
    var m = Math.floor((seconds % 3600) / 60);
    var s = Math.floor(seconds % 60);
    return 'PT' + (h ? h + 'H' : '') + (m ? m + 'M' : '') + s + 'S';
  }
})();
</script>
</body>
</html>`;
}

/** Minimal SCORM API stub for local testing */
export function buildSCORMAPIStub(): string {
  return `// SCORM API stub — replaced by LMS in production
(function() {
  var data = {};
  var api = {
    Initialize: function() { return 'true'; },
    Terminate: function() { return 'true'; },
    GetValue: function(e) { return data[e] || ''; },
    SetValue: function(e, v) { data[e] = v; return 'true'; },
    Commit: function() { return 'true'; },
    GetLastError: function() { return '0'; },
    GetErrorString: function() { return ''; },
    GetDiagnostic: function() { return ''; }
  };
  window.API_1484_11 = api;
  window.API = api;
})();`;
}

function escapeXml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Build all SCORM package files as a map of filename → content */
export function buildSCORMPackage(opts: SCORMOptions): Map<string, string> {
  const files = new Map<string, string>();
  files.set("imsmanifest.xml", buildManifest(opts));
  files.set("index.html", buildPlayerHTML(opts));
  files.set("captions.vtt", buildVTT(opts.captions ?? []));
  files.set("scorm-api.js", buildSCORMAPIStub());
  return files;
}

/** Generate a complete SCORM ZIP file */
export async function generateSCORMZip(opts: SCORMOptions, videoBlob?: Blob): Promise<Blob> {
  const zip = new JSZip();
  const textFiles = buildSCORMPackage(opts);

  textFiles.forEach((content, filename) => {
    zip.file(filename, content);
  });

  if (videoBlob) {
    zip.file(opts.videoFilename, videoBlob);
  }

  return await zip.generateAsync({ type: "blob" });
}

/** Download the SCORM ZIP package directly to user's computer */
export async function downloadSCORMPackage(opts: SCORMOptions, videoBlob?: Blob): Promise<void> {
  const zipBlob = await generateSCORMZip(opts, videoBlob);
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${opts.title.toLowerCase().replace(/[^a-z0-9]/g, "_")}_scorm_${opts.version.replace(".", "_")}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}
