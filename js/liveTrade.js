'use strict';

(() => {
  const GEN_LABELS = { '2': '2期生', '3': '3期生', '4': '4期生' };

  const state = {
    mode: 'lineup',
    selectedMembers: new Set(),
    selectedSeries: new Set(),
    selectedPoses: new Set(),
    wantMembers: new Set(),
    wantSeries: new Set(),
    wantFeatures: new Set(),
    wantPoses: new Set(),
    wantMemo: ''
  };

  function ensureStore() {
    if (!db.liveTradeConfig || typeof db.liveTradeConfig !== 'object') {
      db.liveTradeConfig = {};
    }
    if (!db.liveTradeWants || typeof db.liveTradeWants !== 'object') {
      db.liveTradeWants = {
        members: [],
        series: [],
        features: [],
        poses: [],
        memo: ''
      };
    }
  }

  function getActiveGenerations() {
    const known = new Set(members.map((m) => m.name));
    const gens = [];
    for (const key of Object.keys(photoMemberGenerations)) {
      const names = (photoMemberGenerations[key] || [])
        .filter((name) => known.has(name) && Array.isArray(photoCatalogSource[name]))
        .sort((a, b) => a.localeCompare(b, 'ja'));
      if (names.length) {
        gens.push({ label: GEN_LABELS[key] || `${key}期生`, names });
      }
    }
    return gens;
  }

  function getAllSeries() {
    const set = new Set();
    for (const gen of getActiveGenerations()) {
      for (const name of gen.names) {
        for (const s of photoCatalogSource[name] || []) {
          if (s && s.trim()) set.add(s.trim());
        }
      }
    }
    return [...set];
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
    return { cuts: 4, features: ['', ''] };
  }

  function poseKey(pose, featureName) {
    return featureName ? `${featureName}｜${pose}` : pose;
  }

  function buildOwnedMap() {
    const map = new Map();
    for (const p of db.photos) {
      if (p.inventory !== 'collection') continue;
      const key = `${p.member || ''}\0${p.series || ''}\0${p.pose || ''}`;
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

  function updateOwnedCount(member, series, poseStr, delta) {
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
      renderLiveTrade();
    } catch {
      rec.count = prev;
      rec.status = prev > 0 ? '所持' : '未所持';
      toast('保存できませんでした');
    }
  }

  function saveWantsToDb() {
    ensureStore();
    db.liveTradeWants = {
      members: [...state.wantMembers],
      series: [...state.wantSeries],
      features: [...state.wantFeatures],
      poses: [...state.wantPoses],
      memo: state.wantMemo
    };
    try {
      save();
    } catch {
      toast('求の保存に失敗しました');
    }
  }

  function loadWantsFromDb() {
    ensureStore();
    const w = db.liveTradeWants;
    state.wantMembers = new Set(Array.isArray(w.members) ? w.members : []);
    state.wantSeries = new Set(Array.isArray(w.series) ? w.series : []);
    state.wantFeatures = new Set(Array.isArray(w.features) ? w.features : []);
    state.wantPoses = new Set(Array.isArray(w.poses) ? w.poses : []);
    state.wantMemo = typeof w.memo === 'string' ? w.memo : '';
  }

  function getConfiguredFeatures() {
    ensureStore();
    const set = new Set();
    Object.values(db.liveTradeConfig).forEach((cfg) => {
      if (cfg?.cuts === 8 && Array.isArray(cfg.features)) {
        cfg.features.forEach((f) => {
          if (f && f.trim()) set.add(f.trim());
        });
      }
    });
    return [...set];
  }

  function toggleSet(set, value) {
    if (set.has(value)) set.delete(value);
    else set.add(value);
  }

  function renderCutRow(ownedMap, member, series, poseLabel, poseValue) {
    const cnt = ownedMap.get(`${member}\0${series}\0${poseValue}`) || 0;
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
    const allSeries = getAllSeries();

    const seriesChips = `
      <button
        type="button"
        class="lt-chip ${state.selectedSeries.size === 0 ? 'is-selected' : ''}"
        data-lt-series-all
      >全体</button>
      ${allSeries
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
            <div class="lt-member-gen">${escapeHtml(g.label)}</div>
            ${g.names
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

    const cards = [];
    for (const member of targetMembers) {
      const list = (photoCatalogSource[member] || []).filter((s) =>
        state.selectedSeries.size ? state.selectedSeries.has(s) : true
      );
      for (let i = list.length - 1; i >= 0; i--) {
        const series = list[i];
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
                  if ((ownedMap.get(`${member}\0${series}\0${pKey}`) || 0) > 0) {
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
              if ((ownedMap.get(`${member}\0${series}\0${pose}`) || 0) > 0) {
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
    const allSeries = getAllSeries();
    const features = getConfiguredFeatures();

    const makeChips = (items, selectedSet, attr) =>
      items
        .map(
          (val) => `
            <button
              type="button"
              class="lt-chip ${selectedSet.has(val) ? 'is-selected' : ''}"
              ${attr}="${escapeHtml(val)}"
            >${escapeHtml(val)}</button>
          `
        )
        .join('');

    const tags = (set) =>
      [...set]
        .map((v) => `<span class="lt-sketchbook-tag">${escapeHtml(v)}</span>`)
        .join('');

    return `
      <section class="lt-sketchbook" aria-label="相手に見せる求カード">
        <div class="lt-sketchbook-head">求（さがしています）</div>
        ${
          state.wantMembers.size
            ? `<div class="lt-sketchbook-row"><span>メンバー：</span>${tags(state.wantMembers)}</div>`
            : ''
        }
        ${
          state.wantSeries.size
            ? `<div class="lt-sketchbook-row"><span>種類：</span>${tags(state.wantSeries)}</div>`
            : ''
        }
        ${
          state.wantFeatures.size
            ? `<div class="lt-sketchbook-row"><span>特徴：</span>${tags(state.wantFeatures)}</div>`
            : ''
        }
        ${
          state.wantPoses.size
            ? `<div class="lt-sketchbook-row"><span>ポーズ：</span>${tags(state.wantPoses)}</div>`
            : ''
        }
        ${
          state.wantMemo.trim()
            ? `<div class="lt-sketchbook-memo">${escapeHtml(state.wantMemo.trim())}</div>`
            : ''
        }
        ${
          !state.wantMembers.size &&
          !state.wantSeries.size &&
          !state.wantFeatures.size &&
          !state.wantPoses.size &&
          !state.wantMemo.trim()
            ? `<div style="color:#666;font-weight:700;">下の条件をタップすると、ここに大きく表示されます。</div>`
            : ''
        }
      </section>

      <div class="lt-want-editor">
        <div class="live-trade-filter-row">
          <span class="live-trade-filter-label">メンバー</span>
          <div class="live-trade-chips">
            ${makeChips(
              gens.flatMap((g) => g.names),
              state.wantMembers,
              'data-lt-want-member'
            )}
          </div>
        </div>
        <div class="live-trade-filter-row">
          <span class="live-trade-filter-label">種類</span>
          <div class="live-trade-chips">
            ${makeChips(allSeries, state.wantSeries, 'data-lt-want-series')}
          </div>
        </div>
        ${
          features.length
            ? `
              <div class="live-trade-filter-row">
                <span class="live-trade-filter-label">特徴</span>
                <div class="live-trade-chips">
                  ${makeChips(features, state.wantFeatures, 'data-lt-want-feature')}
                </div>
              </div>
            `
            : ''
        }
        <div class="live-trade-filter-row">
          <span class="live-trade-filter-label">ポーズ</span>
          <div class="live-trade-chips">
            ${makeChips(standardPhotoPoses, state.wantPoses, 'data-lt-want-pose')}
          </div>
        </div>
        <div class="live-trade-filter-row">
          <span class="live-trade-filter-label">メモ</span>
          <textarea
            id="ltWantMemo"
            class="lt-want-memo"
            placeholder="例：コンプまであとヨリだけ／同種優先など"
          >${escapeHtml(state.wantMemo)}</textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;">
          <button type="button" class="secondary" id="ltWantClear">求をクリア</button>
        </div>
      </div>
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

    const memo = $('#ltWantMemo');
    if (memo) {
      memo.addEventListener('input', () => {
        state.wantMemo = memo.value;
        saveWantsToDb();
        const box = root.querySelector('.lt-sketchbook-memo');
        if (box) {
          box.textContent = memo.value.trim();
        }
      });
    }
  }

  function initLiveTrade() {
    const root = $('#liveTradeRoot');
    if (!root || root.dataset.ready) return;
    root.dataset.ready = 'true';

    loadWantsFromDb();

    root.addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn || !root.contains(btn)) return;

      if (btn.dataset.ltMode) {
        state.mode = btn.dataset.ltMode;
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
        updateOwnedCount(
          btn.dataset.member,
          btn.dataset.series,
          btn.dataset.pose,
          Number(btn.dataset.ltDelta)
        );
        return;
      }
      if (btn.hasAttribute('data-lt-config')) {
        editSeriesConfig(btn.dataset.ltConfig);
        return;
      }
      if (btn.hasAttribute('data-lt-want-member')) {
        toggleSet(state.wantMembers, btn.dataset.ltWantMember);
        saveWantsToDb();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-want-series')) {
        toggleSet(state.wantSeries, btn.dataset.ltWantSeries);
        saveWantsToDb();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-want-feature')) {
        toggleSet(state.wantFeatures, btn.dataset.ltWantFeature);
        saveWantsToDb();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-want-pose')) {
        toggleSet(state.wantPoses, btn.dataset.ltWantPose);
        saveWantsToDb();
        renderLiveTrade();
        return;
      }
      if (btn.id === 'ltWantClear') {
        state.wantMembers.clear();
        state.wantSeries.clear();
        state.wantFeatures.clear();
        state.wantPoses.clear();
        state.wantMemo = '';
        saveWantsToDb();
        renderLiveTrade();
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
