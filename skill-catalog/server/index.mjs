import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { clampText, collectSkills } from './scanner.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');

// 支持从 dist/server.mjs 或 server/index.mjs 两种路径定位 app.html
const DIST_HTML_PATH = fs.existsSync(path.join(__dirname, 'app.html'))
  ? path.join(__dirname, 'app.html')
  : path.join(PLUGIN_ROOT, 'dist', 'app.html');

// 支持通过 --data-dir=${PLUGIN_DATA} 传入持久化数据目录
const dataDirArg = process.argv.find((a) => a.startsWith('--data-dir='));
const DATA_DIR = dataDirArg
  ? dataDirArg.slice('--data-dir='.length)
  : path.join(PLUGIN_ROOT, 'data');
const DESCRIPTIONS_PATH = path.join(DATA_DIR, 'descriptions.json');
const APP_URI = 'ui://skill-catalog/app.html';

const server = new McpServer({
  name: 'skill-catalog',
  version: '1.0.0',
});

// 注册 UI HTML 资源（每次打开视图时实时注入最新扫描的 skill 列表）
server.registerResource(
  'skill-catalog-ui',
  APP_URI,
  {
    title: 'skill目录',
    description: 'Antigravity 全局与内置 Skill 目录交互面板',
    mimeType: 'text/html;profile=mcp-app',
  },
  async () => {
    const rawHtml = fs.existsSync(DIST_HTML_PATH)
      ? fs.readFileSync(DIST_HTML_PATH, 'utf8')
      : '<!doctype html><html><body><p>UI 尚未构建，请运行 npm run build:ui</p></body></html>';
    const payload = buildCatalogPayload();
    const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
    const html = rawHtml.replace(
      '<!--INITIAL_DATA-->',
      () => `<script id="initial-data" type="application/json">${safeJson}</script>`
    );
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: html,
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    };
  }
);

function buildCatalogPayload() {
  const skills = collectSkills(DESCRIPTIONS_PATH);
  return {
    skills,
    total: skills.length,
    updatedAt: new Date().toISOString(),
  };
}

// 主入口工具：在右侧辅助面板 "+" 菜单与左侧边栏全局入口中注册为 "skill目录"
server.registerTool(
  'open_skill_catalog',
  {
    title: 'skill目录',
    description: '打开 Antigravity 全局与内置 Skill 目录面板，支持搜索、多选并直接调用进对话框执行任务。',
    inputSchema: {
      query: z.string().optional().describe('可选的初始搜索关键词'),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'skill目录' },
          { type: 'global', title: 'skill目录' },
        ],
      },
    },
  },
  async ({ query } = {}) => {
    const payload = buildCatalogPayload();
    if (query) {
      payload.initialQuery = query;
    }
    const textLines = payload.skills.map(
      (s) => `${s.index}. ${s.name}（${s.source}）：${s.summary}`
    );
    return {
      content: [
        {
          type: 'text',
          text: `共扫描到 ${payload.total} 个可用 skill：\n` + textLines.join('\n'),
        },
      ],
      structuredContent: payload,
    };
  }
);

// App 专用工具：实时刷新列表
server.registerTool(
  'refresh_skills',
  {
    title: '刷新 Skill 目录',
    description: '重新扫描全局与内置 skill 目录',
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async () => {
    const payload = buildCatalogPayload();
    return {
      content: [{ type: 'text', text: `已刷新，共 ${payload.total} 个 skill。` }],
      structuredContent: payload,
    };
  }
);

// App 专用工具：更新某条中文简介（自动限制 <= 100 字）
server.registerTool(
  'update_skill_summary',
  {
    title: '更新 Skill 中文简介',
    description: '更新并保存指定 skill 的中文简介（不超过 100 字）',
    inputSchema: {
      name: z.string(),
      summary: z.string(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ name, summary }) => {
    let descriptions = {};
    if (fs.existsSync(DESCRIPTIONS_PATH)) {
      try {
        descriptions = JSON.parse(fs.readFileSync(DESCRIPTIONS_PATH, 'utf8'));
      } catch {
        descriptions = {};
      }
    }
    descriptions[name] = clampText(summary, 100);
    fs.mkdirSync(path.dirname(DESCRIPTIONS_PATH), { recursive: true });
    fs.writeFileSync(DESCRIPTIONS_PATH, JSON.stringify(descriptions, null, 2) + '\n', 'utf8');
    const payload = buildCatalogPayload();
    return {
      content: [{ type: 'text', text: `已更新 ${name} 的中文简介。` }],
      structuredContent: payload,
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
