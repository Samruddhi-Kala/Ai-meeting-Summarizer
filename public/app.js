// app.js
// Handles all user interactions in the browser

// ─── State ────────────────────────────────────────────────────────────────────
let currentMode       = 'paste';
let currentTranscript = '';
let selectedAudioFile = null;

// ─── Mode switcher ────────────────────────────────────────────────────────────
function setMode(mode) {
  currentMode       = mode;
  currentTranscript = '';
  selectedAudioFile = null;

  document.querySelectorAll('.mode-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  document.getElementById('modePaste').classList.toggle('active', mode === 'paste');
  document.getElementById('modeFile').classList.toggle('active',  mode === 'file');
  document.getElementById('modeAudio').classList.toggle('active', mode === 'audio');

  hideError();
  checkReady();
}

// ─── Enable / disable analyze button ─────────────────────────────────────────
function checkReady() {
  const ready = currentTranscript.trim().length >= 30;
  document.getElementById('analyzeBtn').disabled = !ready;
}

// ─── Textarea input ───────────────────────────────────────────────────────────
function onTranscriptInput() {
  const val = document.getElementById('transcriptInput').value;
  currentTranscript = val;
  document.getElementById('charCount').textContent = val.length + ' characters';
  checkReady();
}

// ─── Load sample transcript ───────────────────────────────────────────────────
function loadSample() {
  const sample = `John (CEO): Alright everyone, let's get started. This is our Q3 product review and planning meeting.

Sarah (Head of Product): So first, let me share where we stand on our Q3 roadmap. We shipped the new dashboard feature two weeks ago and user engagement is up 34% week over week.

Mark (Engineering Lead): The rollout went smoothly. However, our deployment pipeline is taking about 45 minutes per deploy which is hurting our velocity.

John: That's a real problem. Mark, what would it take to fix that?

Mark: About a week of focused work. We need to parallelize the test suite. I can have it down to under 10 minutes.

John: Let's prioritize that. Make it happen this sprint.

Mark: Understood. I'll start Monday.

Sarah: On the mobile app — we promised investors a beta by end of October. We are about 60% done. Lisa is leading that effort.

Lisa (Mobile Lead): What's remaining is notifications, settings, and the onboarding flow. The onboarding is more complex than estimated. I think we need two extra weeks.

John: So October is at risk?

Lisa: If we cut to a simplified onboarding for beta, we can still hit October 31st.

John: Let's go with simplified onboarding for beta. Lisa, confirm that plan with your team today and send me a revised timeline by tomorrow EOD.

Lisa: Got it.

Sarah: On customer churn — we lost 8 enterprise accounts last quarter. Revenue impact is about $240,000 annually. Main reason was lack of Salesforce integration.

John: Sarah, I want Salesforce integration on the roadmap for Q4. Mark, assign two engineers to it.

Mark: I'll assign Raj and Priya to that project.

Sarah: Our customer success team is also understaffed. One CSM is handling 80 accounts.

John: Rachel, can you open a job req for two additional customer success managers this week?

Rachel (HR Lead): I'll post the roles by Wednesday.

John: Great meeting everyone. To recap — Mark is fixing the deployment pipeline, Lisa is confirming the mobile beta plan by tomorrow, Salesforce integration starts Q4 with Raj and Priya, and Rachel is posting two CSM roles by Wednesday.`;

  document.getElementById('transcriptInput').value = sample;
  currentTranscript = sample;
  document.getElementById('charCount').textContent = sample.length + ' characters';
  checkReady();
}

// ─── Drag and drop helpers ────────────────────────────────────────────────────
function handleDragOver(event, zoneId) {
  event.preventDefault();
  document.getElementById(zoneId).classList.add('drag-over');
}

function handleDragLeave(zoneId) {
  document.getElementById(zoneId).classList.remove('drag-over');
}

// ─── Text file upload ─────────────────────────────────────────────────────────
function handleFileSelect(input) {
  const file = input.files[0];
  if (!file) return;
  uploadTextFile(file);
}

function handleFileDrop(event) {
  event.preventDefault();
  document.getElementById('fileDropZone').classList.remove('drag-over');
  const file = event.dataTransfer.files[0];
  if (file) uploadTextFile(file);
}

async function uploadTextFile(file) {
  document.getElementById('fileName').textContent = file.name;
  document.getElementById('filePill').style.display = 'inline-flex';

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch('/api/upload-text', { method: 'POST', body: formData });

    let data;
    try {
      data = await res.json();
    } catch (e) {
      throw new Error('Server returned unexpected response.');
    }

    if (!res.ok) throw new Error(data.error || 'Upload failed');

    currentTranscript = data.transcript;
    checkReady();
    showSuccess('File loaded: ' + file.name + ' (' + data.transcript.length + ' characters)');
  } catch (err) {
    showError('Could not read file: ' + err.message);
  }
}

