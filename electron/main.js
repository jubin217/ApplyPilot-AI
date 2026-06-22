const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let mainWindow;
let backendProcess;

function startBackend() {
  console.log('Spawning FastAPI backend process...');
  
  // Resolve path to virtual environment python executable
  const pythonPath = path.join(__dirname, '..', '.venv', 'Scripts', 'python.exe');
  const mainPyPath = path.join(__dirname, '..', 'backend', 'main.py');
  
  backendProcess = spawn(pythonPath, [mainPyPath], {
    cwd: path.join(__dirname, '..'),
    shell: false
  });
  
  backendProcess.stdout.on('data', (data) => {
    console.log(`Backend stdout: ${data}`);
  });
  
  backendProcess.stderr.on('data', (data) => {
    console.error(`Backend stderr: ${data}`);
  });
  
  backendProcess.on('close', (code) => {
    console.log(`Backend process exited with code ${code}`);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'ApplyPilot AI',
    backgroundColor: '#07090e',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  // Load the Vite frontend dev server URL
  // Give backend 6 seconds to spin up first
  setTimeout(() => {
    mainWindow.loadURL('http://localhost:5173');
  }, 6000);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('ready', () => {
  Menu.setApplicationMenu(null);
  startBackend();
  createWindow();
});

app.on('window-all-closed', () => {
  // Stop backend process before exit
  if (backendProcess) {
    console.log('Terminating backend process...');
    backendProcess.kill();
  }
  
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
