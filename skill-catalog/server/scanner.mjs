import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const HOME = os.homedir();
const CONFIG_DIR = path.join(HOME, '.gemini', 'config');
const BUILTIN_SKILLS_DIR = path.join(HOME, '.gemini', 'antigravity', 'builtin', 'skills');

/**
 * 截断文本至不超过 maxLen 个字符（按 Unicode 码点计）。
 */
export function clampText(text, maxLen = 100) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(clean);
  if (chars.length <= maxLen) return clean;
  return chars.slice(0, maxLen - 1).join('') + '…';
}

/**
 * 解析 SKILL.md 顶部的 YAML frontmatter，提取 name 与 description。
 */
export function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const lines = match[1].split(/\r?\n/);
  const result = {};
  let currentKey = null;
  let multilineMode = null;
  let buffer = [];

  const flush = () => {
    if (currentKey && multilineMode) {
      result[currentKey] = buffer.join(multilineMode === '>' ? ' ' : '\n').replace(/\s+/g, ' ').trim();
    }
    currentKey = null;
    multilineMode = null;
    buffer = [];
  };

  for (const line of lines) {
    if (multilineMode) {
      if (/^[ \t]+/.test(line) || line.trim() === '') {
        buffer.push(line.trim());
        continue;
      } else {
        flush();
      }
    }
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const val = kv[2].trim();
    if (val === '>' || val === '>-' || val === '|' || val === '|-') {
      currentKey = key;
      multilineMode = val.startsWith('>') ? '>' : '|';
      buffer = [];
    } else {
      result[key] = val.replace(/^["']|["']$/g, '').trim();
    }
  }
  flush();
  return result;
}

/**
 * 为未预设中文简介的新增 skill 生成 ≤100 字中文简介。
 */
function buildAutoChineseSummary(name, rawDesc) {
  const clean = String(rawDesc || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return clampText(`自定义技能 ${name}，未提供详细说明，可在对话中直接指定调用。`, 100);
  }
  const hasChinese = /[\u4e00-\u9fa5]/.test(clean);
  if (hasChinese) {
    return clampText(clean, 100);
  }
  return clampText(`用于执行 ${name} 相关任务：${clean}`, 100);
}

/**
 * 扫描一个 skills 根目录下的所有直接子目录。
 */
function scanSkillsRoot(rootDir, sourceLabel, resultsMap) {
  if (!fs.existsSync(rootDir)) return;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillDir = path.join(rootDir, entry.name);
    const skillMdPath = path.join(skillDir, 'SKILL.md');
    if (!fs.existsSync(skillMdPath)) continue;
    try {
      const content = fs.readFileSync(skillMdPath, 'utf8');
      const fm = parseFrontmatter(content);
      const name = fm.name || entry.name;
      if (!resultsMap.has(name)) {
        resultsMap.set(name, {
          name,
          folderName: entry.name,
          rawDescription: fm.description || '',
          source: sourceLabel,
          skillMdPath,
        });
      }
    } catch {
      // 忽略无法读取的目录
    }
  }
}

/**
 * 扫描所有全局个人 skill、插件 skill 与 Antigravity 内置 skill，并同步中文简介缓存。
 */
export function collectSkills(descriptionsPath) {
  let descriptions = {};
  if (fs.existsSync(descriptionsPath)) {
    try {
      descriptions = JSON.parse(fs.readFileSync(descriptionsPath, 'utf8'));
    } catch {
      descriptions = {};
    }
  }

  // 按优先级收集：全局个人 > 插件 > 内置
  const map = new Map();
  scanSkillsRoot(path.join(CONFIG_DIR, 'skills'), '全局个人', map);

  const pluginsDir = path.join(CONFIG_DIR, 'plugins');
  if (fs.existsSync(pluginsDir)) {
    for (const pEntry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
      if (!pEntry.isDirectory()) continue;
      scanSkillsRoot(
        path.join(pluginsDir, pEntry.name, 'skills'),
        `插件:${pEntry.name}`,
        map
      );
    }
  }

  scanSkillsRoot(BUILTIN_SKILLS_DIR, '内置', map);

  // 排序：全局个人与插件优先，其次按名称字母序
  const items = Array.from(map.values()).sort((a, b) => {
    const aRank = a.source === '内置' ? 1 : 0;
    const bRank = b.source === '内置' ? 1 : 0;
    if (aRank !== bRank) return aRank - bRank;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  let updated = false;
  const catalog = items.map((item, idx) => {
    let zhSummary = descriptions[item.name];
    if (!zhSummary || typeof zhSummary !== 'string' || !zhSummary.trim()) {
      zhSummary = buildAutoChineseSummary(item.name, item.rawDescription);
      descriptions[item.name] = zhSummary;
      updated = true;
    } else {
      const clamped = clampText(zhSummary, 100);
      if (clamped !== zhSummary) {
        zhSummary = clamped;
        descriptions[item.name] = zhSummary;
        updated = true;
      }
    }
    return {
      index: idx + 1,
      name: item.name,
      summary: zhSummary,
      source: item.source,
      path: item.skillMdPath,
    };
  });

  if (updated) {
    try {
      fs.mkdirSync(path.dirname(descriptionsPath), { recursive: true });
      fs.writeFileSync(descriptionsPath, JSON.stringify(descriptions, null, 2) + '\n', 'utf8');
    } catch {
      // 忽略写入失败
    }
  }

  return catalog;
}