// ─── Audio file selection ─────────────────────────────────────────────────────
function handleAudioSelect(input) {
  const file = input.files[0];
  if (!file) return;
  setAudioFile(file);
}

function handleAudioDrop(event) {
  event.preventDefault();
  document.getElementById('audioDropZone').classList.remove('drag-over');
  const file = event.dataTransfer.files[0];
  if (file) setAudioFile(file);
}

function setAudioFile(file) {
  selectedAudioFile = file;

  document.getElementById('audioName').textContent = file.name;
  document.getElementById('audioPill').style.display = 'inline-flex';
  document.getElementById('transcribeSection').style.display = 'block';
  document.getElementById('transcribeStatus').textContent =
    file.name + ' (' + (file.size / 1024 / 1024).toFixed(1) + ' MB) — ready to transcribe';

  // Reset previous transcription preview
  document.getElementById('transcriptPreview').style.display = 'none';
  document.getElementById('previewText').textContent         = '';

  const btn = document.getElementById('transcribeBtn');
  btn.textContent = 'Transcribe Audio →';
  btn.disabled    = false;

  currentTranscript = '';
  checkReady();
}

// ─── Audio transcription ──────────────────────────────────────────────────────
async function transcribeAudio() {
  if (!selectedAudioFile) return;

  const btn = document.getElementById('transcribeBtn');
  btn.textContent = 'Transcribing...';
  btn.disabled    = true;

  document.getElementById('transcribeStatus').textContent = 'Sending to Groq Whisper AI...';
  hideError();

  const formData = new FormData();
  formData.append('audio', selectedAudioFile);

  try {
    const res = await fetch('/api/transcribe', { method: 'POST', body: formData });

    let data;
    try {
      data = await res.json();
    } catch (e) {
      throw new Error('Server returned unexpected response. Check your terminal for errors.');
    }

    if (!res.ok) throw new Error(data.error || 'Transcription failed');

    // Show transcript preview
    currentTranscript = data.transcript;
    document.getElementById('previewText').textContent         = data.transcript;
    document.getElementById('transcriptPreview').style.display = 'block';
    document.getElementById('transcribeStatus').textContent    =
      'Done! ' + data.transcript.length + ' characters extracted.';

    btn.textContent = 'Transcribed ✓';
    checkReady();

  } catch (err) {
    showError('Transcription failed: ' + err.message);
    btn.textContent = 'Transcribe Audio →';
    btn.disabled    = false;
    document.getElementById('transcribeStatus').textContent = 'Error — please try again';
  }
}

// ─── Run AI analysis ──────────────────────────────────────────────────────────
async function runAnalysis() {
  if (!currentTranscript || currentTranscript.trim().length < 30) return;

  hideError();

  document.getElementById('inputSection').style.display   = 'none';
  document.getElementById('loadingSection').style.display = 'block';

  // Animate steps
  const stepIds = ['step0', 'step1', 'step2', 'step3', 'step4'];
  let stepIndex = 0;

  const stepInterval = setInterval(() => {
    if (stepIndex > 0) {
      const prev = document.getElementById(stepIds[stepIndex - 1]);
      if (prev) {
        prev.classList.remove('active');
        prev.classList.add('done');
        prev.textContent = '✓ ' + prev.textContent.replace('✓ ', '');
      }
    }
    if (stepIndex < stepIds.length) {
      const curr = document.getElementById(stepIds[stepIndex]);
      if (curr) curr.classList.add('active');
      stepIndex++;
    } else {
      clearInterval(stepInterval);
    }
  }, 800);

  try {
    const res = await fetch('/api/analyze', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ transcript: currentTranscript })
    });

    clearInterval(stepInterval);

    let data;
    try {
      data = await res.json();
    } catch (e) {
      throw new Error('Server returned unexpected response.');
    }

    if (!res.ok) throw new Error(data.error || 'Analysis failed');

    renderResults(data);

  } catch (err) {
    clearInterval(stepInterval);
    document.getElementById('loadingSection').style.display = 'none';
    document.getElementById('inputSection').style.display   = 'block';
    showError('Analysis failed: ' + err.message);
  }
}

