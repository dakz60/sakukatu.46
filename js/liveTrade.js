'use strict';

(() => {
  const GEN_LABELS = { '2': '2期生', '3': '3期生', '4': '4期生' };

  const state = {
    mode: 'lineup',
    editingWant: false,
    editingWantId: null,
    editingWantType: null,
    pastQuery: '',
    statusFilter: 'all',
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

  function getAllPoseKeysForSeries(seriesName) {
    const cfg = getSeriesConfig(seriesName);
    if (cfg.cuts === 8) {
      return cfg.features.flatMap((feat, idx) => {
        const label = feat.trim() || `特徴${idx + 1}`;
        return standardPhotoPoses.map((pose) => poseKey(pose, label));
      });
    }
    return standardPhotoPoses.slice();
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

  function findRecord(inventory, member, series, poseStr) {
    return db.photos.find(
      (p) =>
        p.inventory === inventory &&
        (p.member || '') === member &&
        (p.series || '') === series &&
        (p.pose || '') === poseStr
    );
  }

  function updateOwnedCount(btn, delta) {
    const member = btn.dataset.member;
    const series = btn.dataset.series;
    const poseStr = btn.dataset.pose;

    let rec = findRecord('collection', member, series, poseStr);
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

    if (state.statusFilter !== 'all') {
      renderLiveTrade();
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

  function addCompForCard(member, series) {
    const poseValues = getAllPoseKeysForSeries(series);
    let added = 0;
    for (const poseStr of poseValues) {
      let rec = findRecord('collection', member, series, poseStr);
      if (!rec) {
        rec = {
          id: crypto.randomUUID(),
          inventory: 'collection',
          member,
          series,
          pose: poseStr,
          category: /封入$/.test(series) ? 'CD封入' : '公式ランダム',
          count: 1,
          status: '所持',
          favorite: false
        };
        db.photos.push(rec);
        added++;
      } else if (photoCount(rec) === 0) {
        rec.count = 1;
        rec.status = '所持';
        added++;
      }
    }

    if (added === 0) {
      toast('すでにコンプ済みです');
      return;
    }

    try {
      save();
      renderLiveTrade();
      toast(`${member}「${series}」をコンプ登録しました`);
    } catch {
      toast('保存できませんでした');
    }
  }

  function syncDuplicatesToOffer(member, series) {
    const ownedMap = buildOwnedMap();
    const poseValues = getAllPoseKeysForSeries(series);
    let synced = 0;

    for (const poseStr of poseValues) {
      const owned = ownedMap.get(`${member}||${series}||${poseStr}`) || 0;
      const surplus = Math.max(0, owned - 1);
      if (surplus <= 0) continue;

      let offerRec = findRecord('offer', member, series, poseStr);
      if (!offerRec) {
        offerRec = {
          id: crypto.randomUUID(),
          inventory: 'offer',
          member,
          series,
          pose: poseStr,
          category: /封入$/.test(series) ? 'CD封入' : '公式ランダム',
          count: surplus,
          status: '提供',
          favorite: false
        };
        db.photos.push(offerRec);
        synced++;
      } else if (photoCount(offerRec) !== surplus) {
        offerRec.count = surplus;
        offerRec.status = '提供';
        synced++;
      }
    }

    if (synced === 0) {
      toast('提供に反映するダブりはありません（反映済み含む）');
      return;
    }

    try {
      save();
      toast(`${member}「${series}」のダブりを${synced}カット提供に反映しました`);
    } catch {
      toast('保存できませんでした');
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
      ? db.liveTradeWantItems.filter((item) => item && typeof item.id === 'string')
      : [];
  }

  function resetWantEdit() {
    state.editingWantId = null;
    state.editingWantType = null;
    state.wantDraftMember = '';
    state.wantDraftSeries = '';
    state.wantDraftPoses.clear();
    state.wantDraftFree = '';
  }

  function startWantEdit(id) {
    const item = state.wantItems.find((w) => w.id === id);
    if (!item) return;

    state.editingWant = true;
    state.editingWantId = item.id;

    if (item.type === 'free' || !item.series) {
      state.editingWantType = 'free';
      state.wantDraftFree = item.text || '';
      state.wantDraftMember = '';
      state.wantDraftSeries = '';
      state.wantDraftPoses.clear();
    } else {
      state.editingWantType = 'preset';
      state.wantDraftMember = item.member || '';
      state.wantDraftSeries = item.series || '';
      state.wantDraftPoses = new Set(Array.isArray(item.poses) ? item.poses : []);
      state.wantDraftFree = '';
    }

    renderLiveTrade();
  }

  function addWantItem(data) {
    state.wantItems.push({
      id: crypto.randomUUID(),
      type: data.type,
      member: data.member || '',
      series: data.series || '',
      poses: Array.isArray(data.poses) ? data.poses : [],
      text: data.text || ''
    });
    saveWantItems();
    renderLiveTrade();
  }

  function updateWantItem(id, data) {
    const idx = state.wantItems.findIndex((item) => item.id === id);
    if (idx === -1) return;
    state.wantItems[idx] = {
      ...state.wantItems[idx],
      type: data.type,
      member: data.member || '',
      series: data.series || '',
      poses: Array.isArray(data.poses) ? data.poses : [],
      text: data.text || ''
    };
    saveWantItems();
    resetWantEdit();
    renderLiveTrade();
    toast('求を更新しました');
  }

  function toggleSet(set, value) {
    if (set.has(value)) set.delete(value);
    else set.add(value);
  }

  function renderSuggestList(id, items, query, target) {
    const q = (query || '').trim().toLowerCase();
    const matched = q
      ? items.filter((item) => item.toLowerCase().includes(q))
      : items.slice(0, 30);

    return `
      <div class="lt-suggest-menu" id="${id}" hidden>
        ${
          matched.length
            ? matched
                .slice(0, 30)
                .map(
                  (item) => `
                    <button
                      type="button"
                      class="lt-suggest-item"
                      data-lt-suggest-target="${target}"
                      data-lt-suggest-value="${escapeHtml(item)}"
                    >${escapeHtml(item)}</button>
                  `
                )
                .join('')
            : `<div class="lt-suggest-empty">候補がありません</div>`
        }
      </div>
    `;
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

    const statusChips = [
      ['all', 'すべて'],
      ['missing', '未所持のみ'],
      ['semi', 'あと1枚'],
      ['dup', 'ダブりあり']
    ]
      .map(
        ([val, label]) => `
          <button
            type="button"
            class="lt-chip ${state.statusFilter === val ? 'is-selected' : ''}"
            data-lt-status="${val}"
          >${label}</button>
        `
      )
      .join('');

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

    const targetSeries = state.selectedSeries.size
      ? visibleSeries.filter((s) => state.selectedSeries.has(s))
      : visibleSeries;

    const catalogSeriesSet = new Set();
    for (const m of activeMemberList) {
      for (const s of photoCatalogSource[m] || []) {
        catalogSeriesSet.add(s);
      }
    }

    const cards = [];
    for (const member of targetMembers) {
      const catalogSet = new Set(photoCatalogSource[member] || []);
      for (const series of targetSeries) {
        if (catalogSeriesSet.has(series) && !catalogSet.has(series)) {
          continue;
        }

        const allPoseKeys = getAllPoseKeysForSeries(series);
        const ownedTypes = allPoseKeys.filter(
          (pk) => (ownedMap.get(`${member}||${series}||${pk}`) || 0) > 0
        ).length;
        const hasDup = allPoseKeys.some(
          (pk) => (ownedMap.get(`${member}||${series}||${pk}`) || 0) >= 2
        );
        const isSemi = ownedTypes > 0 && ownedTypes === allPoseKeys.length - 1;
        const isMissing = ownedTypes === 0;

        if (state.statusFilter === 'missing' && !isMissing) continue;
        if (state.statusFilter === 'semi' && !isSemi) continue;
        if (state.statusFilter === 'dup' && !hasDup) continue;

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
                  <div class="lt-feature-head">
                    <span class="lt-feature-title">${escapeHtml(label)}</span>
                    <button
                      type="button"
                      class="lt-mini-btn"
                      data-lt-edit-features="${escapeHtml(series)}"
                    >特徴名編集</button>
                  </div>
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
              <div class="lt-card-actions">
                ${
                  hasDup
                    ? `<button
                        type="button"
                        class="lt-mini-btn"
                        data-lt-offer-member="${escapeHtml(member)}"
                        data-lt-offer-series="${escapeHtml(series)}"
                        title="2枚以上あるダブり分を提供リストへ反映"
                      >提供へ</button>`
                    : ''
                }
                <button
                  type="button"
                  class="lt-mini-btn lt-comp-btn"
                  data-lt-comp-member="${escapeHtml(member)}"
                  data-lt-comp-series="${escapeHtml(series)}"
                  title="未所持のカットをまとめて＋1枚登録"
                >コンプ</button>
                <button
                  type="button"
                  class="lt-mini-btn"
                  data-lt-config="${escapeHtml(series)}"
                  title="カット数・特徴名を変更"
                >${cfg.cuts}種</button>
              </div>
            </div>
            <div class="lt-cut-list">${cutsHtml}</div>
          </article>
        `);
      }
    }

    return `
      <div class="live-trade-filters">
        <div class="live-trade-filter-row lt-overflow-visible">
          <span class="live-trade-filter-label">過去検索</span>
          <div class="live-trade-chips">
            <div class="lt-suggest-wrap">
              <input
                type="search"
                id="ltPastSearch"
                autocomplete="off"
                placeholder="過去シリーズ名で検索"
                value="${escapeHtml(state.pastQuery)}"
              >
              ${renderSuggestList('ltPastSuggest', allSeries, state.pastQuery, 'past')}
            </div>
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
          <span class="live-trade-filter-label">状況</span>
          <div class="live-trade-chips">${statusChips}</div>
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

  function formatWantPoseTags(seriesName, poses) {
    const cfg = getSeriesConfig(seriesName);
    const list = Array.isArray(poses) ? poses : [];

    if (cfg.cuts === 8) {
      const f0 = cfg.features[0]?.trim() || '特徴1';
      const f1 = cfg.features[1]?.trim() || '特徴2';
      const f0All = standardPhotoPoses.map((p) => poseKey(p, f0));
      const f1All = standardPhotoPoses.map((p) => poseKey(p, f1));
      const hasF0All = f0All.every((k) => list.includes(k));
      const hasF1All = f1All.every((k) => list.includes(k));

      if (hasF0All && hasF1All) {
        return `<span class="lt-pose-tag is-comp">コンプ (8種)</span>`;
      }

      const tags = [];
      if (hasF0All) {
        tags.push(`<span class="lt-pose-tag is-comp">${escapeHtml(f0)}：コンプ</span>`);
      } else {
        for (const k of list) {
          if (k.startsWith(`${f0}｜`)) {
            tags.push(`<span class="lt-pose-tag">${escapeHtml(k)}</span>`);
          }
        }
      }
      if (hasF1All) {
        tags.push(`<span class="lt-pose-tag is-comp">${escapeHtml(f1)}：コンプ</span>`);
      } else {
        for (const k of list) {
          if (k.startsWith(`${f1}｜`)) {
            tags.push(`<span class="lt-pose-tag">${escapeHtml(k)}</span>`);
          }
        }
      }
      for (const k of list) {
        if (!k.startsWith(`${f0}｜`) && !k.startsWith(`${f1}｜`)) {
          tags.push(`<span class="lt-pose-tag">${escapeHtml(k)}</span>`);
        }
      }
      return tags.join('');
    }

    if (list.length >= standardPhotoPoses.length) {
      return `<span class="lt-pose-tag is-comp">コンプ (4種)</span>`;
    }
    return list.map((p) => `<span class="lt-pose-tag">${escapeHtml(p)}</span>`).join('');
  }

  function renderWantView() {
    const gens = getActiveGenerations();
    const allMembers = gens.flatMap((g) => g.names);
    const allSeries = getAllSeriesNames();

    const isEditingPreset = Boolean(state.editingWantId && state.editingWantType === 'preset');
    const isEditingFree = Boolean(state.editingWantId && state.editingWantType === 'free');

    const draftSeries = state.wantDraftSeries.trim();
    const draftCfg = draftSeries ? getSeriesConfig(draftSeries) : { cuts: 4, features: ['', ''] };

    let poseSelectorHtml = '';
    if (draftCfg.cuts === 8) {
      const f0 = draftCfg.features[0]?.trim() || '特徴1';
      const f1 = draftCfg.features[1]?.trim() || '特徴2';
      poseSelectorHtml = [f0, f1]
        .map((feat) => {
          const keys = standardPhotoPoses.map((p) => poseKey(p, feat));
          const allSelected = keys.every((k) => state.wantDraftPoses.has(k));
          const chips = standardPhotoPoses
            .map((p) => {
              const pKey = poseKey(p, feat);
              return `
                <button
                  type="button"
                  class="lt-chip ${state.wantDraftPoses.has(pKey) ? 'is-selected' : ''}"
                  data-lt-want-draft-pose="${escapeHtml(pKey)}"
                >${escapeHtml(p)}</button>
              `;
            })
            .join('');
          return `
            <div class="lt-want-form-row">
              <span class="live-trade-filter-label">${escapeHtml(feat)}</span>
              <div class="live-trade-chips">
                <button
                  type="button"
                  class="lt-chip ${allSelected ? 'is-selected' : ''}"
                  data-lt-want-draft-feat-all="${escapeHtml(feat)}"
                >4種</button>
                ${chips}
              </div>
            </div>
          `;
        })
        .join('');
      poseSelectorHtml += `
        <div class="lt-want-form-row">
          <button type="button" class="lt-chip is-selected" id="ltWantAddPreset">${isEditingPreset ? '更新する' : '＋ 追加'}</button>
          ${isEditingPreset ? `<button type="button" class="lt-chip" id="ltWantCancelEdit">編集キャンセル</button>` : ''}
        </div>
      `;
    } else {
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
      poseSelectorHtml = `
        <div class="lt-want-form-row">
          <span class="live-trade-filter-label">ポーズ</span>
          <div class="live-trade-chips">${poseChips}</div>
          <button type="button" class="lt-chip is-selected" id="ltWantAddPreset">${isEditingPreset ? '更新する' : '＋ 追加'}</button>
          ${isEditingPreset ? `<button type="button" class="lt-chip" id="ltWantCancelEdit">編集キャンセル</button>` : ''}
        </div>
      `;
    }

    const seriesGroups = new Map();
    const freeItems = [];

    for (const item of state.wantItems) {
      if (item.type === 'free' || !item.series) {
        freeItems.push(item);
        continue;
      }
      if (!seriesGroups.has(item.series)) {
        seriesGroups.set(item.series, []);
      }
      seriesGroups.get(item.series).push(item);
    }

    let boardHtml = '';

    if (seriesGroups.size === 0 && freeItems.length === 0) {
      boardHtml = `<div class="lt-sketchbook-empty">「条件を編集」から求を追加してください</div>`;
    } else {
      const groupsHtml = [];

      for (const [seriesName, items] of seriesGroups) {
        const rows = items
          .map(
            (item) => `
              <div class="lt-sketchbook-item-row ${state.editingWantId === item.id ? 'is-editing' : ''}">
                <span class="lt-sb-member">${escapeHtml(item.member)}</span>
                <span class="lt-sb-arrow">→</span>
                <div class="lt-sb-poses">${formatWantPoseTags(seriesName, item.poses)}</div>
                ${
                  state.editingWant
                    ? `<button type="button" class="lt-mini-btn" data-lt-want-edit="${escapeHtml(item.id)}">編集</button>
                       <button type="button" class="lt-mini-btn lt-del-btn" data-lt-want-remove="${escapeHtml(item.id)}">削除</button>`
                    : ''
                }
              </div>
            `
          )
          .join('');

        groupsHtml.push(`
          <div class="lt-sketchbook-group">
            <div class="lt-sketchbook-group-header">【${escapeHtml(seriesName)}】</div>
            <div class="lt-sketchbook-group-body">${rows}</div>
          </div>
        `);
      }

      if (freeItems.length) {
        const freeRows = freeItems
          .map(
            (item) => `
            <div class="lt-sketchbook-item-row is-free ${state.editingWantId === item.id ? 'is-editing' : ''}">
              <span class="lt-sb-free-text">${escapeHtml(item.text)}</span>
              ${
                state.editingWant
                  ? `<button type="button" class="lt-mini-btn" data-lt-want-edit="${escapeHtml(item.id)}">編集</button>
                     <button type="button" class="lt-mini-btn lt-del-btn" data-lt-want-remove="${escapeHtml(item.id)}">削除</button>`
                  : ''
              }
            </div>
          `
          )
          .join('');

        groupsHtml.push(`
          <div class="lt-sketchbook-group is-free-group">
            <div class="lt-sketchbook-group-body">${freeRows}</div>
          </div>
        `);
      }

      boardHtml = groupsHtml.join('');
    }

    const editorHtml = state.editingWant
      ? `
        <div class="lt-want-editor">
          <div class="lt-want-form-row">
            <div class="lt-suggest-wrap">
              <input
                type="search"
                id="ltWantMember"
                class="lt-input"
                autocomplete="off"
                placeholder="メンバーを検索・入力"
                value="${escapeHtml(state.wantDraftMember)}"
              >
              ${renderSuggestList('ltWantMemberSuggest', allMembers, state.wantDraftMember, 'wantMember')}
            </div>
            <div class="lt-suggest-wrap lt-suggest-grow">
              <input
                type="search"
                id="ltWantSeries"
                class="lt-input lt-input-free"
                autocomplete="off"
                placeholder="種類（シリーズ）を検索・入力"
                value="${escapeHtml(state.wantDraftSeries)}"
              >
              ${renderSuggestList('ltWantSeriesSuggest', allSeries, state.wantDraftSeries, 'wantSeries')}
            </div>
          </div>
          ${poseSelectorHtml}
          <div class="lt-want-form-row">
            <input
              type="text"
              id="ltWantFree"
              class="lt-input lt-input-free"
              placeholder="自由入力（例：同種優先／コンプ目的／その他）"
              value="${escapeHtml(state.wantDraftFree)}"
            >
            <button type="button" class="lt-chip is-selected" id="ltWantAddFree">${isEditingFree ? '自由入力を更新' : '＋ 自由入力を追加'}</button>
            ${isEditingFree ? `<button type="button" class="lt-chip" id="ltWantCancelEdit">編集キャンセル</button>` : ''}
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
        <div class="lt-sketchbook-content">${boardHtml}</div>
      </section>
      ${editorHtml}
    `;
  }

  function editFeaturesOnly(seriesName) {
    const cfg = getSeriesConfig(seriesName);
    const f1 = prompt(`「${seriesName}」の特徴名1`, cfg.features[0] || '');
    if (f1 === null) return;
    const f2 = prompt(`「${seriesName}」の特徴名2`, cfg.features[1] || '');
    if (f2 === null) return;

    ensureStore();
    db.liveTradeConfig[seriesName] = {
      cuts: 8,
      features: [f1.trim(), f2.trim()]
    };
    try {
      save();
      renderLiveTrade();
      toast('特徴名を保存しました');
    } catch {
      toast('保存できませんでした');
    }
  }

  function editSeriesConfig(seriesName) {
    const cfg = getSeriesConfig(seriesName);
    const cutsInput = prompt(`「${seriesName}」のカット数`, String(cfg.cuts));
    if (cutsInput === null) return;
    const cuts = Number(cutsInput.trim()) === 8 ? 8 : 4;

    let features = ['', ''];
    if (cuts === 8) {
      const f1 = prompt(`「${seriesName}」の特徴名1`, cfg.features[0] || '');
      if (f1 === null) return;
      const f2 = prompt(`「${seriesName}」の特徴名2`, cfg.features[1] || '');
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

  function bindSuggest(inputId, menuId, items, onPick) {
    const input = $(`#${inputId}`);
    const menu = $(`#${menuId}`);
    if (!input || !menu) return;

    const updateMenu = () => {
      const q = input.value.trim().toLowerCase();
      const matched = q
        ? items.filter((item) => item.toLowerCase().includes(q))
        : items.slice(0, 30);

      menu.innerHTML = matched.length
        ? matched
            .slice(0, 30)
            .map(
              (item) => `
                <button
                  type="button"
                  class="lt-suggest-item"
                  data-lt-suggest-value="${escapeHtml(item)}"
                >${escapeHtml(item)}</button>
              `
            )
            .join('')
        : `<div class="lt-suggest-empty">候補がありません</div>`;
    };

    input.addEventListener('focus', () => {
      updateMenu();
      menu.hidden = false;
    });

    input.addEventListener('input', () => {
      onPick(input.value, false);
      updateMenu();
      menu.hidden = false;
    });

    input.addEventListener('blur', () => {
      setTimeout(() => {
        menu.hidden = true;
      }, 150);
    });

    menu.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('.lt-suggest-item');
      if (!btn) return;
      e.preventDefault();
      const val = btn.dataset.ltSuggestValue || '';
      input.value = val;
      menu.hidden = true;
      onPick(val, true);
    });
  }

  function renderLiveTrade() {
    const root = $('#liveTradeRoot');
    if (!root) return;

    const activeId = document.activeElement?.id;
    const selStart =
      activeId === 'ltPastSearch' || activeId === 'ltWantMember' || activeId === 'ltWantSeries'
        ? document.activeElement.selectionStart
        : null;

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

    const allSeries = getAllSeriesNames();
    const allMembers = getActiveGenerations().flatMap((g) => g.names);

    bindSuggest('ltPastSearch', 'ltPastSuggest', allSeries, (val, picked) => {
      state.pastQuery = val;
      state.selectedSeries.clear();
      if (picked) renderLiveTrade();
    });

    bindSuggest('ltWantMember', 'ltWantMemberSuggest', allMembers, (val) => {
      state.wantDraftMember = val;
    });

    bindSuggest('ltWantSeries', 'ltWantSeriesSuggest', allSeries, (val, picked) => {
      state.wantDraftSeries = val;
      if (picked) {
        state.wantDraftPoses.clear();
        renderLiveTrade();
      }
    });

    const pastSearch = $('#ltPastSearch');
    if (pastSearch) {
      pastSearch.addEventListener('change', () => {
        state.pastQuery = pastSearch.value;
        state.selectedSeries.clear();
        renderLiveTrade();
      });
      pastSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          state.pastQuery = pastSearch.value;
          state.selectedSeries.clear();
          renderLiveTrade();
        }
      });
    }

    const wantFree = $('#ltWantFree');
    if (wantFree) {
      wantFree.addEventListener('input', () => {
        state.wantDraftFree = wantFree.value;
      });
    }

    if (activeId) {
      const el = $(`#${activeId}`);
      if (el) {
        el.focus();
        if (selStart !== null && typeof el.setSelectionRange === 'function') {
          el.setSelectionRange(selStart, selStart);
        }
      }
    }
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
        if (!state.editingWant) resetWantEdit();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-want-edit')) {
        startWantEdit(btn.dataset.ltWantEdit);
        return;
      }
      if (btn.id === 'ltWantCancelEdit') {
        resetWantEdit();
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-want-draft-feat-all')) {
        const feat = btn.dataset.ltWantDraftFeatAll;
        const keys = standardPhotoPoses.map((p) => poseKey(p, feat));
        const allSelected = keys.every((k) => state.wantDraftPoses.has(k));
        for (const k of keys) {
          if (allSelected) state.wantDraftPoses.delete(k);
          else state.wantDraftPoses.add(k);
        }
        renderLiveTrade();
        return;
      }
      if (btn.hasAttribute('data-lt-want-draft-pose')) {
        toggleSet(state.wantDraftPoses, btn.dataset.ltWantDraftPose);
        renderLiveTrade();
        return;
      }
      if (btn.id === 'ltWantAddPreset') {
        const member = state.wantDraftMember.trim();
        const series = state.wantDraftSeries.trim();
        const allKeys = series ? getAllPoseKeysForSeries(series) : standardPhotoPoses;
        const poses = allKeys.filter((k) => state.wantDraftPoses.has(k));

        if (!member && !series) {
          toast('メンバーまたは種類を入力してください');
          return;
        }

        if (state.editingWantId && state.editingWantType === 'preset') {
          updateWantItem(state.editingWantId, {
            type: 'preset',
            member,
            series,
            poses
          });
        } else {
          state.wantDraftPoses.clear();
          addWantItem({
            type: 'preset',
            member,
            series,
            poses
          });
        }
        return;
      }
      if (btn.id === 'ltWantAddFree') {
        if (!state.wantDraftFree.trim()) return;
        const text = state.wantDraftFree.trim();

        if (state.editingWantId && state.editingWantType === 'free') {
          updateWantItem(state.editingWantId, {
            type: 'free',
            text
          });
        } else {
          state.wantDraftFree = '';
          addWantItem({
            type: 'free',
            text
          });
        }
        return;
      }
      if (btn.hasAttribute('data-lt-want-remove')) {
        const targetId = btn.dataset.ltWantRemove;
        state.wantItems = state.wantItems.filter((item) => item.id !== targetId);
        if (state.editingWantId === targetId) resetWantEdit();
        saveWantItems();
        renderLiveTrade();
        return;
      }
      if (btn.id === 'ltWantClear') {
        state.wantItems = [];
        resetWantEdit();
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
      if (btn.hasAttribute('data-lt-status')) {
        state.statusFilter = btn.dataset.ltStatus;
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
      if (btn.hasAttribute('data-lt-offer-member')) {
        syncDuplicatesToOffer(btn.dataset.ltOfferMember, btn.dataset.ltOfferSeries);
        return;
      }
      if (btn.hasAttribute('data-lt-comp-member')) {
        addCompForCard(btn.dataset.ltCompMember, btn.dataset.ltCompSeries);
        return;
      }
      if (btn.hasAttribute('data-lt-edit-features')) {
        editFeaturesOnly(btn.dataset.ltEditFeatures);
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
