import { app, shell, BrowserWindow, ipcMain, globalShortcut, Tray, Menu } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { startIRacingTelemetry } from './iracing'

let mainWindow: BrowserWindow;
let isEditMode = false;
let tray: Tray | null = null;

function toggleEditMode() {
  if (!mainWindow) return;
  isEditMode = !isEditMode;
  mainWindow.setIgnoreMouseEvents(!isEditMode);
  mainWindow.webContents.send('edit-mode-toggled', isEditMode);
}

// Disable hardware acceleration to prevent DWM conflicts with games and other overlays (like RaceLabs)
app.disableHardwareAcceleration();

function createWindow(): void {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: 400,
    height: 400,
    show: false,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  // Play nice with other overlays by lowering Z-tier from screen-saver to pop-up-menu
  mainWindow.setAlwaysOnTop(true, 'pop-up-menu')
  mainWindow.setVisibleOnAllWorkspaces(true)

  // Start in game mode (clicks pass through)
  mainWindow.setIgnoreMouseEvents(true)

  // Register hotkey to toggle interaction
  app.whenReady().then(() => {
    globalShortcut.register('CommandOrControl+Shift+O', toggleEditMode);
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // Start the iRacing polling
  startIRacingTelemetry(mainWindow)

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Initialize Tray
  tray = new Tray(icon);
  tray.setToolTip('iRacing Overlay');
  const contextMenu = Menu.buildFromTemplate([
    { label: 'iRacing Overlay', enabled: false },
    { type: 'separator' },
    { label: 'Toggle Edit Mode (Ctrl+Shift+O)', click: toggleEditMode },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.quit(); } }
  ]);
  tray.setContextMenu(contextMenu);

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  ipcMain.on('resize-window', (e, size) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win) win.setSize(Math.round(size.width), Math.round(size.height));
  });

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
