/**
 * Processo principal do Electron — LocaDecora Er. Jr.
 * Segurança: contextIsolation=true, nodeIntegration=false, sandbox=true,
 * sem menu padrão, bloqueio de segunda instância, CSP restritiva,
 * bloqueio de navegação externa, DevTools desativado em produção e SQLite parametrizado.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, session, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { z } from 'zod';
import {
  ALLOWED_REPO_CHANNELS,
  WindowActionSchema,
  SecretSetPayloadSchema,
  SecretKeyPayloadSchema,
  UpdateCheckPayloadSchema,
  UpdateInstallPayloadSchema,
  ExtraFolderBackupSchema,
  ReadBackupFileSchema,
  ContractAttachmentKeySchema,
  ContractAttachmentSaveSchema,
  WhatsAppSendPayloadSchema,
  ExportPdfPayloadSchema,
  RepoCreatePayloadSchema,
  RepoGetByIdPayloadSchema,
  RepoListPayloadSchema,
  RepoNextNumberPayloadSchema,
  RepoSoftDeletePayloadSchema,
  RepoUpdatePayloadSchema,
  ModuleStorageKeyPayloadSchema,
  SaveModuleStatePayloadSchema,
  CreateSafetySnapshotPayloadSchema,
  RestoreSafetySnapshotPayloadSchema,
  RecordMigrationAuditPayloadSchema,
} from './ipcSchemas';

import { downloadAndVerifyInstallerFile } from './installerDownload';
import { SecretsVaultManager } from './secretsVault';
import { SqliteDatabaseManager } from './sqliteBridge';
import { APP_UPDATE_CONFIG } from '../src/config/app.config';
import { BRAND_CONFIG } from '../src/config/brand.config';
import { SQLITE_DB_FILENAME } from '../src/config/storageKeys';
import { buildInitialSqliteDdl, APP_TABLES } from '../src/data/schema';
import {
  extractSha512FromBuilderYml,
  isRemoteVersionNewer,
  normalizeVersion,
} from '../src/shared/utils/semver';
import { APP_SCHEMA_VERSION, PRODUCT_VERSION } from '../src/version';

function getInstalledDesktopVersion(): string {
  try {
    const raw = app.getVersion();
    if (raw && raw.trim()) {
      return normalizeVersion(raw);
    }
  } catch {
    // Fallback antes de ready
  }
  return normalizeVersion(PRODUCT_VERSION);
}

const isDev = !app.isPackaged;
const USER_DATA_FOLDER_NAME = 'LocaDecora';
app.setName(USER_DATA_FOLDER_NAME);
app.setPath('userData', path.join(app.getPath('appData'), USER_DATA_FOLDER_NAME));

let mainWindow: BrowserWindow | null = null;
let dbManager: SqliteDatabaseManager | null = null;
let isQuitting = false;
let isInstallingUpdate = false;
let forceExitTimer: NodeJS.Timeout | null = null;

function closeDatabaseSafely(): void {
  try {
    dbManager?.close();
  } catch {
    // Nunca impede o encerramento do processo principal
  } finally {
    dbManager = null;
  }
}

function destroyRemainingWindows(): void {
  try {
    for (const win of BrowserWindow.getAllWindows()) {
      try {
        if (!win.isDestroyed()) {
          win.removeAllListeners('close');
          win.removeAllListeners('closed');
          win.destroy();
        }
      } catch {
        // Ignora janela já destruída
      }
    }
  } catch {
    // Ignora falha se o app ainda não estiver pronto
  }
  mainWindow = null;
}

function releaseLockSafely(): void {
  try {
    app.releaseSingleInstanceLock();
  } catch {
    // Ignora caso a trava já tenha sido liberada
  }
}

function scheduleForcedExit(code = 0, delayMs = 600): void {
  if (isInstallingUpdate || process.platform === 'darwin') return;
  if (forceExitTimer) return;
  forceExitTimer = setTimeout(() => {
    forceExitTimer = null;
    closeDatabaseSafely();
    destroyRemainingWindows();
    releaseLockSafely();
    app.exit(code);
  }, delayMs);
  forceExitTimer.unref();
}

function requestAppShutdown(): void {
  if (isQuitting) return;
  isQuitting = true;
  closeDatabaseSafely();
  if (process.platform !== 'darwin') {
    scheduleForcedExit(0, 600);
    app.quit();
  }
}

// Bloqueio de segunda instância
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (isQuitting) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    } else if (app.isReady()) {
      createWindow();
    }
  });
}

let secretsVault: SecretsVaultManager | null = null;

function getDbFilePath(): string {
  const userDataDir = app.getPath('userData');
  const dbDir = path.join(userDataDir, 'data');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  return path.join(dbDir, SQLITE_DB_FILENAME);
}

function getDbManager(): SqliteDatabaseManager {
  if (!dbManager) {
    dbManager = new SqliteDatabaseManager(getDbFilePath());
  }
  return dbManager;
}

function getSecretsVault(): SecretsVaultManager {
  if (!secretsVault) {
    const vaultPath = path.join(app.getPath('userData'), 'data', 'secrets.enc.json');
    secretsVault = new SecretsVaultManager(vaultPath, {
      isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
      encryptString: (plain) => safeStorage.encryptString(plain),
      decryptString: (buf) => safeStorage.decryptString(buf),
    });
  }
  return secretsVault;
}

function resolveWindowIcon(): string | undefined {
  const candidates = [
    path.join(__dirname, '../build/icon.png'),
    path.join(process.resourcesPath ?? '', 'build/icon.png'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function resolvePreloadPath(): string {
  const candidates = app.isPackaged
    ? [
        path.join(__dirname, 'preload.cjs'),
        path.join(app.getAppPath(), 'dist-electron/preload.cjs'),
        path.join(process.resourcesPath ?? '', 'app.asar/dist-electron/preload.cjs'),
        path.join(process.resourcesPath ?? '', 'dist-electron/preload.cjs'),
      ]
    : [
        path.join(__dirname, 'preload.cjs'),
        path.resolve(process.cwd(), 'dist-electron/preload.cjs'),
      ];
  return candidates.find((p) => p && fs.existsSync(p)) ?? path.join(__dirname, 'preload.cjs');
}

function applySecurityPolicies(): void {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "img-src 'self' data: blob:",
      "connect-src 'self' https://api.github.com https://viacep.com.br",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ');

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
}

let lastLogRotationMs = 0;

function writeRotatingErrorLog(source: string, err: unknown): { source: string; message: string; stack?: string } {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  try {
    const logsDir = path.join(app.getPath('userData'), 'logs');
    if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

    const today = new Date().toISOString().slice(0, 10);
    const logFile = path.join(logsDir, `ld-errors-${today}.log`);
    const entry = `[${new Date().toISOString()}] [${source}] ${message}\n${stack ?? ''}\n---\n`;
    fs.appendFileSync(logFile, entry, 'utf8');

    // Evita varreduras síncronas em disco a cada erro em caso de tempestade de exceções
    const nowMs = Date.now();
    if (nowMs - lastLogRotationMs < 30_000) {
      return { source, message, stack };
    }
    lastLogRotationMs = nowMs;

    const cutoff = nowMs - 30 * 86_400_000;
    const maxTotalBytes = 20 * 1024 * 1024; // Teto de 20 MB

    const files = fs.readdirSync(logsDir).filter((f) => f.startsWith('ld-errors-') && f.endsWith('.log'));

    // 1. Remove por retenção de 30 dias
    for (const file of files) {
      const fullPath = path.join(logsDir, file);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs < cutoff) {
          fs.unlinkSync(fullPath);
        }
      } catch {}
    }

    // 2. Verifica teto de tamanho total (20 MB), removendo os mais antigos se necessário
    let remainingFiles = fs
      .readdirSync(logsDir)
      .filter((f) => f.startsWith('ld-errors-') && f.endsWith('.log'))
      .map((f) => {
        const fullPath = path.join(logsDir, f);
        let mtimeMs = 0;
        let size = 0;
        try {
          const st = fs.statSync(fullPath);
          mtimeMs = st.mtimeMs;
          size = st.size;
        } catch {}
        return { file: f, fullPath, mtimeMs, size };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs); // Mais antigos primeiro

    let totalBytes = remainingFiles.reduce((sum, f) => sum + f.size, 0);
    while (totalBytes > maxTotalBytes && remainingFiles.length > 0) {
      const oldest = remainingFiles.shift()!;
      try {
        if (fs.existsSync(oldest.fullPath)) {
          fs.unlinkSync(oldest.fullPath);
          totalBytes -= oldest.size;
        }
      } catch {
        break;
      }
    }
  } catch {
    // Nunca travar o processo principal ao tentar gravar log
  }
  return { source, message, stack };
}


function reportMainError(source: string, err: unknown): void {
  const payload = writeRotatingErrorLog(source, err);
  if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('ld:error:main', payload);
    } catch {
      // Ignora erro de IPC durante encerramento
    }
  }
}

process.on('uncaughtException', (err) => {
  reportMainError('Electron (uncaughtException)', err);
});

process.on('unhandledRejection', (reason) => {
  reportMainError('Electron (unhandledRejection)', reason);
});

process.on('SIGINT', () => {
  requestAppShutdown();
});

process.on('SIGTERM', () => {
  requestAppShutdown();
});

function createWindow(): void {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    title: `${BRAND_CONFIG.productName} v${getInstalledDesktopVersion()}`,
    icon: resolveWindowIcon(),
    frame: false,
    minimizable: true,
    maximizable: true,
    closable: true,
    show: false,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#F4F3FA',
    webPreferences: {
      preload: resolvePreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: isDev,
    },
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (isQuitting) return;
    reportMainError(
      'Electron (render-process-gone)',
      new Error(`A janela fechou ou travou inesperadamente (${details.reason}).`)
    );
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      const isAllowedHttps =
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'wa.me' ||
          parsed.hostname === 'github.com' ||
          parsed.hostname === 'maps.google.com' ||
          (parsed.hostname === 'www.google.com' && parsed.pathname.startsWith('/maps/')));
      const isAllowedMailto = parsed.protocol === 'mailto:';
      if (isAllowedHttps || isAllowedMailto) {
        void shell.openExternal(url);
      }
    } catch {
      // Ignora URL inválida
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (isDev) {
        if (parsed.origin !== 'http://localhost:3000') {
          event.preventDefault();
        }
      } else if (parsed.protocol !== 'file:') {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize();
    mainWindow?.show();
  });

  if (isDev) {
    void mainWindow.loadURL('http://localhost:3000');
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (process.platform !== 'darwin') {
      requestAppShutdown();
    }
  });
}

const HardDeletePayloadSchema = z.object({
  table: RepoGetByIdPayloadSchema.shape.table,
  id: RepoGetByIdPayloadSchema.shape.id,
});

function assertAuthorizedSender(
  event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent
): void {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error('Acesso negado: origem IPC não autorizada.');
  }
}

function resolveTargetWindow(sender?: Electron.WebContents): BrowserWindow | null {
  if (!mainWindow || mainWindow.isDestroyed() || (sender && sender !== mainWindow.webContents)) {
    return null;
  }
  return mainWindow;
}

function registerIpcHandlers(): void {
  ipcMain.on('ld:window:minimize', (event) => {
    const win = resolveTargetWindow(event.sender);
    win?.minimize();
  });

  ipcMain.on('ld:window:maximize', (event) => {
    const win = resolveTargetWindow(event.sender);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });

  ipcMain.on('ld:window:close', (event) => {
    const win = resolveTargetWindow(event.sender);
    if (!win) return;
    win.close();
  });

  ipcMain.handle('ld:window:action', (event, rawAction: unknown) => {
    assertAuthorizedSender(event);
    const action = WindowActionSchema.parse(rawAction);
    const win = resolveTargetWindow(event.sender);
    if (!win) return;
    if (action === 'minimize') win.minimize();
    if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    }
    if (action === 'close') win.close();
  });

  ipcMain.handle('ld:app:info', (event) => {
    assertAuthorizedSender(event);
    return {
      version: getInstalledDesktopVersion(),
      platform: process.platform,
      userDataPath: app.getPath('userData'),
      dbPath: getDbFilePath(),
      schemaVersion: APP_SCHEMA_VERSION,
      tables: APP_TABLES.length,
      ddlReady: buildInitialSqliteDdl().length > 0,
    };
  });

  const sanitizePdfFileName = (raw: string): string => {
    const cleaned = path
      .basename(raw)
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    const stem = cleaned.replace(/\.pdf$/i, '').trim() || 'documento';
    return `${stem}.pdf`;
  };

  const buildPrintToPdfOptions = (
    pageMode: 'a4-portrait' | 'a4-landscape' | 'thermal-80mm'
  ): Electron.PrintToPDFOptions => {
    if (pageMode === 'a4-landscape') {
      return {
        landscape: true,
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      };
    }
    if (pageMode === 'thermal-80mm') {
      return {
        landscape: false,
        pageSize: { width: 3.15, height: 11.69 },
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0.12, bottom: 0.12, left: 0.12, right: 0.12 },
      };
    }
    return {
      landscape: false,
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    };
  };

  ipcMain.handle('ld:print:savePdf', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const win = resolveTargetWindow(event.sender);
    if (!win) {
      return { ok: false, error: 'Janela principal indisponível para gerar PDF.' };
    }

    const parsed = ExportPdfPayloadSchema.parse(rawPayload);
    const pageMode = parsed.pageMode ?? 'a4-portrait';
    const safeFileName = sanitizePdfFileName(parsed.fileName);

    try {
      const saveResult = await dialog.showSaveDialog(win, {
        title: 'Salvar PDF imprimível',
        defaultPath: path.join(app.getPath('documents'), safeFileName),
        filters: [{ name: 'Documento PDF', extensions: ['pdf'] }],
      });

      if (saveResult.canceled || !saveResult.filePath) {
        return { ok: false, canceled: true };
      }

      const targetPath = saveResult.filePath.toLowerCase().endsWith('.pdf')
        ? saveResult.filePath
        : `${saveResult.filePath}.pdf`;

      const pdfOptions = buildPrintToPdfOptions(pageMode);
      let pdfBuffer: Buffer;

      if (parsed.html) {
        const pdfWin = new BrowserWindow({
          show: false,
          width: pageMode === 'a4-landscape' ? 1123 : 794,
          height: pageMode === 'a4-landscape' ? 794 : 1123,
          webPreferences: {
            javascript: false,
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            webSecurity: true,
          },
        });
        try {
          pdfWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
          pdfWin.webContents.on('will-navigate', (navEvent) => {
            navEvent.preventDefault();
          });
          const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(parsed.html)}`;
          await pdfWin.loadURL(dataUrl);
          pdfBuffer = await pdfWin.webContents.printToPDF(pdfOptions);
        } finally {
          if (!pdfWin.isDestroyed()) {
            pdfWin.destroy();
          }
        }
      } else {
        pdfBuffer = await win.webContents.printToPDF(pdfOptions);
      }

      await fs.promises.writeFile(targetPath, pdfBuffer);
      return { ok: true, savedPath: targetPath };
    } catch {
      return { ok: false, error: 'Não foi possível salvar o arquivo PDF.' };
    }
  });

  ipcMain.handle('ld:secrets:set', (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const parsed = SecretSetPayloadSchema.parse(rawPayload);
    return getSecretsVault().setSecret(parsed.key, parsed.value);
  });

  ipcMain.handle('ld:secrets:status', (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const parsed = SecretKeyPayloadSchema.parse(rawPayload);
    return getSecretsVault().getStatus(parsed.key);
  });

  ipcMain.handle('ld:secrets:delete', (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const parsed = SecretKeyPayloadSchema.parse(rawPayload);
    return getSecretsVault().deleteSecret(parsed.key);
  });

  const approvedBackupDirs = new Set<string>();
  const registerApprovedBackupDir = (dirPath: string): void => {
    try {
      approvedBackupDirs.add(fs.realpathSync(path.resolve(dirPath)));
    } catch {
      // Ignora pasta inexistente
    }
  };
  const isPathInsideApprovedBackupDir = (realFilePath: string): boolean => {
    const baseDirs: string[] = [
      ...approvedBackupDirs,
      app.getPath('userData'),
      app.getPath('downloads'),
    ];
    for (const dir of baseDirs) {
      try {
        const realDir = fs.realpathSync(path.resolve(dir));
        if (realFilePath.startsWith(`${realDir}${path.sep}`)) {
          return true;
        }
      } catch {
        // Ignora diretório inacessível
      }
    }
    return false;
  };

  const isDirApprovedForBackup = (realTargetDir: string): boolean => {
    const baseDirs: string[] = [
      ...approvedBackupDirs,
      app.getPath('userData'),
      app.getPath('downloads'),
    ];
    for (const dir of baseDirs) {
      try {
        const realDir = fs.realpathSync(path.resolve(dir));
        if (realTargetDir === realDir || realTargetDir.startsWith(`${realDir}${path.sep}`)) {
          return true;
        }
      } catch {
        // Ignora diretório inacessível
      }
    }
    return false;
  };

  ipcMain.handle('ld:backup:saveExtraFolder', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const payload = ExtraFolderBackupSchema.parse(rawPayload);
    const targetDir = path.resolve(payload.targetDirectory.trim());
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      return { ok: false, error: 'O diretório de destino não existe ou não é uma pasta válida.' };
    }
    let realTargetDir: string;
    try {
      realTargetDir = fs.realpathSync(targetDir);
    } catch {
      return { ok: false, error: 'Não foi possível validar o caminho real da pasta de destino.' };
    }
    if (!isDirApprovedForBackup(realTargetDir)) {
      return {
        ok: false,
        error:
          'Pasta de backup não autorizada nesta sessão. Selecione-a novamente pelo botão "Escolher pasta".',
      };
    }
    const safeFileName = path.basename(payload.fileName);
    const finalPath = path.join(realTargetDir, safeFileName);
    const tempPath = path.join(realTargetDir, `${safeFileName}.${crypto.randomUUID()}.tmp`);
    try {
      if (fs.existsSync(finalPath) && fs.lstatSync(finalPath).isSymbolicLink()) {
        return { ok: false, error: 'Destino não pode ser um link simbólico.' };
      }
      const buffer = Buffer.from(payload.zipBase64, 'base64');
      if (buffer.byteLength <= 0 || buffer.byteLength > 50 * 1024 * 1024) {
        return { ok: false, error: 'Arquivo de backup inválido ou acima de 50 MB.' };
      }
      fs.writeFileSync(tempPath, buffer);
      fs.renameSync(tempPath, finalPath);
      return { ok: true, savedPath: finalPath };
    } catch (err) {
      if (fs.existsSync(tempPath)) {
        try {
          fs.unlinkSync(tempPath);
        } catch {}
      }
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Falha ao gravar backup no diretório externo: ${message}` };
    }
  });

  ipcMain.handle('ld:backup:selectFolder', async (event) => {
    assertAuthorizedSender(event);
    try {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: 'Janela principal indisponível para abrir o seletor de pastas.' };
      }
      const result = await dialog.showOpenDialog(mainWindow, {
        title: `Escolher pasta para salvar os backups do ${BRAND_CONFIG.shortName}`,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: false, canceled: true };
      }
      registerApprovedBackupDir(result.filePaths[0]);
      return { ok: true, path: result.filePaths[0] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Não foi possível abrir o seletor de pastas: ${message}` };
    }
  });

  ipcMain.handle('ld:backup:readFile', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const payload = ReadBackupFileSchema.parse(rawPayload);
    const resolved = path.resolve(payload.filePath.trim());
    try {
      if (!fs.existsSync(resolved)) {
        return { ok: false, error: 'Arquivo de backup não encontrado na pasta configurada.' };
      }
      const lstat = fs.lstatSync(resolved);
      if (!lstat.isFile() || lstat.isSymbolicLink()) {
        return { ok: false, error: 'O caminho informado não é um arquivo regular válido.' };
      }
      const realResolved = fs.realpathSync(resolved);
      if (!isPathInsideApprovedBackupDir(realResolved)) {
        return {
          ok: false,
          error: 'Acesso negado: o arquivo de backup está fora das pastas autorizadas.',
        };
      }
      if (lstat.size > 50 * 1024 * 1024) {
        return { ok: false, error: 'Arquivo de backup excede o limite de segurança de 50 MB.' };
      }
      const buf = fs.readFileSync(realResolved);
      return { ok: true, zipBase64: buf.toString('base64') };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Falha ao ler arquivo de backup: ${message}` };
    }
  });

  const getSignedAttachmentsDir = (): string => {
    const dir = path.join(app.getPath('userData'), 'contratos-assinados');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  };

  const ALLOWED_ATTACHMENT_MIMES = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
  ]);

  const resolveAttachmentPathSafe = (storageKey: string): string | null => {
    const dir = path.resolve(getSignedAttachmentsDir());
    const safeName = path.basename(storageKey);
    const resolved = path.resolve(path.join(dir, safeName));
    if (!resolved.startsWith(`${dir}${path.sep}`)) return null;
    if (fs.existsSync(resolved)) {
      try {
        const lstat = fs.lstatSync(resolved);
        if (lstat.isSymbolicLink() || !lstat.isFile()) return null;
        const realDir = fs.realpathSync(dir);
        const realResolved = fs.realpathSync(resolved);
        if (!realResolved.startsWith(`${realDir}${path.sep}`)) return null;
      } catch {
        return null;
      }
    }
    return resolved;
  };

  const MIME_EXTENSIONS: Record<string, string[]> = {
    'application/pdf': ['.pdf'],
    'image/png': ['.png'],
    'image/jpeg': ['.jpg', '.jpeg'],
    'image/webp': ['.webp'],
  };

  const isSafeMetaFile = (metaPath: string): boolean => {
    try {
      if (!fs.existsSync(metaPath)) return true;
      const st = fs.lstatSync(metaPath);
      return st.isFile() && !st.isSymbolicLink();
    } catch {
      return false;
    }
  };

  ipcMain.handle('ld:contract:saveAttachment', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const payload = ContractAttachmentSaveSchema.parse(rawPayload);
    const normalizedMime = payload.mimeType.trim().toLowerCase();
    if (!ALLOWED_ATTACHMENT_MIMES.has(normalizedMime)) {
      return { ok: false, error: 'Tipo MIME não permitido. Envie PDF, PNG, JPG ou WEBP.' };
    }
    const ext = path.extname(payload.storageKey).toLowerCase();
    if (!MIME_EXTENSIONS[normalizedMime]?.includes(ext)) {
      return { ok: false, error: 'A extensão do arquivo não corresponde ao tipo MIME informado.' };
    }
    const filePath = resolveAttachmentPathSafe(payload.storageKey);
    if (!filePath) {
      return { ok: false, error: 'Caminho de destino inválido.' };
    }
    const metaPath = `${filePath}.meta.json`;
    if (!isSafeMetaFile(metaPath)) {
      return { ok: false, error: 'Metadado de anexo inválido ou link simbólico detectado.' };
    }
    const buffer = Buffer.from(payload.contentBase64, 'base64');
    if (buffer.byteLength <= 0 || buffer.byteLength > 15 * 1024 * 1024) {
      return { ok: false, error: 'Tamanho de arquivo inválido (limite máximo: 15 MB).' };
    }
    const tempPath = `${filePath}.${crypto.randomUUID()}.tmp`;
    const tempMetaPath = `${metaPath}.${crypto.randomUUID()}.tmp`;
    try {
      fs.writeFileSync(tempPath, buffer);
      fs.renameSync(tempPath, filePath);
      fs.writeFileSync(
        tempMetaPath,
        JSON.stringify({
          storageKey: path.basename(filePath),
          fileName: path.basename(payload.fileName),
          mimeType: normalizedMime,
          sizeBytes: buffer.byteLength,
          savedAtIso: new Date().toISOString(),
        }),
        'utf-8'
      );
      fs.renameSync(tempMetaPath, metaPath);
      return { ok: true, storageKey: path.basename(filePath) };
    } catch (err) {
      for (const p of [tempPath, tempMetaPath]) {
        if (fs.existsSync(p)) {
          try {
            fs.unlinkSync(p);
          } catch {}
        }
      }
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Falha ao salvar anexo em disco: ${message}` };
    }
  });

  ipcMain.handle('ld:contract:readAttachment', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const payload = ContractAttachmentKeySchema.parse(rawPayload);
    const filePath = resolveAttachmentPathSafe(payload.storageKey);
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'Arquivo assinado não encontrado em disco.' };
    }
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size > 15 * 1024 * 1024) {
        return { ok: false, error: 'Arquivo assinado inválido ou acima do limite.' };
      }
      const buf = fs.readFileSync(filePath);
      let fileName = path.basename(filePath);
      let mimeType = 'application/octet-stream';
      const metaPath = `${filePath}.meta.json`;
      if (fs.existsSync(metaPath) && isSafeMetaFile(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as {
            fileName?: string;
            mimeType?: string;
          };
          if (typeof meta.fileName === 'string' && meta.fileName.trim()) {
            fileName = path.basename(meta.fileName.trim());
          }
          if (
            typeof meta.mimeType === 'string' &&
            ALLOWED_ATTACHMENT_MIMES.has(meta.mimeType.trim().toLowerCase())
          ) {
            mimeType = meta.mimeType.trim().toLowerCase();
          }
        } catch {}
      }
      return {
        ok: true,
        fileName,
        mimeType,
        contentBase64: buf.toString('base64'),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Falha ao ler anexo em disco: ${message}` };
    }
  });

  ipcMain.handle('ld:contract:listAttachments', async (event) => {
    assertAuthorizedSender(event);
    try {
      const dir = getSignedAttachmentsDir();
      const files = fs
        .readdirSync(dir)
        .filter((f) => !f.endsWith('.meta.json') && !f.endsWith('.tmp'));
      const items: Array<{
        storageKey: string;
        fileName: string;
        mimeType: string;
        savedAtIso: string;
        contentBase64: string;
      }> = [];
      for (const name of files) {
        const parsed = ContractAttachmentKeySchema.safeParse({ storageKey: name });
        if (!parsed.success) continue;
        const filePath = resolveAttachmentPathSafe(name);
        if (!filePath || !fs.existsSync(filePath)) continue;
        const stat = fs.statSync(filePath);
        if (!stat.isFile() || stat.size > 15 * 1024 * 1024) continue;
        let fileName = name;
        let mimeType = 'application/octet-stream';
        let savedAtIso = stat.mtime.toISOString();
        const metaPath = `${filePath}.meta.json`;
        if (fs.existsSync(metaPath) && isSafeMetaFile(metaPath)) {
          try {
            const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as {
              fileName?: string;
              mimeType?: string;
              savedAtIso?: string;
            };
            if (typeof meta.fileName === 'string' && meta.fileName.trim()) {
              fileName = path.basename(meta.fileName.trim());
            }
            if (
              typeof meta.mimeType === 'string' &&
              ALLOWED_ATTACHMENT_MIMES.has(meta.mimeType.trim().toLowerCase())
            ) {
              mimeType = meta.mimeType.trim().toLowerCase();
            }
            if (typeof meta.savedAtIso === 'string' && meta.savedAtIso.trim()) {
              savedAtIso = meta.savedAtIso;
            }
          } catch {}
        }
        items.push({
          storageKey: name,
          fileName,
          mimeType,
          savedAtIso,
          contentBase64: fs.readFileSync(filePath).toString('base64'),
        });
      }
      return { ok: true, items };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Falha ao listar anexos em disco: ${message}` };
    }
  });

  ipcMain.handle('ld:contract:openAttachment', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const payload = ContractAttachmentKeySchema.parse(rawPayload);
    const filePath = resolveAttachmentPathSafe(payload.storageKey);
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'Arquivo assinado não encontrado em disco.' };
    }
    const openErr = await shell.openPath(filePath);
    if (openErr) {
      return { ok: false, error: `Não foi possível abrir o arquivo: ${openErr}` };
    }
    return { ok: true };
  });

  const getSafeWhatsAppApiVersion = (): string => {
    const raw = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();
    return /^v\d+\.\d+$/.test(raw) ? raw : 'v21.0';
  };

  ipcMain.handle('ld:whatsapp:status', (event) => {
    assertAuthorizedSender(event);
    const apiVersion = getSafeWhatsAppApiVersion();
    const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const configured = Boolean(phoneNumberId && accessToken);
    const phoneNumberIdMasked =
      phoneNumberId.length >= 4
        ? `${'*'.repeat(Math.max(0, phoneNumberId.length - 4))}${phoneNumberId.slice(-4)}`
        : phoneNumberId
          ? '****'
          : null;

    return {
      configured,
      apiVersion,
      phoneNumberIdMasked,
    };
  });

  ipcMain.handle('ld:whatsapp:send', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const parsed = WhatsAppSendPayloadSchema.parse(rawPayload);
    const apiVersion = getSafeWhatsAppApiVersion();
    const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();

    if (!phoneNumberId || !accessToken) {
      return {
        ok: false,
        configured: false,
        error:
          'API Oficial do WhatsApp não configurada no ambiente desktop (WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN ausentes).',
      };
    }

    const digits = parsed.phone.replace(/\D/g, '');
    const to = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
    if (to.length < 12 || to.length > 15) {
      return {
        ok: false,
        error: 'Telefone inválido para padrão internacional E.164 (ex.: +55 DDD + número).',
      };
    }

    const graphBody = parsed.templateName
      ? {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'template',
          template: {
            name: parsed.templateName,
            language: { code: parsed.languageCode || 'pt_BR' },
            ...(parsed.templateParams && parsed.templateParams.length > 0
              ? {
                  components: [
                    {
                      type: 'body',
                      parameters: parsed.templateParams.map((text) => ({
                        type: 'text',
                        text,
                      })),
                    },
                  ],
                }
              : {}),
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'text',
          text: {
            preview_url: false,
            body: parsed.message,
          },
        };

    const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;

    try {
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(graphBody),
        signal: AbortSignal.timeout(15_000),
      });

      const payload = (await upstream.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };

      if (!upstream.ok) {
        return {
          ok: false,
          error: payload.error?.message || `Erro HTTP ${upstream.status} na Meta Cloud API.`,
        };
      }

      return {
        ok: true,
        messageId: payload.messages?.[0]?.id,
        status: 'sent',
      };
    } catch {
      return {
        ok: false,
        error: 'Falha de comunicação com os servidores da Meta WhatsApp Cloud API.',
      };
    }
  });

  ipcMain.handle('ld:update:check', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const payload = UpdateCheckPayloadSchema.parse(rawPayload);
    const currentVersion = getInstalledDesktopVersion();
    const storedToken = payload.useStoredToken
      ? getSecretsVault().getSecretForMainProcess('github_update_token')
      : null;
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': `LocaDecora-Desktop/${currentVersion}`,
      };
      if (storedToken) {
        headers.Authorization = `Bearer ${storedToken}`;
      }
      const response = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(payload.owner)}/${encodeURIComponent(payload.repo)}/releases/latest`,
        { headers, signal: AbortSignal.timeout(15_000) }
      );
      if (!response.ok) {
        return {
          status: response.status === 404 ? ('up_to_date' as const) : ('error' as const),
          currentVersion,
          message:
            response.status === 404
              ? `Você já está na versão mais recente (v${currentVersion}).`
              : `O GitHub respondeu com código ${response.status}.`,
        };
      }
      const raw = (await response.json()) as {
        tag_name?: string;
        published_at?: string;
        body?: string;
        html_url?: string;
        assets?: Array<{
          name: string;
          size?: number;
          browser_download_url: string;
        }>;
      };
      const isOfficialGithubUrl = (rawUrl: unknown): rawUrl is string => {
        if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
        try {
          const parsed = new URL(rawUrl.trim());
          const host = parsed.hostname.toLowerCase();
          return (
            parsed.protocol === 'https:' &&
            (host === 'github.com' || host.endsWith('.githubusercontent.com'))
          );
        } catch {
          return false;
        }
      };

      const remoteVersion = normalizeVersion(raw.tag_name ?? '');
      if (isRemoteVersionNewer(remoteVersion, currentVersion)) {
        const assets = (raw.assets ?? [])
          .filter((a) => isOfficialGithubUrl(a?.browser_download_url))
          .map((a) => ({
            name: a.name,
            sizeBytes: a.size ?? 0,
            downloadUrl: a.browser_download_url,
            platform: a.name.endsWith('.exe')
              ? ('windows' as const)
              : a.name.endsWith('.deb')
              ? ('linux' as const)
              : ('other' as const),
          }));
        return {
          status: 'update_available' as const,
          currentVersion,
          remoteVersion,
          message: `Nova versão v${remoteVersion} disponível!`,
          release: {
            tagName: (raw.tag_name ?? '').trim() || `v${remoteVersion}`,
            version: remoteVersion,
            publishedAtIso: raw.published_at ?? new Date().toISOString(),
            publishedAtLabel: raw.published_at
              ? new Date(raw.published_at).toLocaleDateString('pt-BR')
              : 'Recente',
            totalSizeBytes: assets.reduce((sum, a) => sum + a.sizeBytes, 0),
            releaseNotes: raw.body?.trim() || 'Melhorias de estabilidade e correções.',
            htmlUrl: isOfficialGithubUrl(raw.html_url)
              ? raw.html_url
              : `https://github.com/${encodeURIComponent(payload.owner)}/${encodeURIComponent(payload.repo)}/releases`,
            assets,
          },
        };
      }
      return {
        status: 'up_to_date' as const,
        currentVersion,
        remoteVersion,
        message: `Você já está na versão mais recente (v${currentVersion}).`,
      };
    } catch {
      return {
        status: 'error' as const,
        currentVersion,
        message: 'Não foi possível consultar o GitHub no momento.',
      };
    }
  });

  ipcMain.handle('ld:update:install', async (event, rawPayload: unknown) => {
    assertAuthorizedSender(event);
    const payload = UpdateInstallPayloadSchema.parse(rawPayload);
    const currentVersion = getInstalledDesktopVersion();
    const storedToken = payload.useStoredToken
      ? getSecretsVault().getSecretForMainProcess('github_update_token')
      : null;
    const sendStatus = (stage: string, message: string, percent?: number) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('ld:update:status', { stage, message, percent });
      }
    };

    if (!isRemoteVersionNewer(payload.version, currentVersion)) {
      const upToDateMsg = `Você já está na versão mais recente (v${currentVersion}).`;
      sendStatus('ready', upToDateMsg, 100);
      return {
        ok: false,
        mode: process.platform === 'linux' ? ('linux_deb' as const) : ('windows_updater' as const),
        error: upToDateMsg,
      };
    }

    const repoOwner = payload.owner || APP_UPDATE_CONFIG.githubOwner;
    const repoName = payload.repo || APP_UPDATE_CONFIG.githubRepo;

    type GithubReleaseAsset = {
      name: string;
      url?: string;
      browser_download_url: string;
      digest?: string;
    };

    // Busca os metadados da Release mais recente na API do GitHub para obter digest, latest.yml e latest-linux.yml
    let releaseAssets: GithubReleaseAsset[] = [];
    let latestYmlSha512: string | undefined = undefined;
    let latestLinuxYmlSha512: string | undefined = undefined;

    const isAllowedGithubReleaseUrl = (rawUrl: string): boolean => {
      try {
        const parsed = new URL(rawUrl);
        const host = parsed.hostname.toLowerCase();
        return (
          parsed.protocol === 'https:' &&
          (host === 'github.com' ||
            host === 'api.github.com' ||
            host.endsWith('.githubusercontent.com'))
        );
      } catch {
        return false;
      }
    };

    const fetchReleaseYmlText = async (asset: GithubReleaseAsset | undefined): Promise<string | null> => {
      if (!asset) return null;
      const useApiUrl = Boolean(storedToken && asset.url?.startsWith('https://api.github.com/'));
      const targetUrl = useApiUrl ? asset.url! : asset.browser_download_url;
      if (!targetUrl || !isAllowedGithubReleaseUrl(targetUrl)) return null;
      const ymlHeaders: Record<string, string> = {
        'User-Agent': `LocaDecora-Desktop/${currentVersion}`,
      };
      if (useApiUrl && storedToken) {
        ymlHeaders.Accept = 'application/octet-stream';
        ymlHeaders.Authorization = `Bearer ${storedToken}`;
      }
      const ymlRes = await fetch(targetUrl, {
        headers: ymlHeaders,
        signal: AbortSignal.timeout(15_000),
      });
      return ymlRes.ok ? ymlRes.text() : null;
    };

    try {
      const apiHeaders: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': `LocaDecora-Desktop/${currentVersion}`,
      };
      if (storedToken) {
        apiHeaders.Authorization = `Bearer ${storedToken}`;
      }
      const apiRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}/releases/latest`,
        { headers: apiHeaders, signal: AbortSignal.timeout(15_000) }
      );
      if (apiRes.ok) {
        const relJson = (await apiRes.json()) as {
          tag_name?: string;
          assets?: GithubReleaseAsset[];
        };
        releaseAssets = relJson.assets ?? [];

        try {
          const ymlText = await fetchReleaseYmlText(
            releaseAssets.find((a) => a.name.toLowerCase() === 'latest.yml')
          );
          if (ymlText) {
            latestYmlSha512 = extractSha512FromBuilderYml(ymlText);
          }
        } catch {}

        try {
          const linuxYmlText = await fetchReleaseYmlText(
            releaseAssets.find((a) => a.name.toLowerCase() === 'latest-linux.yml')
          );
          if (linuxYmlText) {
            latestLinuxYmlSha512 = extractSha512FromBuilderYml(linuxYmlText, payload.fileName);
          }
        } catch {}
      }
    } catch {}

    const downloadAndVerifyInstaller = async (
      urlToDownload: string,
      targetFileName: string,
      expectedHash?: { value: string; type: 'sha256' | 'sha512' },
      apiAssetUrl?: string
    ): Promise<string> =>
      downloadAndVerifyInstallerFile({
        urlToDownload,
        targetFileName,
        downloadsDir: app.getPath('downloads'),
        currentVersion,
        expectedHash,
        apiAssetUrl,
        storedToken,
        onStatus: sendStatus,
      });

    if (process.platform === 'linux') {
      try {
        const debAsset = releaseAssets.find(
          (a) => a.name.toLowerCase().endsWith('.deb') || a.name === payload.fileName
        );
        const downloadUrl = debAsset?.browser_download_url || payload.downloadUrl;
        const targetFileName = debAsset?.name || payload.fileName;

        let expectedHash: { value: string; type: 'sha256' | 'sha512' } | undefined;
        if (debAsset?.digest?.startsWith('sha256:')) {
          expectedHash = { value: debAsset.digest.replace(/^sha256:/i, ''), type: 'sha256' };
        } else if (latestLinuxYmlSha512) {
          expectedHash = { value: latestLinuxYmlSha512, type: 'sha512' };
        } else if (payload.expectedSha512) {
          expectedHash = { value: payload.expectedSha512, type: 'sha512' };
        } else if (payload.expectedSha256) {
          expectedHash = { value: payload.expectedSha256, type: 'sha256' };
        }

        const destPath = await downloadAndVerifyInstaller(
          downloadUrl,
          targetFileName,
          expectedHash,
          debAsset?.url
        );
        sendStatus('opening', 'Solicitando senha do administrador (pkexec) para instalar pacote .deb...', 97);

        const installOutcome = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
          const child = spawn('pkexec', ['dpkg', '-i', destPath], {
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          let stderr = '';
          let stdout = '';
          child.stdout?.on('data', (chunk) => {
            stdout += String(chunk);
          });
          child.stderr?.on('data', (chunk) => {
            stderr += String(chunk);
          });
          child.on('error', (err) => {
            resolve({ ok: false, error: `Erro ao iniciar pkexec dpkg -i: ${err.message}` });
          });
          child.on('close', (code) => {
            if (code === 0) {
              resolve({ ok: true });
              return;
            }
            if (code === 126 || code === 127) {
              resolve({
                ok: false,
                error: 'Autenticação cancelada pelo usuário ou pkexec indisponível no sistema.',
              });
              return;
            }
            const detail = (stderr || stdout).trim().slice(0, 300);
            resolve({
              ok: false,
              error: detail
                ? `Falha no dpkg -i (código ${code}): ${detail}`
                : `A instalação do pacote .deb falhou com código ${code}.`,
            });
          });
        });

        if (!installOutcome.ok) {
          const errMsg = installOutcome.error || 'Falha ao instalar o pacote .deb no Linux.';
          sendStatus('error', errMsg);
          return {
            ok: false,
            mode: 'linux_deb' as const,
            downloadedPath: destPath,
            installedAndRelaunching: false,
            error: errMsg,
          };
        }

        sendStatus('ready', `Pacote .deb instalado com sucesso! Reiniciando o ${BRAND_CONFIG.shortName}...`, 100);
        setTimeout(() => {
          isInstallingUpdate = true;
          isQuitting = true;
          closeDatabaseSafely();
          releaseLockSafely();
          app.relaunch();
          app.exit(0);
        }, 350);

        return {
          ok: true,
          mode: 'linux_deb' as const,
          downloadedPath: destPath,
          installedAndRelaunching: true,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        sendStatus('error', message);
        return {
          ok: false,
          mode: 'linux_deb' as const,
          installedAndRelaunching: false,
          error: message,
        };
      }
    }

    if (process.platform === 'win32') {
      if (app.isPackaged) {
        try {
          autoUpdater.requestHeaders = storedToken
            ? { Authorization: `Bearer ${storedToken}` }
            : {};
          autoUpdater.autoDownload = true;
          autoUpdater.autoInstallOnAppQuit = true;
          autoUpdater.removeAllListeners('download-progress');
          autoUpdater.removeAllListeners('update-downloaded');
          autoUpdater.removeAllListeners('error');

          autoUpdater.on('download-progress', (progressObj) => {
            sendStatus(
              'downloading',
              `Baixando atualização Windows (${Math.round(progressObj.percent)}%)...`,
              Math.round(progressObj.percent)
            );
          });

          sendStatus('checking', 'Consultando atualização via electron-updater...', 5);
          const checkResult = await autoUpdater.checkForUpdates();
          const updaterVersion = checkResult?.updateInfo?.version
            ? normalizeVersion(checkResult.updateInfo.version)
            : '';

          if (updaterVersion && !isRemoteVersionNewer(updaterVersion, currentVersion)) {
            const msg = `Você já está na versão mais recente (v${currentVersion}).`;
            sendStatus('ready', msg, 100);
            return { ok: false, mode: 'windows_updater' as const, error: msg };
          }

          if (updaterVersion && isRemoteVersionNewer(updaterVersion, currentVersion)) {
            sendStatus('downloading', `Baixando pacote v${updaterVersion} do Windows...`, 25);
            await autoUpdater.downloadUpdate();
            sendStatus('ready', 'Atualização pronta! Reiniciando para instalar...', 100);
            setTimeout(() => {
              isInstallingUpdate = true;
              isQuitting = true;
              closeDatabaseSafely();
              releaseLockSafely();
              autoUpdater.quitAndInstall(false, true);
            }, 400);
            return {
              ok: true,
              mode: 'windows_updater' as const,
              installedAndRelaunching: true,
            };
          }
        } catch (updaterErr) {
          const reason = updaterErr instanceof Error ? updaterErr.message : String(updaterErr);
          sendStatus(
            'downloading',
            `electron-updater indisponível (${reason}). Iniciando download direto da Release no GitHub...`,
            15
          );
        }
      }

      // Fallback garantido no Windows: baixa LocaDecora-Setup-*.exe da Release do GitHub e executa silenciosamente com /S
      try {
        let exeUrl = payload.downloadUrl;
        let exeName = payload.fileName;

        const exeAsset = releaseAssets.find(
          (a) => /^LocaDecora-Setup-.*\.exe$/i.test(a.name) || a.name.toLowerCase().endsWith('.exe')
        );
        if (exeAsset?.browser_download_url) {
          exeUrl = exeAsset.browser_download_url;
          exeName = exeAsset.name;
        }

        let expectedHash: { value: string; type: 'sha256' | 'sha512' } | undefined;
        if (exeAsset?.digest?.startsWith('sha256:')) {
          expectedHash = { value: exeAsset.digest.replace(/^sha256:/i, ''), type: 'sha256' };
        } else if (latestYmlSha512) {
          expectedHash = { value: latestYmlSha512, type: 'sha512' };
        } else if (payload.expectedSha512) {
          expectedHash = { value: payload.expectedSha512, type: 'sha512' };
        } else if (payload.expectedSha256) {
          expectedHash = { value: payload.expectedSha256, type: 'sha256' };
        }

        const destPath = await downloadAndVerifyInstaller(
          exeUrl,
          exeName,
          expectedHash,
          exeAsset?.url
        );
        sendStatus('opening', 'Executando instalador silencioso (/S) no Windows...', 99);

        await new Promise<void>((resolve, reject) => {
          try {
            const child = spawn(destPath, ['/S'], {
              detached: true,
              stdio: 'ignore',
            });
            child.once('error', reject);
            child.unref();
            resolve();
          } catch (spawnErr) {
            reject(spawnErr);
          }
        });

        sendStatus('ready', `Instalador Windows iniciado! Fechando o ${BRAND_CONFIG.shortName} para concluir a atualização...`, 100);
        setTimeout(() => {
          requestAppShutdown();
        }, 400);

        return {
          ok: true,
          mode: 'windows_silent' as const,
          downloadedPath: destPath,
          installedAndRelaunching: true,
        };
      } catch (fallbackErr) {
        const message = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
        sendStatus('error', `Falha ao baixar ou executar instalador Windows: ${message}`);
        return {
          ok: false,
          mode: 'windows_silent' as const,
          installedAndRelaunching: false,
          error: message,
        };
      }
    }


    const unsupportedMsg = `Atualização automática não suportada na plataforma ${process.platform}.`;
    sendStatus('error', unsupportedMsg);
    return {
      ok: false,
      mode: 'linux_deb' as const,
      installedAndRelaunching: false,
      error: unsupportedMsg,
    };
  });

  for (const channel of ALLOWED_REPO_CHANNELS) {
    ipcMain.handle(channel, async (event, payload: unknown) => {
      assertAuthorizedSender(event);
      const db = getDbManager();
      switch (channel) {
        case 'ld:db:init':
          db.init();
          return true;
        case 'ld:db:schemaVersion':
          return db.getSchemaVersion();
        case 'ld:db:create': {
          const parsed = RepoCreatePayloadSchema.parse(payload);
          return db.create(parsed.table, {
            numero: parsed.input.numero,
            prefixoNumero: parsed.input.prefixoNumero,
            criado_por: parsed.input.criado_por,
            demonstracao: parsed.input.demonstracao,
            dados: parsed.input.dados,
          });
        }
        case 'ld:db:getById': {
          const parsed = RepoGetByIdPayloadSchema.parse(payload);
          return db.getById(parsed.table, parsed.id, parsed.includeDeleted);
        }
        case 'ld:db:list': {
          const parsed = RepoListPayloadSchema.parse(payload);
          return db.list(parsed.table, parsed.options);
        }
        case 'ld:db:update': {
          const parsed = RepoUpdatePayloadSchema.parse(payload);
          return db.update(parsed.table, parsed.id, parsed.dadosPatch, parsed.actor);
        }
        case 'ld:db:softDelete': {
          const parsed = RepoSoftDeletePayloadSchema.parse(payload);
          return db.softDelete(parsed.table, parsed.id, parsed.actor);
        }
        case 'ld:db:hardDeleteForTest': {
          if (app.isPackaged) {
            throw new Error('Operação de teste indisponível na versão empacotada.');
          }
          const parsed = HardDeletePayloadSchema.parse(payload);
          return db.hardDeleteForTest(parsed.table, parsed.id);
        }
        case 'ld:db:nextNumber': {
          const parsed = RepoNextNumberPayloadSchema.parse(payload);
          return db.nextFriendlyNumber(parsed.prefix, parsed.year);
        }
        case 'ld:db:clearDemo':
          return db.clearDemoRecords();
        case 'ld:db:selfTest':
          return db.runSelfTest();
        case 'ld:db:saveModuleState': {
          const parsed = SaveModuleStatePayloadSchema.parse(payload);
          return db.saveModuleState(parsed);
        }
        case 'ld:db:getModuleState': {
          const parsed = ModuleStorageKeyPayloadSchema.parse(payload);
          return db.getModuleState(parsed.storageKey);
        }
        case 'ld:db:listModuleStates':
          return db.listModuleStates();
        case 'ld:db:deleteModuleState': {
          const parsed = ModuleStorageKeyPayloadSchema.parse(payload);
          return db.deleteModuleState(parsed.storageKey);
        }
        case 'ld:db:createSafetySnapshotFile': {
          const parsed = CreateSafetySnapshotPayloadSchema.parse(payload ?? {});
          return db.createSafetySnapshotFile(parsed.label);
        }
        case 'ld:db:restoreSafetySnapshotFile': {
          const parsed = RestoreSafetySnapshotPayloadSchema.parse(payload);
          return db.restoreSafetySnapshotFile(parsed.filePath);
        }
        case 'ld:db:recordMigrationAudit': {
          const parsed = RecordMigrationAuditPayloadSchema.parse(payload);
          db.recordMigrationAudit(parsed);
          return true;
        }
        default:
          throw new Error(`Canal não suportado: ${channel}`);
      }
    });
  }
}

if (hasSingleInstanceLock) {
  app.whenReady().then(() => {
    applySecurityPolicies();
    getDbManager().init();
    registerIpcHandlers();
    createWindow();

    app.on('activate', () => {
      if (!isQuitting && BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  closeDatabaseSafely();
  scheduleForcedExit(0, 600);
});

app.on('will-quit', () => {
  isQuitting = true;
  closeDatabaseSafely();
  releaseLockSafely();
  if (forceExitTimer) {
    clearTimeout(forceExitTimer);
    forceExitTimer = null;
  }
  if (!isInstallingUpdate && process.platform !== 'darwin') {
    scheduleForcedExit(0, 250);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    requestAppShutdown();
  }
});
