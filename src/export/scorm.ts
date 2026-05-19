import type { ChapterMarker, CaptionLine } from "../types";

export interface SCORMOptions {
  title: string;
  version: "1.2" | "2004";
  videoFilename: string;
  chapters: ChapterMarker[];
  captions: CaptionLine[];
}

/** Build imsmanifest.xml for SCORM 1.2 or 2004 */
function buildManifest(opts: SCORMOptions): string {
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

/** Generate the SCO player HTML that wraps the video and calls SCORM API */
function buildPlayerHTML(opts: SCORMOptions): string {
  const { title, videoFilename, version } = opts;
  const completionStatus = version === "2004" ? "cmi.completion_status" : "cmi.core.lesson_status";
  const completeValue = version === "2004" ? "completed" : "passed";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>${escapeXml(title)}</title>
<script src="scorm-api.js"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #0f0f11; display: flex; flex-direction: column; height: 100vh; font-family: system-ui, sans-serif; }
  video { width: 100%; flex: 1; background: #000; }
  track { kind: subtitles; }
  .controls { padding: 12px 16px; background: #1a1a1f; color: #e8e8f0; display: flex; align-items: center; gap: 12px; font-size: 13px; }
</style>
</head>
<body>
<video controls crossOrigin="anonymous" id="player">
  <source src="${videoFilename}" type="video/mp4"/>
  <track kind="subtitles" src="captions.vtt" srclang="en" label="English" default/>
</video>
<div class="controls">
  <span id="status">Loading SCORM…</span>
</div>
<script>
(function() {
  var api = window.API_1484_11 || window.API;
  if (!api) { document.getElementById('status').textContent = 'SCORM API not found'; return; }

  api.Initialize('');
  api.SetValue('cmi.session_time', 'PT0S');
  document.getElementById('status').textContent = 'Connected to LMS';

  var video = document.getElementById('player');
  var completed = false;

  video.addEventListener('timeupdate', function() {
    if (!completed && video.currentTime / video.duration > 0.9) {
      completed = true;
      api.SetValue('${completionStatus}', '${completeValue}');
      api.SetValue('cmi.score.scaled', '1');
      api.Commit('');
      document.getElementById('status').textContent = 'Completed ✓';
    }
    var pct = Math.round(video.currentTime / video.duration * 100);
    api.SetValue('cmi.progress_measure', (pct / 100).toFixed(2));
  });

  window.addEventListener('beforeunload', function() {
    api.SetValue('cmi.session_time', toISO8601(video.currentTime));
    api.Terminate('');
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
function buildSCORMAPIStub(): string {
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
  files.set("scorm-api.js", buildSCORMAPIStub());
  return files;
}

/** Download the SCORM package as individual files (real zip requires jszip) */
export function downloadSCORMPackage(opts: SCORMOptions): void {
  const files = buildSCORMPackage(opts);
  files.forEach((content, filename) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  });
}
