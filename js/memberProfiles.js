'use strict';

(() => {
  const PENLIGHT_COLORS = [
    { name: '未設定', hex: 'rgba(255,255,255,0.18)' },
    { name: '1 白', hex: '#f5f7fa' },
    { name: '2 櫻', hex: '#f8b5d0' },
    { name: '3 緑', hex: '#2e7d32' },
    { name: '4 黄', hex: '#ffeb3b' },
    { name: '5 赤', hex: '#e53935' },
    { name: '6 パステルブルー', hex: '#81d4fa' },
    { name: '7 パープル', hex: '#8e24aa' },
    { name: '8 ピンク', hex: '#f48fb1' },
    { name: '9 エメラルドグリーン', hex: '#26a69a' },
    { name: '11 バイオレット', hex: '#5e35b1' },
    { name: '12 パールグリーン', hex: '#a5d6a7' },
    { name: '13 パッションピンク', hex: '#e91e63' },
    { name: '14 オレンジ', hex: '#ff9800' },
    { name: '15 青', hex: '#1976d2' }
  ];

  const DEFAULT_PROFILES = {
    '遠藤光莉': { color1: '7 パープル', color2: '7 パープル', call: 'ひかりん', from: '神奈川県' },
    '大園玲': { color1: '11 バイオレット', color2: '11 バイオレット', call: 'ぞの', from: '鹿児島県' },
    '大沼晶保': { color1: '4 黄', color2: '6 パステルブルー', call: 'あきぽ', from: '静岡県' },
    '幸阪茉里乃': { color1: '2 櫻', color2: '12 パールグリーン', call: 'まりの', from: '三重県' },
    '田村保乃': { color1: '6 パステルブルー', color2: '6 パステルブルー', call: 'ほのす', from: '大阪府' },
    '藤吉夏鈴': { color1: '1 白', color2: '11 バイオレット', call: 'かりん', from: '大阪府' },
    '松田里奈': { color1: '3 緑', color2: '4 黄', call: 'まつり', from: '宮崎県' },
    '森田ひかる': { color1: '5 赤', color2: '15 青', call: 'るんちゃん', from: '福岡県' },
    '守屋麗奈': { color1: '4 黄', color2: '8 ピンク', call: 'れなぁ', from: '東京都' },
    '山﨑天': { color1: '1 白', color2: '3 緑', call: 'てんちゃん', from: '大阪府' },
    '石森璃花': { color1: '8 ピンク', color2: '3 緑', call: 'りか', from: '群馬県' },
    '遠藤理子': { color1: '2 櫻', color2: '11 バイオレット', call: 'えんりこ', from: '埼玉県' },
    '小田倉麗奈': { color1: '13 パッションピンク', color2: '1 白', call: 'おだくら', from: '東京都' },
    '小島凪紗': { color1: '6 パステルブルー', color2: '14 オレンジ', call: 'なぎ', from: '長野県' },
    '谷口愛季': { color1: '7 パープル', color2: '5 赤', call: 'あいり', from: '山口県' },
    '中嶋優月': { color1: '8 ピンク', color2: '8 ピンク', call: 'ゆーづ', from: '福岡県' },
    '的野美青': { color1: '15 青', color2: '6 パステルブルー', call: 'みお', from: '福岡県' },
    '向井純葉': { color1: '6 パステルブルー', color2: '9 エメラルドグリーン', call: 'いとは', from: '広島県' },
    '村井優': { color1: '7 パープル', color2: '15 青', call: 'ゆう', from: '東京都' },
    '村山美羽': { color1: '11 バイオレット', color2: '7 パープル', call: 'みう', from: '東京都' },
    '山下瞳月': { color1: '5 赤', color2: '6 パステルブルー', call: 'しーちゃん', from: '京都府' },
    '浅井恋乃未': { color1: '9 エメラルドグリーン', color2: '5 赤', call: '', from: '' },
    '稲熊ひな': { color1: '14 オレンジ', color2: '9 エメラルドグリーン', call: '', from: '' },
    '勝又春': { color1: '2 櫻', color2: '5 赤', call: '', from: '' },
    '佐藤愛桜': { color1: '2 櫻', color2: '6 パステルブルー', call: '', from: '' },
    '中川智尋': { color1: '11 バイオレット', color2: '4 黄', call: '', from: '' },
    '松本和子': { color1: '1 白', color2: '9 エメラルドグリーン', call: '', from: '' },
    '目黒陽色': { color1: '2 櫻', color2: '13 パッションピンク', call: '', from: '' },
    '山川宇衣': { color1: '1 白', color2: '6 パステルブルー', call: '', from: '' },
    '山田桃実': { color1: '6 パステルブルー', color2: '11 バイオレット', call: '', from: '' }
  };

  const state = {
    generation: '',
    query: '',
    selected: ''
  };

  function ensureStore() {
    if (!db.memberProfiles || typeof db.memberProfiles !== 'object') {
      db.memberProfiles = {};
    }
  }

  function colorHex(name) {
    return (
      PENLIGHT_COLORS.find((c) => c.name === name)?.hex ||
      'rgba(255,255,255,0.18)'
    );
  }

  function getProfile(name) {
    ensureStore();
    return {
      color1: '未設定',
      color2: '未設定',
      call: '',
      from: '',
      blood: '',
      height: '',
      memo: '',
      ...(DEFAULT_PROFILES[name] || {}),
      ...(db.memberProfiles[name] || {})
    };
  }

  function getGeneration(name) {
    for (const [gen, list] of Object.entries(photoMemberGenerations || {})) {
      if (list.includes(name)) return gen;
    }
    return '';
  }

  function calcAge(birthday) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday || '')) return null;
    const [y, m, d] = birthday.split('-').map(Number);
    const now = new Date();
    let age = now.getFullYear() - y;
    const passed =
      now.getMonth() + 1 > m ||
      (now.getMonth() + 1 === m && now.getDate() >= d);
    if (!passed) age--;
    return age;
  }

  function daysUntilBirthday(birthday) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday || '')) return null;
    const [, m, d] = birthday.split('-').map(Number);
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    let next = Date.UTC(now.getFullYear(), m - 1, d);
    if (next < today) {
      next = Date.UTC(now.getFullYear() + 1, m - 1, d);
    }
    return Math.round((next - today) / 86400000);
  }

  function formatBirthday(birthday) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday || '')) return '未登録';
    const [y, m, d] = birthday.split('-').map(Number);
    const age = calcAge(birthday);
    const until = daysUntilBirthday(birthday);
    const countdown = until === 0 ? '今日が誕生日！' : `あと${until}日`;
    return `${y}年${m}月${d}日（${age}歳 / ${countdown}）`;
  }

  function penlightDots(p) {
    const c1 = colorHex(p.color1);
    const c2 = colorHex(p.color2);
    return `
      <span class="mp-penlight" title="${escapeHtml(`${p.color1} × ${p.color2}`)}">
        <span class="mp-dot" style="background:${c1}"></span>
        <span class="mp-dot" style="background:${c2}"></span>
      </span>
    `;
  }

  function memberThumb(name) {
    const icon = db.photoMemberIcons?.[name];
    return `
      <span
        class="catalog-member-thumb mp-thumb"
        ${
          icon?.imageId
            ? `data-series-thumbnail="${escapeHtml(icon.imageId)}" data-series-crop="${escapeHtml(JSON.stringify(icon.crop || null))}"`
            : ''
        }
        aria-hidden="true"
      >${escapeHtml(name.slice(0, 1))}</span>
    `;
  }

  function buildGridHtml() {
    const q = state.query.trim().toLowerCase();
    const visible = members.filter((m) => {
      if (state.generation && getGeneration(m.name) !== state.generation) {
        return false;
      }
      if (!q) return true;
      return `${m.name} ${m.kana || ''}`.toLowerCase().includes(q);
    });

    return (
      visible
        .map((m) => {
          const p = getProfile(m.name);
          const gen = getGeneration(m.name);
          const bd = /^\d{4}-\d{2}-\d{2}$/.test(m.birthday || '')
            ? m.birthday.slice(5).replace('-', '/')
            : '';
          return `
            <button type="button" class="catalog-member mp-card" data-mp-select="${escapeHtml(m.name)}">
              ${memberThumb(m.name)}
              <span class="mp-card-main">
                <strong>${escapeHtml(m.name)}</strong>
                <small>${gen ? `${gen}期生` : ''}${bd ? ` · ${bd}生` : ''}${p.from ? ` · ${escapeHtml(p.from)}` : ''}</small>
                <span class="mp-card-color">${penlightDots(p)}<small>${escapeHtml(p.color1)} × ${escapeHtml(p.color2)}</small></span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          `;
        })
        .join('') || empty('該当するメンバーがいません')
    );
  }

  function updateGridOnly() {
    const grid = $('#mpGrid');
    if (!grid) {
      renderMemberProfiles();
      return;
    }
    grid.innerHTML = buildGridHtml();
    loadSeriesThumbnails(grid);
  }

  function renderDetail(member) {
    const name = member.name;
    const p = getProfile(name);
    const gen = getGeneration(name);
    const photoTotal = (db.photos || [])
      .filter((item) => item.member === name && item.inventory === 'collection')
      .reduce((sum, item) => sum + photoCount(item), 0);
    const reportTotal = (db.reports || []).filter((r) => r.member === name).length;
    const since = db.profile?.startDates?.[name];
    const oshiDays = since ? supportingDays(since) : null;

    const colorOptions = (selected) =>
      PENLIGHT_COLORS.map(
        (c) =>
          `<option value="${escapeHtml(c.name)}" ${c.name === selected ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
      ).join('');

    return `
      <div class="mp-detail">
        <button type="button" class="catalog-back" data-mp-back>‹ メンバー一覧へ</button>

        <div class="mp-detail-head">
          ${memberThumb(name)}
          <div>
            <h3>${escapeHtml(name)}</h3>
            <p class="field-hint">${escapeHtml(member.kana || '')}${gen ? ` · ${gen}期生` : ''}</p>
            <div class="mp-color-label">
              ${penlightDots(p)}
              <span>${escapeHtml(p.color1)} × ${escapeHtml(p.color2)}</span>
            </div>
          </div>
        </div>

        <div class="mp-stats">
          <div class="mp-stat"><span>所持生写真</span><strong>${photoTotal}枚</strong></div>
          <div class="mp-stat"><span>ミーグリレポ</span><strong>${reportTotal}件</strong></div>
          <div class="mp-stat"><span>推し歴</span><strong>${oshiDays ? `${oshiDays}日目` : '未登録'}</strong></div>
        </div>

        <div class="mp-info-grid">
          <div class="mp-info-row"><span>生年月日</span><strong>${escapeHtml(formatBirthday(member.birthday))}</strong></div>
          <div class="mp-info-row"><span>コール名</span><strong>${escapeHtml(p.call || '未登録')}</strong></div>
          <div class="mp-info-row"><span>出身地</span><strong>${escapeHtml(p.from || '未登録')}</strong></div>
          <div class="mp-info-row"><span>血液型</span><strong>${escapeHtml(p.blood || '未登録')}</strong></div>
          <div class="mp-info-row"><span>身長</span><strong>${escapeHtml(p.height || '未登録')}</strong></div>
        </div>

        <details class="mp-edit-box">
          <summary>プロフィール・ペンライトカラーを編集</summary>
          <form id="mpEditForm" class="form-grid" data-member="${escapeHtml(name)}">
            <label class="field">ペンライト1色目
              <select name="color1" class="filter">${colorOptions(p.color1)}</select>
            </label>
            <label class="field">ペンライト2色目
              <select name="color2" class="filter">${colorOptions(p.color2)}</select>
            </label>
            <label class="field">コール名
              <input type="text" name="call" value="${escapeHtml(p.call)}" maxlength="40" placeholder="例：かりん">
            </label>
            <label class="field">出身地
              <input type="text" name="from" value="${escapeHtml(p.from)}" maxlength="40">
            </label>
            <label class="field">血液型
              <input type="text" name="blood" value="${escapeHtml(p.blood)}" maxlength="10" placeholder="例：A型">
            </label>
            <label class="field">身長
              <input type="text" name="height" value="${escapeHtml(p.height)}" maxlength="20" placeholder="例：160cm">
            </label>
            <label class="field full">推しポイント・メモ
              <textarea name="memo" rows="3" placeholder="好きなところ、エピソードなど">${escapeHtml(p.memo)}</textarea>
            </label>
            <div class="modal-actions full">
              <button type="submit" class="primary">保存する</button>
            </div>
          </form>
        </details>

        ${p.memo ? `<div class="mp-memo"><div class="mp-memo-label">メモ</div><p>${escapeHtml(p.memo).replace(/\n/g, '<br>')}</p></div>` : ''}
      </div>
    `;
  }

  function renderMemberProfiles() {
    const root = $('#memberProfilesRoot');
    if (!root) return;

    if (state.selected) {
      const target = members.find((m) => m.name === state.selected);
      if (target) {
        root.innerHTML = renderDetail(target);
        loadSeriesThumbnails(root);
        return;
      }
      state.selected = '';
    }

    root.innerHTML = `
      <div class="table-tools">
        <input
          type="search"
          id="mpSearch"
          class="search"
          placeholder="名前・ふりがなで検索"
          value="${escapeHtml(state.query)}"
        >
        <select id="mpGen" class="filter" aria-label="期生">
          <option value="" ${state.generation === '' ? 'selected' : ''}>すべての期生</option>
          <option value="2" ${state.generation === '2' ? 'selected' : ''}>二期生</option>
          <option value="3" ${state.generation === '3' ? 'selected' : ''}>三期生</option>
          <option value="4" ${state.generation === '4' ? 'selected' : ''}>四期生</option>
        </select>
      </div>
      <div class="mp-grid" id="mpGrid">${buildGridHtml()}</div>
    `;

    loadSeriesThumbnails(root);
  }

  function initMemberProfiles() {
    const root = $('#memberProfilesRoot');
    if (!root || root.dataset.ready) return;
    root.dataset.ready = 'true';

    root.addEventListener('click', (event) => {
      const sel = event.target.closest('[data-mp-select]');
      if (sel) {
        state.selected = sel.dataset.mpSelect;
        renderMemberProfiles();
        return;
      }
      if (event.target.closest('[data-mp-back]')) {
        state.selected = '';
        renderMemberProfiles();
      }
    });

    root.addEventListener('input', (event) => {
      if (event.target.id === 'mpSearch') {
        state.query = event.target.value;
        updateGridOnly();
      }
    });

    root.addEventListener('change', (event) => {
      if (event.target.id === 'mpGen') {
        state.generation = event.target.value;
        updateGridOnly();
      }
    });

    root.addEventListener('submit', (event) => {
      if (event.target.id !== 'mpEditForm') return;
      event.preventDefault();
      const form = event.target;
      const name = form.dataset.member;
      const fd = new FormData(form);
      ensureStore();
      db.memberProfiles[name] = {
        color1: String(fd.get('color1') || '未設定'),
        color2: String(fd.get('color2') || '未設定'),
        call: String(fd.get('call') || '').trim(),
        from: String(fd.get('from') || '').trim(),
        blood: String(fd.get('blood') || '').trim(),
        height: String(fd.get('height') || '').trim(),
        memo: String(fd.get('memo') || '').trim()
      };
      try {
        save();
        renderMemberProfiles();
        toast(`${name}のプロフィールを保存しました`);
      } catch {
        toast('保存できませんでした');
      }
    });

    document.addEventListener('pagechange', () => {
      if ($('#page-members')?.classList.contains('active')) {
        renderMemberProfiles();
      }
    });
  }

  window.initMemberProfiles = initMemberProfiles;
  window.renderMemberProfiles = renderMemberProfiles;
})();
