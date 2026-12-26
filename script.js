(() => {
  // localStorage の保存キー
  const STORAGE_KEYS = {
    tasks: 'minimal_inbox_tasks_v1',
    initialized: 'minimal_inbox_initialized_v1',
    sectionCollapsed: 'minimal_inbox_section_collapsed_v1',
    goals: 'my-inbox-goals-v1',
    selectedTab: 'my-inbox-selected-tab-v1'
  };

  // 初回のみ投入するサンプルタスク
  const SAMPLE_TASKS = [
    '思いついたことを上からポイッと追加する',
    'このタスクの消化ボタンを押してみる'
  ];

  // 要素参照
  const taskForm = document.getElementById('taskForm');
  const taskInput = document.getElementById('taskInput');
  const taskSections = document.getElementById('taskSections');
  const taskView = document.getElementById('taskView');
  const goalsView = document.getElementById('goalsView');
  const tasksTab = document.getElementById('tasksTab');
  const goalsTab = document.getElementById('goalsTab');
  const bigGoalForm = document.getElementById('bigGoalForm');
  const bigGoalInput = document.getElementById('bigGoalInput');
  const bigGoalList = document.getElementById('bigGoalList');
  const bigGoalsEmpty = document.getElementById('bigGoalsEmpty');
  const wishlistToggle = document.getElementById('wishlistToggle');
  const wishlistCount = document.getElementById('wishlistCount');
  const wishlistChevron = document.getElementById('wishlistChevron');
  const wishlistPanel = document.getElementById('wishlistPanel');
  const wishlistForm = document.getElementById('wishlistForm');
  const wishlistInput = document.getElementById('wishlistInput');
  const wishlistList = document.getElementById('wishlistList');
  const wishlistEmpty = document.getElementById('wishlistEmpty');
  const emptyState = document.getElementById('emptyState');
  const remainingCountEl = document.getElementById('remainingCount');
  const todayDoneCountEl = document.getElementById('todayDoneCount');
  const completedToggle = document.getElementById('completedToggle');
  const completedPanel = document.getElementById('completedPanel');
  const completedCountEl = document.getElementById('completedCount');
  const completedList = document.getElementById('completedList');
  const completedEmpty = document.getElementById('completedEmpty');
  const completedFooter = document.getElementById('completedFooter');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  const toast = document.getElementById('toast');
  const toastMessage = document.getElementById('toastMessage');
  const toastUndoBtn = document.getElementById('toastUndoBtn');
  const goalToast = document.getElementById('goalToast');

  // アプリ状態
  let tasks = [];
  let isComposing = false;
  let isCompletedOpen = false;
  let lastCompletedId = null;
  let lastSpawnedTaskId = null;
  let lastCompletedLink = null;
  let toastTimerId = null;
  let toastHideTimerId = null;
  let latestAddedId = null;
  let goals = { bigGoals: [], wishlist: [], wishlistCollapsed: false };
  let selectedTab = 'tasks';
  let openGoalAdd = null;
  let openTaskPickerId = null;
  let goalToastTimerId = null;
  let goalToastHideTimerId = null;
  let collapsedSections = {};
  const TASK_SECTIONS = [
    { id: 'one-day', title: '1日' },
    { id: 'one-week', title: '1週間' },
    { id: 'one-month', title: '1カ月' },
    { id: 'later', title: 'それ以上' },
    { id: 'inbox', title: '期限なし（Inbox）' }
  ];

  // 一意なID生成
  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
  }

  // localStorage からデータを読み込み（初回のみサンプル投入）
  function loadTasks() {
    try {
      const isInitialized = localStorage.getItem(STORAGE_KEYS.initialized) === 'true';
      const raw = localStorage.getItem(STORAGE_KEYS.tasks);

      if (!isInitialized && raw === null) {
        const now = Date.now();
        tasks = SAMPLE_TASKS.map((text, index) => ({
          id: generateId(),
          text,
          createdAt: now - index * 1000,
          completedAt: null,
          isMust: false,
          dueDate: null,
          sourceLabel: null,
          sourceGoalType: null,
          sourceGoalId: null,
          repeat: 'none'
        }));
        localStorage.setItem(STORAGE_KEYS.initialized, 'true');
        saveTasks();
        return;
      }

      if (raw) {
        const parsed = JSON.parse(raw);
        let needsMigration = false;
        tasks = Array.isArray(parsed) ? parsed.map((task) => {
          const isMust = task.isMust === true;
          const dueDate = isValidDueDate(task.dueDate) ? task.dueDate : null;
          const sourceLabel = typeof task.sourceLabel === 'string' ? task.sourceLabel : null;
          const repeat = task.repeat === 'daily' || task.repeat === 'weekly' ? task.repeat : 'none';
          let sourceGoalType = task.sourceGoalType === 'small' || task.sourceGoalType === 'wishlist'
            ? task.sourceGoalType
            : null;
          let sourceGoalId = sourceGoalType && typeof task.sourceGoalId === 'string' && task.sourceGoalId
            ? task.sourceGoalId
            : null;
          if (!sourceGoalId) sourceGoalType = null;
          if (
            task.isMust !== isMust ||
            task.dueDate !== dueDate ||
            task.sourceLabel !== sourceLabel ||
            task.sourceGoalType !== sourceGoalType ||
            task.sourceGoalId !== sourceGoalId ||
            task.repeat !== repeat
          ) {
            needsMigration = true;
          }
          return {
            ...task,
            isMust,
            dueDate,
            sourceLabel,
            sourceGoalType,
            sourceGoalId,
            repeat
          };
        }) : [];
        if (needsMigration) saveTasks();
      } else {
        tasks = [];
      }
    } catch (err) {
      console.error('データの読み込みに失敗しました:', err);
      tasks = [];
    }
  }

  // セクションの開閉状態を読み込む
  function loadCollapsedSections() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.sectionCollapsed);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        collapsedSections = {};
        Object.keys(parsed).forEach((sectionId) => {
          if (typeof parsed[sectionId] === 'boolean') {
            collapsedSections[sectionId] = parsed[sectionId];
          }
        });
      }
    } catch (err) {
      console.error('セクション状態の読み込みに失敗しました:', err);
      collapsedSections = {};
    }
  }

  function saveCollapsedSections() {
    try {
      localStorage.setItem(STORAGE_KEYS.sectionCollapsed, JSON.stringify(collapsedSections));
    } catch (err) {
      console.error('セクション状態の保存に失敗しました:', err);
    }
  }

  function normalizeSmallGoals(items) {
    if (!Array.isArray(items)) return [];
    return items
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .map((item) => ({
        id: typeof item.id === 'string' ? item.id : generateId(),
        title: typeof item.title === 'string' ? item.title : '',
        done: item.done === true
      }));
  }

  function normalizeBigGoals(items) {
    if (!Array.isArray(items)) return [];
    return items
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .map((bigGoal) => ({
        id: typeof bigGoal.id === 'string' ? bigGoal.id : generateId(),
        title: typeof bigGoal.title === 'string' ? bigGoal.title : '',
        collapsed: bigGoal.collapsed === true,
        midGoals: Array.isArray(bigGoal.midGoals)
          ? bigGoal.midGoals
            .filter((midGoal) => midGoal && typeof midGoal === 'object' && !Array.isArray(midGoal))
            .map((midGoal) => ({
              id: typeof midGoal.id === 'string' ? midGoal.id : generateId(),
              title: typeof midGoal.title === 'string' ? midGoal.title : '',
              collapsed: midGoal.collapsed === true,
              smallGoals: normalizeSmallGoals(midGoal.smallGoals)
            }))
          : []
      }));
  }

  function loadGoals() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.goals);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      goals = {
        bigGoals: normalizeBigGoals(parsed.bigGoals),
        wishlist: normalizeSmallGoals(parsed.wishlist),
        wishlistCollapsed: parsed.wishlistCollapsed === true
      };
    } catch (err) {
      console.error('目標データの読み込みに失敗しました:', err);
      goals = { bigGoals: [], wishlist: [], wishlistCollapsed: false };
    }
  }

  function saveGoals() {
    try {
      localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(goals));
    } catch (err) {
      console.error('目標データの保存に失敗しました:', err);
    }
  }

  function getLinkedTasks(sourceGoalType, sourceGoalId) {
    if (!sourceGoalType || !sourceGoalId) return [];
    return tasks.filter((task) =>
      task.sourceGoalType === sourceGoalType && task.sourceGoalId === sourceGoalId
    );
  }

  function findGoal(sourceGoalType, sourceGoalId) {
    if (sourceGoalType === 'wishlist') {
      return goals.wishlist.find((item) => item.id === sourceGoalId) || null;
    }
    if (sourceGoalType !== 'small') return null;

    for (const bigGoal of goals.bigGoals) {
      for (const midGoal of bigGoal.midGoals) {
        const smallGoal = midGoal.smallGoals.find((item) => item.id === sourceGoalId);
        if (smallGoal) return smallGoal;
      }
    }
    return null;
  }

  function setLinkedGoalDone(task, done) {
    const goal = findGoal(task.sourceGoalType, task.sourceGoalId);
    if (!goal || goal.done === done) return false;
    goal.done = done;
    return true;
  }

  function detachGoalLink(sourceGoalType, sourceGoalId) {
    let changed = false;
    tasks.forEach((task) => {
      if (task.sourceGoalType === sourceGoalType && task.sourceGoalId === sourceGoalId) {
        task.sourceGoalType = null;
        task.sourceGoalId = null;
        changed = true;
      }
    });
    return changed;
  }

  function loadSelectedTab() {
    try {
      selectedTab = localStorage.getItem(STORAGE_KEYS.selectedTab) === 'goals' ? 'goals' : 'tasks';
    } catch (err) {
      console.error('選択中の画面の読み込みに失敗しました:', err);
      selectedTab = 'tasks';
    }
  }

  function setSelectedTab(tab) {
    selectedTab = tab;
    taskView.hidden = tab !== 'tasks';
    goalsView.hidden = tab !== 'goals';
    tasksTab.classList.toggle('is-active', tab === 'tasks');
    goalsTab.classList.toggle('is-active', tab === 'goals');
    tasksTab.setAttribute('aria-selected', String(tab === 'tasks'));
    goalsTab.setAttribute('aria-selected', String(tab === 'goals'));
    try {
      localStorage.setItem(STORAGE_KEYS.selectedTab, tab);
    } catch (err) {
      console.error('選択中の画面の保存に失敗しました:', err);
    }
  }

  // localStorage へ保存
  function saveTasks() {
    try {
      localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
      localStorage.setItem(STORAGE_KEYS.initialized, 'true');
    } catch (err) {
      console.error('データの保存に失敗しました:', err);
    }
  }

  // 当日かどうか判定
  function isToday(timestamp) {
    if (!timestamp) return false;
    const target = new Date(timestamp);
    const now = new Date();
    return (
      target.getFullYear() === now.getFullYear() &&
      target.getMonth() === now.getMonth() &&
      target.getDate() === now.getDate()
    );
  }

  // YYYY-MM-DDをローカル時刻の日付として読み込む
  function parseLocalDate(dateString) {
    if (typeof dateString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
      return null;
    }

    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (year < 100) date.setFullYear(year);
    date.setHours(0, 0, 0, 0);

    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return date;
  }

  function isValidDueDate(dateString) {
    return dateString === null || parseLocalDate(dateString) !== null;
  }

  function getTodayStart() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function getDaysUntilDue(dateString) {
    const dueDate = parseLocalDate(dateString);
    if (!dueDate) return null;
    return Math.round((dueDate.getTime() - getTodayStart().getTime()) / 86400000);
  }

  function getSectionId(task) {
    if (!task.dueDate) return 'inbox';
    const daysUntilDue = getDaysUntilDue(task.dueDate);
    if (daysUntilDue <= 0) return 'one-day';
    if (daysUntilDue <= 7) return 'one-week';
    if (daysUntilDue <= 30) return 'one-month';
    return 'later';
  }

  function formatDueDate(dateString) {
    const date = parseLocalDate(dateString);
    if (!date) return '';

    const daysUntilDue = getDaysUntilDue(dateString);
    const monthDay = date.getFullYear() === new Date().getFullYear()
      ? `${date.getMonth() + 1}/${date.getDate()}`
      : `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;

    if (daysUntilDue < 0) return `期限切れ ${monthDay}`;
    if (daysUntilDue === 0) return '今日';
    if (daysUntilDue === 1) return '明日';
    return monthDay;
  }

  function getLocalDateString() {
    return formatLocalDateString(new Date());
  }

  function formatLocalDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // 消化時刻のフォーマット（今日なら HH:MM、別日なら M/D HH:MM）
  function formatCompletedTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    if (isToday(timestamp)) {
      return `${hh}:${mm}`;
    }
    return `${date.getMonth() + 1}/${date.getDate()} ${hh}:${mm}`;
  }

  // チェックアイコンSVGの生成
  function createCheckIcon() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    const polyline = document.createElementNS(svgNS, 'polyline');
    polyline.setAttribute('points', '20 6 9 17 4 12');
    svg.appendChild(polyline);
    return svg;
  }

  // Must切り替え用のトマトアイコン
  function createTomatoIcon() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');

    const body = document.createElementNS(svgNS, 'path');
    body.setAttribute('class', 'tomato-body');
    body.setAttribute('d', 'M12 7.5c-1.4-1.2-3.1-1.6-4.9-1.1-3.2.9-5.1 4-4.4 7.5.7 3.8 4.3 6.1 9.3 6.1s8.6-2.3 9.3-6.1c.7-3.5-1.2-6.6-4.4-7.5-1.8-.5-3.5-.1-4.9 1.1Z');

    const leaf = document.createElementNS(svgNS, 'path');
    leaf.setAttribute('class', 'tomato-leaf');
    leaf.setAttribute('d', 'M12 8.1c-.2-2.2.9-4.4 3.5-5.3-.1 1.8-.8 3.2-2.2 4.1 1.6-1.3 3.5-1.7 5.3-1.1-1.1 1.8-3.4 2.8-5.8 2.4L12 8.1Zm0 0c-.5-1.8-1.9-2.8-3.9-2.8.5 1.8 1.8 2.8 3.9 2.8Z');

    svg.appendChild(body);
    svg.appendChild(leaf);
    return svg;
  }

  // 画面描画
  function render() {
    const activeTasks = tasks.filter((t) => t.completedAt === null);
    const completedTasks = tasks
      .filter((t) => t.completedAt !== null)
      .sort((a, b) => b.completedAt - a.completedAt);
    const todayDoneCount = completedTasks.filter((t) => isToday(t.completedAt)).length;

    // カウンター更新
    remainingCountEl.textContent = String(activeTasks.length);
    todayDoneCountEl.textContent = String(todayDoneCount);
    completedCountEl.textContent = String(completedTasks.length);

    // 期限ごとに未消化タスクを振り分ける
    const tasksBySection = {};
    TASK_SECTIONS.forEach((section) => {
      tasksBySection[section.id] = [];
    });
    activeTasks.forEach((task) => {
      tasksBySection[getSectionId(task)].push(task);
    });

    taskSections.innerHTML = '';
    taskSections.hidden = activeTasks.length === 0;
    emptyState.hidden = activeTasks.length !== 0;

    TASK_SECTIONS.forEach((sectionConfig) => {
      const sectionTasks = tasksBySection[sectionConfig.id]
        .map((task, index) => ({ task, index }))
        .sort((a, b) => {
          const mustOrder = Number(b.task.isMust) - Number(a.task.isMust);
          if (mustOrder !== 0) return mustOrder;

          const aDueDate = a.task.dueDate ? parseLocalDate(a.task.dueDate).getTime() : 0;
          const bDueDate = b.task.dueDate ? parseLocalDate(b.task.dueDate).getTime() : 0;
          return aDueDate - bDueDate || a.index - b.index;
        })
        .map(({ task }) => task);
      const isCollapsed = Object.prototype.hasOwnProperty.call(collapsedSections, sectionConfig.id)
        ? collapsedSections[sectionConfig.id]
        : sectionTasks.length === 0;

      const sectionEl = document.createElement('section');
      sectionEl.className = 'task-section';
      if (sectionTasks.length === 0) sectionEl.classList.add('is-empty');

      const panelId = `task-section-panel-${sectionConfig.id}`;
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'task-section-toggle';
      toggle.setAttribute('aria-expanded', String(!isCollapsed));
      toggle.setAttribute('aria-controls', panelId);
      toggle.setAttribute(
        'aria-label',
        `${sectionConfig.title}、${sectionTasks.length}件、${isCollapsed ? '展開' : '折りたたむ'}`
      );

      const title = document.createElement('span');
      title.className = 'task-section-title';
      title.textContent = sectionConfig.title;

      const count = document.createElement('span');
      count.className = 'task-section-count';
      count.textContent = String(sectionTasks.length);

      const chevron = document.createElement('span');
      chevron.className = 'task-section-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = isCollapsed ? '▸' : '▾';

      toggle.appendChild(title);
      toggle.appendChild(count);
      toggle.appendChild(chevron);
      toggle.addEventListener('click', () => {
        collapsedSections[sectionConfig.id] = !isCollapsed;
        saveCollapsedSections();
        render();
      });

      const panel = document.createElement('div');
      panel.className = 'task-section-panel';
      panel.id = panelId;
      panel.hidden = isCollapsed;

      if (sectionTasks.length === 0) {
        const noTasks = document.createElement('p');
        noTasks.className = 'task-section-empty';
        noTasks.textContent = 'この期間のタスクはありません。';
        panel.appendChild(noTasks);
      } else {
        const list = document.createElement('ul');
        list.className = 'task-list';
        sectionTasks.forEach((task) => {
          const li = document.createElement('li');
          li.className = 'task-item';
          li.dataset.id = task.id;
          if (task.isMust) li.classList.add('is-must');
          if (task.id === latestAddedId) {
            li.classList.add('is-entering');
          }

          const mustBtn = document.createElement('button');
          mustBtn.type = 'button';
          mustBtn.className = 'must-toggle';
          mustBtn.setAttribute('aria-label', task.isMust
            ? `「${task.text}」をMustから外す`
            : `「${task.text}」をMustにする`);
          mustBtn.setAttribute('aria-pressed', String(task.isMust));
          mustBtn.appendChild(createTomatoIcon());
          mustBtn.addEventListener('click', () => toggleMust(task.id));

          const details = document.createElement('div');
          details.className = 'task-details';

          const textSpan = createTaskText(task);

          const deadline = document.createElement('div');
          deadline.className = 'task-deadline';

          const dateControl = document.createElement('label');
          dateControl.className = 'due-date-control';

          const dueDateLabel = document.createElement('span');
          dueDateLabel.className = 'due-date-label';
          dueDateLabel.textContent = task.dueDate ? formatDueDate(task.dueDate) : '＋ 期限を設定';
          if (task.dueDate && getDaysUntilDue(task.dueDate) < 0) {
            dueDateLabel.classList.add('is-overdue');
          }

          const dueDateInput = document.createElement('input');
          dueDateInput.type = 'date';
          dueDateInput.className = 'due-date-input';
          dueDateInput.value = task.dueDate || '';
          dueDateInput.setAttribute('aria-label', `「${task.text}」の期限を設定または変更`);
          dueDateInput.addEventListener('change', () => setDueDate(task.id, dueDateInput.value));

          dateControl.appendChild(dueDateLabel);
          dateControl.appendChild(dueDateInput);
          deadline.appendChild(dateControl);

          const repeatButton = document.createElement('button');
          repeatButton.type = 'button';
          repeatButton.className = 'repeat-toggle';
          repeatButton.textContent = task.repeat === 'daily'
            ? '↻ 毎日'
            : task.repeat === 'weekly'
              ? '↻ 毎週'
              : '↻';
          repeatButton.setAttribute(
            'aria-label',
            `繰り返し設定：${task.repeat === 'daily' ? '毎日' : task.repeat === 'weekly' ? '毎週' : 'なし'}`
          );
          repeatButton.setAttribute('aria-pressed', String(task.repeat !== 'none'));
          repeatButton.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleRepeat(task.id);
          });
          deadline.appendChild(repeatButton);

          if (task.dueDate !== getLocalDateString()) {
            const todayBtn = document.createElement('button');
            todayBtn.type = 'button';
            todayBtn.className = 'today-btn';
            todayBtn.textContent = 'Today';
            todayBtn.setAttribute('aria-label', `「${task.text}」の期限を今日にする`);
            todayBtn.addEventListener('click', (event) => {
              event.stopPropagation();
              setDueDate(task.id, getLocalDateString());
            });
            deadline.appendChild(todayBtn);
          }

          if (task.dueDate) {
            const clearDateBtn = document.createElement('button');
            clearDateBtn.type = 'button';
            clearDateBtn.className = 'due-date-clear';
            clearDateBtn.textContent = '×';
            clearDateBtn.setAttribute('aria-label', `「${task.text}」の期限をクリア`);
            clearDateBtn.addEventListener('click', () => setDueDate(task.id, ''));
            deadline.appendChild(clearDateBtn);
          }

          if (task.sourceLabel) {
            const sourceTag = document.createElement('span');
            sourceTag.className = 'source-label-tag';
            sourceTag.textContent = task.sourceLabel;
            sourceTag.title = task.sourceLabel;
            deadline.appendChild(sourceTag);
          }

          details.appendChild(textSpan);
          details.appendChild(deadline);

          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'complete-btn';
          doneBtn.setAttribute('aria-label', '完了');
          doneBtn.appendChild(createCheckIcon());

          doneBtn.addEventListener('click', () => completeTask(task.id, li));

          li.appendChild(mustBtn);
          li.appendChild(details);
          li.appendChild(doneBtn);
          list.appendChild(li);
        });
        panel.appendChild(list);
      }

      sectionEl.appendChild(toggle);
      sectionEl.appendChild(panel);
      taskSections.appendChild(sectionEl);
      });
    latestAddedId = null;

    // 消化済みリスト描画
    completedList.innerHTML = '';
    if (completedTasks.length === 0) {
      completedEmpty.hidden = false;
      completedFooter.hidden = true;
    } else {
      completedEmpty.hidden = true;
      completedFooter.hidden = false;

      completedTasks.forEach((task) => {
        const li = document.createElement('li');
        li.className = 'completed-item';

        const contentDiv = document.createElement('div');
        contentDiv.className = 'completed-content';

        const textSpan = document.createElement('span');
        textSpan.className = 'completed-text';
        textSpan.textContent = task.text;

        const timeSpan = document.createElement('span');
        timeSpan.className = 'completed-time';
        timeSpan.textContent = formatCompletedTime(task.completedAt);

        contentDiv.appendChild(textSpan);
        contentDiv.appendChild(timeSpan);

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'restore-btn';
        restoreBtn.textContent = '戻す';
        restoreBtn.setAttribute('aria-label', `「${task.text}」をInboxに戻す`);
        restoreBtn.addEventListener('click', () => restoreTask(task.id));

        li.appendChild(contentDiv);
        li.appendChild(restoreBtn);
        completedList.appendChild(li);
      });
    }
    renderGoals();
  }

  function createGoalTitle(goal, className) {
    const title = document.createElement('span');
    title.className = className;
    title.textContent = goal.title;
    title.tabIndex = 0;
    title.setAttribute('role', 'button');
    title.setAttribute('aria-label', `目標を編集: ${goal.title}`);
    title.addEventListener('click', () => startEditingGoal(goal, className, title));
    title.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        startEditingGoal(goal, className, title);
      }
    });
    return title;
  }

  function startEditingGoal(goal, className, title) {
    if (!title || title.tagName === 'INPUT') return;

    const editor = document.createElement('input');
    editor.type = 'text';
    editor.className = 'goal-title-editor';
    editor.value = goal.title;
    editor.setAttribute('aria-label', `目標タイトルを編集: ${goal.title}`);
    title.replaceWith(editor);
    editor.focus();
    editor.select();

    let finished = false;
    const finish = (saveChanges) => {
      if (finished) return;
      finished = true;
      if (saveChanges) {
        const updatedTitle = editor.value.trim();
        if (updatedTitle) {
          goal.title = updatedTitle;
          saveGoals();
        }
      }
      editor.replaceWith(createGoalTitle(goal, className));
    };

    editor.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        if (event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        finish(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      }
    });
    editor.addEventListener('blur', () => finish(true));
  }

  function createGoalAddForm(placeholder, buttonText, onAdd, className) {
    const form = document.createElement('form');
    form.className = `goal-add-form ${className || ''}`.trim();
    form.autocomplete = 'off';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'goal-add-input';
    input.placeholder = placeholder;
    input.setAttribute('aria-label', placeholder.replace('...', ''));
    input.setAttribute('enterkeyhint', 'done');

    const button = document.createElement('button');
    button.type = 'submit';
    button.className = 'goal-add-submit';
    button.textContent = buttonText;

    bindGoalInputForm(form, input, onAdd);

    form.appendChild(input);
    form.appendChild(button);
    return form;
  }

  function bindGoalInputForm(form, input, onAdd) {
    let isComposingInput = false;
    input.addEventListener('compositionstart', () => {
      isComposingInput = true;
    });
    input.addEventListener('compositionend', () => {
      isComposingInput = false;
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (isComposingInput || event.isComposing || event.keyCode === 229)) {
        event.preventDefault();
      }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (isComposingInput) return;
      const title = input.value.trim();
      if (title) onAdd(title);
    });
  }

  function createGoalProgress(done, total) {
    const progress = document.createElement('div');
    progress.className = 'goal-progress';
    progress.setAttribute('aria-label', `小目標 ${done}/${total} 件完了`);

    const count = document.createElement('span');
    count.className = 'goal-progress-count';
    count.textContent = `${done}/${total}`;

    const track = document.createElement('span');
    track.className = 'goal-progress-track';
    track.setAttribute('aria-hidden', 'true');

    const fill = document.createElement('span');
    fill.className = 'goal-progress-fill';
    fill.style.width = total === 0 ? '0%' : `${(done / total) * 100}%`;
    track.appendChild(fill);

    progress.appendChild(count);
    progress.appendChild(track);
    return progress;
  }

  function createGoalAction(text, className, onClick, ariaLabel) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
    button.addEventListener('click', onClick);
    return button;
  }

  function createGoalCollapseButton(collapsed, label, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'goal-collapse-btn';
    button.textContent = collapsed ? '▸' : '▾';
    button.setAttribute('aria-label', `${label}を${collapsed ? '展開' : '折りたたむ'}`);
    button.setAttribute('aria-expanded', String(!collapsed));
    button.addEventListener('click', onClick);
    return button;
  }

  function createGoalItem(item, sourceLabel, itemType) {
    const li = document.createElement('li');
    li.className = 'goal-list-item';

    const row = document.createElement('div');
    row.className = 'goal-item-row';

    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'goal-check-btn';
    check.textContent = item.done ? '✓' : '';
    check.setAttribute('aria-label', item.done ? '未完了に戻す' : '完了にする');
    check.setAttribute('aria-pressed', String(item.done));
    check.addEventListener('click', () => {
      const nextDone = !item.done;
      item.done = nextDone;
      let linkedTaskChanged = false;
      getLinkedTasks(itemType, item.id).forEach((task) => {
        if (nextDone && task.completedAt === null) {
          task.completedAt = Date.now();
          linkedTaskChanged = true;
        } else if (!nextDone && task.completedAt !== null) {
          const taskIndex = tasks.indexOf(task);
          if (taskIndex !== -1) tasks.splice(taskIndex, 1);
          task.completedAt = null;
          tasks.unshift(task);
          linkedTaskChanged = true;
          if (lastCompletedId === task.id) hideToast();
        }
      });
      saveGoals();
      if (linkedTaskChanged) saveTasks();
      renderGoals();
      if (linkedTaskChanged) render();
    });

    const title = createGoalTitle(item, item.done ? 'goal-item-title is-done' : 'goal-item-title');

    const linkedTasks = getLinkedTasks(itemType, item.id);
    const hasActiveTask = linkedTasks.some((task) => task.completedAt === null);
    const hasCompletedTask = linkedTasks.some((task) => task.completedAt !== null);
    const taskButtonLabel = hasActiveTask
      ? '追加済み'
      : hasCompletedTask && item.done
        ? '完了済み'
        : hasCompletedTask
          ? '追加済み'
          : '＋タスク';
    const taskButton = createGoalAction(taskButtonLabel, 'goal-send-btn', () => {
      if (getLinkedTasks(itemType, item.id).length > 0) return;
      openTaskPickerId = openTaskPickerId === `${itemType}:${item.id}`
        ? null
        : `${itemType}:${item.id}`;
      renderGoals();
    }, taskButtonLabel === '＋タスク' ? 'この項目からタスクを追加' : `この項目は${taskButtonLabel}`);
    taskButton.disabled = linkedTasks.length > 0;
    if (taskButton.disabled) taskButton.classList.add('is-linked');

    const deleteButton = createGoalAction('×', 'goal-delete-btn', () => {
      const label = itemType === 'wishlist' ? 'やりたいこと' : '小目標';
      if (!window.confirm(`この${label}を削除しますか？`)) return;
      const detached = detachGoalLink(itemType, item.id);
      if (itemType === 'wishlist') {
        goals.wishlist = goals.wishlist.filter((goal) => goal.id !== item.id);
      } else {
        goals.bigGoals.forEach((bigGoal) => {
          bigGoal.midGoals.forEach((midGoal) => {
            midGoal.smallGoals = midGoal.smallGoals.filter((goal) => goal.id !== item.id);
          });
        });
      }
      if (openTaskPickerId === `${itemType}:${item.id}`) openTaskPickerId = null;
      if (detached) saveTasks();
      saveGoals();
      renderGoals();
    }, '削除');

    row.appendChild(check);
    row.appendChild(title);
    row.appendChild(taskButton);
    row.appendChild(deleteButton);
    li.appendChild(row);

    if (openTaskPickerId === `${itemType}:${item.id}`) {
      li.appendChild(createTaskPicker(item, sourceLabel, itemType));
    }
    return li;
  }

  function createTaskPicker(item, sourceLabel, itemType) {
    const picker = document.createElement('div');
    picker.className = 'goal-task-picker';

    const addTask = (dueDate) => {
      const text = item.title.trim();
      if (!text || getLinkedTasks(itemType, item.id).length > 0) return;
      const currentGoal = findGoal(itemType, item.id);
      if (!currentGoal) {
        openTaskPickerId = null;
        renderGoals();
        return;
      }

      const goalWasDone = currentGoal.done;
      currentGoal.done = false;
      tasks.unshift({
        id: generateId(),
        text,
        createdAt: Date.now(),
        completedAt: null,
        isMust: false,
        dueDate,
        sourceLabel,
        sourceGoalType: itemType,
        sourceGoalId: item.id,
        repeat: 'none'
      });
      openTaskPickerId = null;
      saveTasks();
      if (goalWasDone) saveGoals();
      render();
      showGoalToast('タスクに追加しました');
    };

    const todayButton = createGoalAction('今日', 'goal-picker-btn', () => {
      addTask(getLocalDateString());
    });
    const noDateButton = createGoalAction('期限なし', 'goal-picker-btn', () => {
      addTask(null);
    });

    const dateControl = document.createElement('label');
    dateControl.className = 'due-date-control goal-date-control';
    const dateLabel = document.createElement('span');
    dateLabel.className = 'due-date-label';
    dateLabel.textContent = '日付を選ぶ';
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.className = 'due-date-input';
    dateInput.setAttribute('aria-label', 'タスクの期限を選んで追加');
    dateInput.addEventListener('change', () => {
      if (dateInput.value && isValidDueDate(dateInput.value)) addTask(dateInput.value);
    });
    dateControl.appendChild(dateLabel);
    dateControl.appendChild(dateInput);

    picker.appendChild(todayButton);
    picker.appendChild(noDateButton);
    picker.appendChild(dateControl);
    return picker;
  }

  function renderGoals() {
    bigGoalList.innerHTML = '';
    bigGoalsEmpty.hidden = goals.bigGoals.length > 0;

    goals.bigGoals.forEach((bigGoal) => {
      const bigItem = document.createElement('li');
      bigItem.className = 'big-goal-card';
      const allSmallGoals = [];
      bigGoal.midGoals.forEach((midGoal) => {
        midGoal.smallGoals.forEach((smallGoal) => allSmallGoals.push(smallGoal));
      });
      const doneCount = allSmallGoals.filter((smallGoal) => smallGoal.done).length;

      const header = document.createElement('div');
      header.className = 'goal-card-header';
      const main = document.createElement('div');
      main.className = 'goal-heading-main';
      const collapse = createGoalCollapseButton(bigGoal.collapsed, '大目標', () => {
        bigGoal.collapsed = !bigGoal.collapsed;
        saveGoals();
        renderGoals();
      });
      const title = createGoalTitle(bigGoal, 'big-goal-title');
      const progress = createGoalProgress(doneCount, allSmallGoals.length);
      main.appendChild(collapse);
      main.appendChild(title);
      main.appendChild(progress);

      const actions = document.createElement('div');
      actions.className = 'goal-actions';
      actions.appendChild(createGoalAction('＋中目標', 'goal-add-child-btn', () => {
        openGoalAdd = openGoalAdd && openGoalAdd.type === 'mid' && openGoalAdd.parentId === bigGoal.id
          ? null
          : { type: 'mid', parentId: bigGoal.id };
        renderGoals();
        if (openGoalAdd) goalsView.querySelector('.goal-add-form--inline input').focus();
      }));
      actions.appendChild(createGoalAction('×', 'goal-delete-btn', () => {
        if (bigGoal.midGoals.length > 0 && !window.confirm('中目標と小目標も含めて削除しますか？')) return;
        let detached = false;
        bigGoal.midGoals.forEach((midGoal) => {
          midGoal.smallGoals.forEach((smallGoal) => {
            detached = detachGoalLink('small', smallGoal.id) || detached;
          });
        });
        if (openTaskPickerId && bigGoal.midGoals.some((midGoal) =>
          midGoal.smallGoals.some((smallGoal) => openTaskPickerId === `small:${smallGoal.id}`)
        )) {
          openTaskPickerId = null;
        }
        goals.bigGoals = goals.bigGoals.filter((item) => item.id !== bigGoal.id);
        if (detached) saveTasks();
        saveGoals();
        renderGoals();
      }, '大目標を削除'));
      header.appendChild(main);
      header.appendChild(actions);
      bigItem.appendChild(header);

      if (!bigGoal.collapsed) {
        const children = document.createElement('div');
        children.className = 'goal-children';
        const midList = document.createElement('ul');
        midList.className = 'mid-goal-list';

        bigGoal.midGoals.forEach((midGoal) => {
          const midItem = document.createElement('li');
          midItem.className = 'mid-goal-card';
          const midHeader = document.createElement('div');
          midHeader.className = 'goal-card-header mid-goal-header';
          const midMain = document.createElement('div');
          midMain.className = 'goal-heading-main';
          const midCollapse = createGoalCollapseButton(midGoal.collapsed, '中目標', () => {
            midGoal.collapsed = !midGoal.collapsed;
            saveGoals();
            renderGoals();
          });
          const midTitle = createGoalTitle(midGoal, 'mid-goal-title');
          const midDone = midGoal.smallGoals.filter((smallGoal) => smallGoal.done).length;
          const midProgress = createGoalProgress(midDone, midGoal.smallGoals.length);
          midMain.appendChild(midCollapse);
          midMain.appendChild(midTitle);
          midMain.appendChild(midProgress);

          const midActions = document.createElement('div');
          midActions.className = 'goal-actions';
          midActions.appendChild(createGoalAction('＋小目標', 'goal-add-child-btn', () => {
            openGoalAdd = openGoalAdd && openGoalAdd.type === 'small' && openGoalAdd.parentId === midGoal.id
              ? null
              : { type: 'small', parentId: midGoal.id };
            renderGoals();
            if (openGoalAdd) goalsView.querySelector('.goal-add-form--inline input').focus();
          }));
          midActions.appendChild(createGoalAction('×', 'goal-delete-btn', () => {
            if (midGoal.smallGoals.length > 0 && !window.confirm('配下の小目標も含めて削除しますか？')) return;
            let detached = false;
            midGoal.smallGoals.forEach((smallGoal) => {
              detached = detachGoalLink('small', smallGoal.id) || detached;
            });
            if (openTaskPickerId && midGoal.smallGoals.some((smallGoal) =>
              openTaskPickerId === `small:${smallGoal.id}`
            )) {
              openTaskPickerId = null;
            }
            bigGoal.midGoals = bigGoal.midGoals.filter((item) => item.id !== midGoal.id);
            if (detached) saveTasks();
            saveGoals();
            renderGoals();
          }, '中目標を削除'));
          midHeader.appendChild(midMain);
          midHeader.appendChild(midActions);
          midItem.appendChild(midHeader);

          if (!midGoal.collapsed) {
            const smallList = document.createElement('ul');
            smallList.className = 'goal-item-list';
            const sourceLabel = midGoal.title || bigGoal.title;
            midGoal.smallGoals.forEach((smallGoal) => {
              smallList.appendChild(createGoalItem(smallGoal, sourceLabel, 'small'));
            });
            if (openGoalAdd && openGoalAdd.type === 'small' && openGoalAdd.parentId === midGoal.id) {
              const addSlot = document.createElement('li');
              addSlot.className = 'goal-add-slot';
              addSlot.appendChild(createGoalAddForm('小目標を追加...', '追加', (titleText) => {
                midGoal.smallGoals.push({ id: generateId(), title: titleText, done: false });
                openGoalAdd = null;
                saveGoals();
                renderGoals();
              }, 'goal-add-form--inline'));
              smallList.appendChild(addSlot);
            }
            midItem.appendChild(smallList);
          }
          midList.appendChild(midItem);
        });

        if (openGoalAdd && openGoalAdd.type === 'mid' && openGoalAdd.parentId === bigGoal.id) {
          const addSlot = document.createElement('li');
          addSlot.className = 'goal-add-slot';
          addSlot.appendChild(createGoalAddForm('中目標を追加...', '追加', (titleText) => {
            bigGoal.midGoals.push({ id: generateId(), title: titleText, collapsed: false, smallGoals: [] });
            openGoalAdd = null;
            saveGoals();
            renderGoals();
          }, 'goal-add-form--inline'));
          midList.appendChild(addSlot);
        }
        children.appendChild(midList);
        bigItem.appendChild(children);
      }
      bigGoalList.appendChild(bigItem);
    });

    const wishlistDone = goals.wishlist.filter((item) => item.done).length;
    wishlistCount.textContent = `${wishlistDone} / ${goals.wishlist.length}`;
    wishlistToggle.setAttribute('aria-expanded', String(!goals.wishlistCollapsed));
    wishlistPanel.hidden = goals.wishlistCollapsed;
    wishlistChevron.textContent = goals.wishlistCollapsed ? '▸' : '▾';
    wishlistList.innerHTML = '';
    wishlistEmpty.hidden = goals.wishlist.length > 0;
    goals.wishlist.forEach((item) => {
      wishlistList.appendChild(createGoalItem(item, 'やりたいこと', 'wishlist'));
    });
  }

  function showGoalToast(message) {
    clearTimeout(goalToastTimerId);
    clearTimeout(goalToastHideTimerId);
    goalToast.textContent = message;
    goalToast.hidden = false;
    requestAnimationFrame(() => goalToast.classList.add('is-visible'));
    goalToastTimerId = setTimeout(() => {
      goalToast.classList.remove('is-visible');
      goalToastHideTimerId = setTimeout(() => {
        goalToast.hidden = true;
      }, 220);
    }, 2400);
  }

  function createTaskText(task) {
    const textSpan = document.createElement('span');
    textSpan.className = 'task-text';
    textSpan.textContent = task.text;
    textSpan.tabIndex = 0;
    textSpan.setAttribute('role', 'button');
    textSpan.setAttribute('aria-label', `タスク内容を編集: ${task.text}`);
    textSpan.addEventListener('click', () => startEditingTask(task.id));
    textSpan.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        startEditingTask(task.id);
      }
    });
    return textSpan;
  }

  function startEditingTask(id) {
    const target = tasks.find((task) => task.id === id);
    if (!target || target.completedAt !== null) return;

    const listItem = Array.from(taskSections.querySelectorAll('.task-item'))
      .find((item) => item.dataset.id === id);
    const textSpan = listItem && listItem.querySelector('.task-text');
    if (!textSpan || textSpan.tagName === 'INPUT') return;

    const editor = document.createElement('input');
    editor.type = 'text';
    editor.className = 'task-text-editor';
    editor.value = target.text;
    editor.setAttribute('aria-label', `「${target.text}」のタスク内容を編集`);
    textSpan.replaceWith(editor);
    editor.focus();
    editor.select();

    let finished = false;
    const finishEditing = (saveChanges) => {
      if (finished) return;
      finished = true;

      if (saveChanges) {
        const updatedText = editor.value.trim();
        if (updatedText) target.text = updatedText;
        saveTasks();
      }
      editor.replaceWith(createTaskText(target));
    };

    editor.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        if (event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        finishEditing(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finishEditing(false);
      }
    });
    editor.addEventListener('blur', () => finishEditing(true));
  }

  // タスク追加（先頭に挿入）
  function addTask(rawText) {
    const text = rawText.trim();
    if (!text) return;

    const newTask = {
      id: generateId(),
      text,
      createdAt: Date.now(),
      completedAt: null,
      isMust: false,
      dueDate: null,
      sourceLabel: null,
      sourceGoalType: null,
      sourceGoalId: null,
      repeat: 'none'
    };

    tasks.unshift(newTask);
    latestAddedId = newTask.id;
    saveTasks();
    render();
    taskInput.value = '';
    taskInput.focus();
  }

  function setDueDate(id, dueDate) {
    const target = tasks.find((task) => task.id === id);
    if (!target || target.completedAt !== null) return;
    if (dueDate && !isValidDueDate(dueDate)) return;

    target.dueDate = dueDate || null;
    saveTasks();
    render();
  }

  function toggleRepeat(id) {
    const target = tasks.find((task) => task.id === id);
    if (!target || target.completedAt !== null) return;

    const repeatOptions = ['none', 'daily', 'weekly'];
    const currentIndex = repeatOptions.indexOf(target.repeat);
    target.repeat = repeatOptions[(currentIndex + 1) % repeatOptions.length];
    saveTasks();
    render();
  }

  function getNextRepeatDate(repeat) {
    const nextDate = new Date();
    nextDate.setHours(0, 0, 0, 0);
    nextDate.setDate(nextDate.getDate() + (repeat === 'daily' ? 1 : 7));
    return formatLocalDateString(nextDate);
  }

  // Must状態を切り替える
  function toggleMust(id) {
    const target = tasks.find((task) => task.id === id);
    if (!target || target.completedAt !== null) return;

    target.isMust = !target.isMust;
    saveTasks();
    render();
  }

  // タスク消化（滑らかなアニメーション後に状態更新）
  function completeTask(id, listItemEl) {
    const target = tasks.find((t) => t.id === id);
    if (!target || target.completedAt !== null) return;

    // 二重クリック防止
    if (listItemEl.classList.contains('is-completing')) return;
    listItemEl.classList.add('is-completing');

    setTimeout(() => {
      listItemEl.classList.add('is-leaving');
    }, 70);

    setTimeout(() => {
      if (target.completedAt !== null) return;
      const isRecurring = target.repeat === 'daily' || target.repeat === 'weekly';
      const linkedGoal = isRecurring && target.sourceGoalType && target.sourceGoalId
        ? {
          sourceGoalType: target.sourceGoalType,
          sourceGoalId: target.sourceGoalId,
          sourceLabel: target.sourceLabel
        }
        : null;
      target.completedAt = Date.now();
      lastCompletedId = target.id;
      lastSpawnedTaskId = null;
      lastCompletedLink = linkedGoal;
      if (linkedGoal) {
        target.sourceGoalType = null;
        target.sourceGoalId = null;
      }
      const linkedGoalChanged = isRecurring ? false : setLinkedGoalDone(target, true);
      let toastText = '消化しました';

      if (isRecurring) {
        const spawnedTask = {
          id: generateId(),
          text: target.text,
          createdAt: Date.now(),
          completedAt: null,
          isMust: target.isMust,
          dueDate: getNextRepeatDate(target.repeat),
          sourceLabel: linkedGoal ? linkedGoal.sourceLabel : null,
          sourceGoalType: linkedGoal ? linkedGoal.sourceGoalType : null,
          sourceGoalId: linkedGoal ? linkedGoal.sourceGoalId : null,
          repeat: target.repeat
        };
        tasks.unshift(spawnedTask);
        lastSpawnedTaskId = spawnedTask.id;
        toastText = linkedGoal
          ? target.repeat === 'daily'
            ? '完了・目標は継続（次回は明日）'
            : '完了・目標は継続（次回は来週）'
          : target.repeat === 'daily'
            ? '完了しました（次回を明日に追加）'
            : '完了しました（次回を来週に追加）';
      }

      saveTasks();
      if (linkedGoalChanged) saveGoals();
      render();
      showToast(toastText);
    }, 320);
  }

  // 消化済みからInboxへ戻す
  function restoreTask(id, undoInfo) {
    const spawnedTaskId = undoInfo && undoInfo.spawnedTaskId;
    if (spawnedTaskId) {
      const spawnedIndex = tasks.findIndex((task) =>
        task.id === spawnedTaskId && task.completedAt === null
      );
      if (spawnedIndex !== -1) tasks.splice(spawnedIndex, 1);
    }

    const index = tasks.findIndex((t) => t.id === id);
    if (index === -1) return;

    const [restored] = tasks.splice(index, 1);
    if (undoInfo && undoInfo.sourceGoalType && undoInfo.sourceGoalId) {
      restored.sourceGoalType = undoInfo.sourceGoalType;
      restored.sourceGoalId = undoInfo.sourceGoalId;
      restored.sourceLabel = undoInfo.sourceLabel;
    }
    restored.completedAt = null;
    tasks.unshift(restored);
    latestAddedId = restored.id;
    const linkedGoalChanged = setLinkedGoalDone(restored, false);

    if (lastCompletedId === id) {
      hideToast();
    }

    saveTasks();
    if (linkedGoalChanged) saveGoals();
    render();
  }

  // 消化済み履歴をクリア
  function clearCompletedHistory() {
    tasks = tasks.filter((t) => t.completedAt === null);
    lastCompletedId = null;
    hideToast();
    saveTasks();
    render();
  }

  // トースト表示
  function showToast(message) {
    clearTimeout(toastTimerId);
    clearTimeout(toastHideTimerId);

    toastMessage.textContent = message;
    toast.hidden = false;

    requestAnimationFrame(() => {
      toast.classList.add('is-visible');
    });

    toastTimerId = setTimeout(() => {
      hideToast();
    }, 4200);
  }

  // トースト非表示
  function hideToast() {
    clearTimeout(toastTimerId);
    clearTimeout(toastHideTimerId);
    toast.classList.remove('is-visible');
    toastHideTimerId = setTimeout(() => {
      toast.hidden = true;
      lastCompletedId = null;
      lastSpawnedTaskId = null;
      lastCompletedLink = null;
    }, 220);
  }

  // --- イベント登録 ---
  taskInput.addEventListener('compositionstart', () => {
    isComposing = true;
  });

  taskInput.addEventListener('compositionend', () => {
    isComposing = false;
  });

  taskInput.addEventListener('keydown', (e) => {
    // 日本語IME変換確定のEnterでは送信しない
    if (e.key === 'Enter' && (isComposing || e.isComposing || e.keyCode === 229)) {
      e.preventDefault();
    }
  });

  taskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (isComposing) return;
    addTask(taskInput.value);
  });

  tasksTab.addEventListener('click', () => setSelectedTab('tasks'));
  goalsTab.addEventListener('click', () => setSelectedTab('goals'));

  bindGoalInputForm(bigGoalForm, bigGoalInput, (title) => {
    goals.bigGoals.push({
      id: generateId(),
      title,
      collapsed: false,
      midGoals: []
    });
    saveGoals();
    renderGoals();
    bigGoalInput.value = '';
  });

  bindGoalInputForm(wishlistForm, wishlistInput, (title) => {
    goals.wishlist.push({ id: generateId(), title, done: false });
    saveGoals();
    renderGoals();
    wishlistInput.value = '';
  });

  wishlistToggle.addEventListener('click', () => {
    goals.wishlistCollapsed = !goals.wishlistCollapsed;
    saveGoals();
    renderGoals();
  });

  completedToggle.addEventListener('click', () => {
    isCompletedOpen = !isCompletedOpen;
    completedToggle.setAttribute('aria-expanded', String(isCompletedOpen));
    completedPanel.hidden = !isCompletedOpen;
  });

  clearHistoryBtn.addEventListener('click', () => {
    clearCompletedHistory();
  });

  toastUndoBtn.addEventListener('click', () => {
    if (!lastCompletedId) return;
    const targetId = lastCompletedId;
    const undoInfo = {
      spawnedTaskId: lastSpawnedTaskId,
      sourceGoalType: lastCompletedLink && lastCompletedLink.sourceGoalType,
      sourceGoalId: lastCompletedLink && lastCompletedLink.sourceGoalId,
      sourceLabel: lastCompletedLink && lastCompletedLink.sourceLabel
    };
    hideToast();
    restoreTask(targetId, undoInfo);
  });

  // 初期化
  loadCollapsedSections();
  loadTasks();
  loadGoals();
  loadSelectedTab();
  setSelectedTab(selectedTab);
  render();
})();
