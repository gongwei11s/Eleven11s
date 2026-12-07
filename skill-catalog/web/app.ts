import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

interface SkillItem {
  index: number;
  name: string;
  summary: string;
  source: string;
  path: string;
}

interface CatalogPayload {
  skills: SkillItem[];
  total: number;
  updatedAt?: string;
  initialQuery?: string;
}

const app = new App({ name: 'skill-catalog', version: '1.0.0' }, {});

let allSkills: SkillItem[] = [];
const selectedNames = new Set<string>();
let currentFilter: 'all' | 'custom' | 'builtin' = 'all';
let canMessage = false;
let canContext = false;

const countBadge = document.getElementById('countBadge') as HTMLSpanElement;
const selectedBadge = document.getElementById('selectedBadge') as HTMLSpanElement;
const searchInput = document.getElementById('searchInput') as HTMLInputElement;
const taskInput = document.getElementById('taskInput') as HTMLInputElement;
const tbody = document.getElementById('skillTbody') as HTMLTableSectionElement;
const selectAllEl = document.getElementById('selectAll') as HTMLInputElement;
const refreshBtn = document.getElementById('refreshBtn') as HTMLButtonElement;
const attachBtn = document.getElementById('attachBtn') as HTMLButtonElement;
const sendBtn = document.getElementById('sendBtn') as HTMLButtonElement;
const copyBtn = document.getElementById('copyBtn') as HTMLButtonElement;
const statusBar = document.getElementById('statusBar') as HTMLDivElement;

function setStatus(text: string, type: 'normal' | 'ok' | 'warn' = 'normal') {
  statusBar.textContent = text;
  statusBar.className = type === 'normal' ? 'status-bar' : `status-bar ${type}`;
}

function getFilteredSkills(): SkillItem[] {
  const q = searchInput.value.trim().toLowerCase();
  return allSkills.filter((item) => {
    if (currentFilter === 'custom' && item.source === '内置') return false;
    if (currentFilter === 'builtin' && item.source !== '内置') return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      item.source.toLowerCase().includes(q)
    );
  });
}

function updateActionButtons() {
  const count = selectedNames.size;
  selectedBadge.textContent = `已选 ${count} 个`;
  attachBtn.disabled = count === 0 || !canContext;
  sendBtn.disabled = count === 0 || !canMessage;
  copyBtn.disabled = count === 0;
}

function renderTable() {
  const rows = getFilteredSkills();
  countBadge.textContent = `共 ${allSkills.length} 个（当前显示 ${rows.length} 个）`;

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty">没有匹配的 skill</td></tr>';
    selectAllEl.checked = false;
    updateActionButtons();
    return;
  }

  tbody.innerHTML = '';
  for (const item of rows) {
    const tr = document.createElement('tr');
    const isChecked = selectedNames.has(item.name);
    if (isChecked) tr.classList.add('selected');

    const tdCheck = document.createElement('td');
    tdCheck.className = 'col-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = isChecked;
    cb.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSelection(item.name, cb.checked);
    });
    tdCheck.appendChild(cb);

    const tdIndex = document.createElement('td');
    tdIndex.className = 'col-index';
    tdIndex.textContent = String(item.index);

    const tdName = document.createElement('td');
    tdName.className = 'col-name';
    const nameDiv = document.createElement('div');
    nameDiv.textContent = item.name;
    const tagSpan = document.createElement('span');
    tagSpan.className = item.source === '内置' ? 'source-tag' : 'source-tag user';
    tagSpan.textContent = item.source;
    tdName.appendChild(nameDiv);
    tdName.appendChild(tagSpan);

    const tdSummary = document.createElement('td');
    tdSummary.className = 'col-summary';
    tdSummary.textContent = item.summary;

    tr.append(tdCheck, tdIndex, tdName, tdSummary);
    tr.addEventListener('click', () => {
      toggleSelection(item.name, !selectedNames.has(item.name));
    });
    tbody.appendChild(tr);
  }

  selectAllEl.checked = rows.length > 0 && rows.every((r) => selectedNames.has(r.name));
  updateActionButtons();
}

function toggleSelection(name: string, selected: boolean) {
  if (selected) {
    selectedNames.add(name);
  } else {
    selectedNames.delete(name);
  }
  renderTable();
}

function applyPayload(payload?: CatalogPayload) {
  if (!payload || !Array.isArray(payload.skills)) return;
  allSkills = payload.skills;
  if (payload.initialQuery && !searchInput.value) {
    searchInput.value = payload.initialQuery;
  }
  const existing = new Set(allSkills.map((s) => s.name));
  for (const name of Array.from(selectedNames)) {
    if (!existing.has(name)) selectedNames.delete(name);
  }
  renderTable();
}

function getSelectedItems(): SkillItem[] {
  return allSkills.filter((s) => selectedNames.has(s.name));
}

function buildInvokePrompt(items: SkillItem[], extraTask: string): string {
  const listText = items.map((s) => `- ${s.name}（${s.path}）`).join('\n');
  const task = extraTask.trim();
  if (task) {
    return `请加载并严格按照以下 skill 的规范执行任务：\n${listText}\n\n任务内容：${task}`;
  }
  return `请加载并启用以下 skill，准备按其规范执行后续任务：\n${listText}`;
}

