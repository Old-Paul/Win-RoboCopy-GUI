let profiles = [];

const sourceInput = document.getElementById('sourcePath');
const destInput = document.getElementById('destPath');
const nameInput = document.getElementById('profileName');
const profileListEl = document.getElementById('profileList');
const currentJobLabel = document.getElementById('currentJobLabel');
const progressBar = document.getElementById('progressBar');
const progressText = document.getElementById('progressText');
const resultsEl = document.getElementById('results');

const runSingleBtn = document.getElementById('runSingle');
const runQueueBtn = document.getElementById('runQueue');
const stopQueueBtn = document.getElementById('stopQueue');

document.getElementById('browseSource').addEventListener('click', async () => {
  const folder = await window.api.chooseFolder();
  if (folder) sourceInput.value = folder;
});

document.getElementById('browseDest').addEventListener('click', async () => {
  const folder = await window.api.chooseFolder();
  if (folder) destInput.value = folder;
});

document.getElementById('saveProfile').addEventListener('click', async () => {
  const name = nameInput.value.trim();
  const source = sourceInput.value.trim();
  const destination = destInput.value.trim();
  if (!name || !source || !destination) {
    alert('Enter a profile name, source folder, and destination folder before saving.');
    return;
  }
  const existingIndex = profiles.findIndex(p => p.name === name);
  const profile = { name, source, destination, checked: false };
  if (existingIndex >= 0) {
    profile.checked = profiles[existingIndex].checked;
    profiles[existingIndex] = profile;
  } else {
    profiles.push(profile);
  }
  await window.api.saveProfiles(profiles);
  renderProfiles();
});

function renderProfiles() {
  profileListEl.innerHTML = '';
  if (profiles.length === 0) {
    profileListEl.innerHTML = '<div class="profile-empty">No saved profiles yet.</div>';
    return;
  }
  profiles.forEach((p, idx) => {
    const row = document.createElement('div');
    row.className = 'profile-row';
    row.innerHTML = `
      <input type="checkbox" data-idx="${idx}" class="profile-check" ${p.checked ? 'checked' : ''}>
      <div class="info">
        <div class="name">${escapeHtml(p.name)}</div>
        <div class="paths">${escapeHtml(p.source)} &rarr; ${escapeHtml(p.destination)}</div>
      </div>
      <button data-idx="${idx}" class="load-btn">Load</button>
      <button data-idx="${idx}" class="delete-btn danger">Delete</button>
    `;
    profileListEl.appendChild(row);
  });

  document.querySelectorAll('.profile-check').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.idx, 10);
      profiles[idx].checked = e.target.checked;
      window.api.saveProfiles(profiles);
    });
  });
  document.querySelectorAll('.load-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.dataset.idx, 10);
      const p = profiles[idx];
      nameInput.value = p.name;
      sourceInput.value = p.source;
      destInput.value = p.destination;
    });
  });
  document.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const idx = parseInt(e.target.dataset.idx, 10);
      if (confirm(`Delete profile "${profiles[idx].name}"?`)) {
        profiles.splice(idx, 1);
        await window.api.saveProfiles(profiles);
        renderProfiles();
      }
    });
  });
}

function formatElapsed(ms) {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function setRunningState(running) {
  runSingleBtn.disabled = running;
  runQueueBtn.disabled = running;
  stopQueueBtn.disabled = !running;
}

async function runJobs(jobs) {
  if (jobs.length === 0) {
    alert('Nothing to run.');
    return;
  }
  resultsEl.innerHTML = '';
  progressBar.style.width = '0%';
  progressText.textContent = '';
  currentJobLabel.textContent = 'Starting...';
  setRunningState(true);
  await window.api.runQueue(jobs);
  setRunningState(false);
}

runSingleBtn.addEventListener('click', () => {
  const source = sourceInput.value.trim();
  const destination = destInput.value.trim();
  if (!source || !destination) {
    alert('Choose a source and destination folder first.');
    return;
  }
  runJobs([{ name: nameInput.value.trim() || 'Manual job', source, destination }]);
});

runQueueBtn.addEventListener('click', () => {
  const checked = profiles.filter(p => p.checked);
  runJobs(checked.map(p => ({ name: p.name, source: p.source, destination: p.destination })));
});

stopQueueBtn.addEventListener('click', () => {
  window.api.stopQueue();
  currentJobLabel.textContent = 'Stopping...';
});

window.api.onQueueEvent((data) => {
  if (data.type === 'job-start') {
    currentJobLabel.textContent = `Job ${data.jobIndex + 1} of ${data.jobCount}: ${data.name}`;
    progressBar.style.width = '0%';
    progressText.textContent = 'Scanning source...';
  } else if (data.type === 'job-total') {
    progressText.textContent = data.total ? `0 / ${data.total} files` : 'Copying...';
  } else if (data.type === 'job-progress') {
    if (data.total) {
      const pct = Math.min(100, Math.round((data.processed / data.total) * 100));
      progressBar.style.width = pct + '%';
      progressText.textContent = `${data.processed} / ${data.total} files (${pct}%)`;
    } else {
      progressText.textContent = `${data.processed} files processed`;
    }
  } else if (data.type === 'job-done') {
    progressBar.style.width = data.failed ? progressBar.style.width : '100%';
    const line = document.createElement('div');
    const s = data.summary;
    const elapsed = typeof data.elapsedMs === 'number' ? formatElapsed(data.elapsedMs) : null;
    let text;
    if (data.stopped) {
      text = `Stopped: ${currentJobLabel.textContent}`;
    } else if (data.failed) {
      text = `Failed (exit code ${data.code}): ${currentJobLabel.textContent}`;
    } else if (s) {
      text = `${currentJobLabel.textContent} — Source files: ${s.totalFiles}, Copied: ${s.copiedFiles}, Skipped: ${s.skippedFiles}`;
    } else {
      text = `Done: ${currentJobLabel.textContent}`;
    }
    if (elapsed) text += ` (${elapsed})`;
    line.className = 'result-line ' + (data.failed || data.stopped ? 'failed' : 'ok');
    if (!data.failed && !data.stopped) {
      const badge = document.createElement('span');
      badge.className = 'done-badge';
      badge.textContent = 'DONE';
      line.appendChild(badge);
    }
    const textSpan = document.createElement('span');
    textSpan.textContent = text;
    line.appendChild(textSpan);
    resultsEl.appendChild(line);
  } else if (data.type === 'queue-halted') {
    currentJobLabel.textContent = data.stopped ? 'Stopped by user.' : 'Halted due to failure.';
  } else if (data.type === 'queue-complete') {
    currentJobLabel.textContent = 'All jobs complete.';
    progressText.textContent = '';
  }
});

(async () => {
  profiles = await window.api.loadProfiles();
  renderProfiles();
})();