// ─── Render results ───────────────────────────────────────────────────────────
function renderResults(data) {
  document.getElementById('loadingSection').style.display  = 'none';
  document.getElementById('resultsSection').style.display  = 'block';

  // Stats
  document.getElementById('statDecisions').textContent = data.decisions ? data.decisions.length : 0;
  document.getElementById('statActions').textContent   = data.actions   ? data.actions.length   : 0;
  const words = currentTranscript.split(/\s+/).length;
  document.getElementById('statTime').textContent = '~' + Math.round(words / 200) + ' min';

  // Summary
  document.getElementById('summaryText').textContent = data.summary || 'No summary generated.';

  // Decisions
  const decList = document.getElementById('decisionsList');
  decList.innerHTML = '';
  (data.decisions || []).forEach(dec => {
    const li = document.createElement('li');
    li.className = 'decision-item';
    li.innerHTML = '<span class="decision-dot"></span><span>' + escapeHtml(dec) + '</span>';
    decList.appendChild(li);
  });

  // Actions
  const actList = document.getElementById('actionsList');
  actList.innerHTML = '';
  (data.actions || []).forEach(action => {
    const priorityClass = {
      'High':   'tag-high',
      'Medium': 'tag-medium',
      'Low':    'tag-low'
    }[action.priority] || 'tag-medium';

    const div = document.createElement('div');
    div.className = 'action-item';
    div.innerHTML = `
      <input type="checkbox" class="action-checkbox" />
      <div class="action-content">
        <div class="action-task">${escapeHtml(action.task)}</div>
        <div class="action-tags">
          <span class="tag tag-owner">${escapeHtml(action.owner || 'Unassigned')}</span>
          <span class="tag ${priorityClass}">${escapeHtml(action.priority || 'Medium')}</span>
        </div>
      </div>`;
    actList.appendChild(div);
  });

  // Email
  document.getElementById('emailText').textContent = data.email || 'No email generated.';
}

// ─── Tab switcher ─────────────────────────────────────────────────────────────
function showTab(tabId, clickedBtn) {
  document.querySelectorAll('.tab-panel').forEach(p  => p.classList.remove('active'));
  document.querySelectorAll('.result-tab').forEach(b => b.classList.remove('active'));

  const panelId = 'tab' + tabId.charAt(0).toUpperCase() + tabId.slice(1);
  document.getElementById(panelId).classList.add('active');
  clickedBtn.classList.add('active');
}

// ─── Copy email ───────────────────────────────────────────────────────────────
function copyEmail() {
  const text = document.getElementById('emailText').textContent;
  navigator.clipboard.writeText(text).then(() => {
    const btn = document.querySelector('.copy-btn');
    btn.textContent = 'Copied!';
    setTimeout(() => btn.textContent = 'Copy Email', 2000);
  });
}

// ─── Error / success messages ─────────────────────────────────────────────────
function showError(message) {
  const box = document.getElementById('errorBox');
  box.textContent    = message;
  box.style.display  = 'block';
  box.style.background   = 'rgba(248,81,73,0.08)';
  box.style.borderColor  = 'rgba(248,81,73,0.3)';
  box.style.color        = '#f85149';
}

function showSuccess(message) {
  const box = document.getElementById('errorBox');
  box.textContent    = message;
  box.style.display  = 'block';
  box.style.background   = 'rgba(57,211,83,0.08)';
  box.style.borderColor  = 'rgba(57,211,83,0.3)';
  box.style.color        = '#39d353';
}

function hideError() {
  document.getElementById('errorBox').style.display = 'none';
}

// ─── Escape HTML to prevent XSS ───────────────────────────────────────────────
function escapeHtml(text) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(text));
  return div.innerHTML;
}

// ─── Reset app ────────────────────────────────────────────────────────────────
function resetApp() {
  currentTranscript = '';
  selectedAudioFile = null;

  document.getElementById('transcriptInput').value           = '';
  document.getElementById('charCount').textContent           = '0 characters';
  document.getElementById('resultsSection').style.display    = 'none';
  document.getElementById('inputSection').style.display      = 'block';
  document.getElementById('filePill').style.display          = 'none';
  document.getElementById('audioPill').style.display         = 'none';
  document.getElementById('transcribeSection').style.display = 'none';
  document.getElementById('transcriptPreview').style.display = 'none';
  document.getElementById('previewText').textContent         = '';

  // Reset loading steps
  ['step0','step1','step2','step3','step4'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove('active', 'done');
      const labels = {
        step0: 'Reading transcript',
        step1: 'Generating summary',
        step2: 'Extracting key decisions',
        step3: 'Assigning action items',
        step4: 'Drafting follow-up email'
      };
      el.textContent = labels[id];
    }
  });

  setMode('paste');
  hideError();
}