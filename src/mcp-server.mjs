import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const DATA_DIR =
  process.env.DINO_DATA_DIR ||
  path.join(os.homedir(), '.gemini', 'antigravity-dino-data');
const STATE_PATH = path.join(DATA_DIR, 'state.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const APP_HTML_PATH =
  process.env.DINO_APP_HTML || path.join(PLUGIN_ROOT, 'dist', 'mcp-app.html');
const POPUP_HTML_PATH = path.join(PLUGIN_ROOT, 'dist', 'popup.html');
const POPUP_BIN_PATH = path.join(PLUGIN_ROOT, 'bin', 'dino-popup');

const APP_URI = 'ui://antigravity-dino/app.html';

const DEFAULT_SETTINGS = {
  popupEnabled: true,
  popupDelayMs: 1500,
  popupPosition: 'bottom-right',
  soundEnabled: true,
  highScore: 0,
  totalGames: 0,
};

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return { ...fallback };
  }
}

function writeJsonAtomic(filePath, obj) {
  ensureDataDir();
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function getState() {
  return readJson(STATE_PATH, { status: 'idle', updatedAt: 0 });
}

function getSettings() {
  const loaded = readJson(SETTINGS_PATH, DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...loaded };
}

function isPopupDaemonRunning() {
  try {
    execFileSync('pgrep', ['-x', 'dino-popup'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function ensurePopupDaemonRunning() {
  if (!fs.existsSync(POPUP_BIN_PATH)) return false;
  if (isPopupDaemonRunning()) return true;
  try {
    const child = spawn(
      POPUP_BIN_PATH,
      ['--html', POPUP_HTML_PATH, '--data-dir', DATA_DIR],
      {
        detached: true,
        stdio: 'ignore',
      },
    );
    child.unref();
    return true;
  } catch {
    return false;
  }
}

const server = new McpServer({
  name: 'antigravity-dino',
  version: '1.0.0',
});

// 1. Register the single-file HTML MCP App resource
registerAppResource(
  server,
  'Antigravity Dino Game',
  APP_URI,
  {
    description: 'Interactive Chrome Dino game synced with Antigravity thinking hooks.',
    mimeType: RESOURCE_MIME_TYPE,
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => {
    const html = fs.readFileSync(APP_HTML_PATH, 'utf8');
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: html,
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    };
  },
);

// 2. Main entrypoint tool (Side Pane "+" menu, Sidebar global view, and inline/auto-open)
registerAppTool(
  server,
  'open_dino_game',
  {
    title: 'Dino Game',
    description:
      'Open the interactive Chrome Dino game in the Antigravity side pane (with live thinking/done sync and floating popup settings).',
    inputSchema: {},
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Dino Game' },
          { type: 'global', title: 'Dino Game' },
        ],
      },
    },
  },
  async () => {
    const state = getState();
    const settings = getSettings();
    return {
      content: [
        {
          type: 'text',
          text: `Opened Antigravity Dino (High Score: ${settings.highScore}, Floating Popup: ${settings.popupEnabled ? 'ON' : 'OFF'}).`,
        },
      ],
      structuredContent: {
        state,
        settings,
        popupRunning: isPopupDaemonRunning(),
      },
    };
  },
);

// 3. Model-callable tool to preview the Option 2 macOS floating popup
server.registerTool(
  'test_dino_popup',
  {
    title: 'Preview Floating Dino Popup',
    description:
      'Trigger a live preview of the macOS floating Chrome Dino popup window (Option 2) for a few seconds.',
    inputSchema: {
      durationSec: z.number().min(3).max(30).optional().describe('Preview duration in seconds (default 10)'),
    },
  },
  async ({ durationSec }) => {
    const secs = durationSec ?? 10;
    const launched = ensurePopupDaemonRunning();
    const state = getState();
    state.testUntil = Date.now() + secs * 1000;
    writeJsonAtomic(STATE_PATH, state);
    return {
      content: [
        {
          type: 'text',
          text: launched
            ? `Launched the macOS floating Dino popup for ${secs} seconds! Press Space to jump or Esc to dismiss early.`
            : 'Could not find the compiled dino-popup binary.',
        },
      ],
    };
  },
);

// 4. App-only tool: Poll hook state & settings (hidden from model)
registerAppTool(
  server,
  'dino_get_state',
  {
    title: 'Get Dino State',
    description: 'Read current agent thinking state and shared Dino settings.',
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async () => {
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: {
        state: getState(),
        settings: getSettings(),
        popupRunning: isPopupDaemonRunning(),
      },
    };
  },
);

// 5. App-only tool: Persist high score (hidden from model)
registerAppTool(
  server,
  'dino_save_score',
  {
    title: 'Save Dino Score',
    description: 'Persist the player high score across both side pane and floating popup.',
    inputSchema: {
      score: z.number().min(0),
      highScore: z.number().min(0).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ score, highScore }) => {
    const settings = getSettings();
    const candidate = Math.floor(Math.max(score || 0, highScore || 0));
    if (candidate > (settings.highScore || 0)) {
      settings.highScore = candidate;
    }
    settings.totalGames = (settings.totalGames || 0) + 1;
    writeJsonAtomic(SETTINGS_PATH, settings);
    return {
      content: [{ type: 'text', text: 'saved' }],
      structuredContent: { settings },
    };
  },
);

// 6. App-only tool: Update shared settings (hidden from model)
registerAppTool(
  server,
  'dino_update_settings',
  {
    title: 'Update Dino Settings',
    description: 'Update shared floating popup and sound settings.',
    inputSchema: {
      popupEnabled: z.boolean().optional(),
      popupDelayMs: z.number().min(0).max(15000).optional(),
      popupPosition: z.enum(['bottom-right', 'center', 'top-right']).optional(),
      soundEnabled: z.boolean().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (updates) => {
    const settings = getSettings();
    if (typeof updates.popupEnabled === 'boolean') settings.popupEnabled = updates.popupEnabled;
    if (typeof updates.popupDelayMs === 'number') settings.popupDelayMs = updates.popupDelayMs;
    if (typeof updates.popupPosition === 'string') settings.popupPosition = updates.popupPosition;
    if (typeof updates.soundEnabled === 'boolean') settings.soundEnabled = updates.soundEnabled;
    writeJsonAtomic(SETTINGS_PATH, settings);
    if (settings.popupEnabled) {
      ensurePopupDaemonRunning();
    }
    return {
      content: [{ type: 'text', text: 'updated' }],
      structuredContent: { settings },
    };
  },
);

// 7. App-only tool: Trigger Option 2 preview from inside the Option 3 side pane
registerAppTool(
  server,
  'dino_test_popup',
  {
    title: 'Trigger Floating Popup Preview',
    description: 'Show the macOS floating Dino popup for a short preview.',
    inputSchema: {
      durationSec: z.number().min(3).max(30).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ durationSec }) => {
    const secs = durationSec ?? 10;
    const launched = ensurePopupDaemonRunning();
    const state = getState();
    state.testUntil = Date.now() + secs * 1000;
    writeJsonAtomic(STATE_PATH, state);
    return {
      content: [{ type: 'text', text: launched ? 'launched' : 'unavailable' }],
      structuredContent: { launched },
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
