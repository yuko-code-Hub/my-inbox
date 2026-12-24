(() => {
  // localStorage の保存キー
  const STORAGE_KEYS = {
    tasks: 'minimal_inbox_tasks_v1',
    initialized: 'minimal_inbox_initialized_v1'
  };

  // 初回のみ投入するサンプルタスク
  const SAMPLE_TASKS = [
    '思いついたことを上からポイッと追加する',
    'このタスクの消化ボタンを押してみる'
  ];

  // 要素参照
  const taskForm = document.getElementById('taskForm');
  const taskInput = document.getElementById('taskInput');
  const taskList = document.getElementById('taskList');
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
          isMust: false
        }));
        localStorage.setItem(STORAGE_KEYS.initialized, 'true');
        saveTasks();
        return;
      }

      if (raw) {
        const parsed = JSON.parse(raw);
        tasks = Array.isArray(parsed)
          ? parsed.map((task) => ({ ...task, isMust: task.isMust === true }))
          : [];
      } else {
        tasks = [];
      }
    } catch (err) {
      console.error('データの読み込みに失敗しました:', err);
      tasks = [];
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
    const sortedActiveTasks = [
      ...activeTasks.filter((task) => task.isMust),
      ...activeTasks.filter((task) => !task.isMust)
    ];
    const completedTasks = tasks
      .filter((t) => t.completedAt !== null)
      .sort((a, b) => b.completedAt - a.completedAt);
    const todayDoneCount = completedTasks.filter((t) => isToday(t.completedAt)).length;

    // カウンター更新
    remainingCountEl.textContent = String(sortedActiveTasks.length);
    todayDoneCountEl.textContent = String(todayDoneCount);
    completedCountEl.textContent = String(completedTasks.length);

    // 未消化タスクリスト描画
    taskList.innerHTML = '';
    if (sortedActiveTasks.length === 0) {
      emptyState.hidden = false;
    } else {
      emptyState.hidden = true;
      sortedActiveTasks.forEach((task) => {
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

        const textSpan = document.createElement('span');
        textSpan.className = 'task-text';
        textSpan.textContent = task.text;

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'complete-btn';
        doneBtn.setAttribute('aria-label', `「${task.text}」を消化`);
        doneBtn.appendChild(createCheckIcon());

        const btnLabel = document.createElement('span');
        btnLabel.textContent = '消化';
        doneBtn.appendChild(btnLabel);

        doneBtn.addEventListener('click', () => completeTask(task.id, li));

        li.appendChild(mustBtn);
        li.appendChild(textSpan);
        li.appendChild(doneBtn);
        taskList.appendChild(li);
      });
    }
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

  // タスク追加（先頭に挿入）
  function addTask(rawText) {
    const text = rawText.trim();
    if (!text) return;

    const newTask = {
      id: generateId(),
      text,
      createdAt: Date.now(),
      completedAt: null,
      isMust: false
    };

    tasks.unshift(newTask);
    latestAddedId = newTask.id;
    saveTasks();
    render();
    taskInput.value = '';
    taskInput.focus();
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
  loadTasks();
  render();
})();
