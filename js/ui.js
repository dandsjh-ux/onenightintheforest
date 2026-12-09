// HTML overlay: HUD, captions, toasts, question cards, backpack, journal, board, pause and end screens.
import { pick, clamp } from './util.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor(G) {
    this.G = G; this.capTimer = 0; this.modalOpen = false; this.lastId = null;
    $('btnBag').onclick = () => { G.audio.sfx('tap'); this.backpack(); };
    $('btnJournal').onclick = () => { G.audio.sfx('tap'); this.journal(); };
    $('btnPause').onclick = () => { G.audio.sfx('tap'); this.pause(); };
    $('caption').onclick = () => { if (this.lastId) G.audio.say(this.lastId, 'react'); };
    $('action').onclick = e => { e.stopPropagation(); G.useNearest(); };
  }
  hud(on) { $('hud').classList.toggle('hidden', !on); }
  clock(h) {
    const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
    const h12 = ((hh + 11) % 12) + 1, ap = hh < 12 ? 'am' : 'pm';
    $('clockTime').textContent = `${h12}:${String(mm).padStart(2, '0')} ${ap}`;
    $('clockIcon').textContent = h < 19.1 ? '🌅' : h < 20.6 ? '🌆' : h < 29.4 ? '🌙' : '🌄';
  }
  stars(n, pop) {
    $('starCount').textContent = n;
    if (pop) { const el = $('stars'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  coins(n, pop) {
    $('coinCount').textContent = n;
    if (pop) { const el = $('coins'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  hunger(v) {
    const f = $('hungerFill');
    f.style.width = clamp(v, 0, 100) + '%';
    f.style.background = v > 50 ? '#6fbf4a' : v > 30 ? '#e8a838' : '#e0553a';
    $('hungerBox').classList.toggle('low', v <= 30);
  }
  objective(t) { const o = $('objective'); o.innerHTML = t ? '🎯 ' + t : ''; o.classList.toggle('hidden', !t); }
  caption(line, id) {
    this.lastId = id;
    let html = esc(line.t.replace(/\[[^\]]*\]\s*/g, '').replace(/\s+/g, ' ').trim());
    const words = [...(line.w || [])].sort((a, b) => b.length - a.length);
    for (const w of words) {
      const re = new RegExp(`\\b(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`, 'i');
      html = html.replace(re, '<b class="vocab">$1</b>');
    }
    const c = $('caption');
    c.innerHTML = `<span class="spk">🔊</span>${html}`;
    c.classList.remove('hidden');
    clearTimeout(this.capTimer);
    for (const w of line.w || []) this.G.learn(w);
  }
  captionEnd() {
    clearTimeout(this.capTimer);
    this.capTimer = setTimeout(() => $('caption').classList.add('hidden'), 1800);
  }
  action(it) {
    const a = $('action');
    if (!it) { a.classList.add('hidden'); return; }
    a.classList.remove('hidden');
    a.querySelector('.ic').textContent = it.icon || '✋';
    a.querySelector('.lb').textContent = it.label;
  }
  toast(text, cls = '') {
    const t = document.createElement('div'); t.className = 'toast ' + cls; t.innerHTML = text;
    $('toasts').appendChild(t);
    setTimeout(() => t.classList.add('out'), 2200);
    setTimeout(() => t.remove(), 2800);
  }
  arrow(show, angle) {
    const a = $('arrow');
    a.classList.toggle('hidden', !show);
    if (show) {
      const w = innerWidth, h = innerHeight, r = Math.min(w, h) * 0.38;
      a.style.transform = `translate(${w / 2 + Math.cos(angle) * r * (w / h > 1 ? 1.25 : 1) - 24}px, ${h / 2 + Math.sin(angle) * r - 24}px) rotate(${angle}rad)`;
    }
  }
  vignette(k) { $('vignette').style.opacity = k; }
  fade(k, ms = 800) { const f = $('fade'); f.style.transition = `opacity ${ms}ms`; f.style.opacity = k; return new Promise(r => setTimeout(r, ms)); }

  // ---------- modal ----------
  openModal(html, { close = true, wide = false } = {}) {
    const m = $('modal');
    m.innerHTML = `<div class="card ${wide ? 'wide' : ''}">${close ? '<button class="x" aria-label="Close">✕</button>' : ''}${html}</div>`;
    m.classList.remove('hidden');
    this.modalOpen = true; this.G.setPaused(true);
    const card = m.querySelector('.card');
    if (close) card.querySelector('.x').onclick = () => { this.G.audio.sfx('tap'); this.closeModal(); };
    return card;
  }
  closeModal() {
    $('modal').classList.add('hidden'); $('modal').innerHTML = '';
    this.modalOpen = false; this.G.setPaused(false);
    if (this.onModalClose) { const f = this.onModalClose; this.onModalClose = null; f(); }
  }

  question(q) {
    const G = this.G;
    return new Promise(res => {
      const card = this.openModal(`<div class="q">
        <div class="qhead"><span class="qemoji">${q.emoji}</span><span class="qtext">${esc(q.text)}</span></div>
        <div class="qopts">${q.opts.map((o, i) => `<button class="opt" data-i="${i}"><span class="ol">${'ABC'[i]}</span>${esc(o)}</button>`).join('')}</div>
        <button class="small replay">🔊 Listen again</button></div>`, { close: false });
      G.audio.say('q_' + q.id, 'react');
      let tries = 0, done = false;
      card.querySelector('.replay').onclick = () => G.audio.say('q_' + q.id, 'react');
      card.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        if (done || b.disabled) return;
        tries++;
        if (+b.dataset.i === q.a) {
          done = true; b.classList.add('right');
          card.querySelectorAll('.opt').forEach(o => (o.disabled = true));
          G.audio.sfx('good'); G.audio.say(pick(['ok1', 'ok2', 'ok3']), 'react');
          setTimeout(() => { this.closeModal(); res(tries); }, 1700);
        } else {
          b.classList.add('wrong'); b.disabled = true;
          G.audio.sfx('bad'); G.audio.say(pick(['no1', 'no2', 'no3']), 'react');
        }
      });
    });
  }

  choose(title, options, sub = '') {
    // options: [{label, icon, value}] -> Promise(value|null)
    return new Promise(res => {
      const card = this.openModal(`<h2>${title}</h2>${sub ? `<p class="sub big-sub">${esc(sub)}</p>` : ''}<div class="grid">${options.map((o, i) => `<button class="tile" data-i="${i}"><span class="big">${o.icon}</span>${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('')}</div>`);
      this.onModalClose = () => res(null);
      card.querySelectorAll('.tile').forEach(b => b.onclick = () => { this.onModalClose = null; this.G.audio.sfx('tap'); this.closeModal(); res(options[+b.dataset.i].value); });
    });
  }

  backpack() {
    const G = this.G, S = G.S;
    const items = Object.entries(S.inv).filter(([, n]) => n > 0);
    const card = this.openModal(`<h2>🎒 Backpack</h2>
      <p class="sub">Tap food to eat it. Raw food must be cooked on the campfire.</p>
      <div class="grid">${items.length ? items.map(([k, n]) => {
        const f = G.FOOD[k];
        return `<button class="tile ${f.raw ? 'raw' : ''}" data-k="${k}"><span class="big">${f.emoji}</span>${esc(f.name)}<small>${f.raw ? f.note || 'cook first' : '+' + f.eat + ' food'}</small><span class="cnt">×${n}</span></button>`;
      }).join('') : '<p>Your backpack is empty! Go fishing or look for berries and nuts.</p>'}</div>`);
    card.querySelectorAll('.tile').forEach(b => b.onclick = () => { if (G.eat(b.dataset.k)) { this.closeModal(); } });
  }

  journal(tab = 'words') {
    const G = this.G, S = G.S, L = G.L;
    const all = Object.keys(L.glossary);
    const words = all.filter(w => S.words.has(w));
    const tabs = `<div class="tabs"><button data-t="words" class="${tab === 'words' ? 'on' : ''}">📚 Words ${words.length}/${all.length}</button><button data-t="nature" class="${tab === 'nature' ? 'on' : ''}">🔍 Nature</button><button data-t="tasks" class="${tab === 'tasks' ? 'on' : ''}">✅ Tasks</button></div>`;
    let body = '';
    if (tab === 'words') {
      body = words.length ? `<div class="words">${words.map(w => `<div class="word"><span class="we">${L.glossary[w][0]}</span><b>${esc(w)}</b><span>${esc(L.glossary[w][1])}</span></div>`).join('')}</div>` : '<p>Listen to the guide to collect new words!</p>';
    } else if (tab === 'nature') {
      body = `<div class="grid">${G.NATURE.map(n => S.found[n.id] ? `<div class="tile found"><span class="big">${n.emoji}</span>${esc(n.name)}</div>` : `<div class="tile unknown"><span class="big">❔</span>???</div>`).join('')}</div>`;
    } else {
      body = `<ul class="tasks">${G.taskList().map(t => `<li class="${t.done ? 'done' : ''}">${t.done ? '✅' : '⬜'} ${esc(t.text)}</li>`).join('')}</ul>
        <p class="sub">🐟 Fish caught: ${S.fishCaught} &nbsp; ⭐ Stars: ${S.stars} &nbsp; 🪙 Coins: ${S.coins} &nbsp; 🦶 Footprints: ${S.prints} &nbsp; 🏕️ Upgrades: ${S.upgrades.size}</p>`;
    }
    const card = this.openModal(`<h2>📖 Forest Journal</h2>${tabs}<div class="jbody">${body}</div>`, { wide: true });
    card.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { G.audio.sfx('tap'); this.closeModal(); this.journal(b.dataset.t); });
  }

  board() {
    const G = this.G, S = G.S;
    const card = this.openModal(`<h2>🏕️ Camp Board</h2>
      <p class="sub">You have <b>⭐ ${S.stars}</b> stars. Pick an upgrade, then answer a question to build it.</p>
      <div class="grid">${G.UPGRADES.map(u => {
        const built = S.upgrades.has(u.id), locked = u.needs && !S.upgrades.has(u.needs);
        return `<button class="tile ${built ? 'built' : ''} ${locked ? 'locked' : ''}" data-u="${u.id}" ${built || locked ? 'disabled' : ''}><span class="big">${u.emoji}</span>${esc(u.name)}<small>${built ? '✅ Built' : locked ? '🔒 Build the dome tent first' : '⭐ ' + u.cost}</small></button>`;
      }).join('')}</div>
      <button class="big-btn quiz">❓ Forest quiz: win ⭐ 10</button>
      ${S.coins ? `<button class="big-btn swap">🪙 Swap ${S.coins} gold coin${S.coins > 1 ? 's' : ''} for ⭐ ${S.coins * 5}</button>` : '<p class="sub">🪙 Find Bigfoot footprints and rare treasures to earn gold coins (1 🪙 = 5 ⭐).</p>'}`, { wide: true });
    const sw = card.querySelector('.swap');
    if (sw) sw.onclick = () => { G.swapCoins(); this.closeModal(); this.board(); };
    card.querySelectorAll('.tile[data-u]').forEach(b => b.onclick = () => { G.audio.sfx('tap'); this.closeModal(); G.buyUpgrade(b.dataset.u); });
    card.querySelector('.quiz').onclick = () => { G.audio.sfx('tap'); this.closeModal(); G.quiz(); };
  }

  pause() {
    const G = this.G;
    const q = G.Q.name;
    const card = this.openModal(`<h2>⏸️ Paused</h2>
      <div class="menu">
        <button class="big-btn" data-a="resume">▶️ Keep playing</button>
        <button class="big-btn" data-a="sound">${G.audio.muted ? '🔇 Sound is off' : '🔊 Sound is on'}</button>
        <button class="big-btn" data-a="full">⛶ Full screen</button>
        <div class="qual">Graphics: ${['low', 'medium', 'high'].map(n => `<button data-q="${n}" class="${q === n ? 'on' : ''}">${n}</button>`).join('')}</div>
        <button class="big-btn" data-a="help">❓ How to play</button>
        <button class="big-btn warn" data-a="quit">🏠 Back to the start</button>
      </div>`);
    card.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a; G.audio.sfx('tap');
      if (a === 'resume') this.closeModal();
      if (a === 'sound') { G.audio.setMuted(!G.audio.muted); this.closeModal(); this.pause(); }
      if (a === 'full') { G.fullscreen(); this.closeModal(); }
      if (a === 'help') { this.closeModal(); this.help(); }
      if (a === 'quit') { location.href = location.pathname; }
    });
    card.querySelectorAll('[data-q]').forEach(b => b.onclick = () => G.setQuality(b.dataset.q));
  }

  help() {
    const touch = this.G.input.isTouch || matchMedia('(pointer: coarse)').matches;
    this.openModal(`<h2>How to play</h2>${touch ? `
      <div class="help"><div>👈 <b>Walk:</b> put your thumb anywhere on the <b>left</b> side and slide it.</div>
      <div>👉 <b>Look:</b> drag anywhere on the <b>right</b> side.</div>
      <div>👆 <b>Use things:</b> tap them, or tap the big round button.</div>
      <div>📍 <b>Walk there:</b> tap the ground.</div></div>` : `
      <div class="help"><div>⌨️ <b>Walk:</b> W A S D or the arrow keys.</div>
      <div>🖱️ <b>Look:</b> hold the mouse button and drag.</div>
      <div>👆 <b>Use things:</b> click them, or press <b>E</b>.</div>
      <div>📍 <b>Walk there:</b> click the ground.</div></div>`}
      <div class="help"><div>🎯 Follow the <b>glowing light</b> to find your next job.</div>
      <div>🍎 Watch your <b>food bar</b>. Eat from your 🎒 backpack when you are hungry.</div>
      <div>⭐ Earn stars and spend them at the <b>camp board</b>.</div>
      <div>🪙 Find <b>Bigfoot footprints</b> and <b>rare treasures</b> for gold coins.</div>
      <div>☠️ Some berries and mushrooms are <b>poisonous</b>. Look closely before you eat!</div></div>
      <button class="big-btn go">OK!</button>`);
    $('modal').querySelector('.go').onclick = () => this.closeModal();
  }

  end(stats) {
    const G = this.G, S = G.S, L = G.L;
    const words = Object.keys(L.glossary).filter(w => S.words.has(w));
    const card = this.openModal(`<div class="cert">
      <div class="cert-top">🌲🌙🌲</div>
      <h1>${esc(L.title)}</h1>
      <p>You spent <b>One Night In The Forest</b>!</p>
      <div class="statrow">
        <div><span>⭐</span><b>${S.starsTotal}</b>stars earned</div>
        <div><span>📚</span><b>${words.length}</b>new words</div>
        <div><span>🐟</span><b>${S.fishCaught}</b>fish caught</div>
        <div><span>🔍</span><b>${Object.keys(S.found).length}/${G.NATURE.length}</b>nature finds</div>
        <div><span>🏕️</span><b>${S.upgrades.size}</b>camp upgrades</div>
        <div><span>🪙</span><b>${S.coinsTotal}</b>gold coins</div>
        <div><span>👣</span><b>${S.found.bigfoot ? 'Yes!' : 'Not yet'}</b>Bigfoot spotted</div>
      </div>
      <details><summary>📚 Words you learned</summary><div class="words">${words.map(w => `<div class="word"><span class="we">${L.glossary[w][0]}</span><b>${esc(w)}</b><span>${esc(L.glossary[w][1])}</span></div>`).join('')}</div></details>
      <div class="menu"><button class="big-btn" data-a="again">🔁 Play again</button><button class="big-btn" data-a="other">${G.level === 'y3' ? '🧭 Try Year 7' : '🌲 Try Year 3'}</button></div>
    </div>`, { close: false, wide: true });
    card.querySelector('[data-a=again]').onclick = () => { location.href = location.pathname + '?level=' + G.level; };
    card.querySelector('[data-a=other]').onclick = () => { location.href = location.pathname + '?level=' + (G.level === 'y3' ? 'y7' : 'y3'); };
  }
}
