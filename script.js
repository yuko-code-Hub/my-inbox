(() => {
  // localStorage の保存キー
  const STORAGE_KEYS = {
    tasks: 'minimal_inbox_tasks_v1',
    initialized: 'minimal_inbox_initialized_v1',
    sectionCollapsed: 'minimal_inbox_section_collapsed_v1'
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

  // アプリ状態
  let tasks = [];
  let isComposing = false;
  let isCompletedOpen = false;
  let lastCompletedId = null;
  let toastTimerId = null;
  let toastHideTimerId = null;
  let latestAddedId = null;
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
          dueDate: null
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
          if (task.isMust !== isMust || task.dueDate !== dueDate) {
            needsMigration = true;
          }
          return {
            ...task,
            isMust,
            dueDate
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
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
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
      dueDate: null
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
      target.completedAt = Date.now();
      lastCompletedId = target.id;
      saveTasks();
      render();
      showToast('消化しました');
    }, 320);
  }

  // 消化済みからInboxへ戻す
  function restoreTask(id) {
    const index = tasks.findIndex((t) => t.id === id);
    if (index === -1) return;

    const [restored] = tasks.splice(index, 1);
    restored.completedAt = null;
    tasks.unshift(restored);
    latestAddedId = restored.id;

    if (lastCompletedId === id) {
      hideToast();
    }

    saveTasks();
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
    hideToast();
    restoreTask(targetId);
  });

  // 初期化
  loadCollapsedSections();
  loadTasks();
  render();
})();
