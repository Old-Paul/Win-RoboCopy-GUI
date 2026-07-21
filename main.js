const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

function getProfilesPath() {
  return path.join(app.getPath('userData'), 'profiles.json');
}

let mainWindow;
let currentChild = null;
let stopRequested = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 820,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('choose-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('load-profiles', async () => {
  try {
    const raw = fs.readFileSync(getProfilesPath(), 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    return [];
  }
});

ipcMain.handle('save-profiles', async (_event, profiles) => {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getProfilesPath(), JSON.stringify(profiles, null, 2), 'utf8');
  return true;
});

function send(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

function countTotalFiles(src, dest) {
  return new Promise((resolve) => {
    const args = [src, dest, '/L', '/E', '/NFL', '/NDL', '/NJH', '/NC', '/BYTES'];
    const child = spawn('robocopy', args, { windowsHide: true });
    let output = '';
    child.stdout.on('data', (d) => { output += d.toString(); });
    child.on('close', () => {
      const match = output.match(/Files\s*:\s*(\d+)/i);
      resolve(match ? parseInt(match[1], 10) : 0);
    });
    child.on('error', () => resolve(0));
  });
}

const PROGRESS_TAGS = /^(New File|Newer|Older|Changed|Same|\*EXTRA File|EXTRA File|Tweaked)/i;

function runOneJob(job, jobIndex, jobCount) {
  return new Promise(async (resolve) => {
    if (stopRequested) return resolve({ stopped: true });

    const startTime = Date.now();

    send('queue-event', {
      type: 'job-start',
      jobIndex, jobCount,
      name: job.name, source: job.source, destination: job.destination
    });

    const total = await countTotalFiles(job.source, job.destination);
    if (stopRequested) return resolve({ stopped: true });

    send('queue-event', { type: 'job-total', jobIndex, total });

    const args = [job.source, job.destination, '/E', '/R:2', '/W:2', '/NP', '/V', '/NJS'];
    const child = spawn('robocopy', args, { windowsHide: true });
    currentChild = child;

    let processed = 0;
    let output = '';
    let buffer = '';

    child.stdout.on('data', (d) => {
      const text = d.toString();
      output += text;
      buffer += text;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) {
        if (PROGRESS_TAGS.test(line.trim())) {
          processed += 1;
          send('queue-event', {
            type: 'job-progress',
            jobIndex,
            processed,
            total: total || null
          });
        }
      }
    });

    child.on('close', (code) => {
      currentChild = null;
      const elapsedMs = Date.now() - startTime;
      const filesMatch = output.match(/Files\s*:\s*([\d,]+)\s+([\d,]+)\s+([\d,]+)/i);
      const toNum = (s) => parseInt(s.replace(/,/g, ''), 10);
      const summary = {
        totalFiles: filesMatch ? toNum(filesMatch[1]) : total,
        copiedFiles: filesMatch ? toNum(filesMatch[2]) : null,
        skippedFiles: filesMatch ? toNum(filesMatch[3]) : null
      };
      // robocopy exit codes 0-7 are success/informational; 8+ indicates failure
      const failed = code >= 8;
      send('queue-event', {
        type: 'job-done',
        jobIndex,
        code,
        failed,
        stopped: stopRequested,
        summary,
        elapsedMs
      });
      resolve({ stopped: stopRequested, failed, summary, elapsedMs });
    });

    child.on('error', () => {
      currentChild = null;
      const elapsedMs = Date.now() - startTime;
      send('queue-event', { type: 'job-done', jobIndex, code: -1, failed: true, stopped: stopRequested, summary: null, elapsedMs });
      resolve({ stopped: stopRequested, failed: true, summary: null, elapsedMs });
    });
  });
}

ipcMain.handle('run-queue', async (_event, jobs) => {
  stopRequested = false;
  for (let i = 0; i < jobs.length; i++) {
    const result = await runOneJob(jobs[i], i, jobs.length);
    if (result.stopped || result.failed) {
      send('queue-event', { type: 'queue-halted', jobIndex: i, stopped: result.stopped, failed: result.failed });
      return { halted: true, atIndex: i };
    }
  }
  send('queue-event', { type: 'queue-complete' });
  return { halted: false };
});

ipcMain.handle('stop-queue', async () => {
  stopRequested = true;
  if (currentChild) {
    try {
      spawn('taskkill', ['/PID', currentChild.pid, '/T', '/F'], { windowsHide: true });
    } catch (err) {
      // ignore
    }
  }
  return true;
});