// 绑定 UI 事件
searchInput.addEventListener('input', () => renderTable());

document.querySelectorAll<HTMLButtonElement>('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = (btn.dataset.filter as 'all' | 'custom' | 'builtin') || 'all';
    renderTable();
  });
});

selectAllEl.addEventListener('change', () => {
  const rows = getFilteredSkills();
  for (const r of rows) {
    if (selectAllEl.checked) {
      selectedNames.add(r.name);
    } else {
      selectedNames.delete(r.name);
    }
  }
  renderTable();
});

refreshBtn.addEventListener('click', async () => {
  refreshBtn.disabled = true;
  setStatus('正在重新扫描全局与内置 skill…');
  try {
    const res = await app.callServerTool({ name: 'refresh_skills', arguments: {} });
    applyPayload(res.structuredContent as CatalogPayload);
    setStatus(`已刷新，共扫描到 ${allSkills.length} 个 skill。`, 'ok');
  } catch (err) {
    setStatus(`刷新失败：${String(err)}`, 'warn');
  } finally {
    refreshBtn.disabled = false;
  }
});

attachBtn.addEventListener('click', async () => {
  const items = getSelectedItems();
  if (items.length === 0) return;
  try {
    await app.updateModelContext({
      content: [
        {
          type: 'text',
          text:
            '用户在 Skill 目录中选择了以下 skill，请在执行本轮任务时读取并遵循对应 SKILL.md：\n' +
            items.map((s) => `- ${s.name}: ${s.path} — ${s.summary}`).join('\n'),
        },
      ],
    });
    setStatus(`已将 ${items.length} 个 skill 附加到下一条消息上下文，请在对话框输入任务后发送。`, 'ok');
  } catch (err) {
    setStatus(`附加到对话框失败：${String(err)}`, 'warn');
  }
});

sendBtn.addEventListener('click', async () => {
  const items = getSelectedItems();
  if (items.length === 0) return;
  const prompt = buildInvokePrompt(items, taskInput.value);
  try {
    await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: prompt }],
    });
    taskInput.value = '';
    setStatus(`已向对话框发送调用指令（${items.map((i) => i.name).join('、')}）。`, 'ok');
  } catch (err) {
    setStatus(`发送失败：${String(err)}`, 'warn');
  }
});

copyBtn.addEventListener('click', async () => {
  const items = getSelectedItems();
  if (items.length === 0) return;
  const prompt = buildInvokePrompt(items, taskInput.value);
  try {
    await navigator.clipboard.writeText(prompt);
    setStatus('已复制调用指令到剪贴板，可粘贴到任意对话框。', 'ok');
  } catch {
    setStatus(prompt, 'normal');
  }
});

// 注册 MCP App 生命周期回调（必须在 connect() 之前）
app.ontoolinput = () => {
  setStatus('正在加载 Skill 目录…');
};

app.ontoolresult = (result) => {
  applyPayload(result.structuredContent as CatalogPayload);
  setStatus('');
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

function loadInlineInitialData(): boolean {
  const el = document.getElementById('initial-data');
  if (!el || !el.textContent) return false;
  try {
    const data = JSON.parse(el.textContent) as CatalogPayload;
    if (data && Array.isArray(data.skills)) {
      applyPayload(data);
      return true;
    }
  } catch {
    // 忽略解析错误
  }
  return false;
}

async function init() {
  // 1. 优先读取随 HTML 内联下发的最新扫描结果，实现零等待秒开
  const hasInlineData = loadInlineInitialData();
  if (hasInlineData) {
    setStatus('正在连接宿主对话…');
  }

  // 2. 与 Antigravity 宿主建立 MCP App 连接
  try {
    await app.connect();
  } catch (err) {
    setStatus(`连接宿主失败（仍可浏览与复制）：${String(err)}`, 'warn');
    copyBtn.style.display = 'inline-block';
    updateActionButtons();
    return;
  }

  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  const caps = app.getHostCapabilities();
  canMessage = Boolean(caps?.message);
  canContext = Boolean(caps?.updateModelContext);

  if (!canMessage && !canContext) {
    attachBtn.style.display = 'none';
    sendBtn.style.display = 'none';
    copyBtn.style.display = 'inline-block';
    setStatus('当前为全局视图（无绑定对话）；从右侧面板「+」打开即可直接调用进对话框。', 'warn');
  } else if (hasInlineData) {
    setStatus('');
  }

  // 3. 若未内联且尚未收到 ontoolresult，则主动拉取一次
  if (allSkills.length === 0) {
    try {
      const res = await app.callServerTool({ name: 'refresh_skills', arguments: {} });
      applyPayload(res.structuredContent as CatalogPayload);
      if (canMessage || canContext) setStatus('');
    } catch (err) {
      setStatus(`读取 skill 列表失败：${String(err)}`, 'warn');
      tbody.innerHTML = '<tr><td colspan="4" class="empty">读取失败，请点击右上角“刷新目录”重试</td></tr>';
    }
  }
  updateActionButtons();
}

init();
