'use strict';

(() => {
  const GEN_LABELS = { '2': '2期生', '3': '3期生', '4': '4期生' };

  const state = {
    mode: 'lineup',
    editingWant: false,
    pastQuery: '',
    selectedMembers: new Set(),
    selectedSeries: new Set(),
    selectedPoses: new Set(),
    wantItems: [],
    wantDraftMember: '',
    wantDraftSeries: '',
    wantDraftPoses: new Set(),
    wantDraftFree: ''
  };

  function ensureStore() {
    if (!db.liveTradeConfig || typeof db.liveTradeConfig !== 'object') {
      db.liveTradeConfig = {};
    }
    if (!Array.isArray(db.liveTradeWantItems)) {
      db.liveTradeWantItems = [];
    }
  }

  function getLatestEntries() {
    const list = Array.isArray(window.liveTradeLatest) ? window.liveTradeLatest : [];
    return list
      .filter((item) => item && typeof item.series === 'string' && item.series.trim())
      .map((item) => ({
        series: item.series.trim(),
        cuts: item.cuts === 8 ? 8 : 4,
        features:
          Array.isArray(item.features) && item.features.length === 2
            ? [String(item.features[0] || ''), String(item.features[1] || '')]
            : ['', '']
      }));
  }

  function getLatestMap() {
    const map = new Map();
    for (const item of getLatestEntries()) {
      map.set(item.series, item);
    }
    return map;
  }

  function getFavoriteSet() {
    const list = Array.isArray(db.profile?.members)
      ? db.profile.members
      : db.profile?.name
        ? [db.profile.name]
        : [];
    return new Set(list);
  }

  function getSortKey(memberObj, fallbackName) {
    if (!memberObj) return fallbackName;
    return (
      memberObj.kana ||
      memberObj.yomi ||
      memberObj.furigana ||
      memberObj.reading ||
      fallbackName
    );
  }

  function getActiveGenerations() {
    const memberMap = new Map(members.map((m) => [m.name, m]));
    const favs = getFavoriteSet();
    const favNames = [];
    const gens = [];

    for (const key of Object.keys(photoMemberGenerations)) {
      const sorted = (photoMemberGenerations[key] || [])
        .filter((name) => memberMap.has(name) && Array.isArray(photoCatalogSource[name]))
        .sort((a, b) =>
          getSortKey(memberMap.get(a), a).localeCompare(
            getSortKey(memberMap.get(b), b),
            'ja'
          )
        );

      const normals = [];
      for (const name of sorted) {
        if (favs.has(name)) favNames.push(name);
        else normals.push(name);
      }

      if (normals.length) {
        gens.push({ label: GEN_LABELS[key] || `${key}期生`, names: normals });
      }
    }

    if (favNames.length) {
      gens.unshift({ label: '推しメン', names: favNames });
    }

    return gens;
  }

  function getAllSeriesNames() {
    const set = new Set(getLatestEntries().map((e) => e.series));
    for (const gen of getActiveGenerations()) {
      for (const name of gen.names) {
        for (const s of photoCatalogSource[name] || []) {
          if (s && s.trim()) set.add(s.trim());
        }
      }
    }
    return [...set];
  }

  function getSeriesList() {
    const latestNames = getLatestEntries().map((e) => e.series);
    const q = state.pastQuery.trim().toLowerCase();
    if (!q) return latestNames;
    return getAllSeriesNames().filter((s) => s.toLowerCase().includes(q));
  }

  function getSeriesConfig(seriesName) {
    ensureStore();
    const cfg = db.liveTradeConfig[seriesName];
    if (cfg && (cfg.cuts === 4 || cfg.cuts === 8)) {
      return {
        cuts: cfg.cuts,
        features:
          Array.isArray(cfg.features) && cfg.features.length === 2
            ? cfg.features
            : ['', '']
      };
    }
    const latest = getLatestMap().get(seriesName);
    if (latest) {
      return { cuts: latest.cuts, features: latest.features };
    }
    return { cuts: 4, features: ['', ''] };
  }

  function poseKey(pose, featureName) {
    return featureName ? `${featureName}｜${pose}` : pose;
  }

  function buildOwnedMap() {
    const map = new Map();
    for (const p of db.photos) {
      if (p.inventory !== 'collection') continue;
      const key = `${p.member || ''}||${p.series || ''}||${p.pose || ''}`;
      map.set(key, (map.get(key) || 0) + photoCount(p));
    }
    return map;
  }

  function findOwnedRecord(member, series, poseStr) {
    return db.photos.find(
      (p) =>
        p.inventory === 'collection' &&
        (p.member || '') === member &&
        (p.series || '') === series &&
        (p.pose || '') === poseStr
    );
  }

  function updateOwnedCount(btn, delta) {
    const member = btn.dataset.member;
    const series = btn.dataset.series;
    const poseStr = btn.dataset.pose;

    let rec = findOwnedRecord(member, series, poseStr);
    if (!rec) {
      if (delta <= 0) return;
      rec = {
        id: crypto.randomUUID(),
        inventory: 'collection',
        member,
        series,
        pose: poseStr,
        category: /封入$/.test(series) ? 'CD封入' : '公式ランダム',
        count: 0,
        status: '未所持',
        favorite: false
      };
      db.photos.push(rec);
    }

    const prev = photoCount(rec);
    const next = Math.min(99999, Math.max(0, prev + delta));
    rec.count = next;
    rec.status = next > 0 ? '所持' : '未所持';

    try {
      save();
    } catch {
      rec.count = prev;
      rec.status = prev > 0 ? '所持' : '未所持';
      toast('保存できませんでした');
      return;
    }

    const row = btn.closest('.lt-cut-row');
    if (row) {
      row.classList.toggle('is-owned', next > 0);
      const badge = row.querySelector('.lt-count-badge');
      if (badge) badge.textContent = `×${next}`;
      const minus = row.querySelector('[data-lt-delta="-1"]');
      if (minus) minus.disabled = next === 0;
    }

    const card = btn.closest('.lt-card');
    if (card) {
      card.classList.toggle('is-owned-card', Boolean(card.querySelector('.lt-cut-row.is-owned')));
    }
  }

  function saveWantItems() {
    ensureStore();
    db.liveTradeWantItems = state.wantItems.slice();
    try {
      save();
    } catch {
      toast('求の保存に失敗しました');
    }
  }

  function loadWantItems() {
    ensureStore();
    state.wantItems = Array.isArray(db.liveTradeWantItems)
      ? db.liveTradeWantItems.filter((item) => item && typeof item.text === 'string')
      : [];
  }

  function addWantItem(text) {
    const clean = text.trim();
    if (!clean) return;
    state.wantItems.push({ id: crypto.randomUUID(), text: clean });
    saveWantItems();
    renderLiveTrade();
  }

  function toggleSet(set, value) {
    if (set.has(value)) set.delete(value);
    else set.add(value);
  }

  function renderCutRow(ownedMap, member, series, poseLabel, poseValue) {
    const cnt = ownedMap.get(`${member}||${series}||${poseValue}`) || 0;
    return `
      <div class="lt-cut-row ${cnt > 0 ? 'is-owned' : ''}">
        <span class="lt-cut-pose">${escapeHtml(poseLabel)}</span>
        <div class="lt-counter">
          <button
            type="button"
            class="lt-counter-btn"
            data-lt-delta="-1"
            data-member="${escapeHtml(member)}"
            data-series="${escapeHtml(series)}"
            data-pose="${escapeHtml(poseValue)}"
            aria-label="${escapeHtml(member)} ${escapeHtml(series)} ${escapeHtml(poseLabel)}を減らす"
            ${cnt === 0 ? 'disabled' : ''}
          >−</button>
          <span class="lt-count-badge">×${cnt}</span>
          <button
            type="button"
            class="lt-counter-btn"
            data-lt-delta="1"
            data-member="${escapeHtml(member)}"
            data-series="${escapeHtml(series)}"
            data-pose="${escapeHtml(poseValue)}"
            aria-label="${escapeHtml(member)} ${escapeHtml(series)} ${escapeHtml(poseLabel)}を増やす"
          >＋</button>
        </div>
      </div>
    `;
  }

  function renderLineupView() {
    const gens = getActiveGenerations();
    const allSeries = getAllSeriesNames();
    const visibleSeries = getSeriesList();
    const hasPastQuery = state.pastQuery.trim().length > 0;

    const datalistOptions = allSeries
      .map((s) => `<option value="${escapeHtml(s)}"></option>`)
      .join('');

    const seriesChips = `
      <button
        type="button"
        class="lt-chip ${state.selectedSeries.size === 0 ? 'is-selected' : ''}"
        data-lt-series-all
      >全体</button>
      ${visibleSeries
        .map(
          (s) => `
            <button
              type="button"
              class="lt-chip ${state.selectedSeries.has(s) ? 'is-selected' : ''}"
              data-lt-series="${escapeHtml(s)}"
            >${escapeHtml(s)}</button>
          `
        )
        .join('')}
    `;

    const poseChips = `
      <button
        type="button"
        class="lt-chip ${state.selectedPoses.size === 0 ? 'is-selected' : ''}"
        data-lt-pose-all
      >全体</button>
      ${standardPhotoPoses
        .map(
          (p) => `
            <button
              type="button"
              class="lt-chip ${state.selectedPoses.has(p) ? 'is-selected' : ''}"
              data-lt-pose="${escapeHtml(p)}"
            >${escapeHtml(p)}</button>
          `
        )
        .join('')}
    `;

    const memberSidebar = `
      <button
        type="button"
        class="lt-member-btn ${state.selectedMembers.size === 0 ? 'is-selected' : ''}"
        data-lt-member-all
      >全員</button>
      ${gens
        .map(
          (g) => `
            <div class="lt-member-gen">${escapeHtml(g.label)}</div>${g.names
              .map(
                (name) => `
                  <button
                    type="button"
                    class="lt-member-btn ${state.selectedMembers.has(name) ? 'is-selected' : ''}"
                    data-lt-member="${escapeHtml(name)}"
                  >${escapeHtml(name)}</button>
                `
              )
              .join('')}
          `
        )
        .join('')}
    `;

    const ownedMap = buildOwnedMap();
    const activeMemberList = gens.flatMap((g) => g.names);
    const targetMembers = state.selectedMembers.size
      ? activeMemberList.filter((m) => state.selectedMembers.has(m))
      : activeMemberList;

    const targetPoses = state.selectedPoses.size
      ? standardPhotoPoses.filter((p) => state.selectedPoses.has(p))
      : standardPhotoPoses;

    const targetSeries = state.selectedSeries.size
      ? visibleSeries.filter((s) => state.selectedSeries.has(s))
      : visibleSeries;

    const latestMap = getLatestMap();
    const cards = [];
    for (const member of targetMembers) {
      const catalogSet = new Set(photoCatalogSource[member] || []);
      for (const series of targetSeries) {
        if (hasPastQuery && !latestMap.has(series) && !catalogSet.has(series)) {
          continue;
        }
        const cfg = getSeriesConfig(series);
        let ownedAny = false;
        let cutsHtml = '';

        if (cfg.cuts === 8) {
          cutsHtml = cfg.features
            .map((feat, idx) => {
              const label = feat.trim() || `特徴${idx + 1}`;
              const rows = targetPoses
                .map((pose) => {
                  const pKey = poseKey(pose, label);
                  if ((ownedMap.get(`${member}||${series}||${pKey}`) || 0) > 0) {
                    ownedAny = true;
                  }
                  return renderCutRow(ownedMap, member, series, pose, pKey);
                })
                .join('');
              return `
                <div class="lt-feature-group">
                  <div class="lt-feature-title">${escapeHtml(label)}</div>
                  ${rows}
                </div>
              `;
            })
            .join('');
        } else {
          cutsHtml = targetPoses
            .map((pose) => {
              if ((ownedMap.get(`${member}||${series}||${pose}`) || 0) > 0) {
                ownedAny = true;
              }
              return renderCutRow(ownedMap, member, series, pose, pose);
            })
            .join('');
        }

        cards.push(`
          <article class="lt-card ${ownedAny ? 'is-owned-card' : ''}">
            <div class="lt-card-head">
              <div>
                <div class="lt-card-member">${escapeHtml(member)}</div>
                <div class="lt-card-series">${escapeHtml(series)}</div>
              </div>
              <button
                type="button"
                class="lt-chip"
                data-lt-config="${escapeHtml(series)}"
                title="4カット/8カット・特徴名を設定"
              >${cfg.cuts}種</button>
            </div>
            <div class="lt-card-meta">
              ${
                cfg.cuts === 8
                  ? cfg.features
                      .map(
                        (f, idx) =>
                          `<span class="lt-badge lt-badge-feature">${escapeHtml(f.trim() || `特徴${idx + 1}`)}</span>`
                      )
                      .join('')
                  : ''
              }
            </div>
            <div class="lt-cut-list">${cutsHtml}</div>
          </article>
        `);
      }
    }

    return `
      <div class="live-trade-filters">
        <div class="live-trade-filter-row">
          <span class="live-trade-filter-label">過去検索</span>
          <div class="live-trade-chips">
            <input
              type="search"
              id="ltPastSearch"
              list="ltPastSeriesList"
              placeholder="過去シリーズ名で検索"
              value="${escapeHtml(state.pastQuery)}"
            >
            <datalist id="ltPastSeriesList">${datalistOptions}</datalist>
            ${
              hasPastQuery
                ? `<button type="button" class="lt-chip" data-lt-past-clear>クリア</button>`
                : ''
            }
          </div>
        </div>
        <div class="live-trade-filter-row">
          <span class="live-trade-filter-label">種類</span>
          <div class="live-trade-chips">${seriesChips}</div>
        </div>
        <div class="live-trade-filter-row">
          <span class="live-trade-filter-label">ポーズ</span>
          <div class="live-trade-chips">${poseChips}</div>
        </div>
      </div>

      <div class="live-trade-board">
        <aside class="live-trade-members" aria-label="メンバー絞り込み">
          ${memberSidebar}
        </aside>
        <div class="live-trade-grid">
          ${cards.join('') || empty('条件に合う生写真がありません')}
        </div>
      </div>
    `;
  }

  function renderWantView() {
    const gens = getActiveGenerations();
    const memberOptions = gens
      .flatMap((g) => g.names)
      .map((name) => `<option value="${escapeHtml(name)}"></option>`)
      .join('');

    const seriesOptions = getAllSeriesNames()
      .map((s) => `<option value="${escapeHtml(s)}"></option>`)
      .join('');

    const poseChips = standardPhotoPoses
      .map(
        (p) => `
          <button
            type="button"
            class="lt-chip ${state.wantDraftPoses.has(p) ? 'is-selected' : ''}"
            data-lt-want-draft-pose="${escapeHtml(p)}"
          >${escapeHtml(p)}</button>
        `
      )
      .join('');

    const listHtml = state.wantItems.length
      ? state.wantItems
          .map(
            (item) => `
              <li class="lt-want-item">
                <span class="lt-want-item-text">${escapeHtml(item.text)}</span>
                ${
                  state.editingWant
                    ? `<button type="button" class="lt-chip" data-lt-want-remove="${escapeHtml(item.id)}">削除</button>`
                    : ''
                }
              </li>
            `
          )
          .join('')
      : `<div class="lt-sketchbook-empty">「条件を編集」から求を追加してください</div>`;

    const editorHtml = state.editingWant
      ? `
        <div class="lt-want-editor">
          <div class="lt-want-form-row">
            <input
              type="search"
              id="ltWantMember"
              class="lt-input"
              list="ltWantMemberList"
              placeholder="メンバーを検索・入力"
              value="${escapeHtml(state.wantDraftMember)}"
            >
            <datalist id="ltWantMemberList">${memberOptions}</datalist>
            <input
              type="search"
              id="ltWantSeries"
              class="lt-input lt-input-free"
              list="ltWantSeriesList"
              placeholder="種類（シリーズ）を検索・入力"
              value="${escapeHtml(state.wantDraftSeries)}"
            >
            <datalist id="ltWantSeriesList">${seriesOptions}</datalist>
          </div>
          <div class="lt-want-form-row">
            <span class="live-trade-filter-label">ポーズ</span>
            <div class="live-trade-chips">${poseChips}</div>
            <button type="button" class="lt-chip is-selected" id="ltWantAddPreset">＋ 追加</button>
          </div>
          <div class="lt-want-form-row">
            <input
              type="text"
              id="ltWantFree"
              class="lt-input lt-input-free"
              placeholder="自由入力（例：同種優先／コンプ目的／その他）"
              value="${escapeHtml(state.wantDraftFree)}"
            >
            <button type="button" class="lt-chip is-selected" id="ltWantAddFree">＋ 自由入力を追加</button>
          </div>
          <div class="lt-want-actions">
            <button type="button" class="lt-chip" id="ltWantClear">すべて削除</button>
            <button type="button" class="lt-chip is-selected" data-lt-toggle-want-edit>この内容で見せる</button>
          </div>
        </div>
      `
      : '';

    return `
      <section class="lt-sketchbook ${state.editingWant ? '' : 'is-fullscreen'}" aria-label="相手に見せる求カード">
        <div class="lt-sketchbook-head">
          <span>求</span>
          <button
            type="button"
            class="lt-chip"
            data-lt-toggle-want-edit
          >${state.editingWant ? '閉じる' : '条件を編集'}</button>
        </div>
        <ul class="lt-want-list">${listHtml}</ul>
      </section>
      ${editorHtml}
    `;
  }

  function editSeriesConfig(seriesName) {
    const cfg = getSeriesConfig(seriesName);
    const cutsInput = prompt(
      `「${seriesName}」のカット数を入力してください（4 または 8）`,
      String(cfg.cuts)
    );
    if (cutsInput === null) return;
    const cuts = Number(cutsInput.trim()) === 8 ? 8 : 4;

    let features = ['', ''];
    if (cuts === 8) {
      const f1 = prompt('特徴名1を入力してください（例：衣装A / 笑顔）', cfg.features[0] || '');
      if (f1 === null) return;
      const f2 = prompt('特徴名2を入力してください（例：衣装B / クール）', cfg.features[1] || '');
      if (f2 === null) return;
      features = [f1.trim(), f2.trim()];
    }

    ensureStore();
    db.liveTradeConfig[seriesName] = { cuts, features };
    try {
      save();
      renderLiveTrade();
      toast('種類設定を保存しました');
    } catch {
      toast('設定を保存できませんでした');
    }
  }

  function renderLiveTrade() {
    const root = $('#liveTradeRoot');
    if (!root) return;

    const activeId = document.activeElement?.id;
    const selStart = activeId === 'ltPastSearch' ? document.activeElement.selectionStart : null;

    root.innerHTML = `
      <div class="live-trade-shell">
        <div class="live-trade-mode-switch" role="tablist" aria-label="現地トレード表示切替">
          <button
            type="button"
            class="live-trade-mode-btn ${state.mode === 'lineup' ? 'is-active' : ''}"
            data-lt-mode="lineup"
          >ラインナップ・枚数</button>
          <button
            type="button"
            class="live-trade-mode-btn ${state.mode === 'want' ? 'is-active' : ''}"
            data-lt-mode="want"
          >求を見せる</button>
        </div>
        ${state.mode === 'want' ? renderWantView() : renderLineupView()}
      </div>
    `;

    const pastSearch = $('#ltPastSearch');
    if (pastSearch) {
      pastSearch.addEventListener('input', () => {
        state.pastQuery = pastSearch.value;
        state.selectedSeries.clear();
        renderLiveTrade();
      });
      if (activeId === 'ltPastSearch') {
        pastSearch.focus();
        if (selStart !== null) pastSearch.setSelectionRange(selStart, selStart);
      }
    }

    const wantMember = $('#ltWantMember');
    if (wantMember) wantMember.addEventListener('input', () => (state.wantDraftMember = wantMember.value));
    const wantSeries = $('#ltWantSeries');
    if (wantSeries) wantSeries.addEventListener('input', () => (state.wantDraftSeries = wantSeries.value));
    const wantFree = $('#ltWantFree');
    if (wantFree) wantFree.addEventListener('input', () => (state.wantDraftFree = wantFree.value));
  }

  function initLiveTrade() {
    const root = $('#liveTradeRoot');
    if (!root || root.dataset.ready) return;
    root.dataset.ready = 'true';

    loadWantItems();

    root.addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn || !root.contains(btn)) return;

      if (btn.dataset.ltMode) {
        state.mode = btn.dataset.ltMode;
        if (state.mode === 'want') {
          state.editingWant = state.wantItems.length === 0;
        }
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-toggle-want-edit')) {
        state.editingWant = !state.editingWant;
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-want-draft-pose')) {
        toggleSet(state.wantDraftPoses, btn.dataset.ltWantDraftPose);
        renderLiveTrade();
        return;
      }
      if (btn.id === 'ltWantAddPreset') {
        const posesText = standardPhotoPoses
          .filter((p) => state.wantDraftPoses.has(p))
          .join('・');
        const parts = [state.wantDraftMember.trim(), state.wantDraftSeries.trim(), posesText].filter(Boolean);
        if (!parts.length) {
          toast('メンバー・種類・ポーズのいずれかを選んでください');
          return;
        }
        state.wantDraftPoses.clear();
        addWantItem(parts.join(' / '));
        return;
      }
      if (btn.id === 'ltWantAddFree') {
        if (!state.wantDraftFree.trim()) return;
        const text = state.wantDraftFree;
        state.wantDraftFree = '';
        addWantItem(text);
        return;
      }
      if (btn.hasAttribute('data-lt-want-remove')) {
        state.wantItems = state.wantItems.filter((item) => item.id !== btn.dataset.ltWantRemove);
        saveWantItems();
        renderLiveTrade();
        return;
      }
      if (btn.id === 'ltWantClear') {
        state.wantItems = [];
        saveWantItems();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-past-clear')) {
        state.pastQuery = '';
        state.selectedSeries.clear();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-member-all')) {
        state.selectedMembers.clear();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-series-all')) {
        state.selectedSeries.clear();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-pose-all')) {
        state.selectedPoses.clear();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-member')) {
        toggleSet(state.selectedMembers, btn.dataset.ltMember);
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-series')) {
        toggleSet(state.selectedSeries, btn.dataset.ltSeries);
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-pose')) {
        toggleSet(state.selectedPoses, btn.dataset.ltPose);
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-delta')) {
        updateOwnedCount(btn, Number(btn.dataset.ltDelta));
        return;
      }
      if (btn.hasAttribute('data-lt-config')) {
        editSeriesConfig(btn.dataset.ltConfig);
      }
    });

    document.addEventListener('pagechange', () => {
      if ($('#page-liveTrade')?.classList.contains('active')) {
        renderLiveTrade();
      }
    });
  }

  window.initLiveTrade = initLiveTrade;
  window.renderLiveTrade = renderLiveTrade;
})();
