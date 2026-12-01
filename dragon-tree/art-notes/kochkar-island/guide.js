// The first five minutes, and a dragon that notices you.
// - Guided first steps after hatching: feed -> pet -> play a mini-game -> build the Sky Pier. Each step lights up
//   the button it needs and puts its words in the hint line; the dragon asks for it himself in a speech bubble.
// - A speech bubble over the dragon's head for short lines: a greeting that depends on how long you were away,
//   thanks after a meal, a purr when stroked, "I'm hungry" now and then.
// State lives in localStorage, so the guide runs once per device; eggReset() starts it again.
const KEY = 'toysberry.kochkar.guide.v1';
const SEEN = 'toysberry.kochkar.lastSeen';

const STEPS = [
  { id: 'feed',  reward: 3, hint: 'Малыш проголодался — нажми «Ягоды»',      target: '#feed',      say: 'Я голодный! Дашь ягодку?' },
  { id: 'pet',   reward: 3, hint: 'Погладь малыша — коснись его пальцем',     target: null,         say: 'Погладь меня!' },
  // a target list: the first one that is on screen gets the arrow (inside an open sheet, its button)
  { id: 'game',  reward: 6, hint: 'Поиграй с ним — открой «✦ Игры»',          target: ['#games-sheet:not([hidden]) .gc-play[data-game="fire"]', '#games-btn'], say: 'Давай поиграем!' },
  { id: 'build', reward: 10, hint: 'Построй Небесный пирс — нажми «Остров»',  target: ['#upgrade-sheet:not([hidden]) #upg-list .upg-buy', '#upg-btn'], say: 'Построим мне пирс?' },
];
const DONE_SAY = 'Ура! Теперь это наш дом!';

const pick = list => list[Math.floor(Math.random() * list.length)];

export function createGuide({ award, onStepDone } = {}) {
  let step = Number(localStorage.getItem(KEY) ?? 0);
  if (!(step >= 0)) step = 0;

  // ---- speech bubble ----
  const style = document.createElement('style');
  style.textContent = `
    .say-bubble{position:fixed;left:0;top:0;z-index:30;pointer-events:none;width:max-content;max-width:min(64vw,250px);
      padding:8px 14px 9px;border-radius:15px;text-align:center;white-space:normal;
      font:700 15px/1.25 var(--serif,Georgia,serif);color:#fff6dc;text-shadow:0 1px 3px rgba(7,14,11,.8);
      background:linear-gradient(180deg,rgba(42,31,22,.94) 0%,rgba(16,38,29,.95) 60%,rgba(22,17,13,.96) 100%);
      border:1.5px solid rgba(214,167,84,.85);
      box-shadow:0 8px 22px rgba(4,9,7,.55),inset 0 1px 0 rgba(255,238,186,.32),inset 0 0 14px rgba(108,245,194,.10);
      transform:translate(-50%,-100%) scale(.6);opacity:0;transition:opacity .22s ease,transform .22s cubic-bezier(.3,1.6,.5,1)}
    .say-bubble.on{opacity:1;transform:translate(-50%,-100%) scale(1)}
    .say-bubble::before,.say-bubble::after{content:'';position:absolute;left:50%;border:solid transparent;border-bottom:0}
    .say-bubble::before{bottom:-10px;margin-left:-10px;border-width:10px 10px 0;border-top-color:rgba(214,167,84,.9)}
    .say-bubble::after{bottom:-7.5px;margin-left:-8px;border-width:8px 8px 0;border-top-color:#191510}
    .guide-arrow{position:fixed;z-index:1000;pointer-events:none;width:0;height:0;border-left:13px solid transparent;
      border-right:13px solid transparent;border-top:18px solid var(--gold-bright,#ffe49e);filter:drop-shadow(0 2px 4px rgba(40,20,0,.55));
      transform:translate(-50%,-100%);animation:guideBob .8s ease-in-out infinite alternate;display:none}
    @keyframes guideBob{from{margin-top:-6px}to{margin-top:4px}}`;
  document.head.appendChild(style);
  const bubble = document.createElement('div');
  bubble.className = 'say-bubble';
  document.body.appendChild(bubble);
  let bubbleUntil = 0, clockNow = 0, queue = [], lastSay = -99;

  function say(text, seconds = 3.2) {
    if (!text) return;
    if (clockNow < bubbleUntil - .4) { if (queue.length < 2) queue.push([text, seconds]); return; }
    bubble.textContent = text;
    bubbleUntil = clockNow + seconds;
    lastSay = clockNow;
  }

  // ---- steps ----
  const arrow = document.createElement('div');
  arrow.className = 'guide-arrow';
  document.body.appendChild(arrow);
  let lit = null;
  function light(sel) {
    let el = null;
    for (const q of [].concat(sel || [])) { const e = document.querySelector(q); if (e && e.offsetParent && !e.disabled) { el = e; break; } }
    if (lit === el) return;
    lit?.classList.remove('guide-pulse');
    lit = el; lit?.classList.add('guide-pulse');
  }
  const current = () => STEPS[step] || null;
  function save() { try { localStorage.setItem(KEY, String(step)); } catch {} }
  let askedAt = 5;   // the first request waits a little: a hello on return goes first

  function complete(id) {
    const s = current();
    if (!s || s.id !== id) return false;
    step++; save();
    onStepDone?.(id, step >= STEPS.length);
    if (step >= STEPS.length) { light(null); award?.(s.reward || 10); say(DONE_SAY, 4); }
    else { award?.(s.reward || 3); askedAt = clockNow + 2.6; }   // exact milestone Sparks earned for real first steps!
    return true;
  }

  // ---- greeting on return ----
  function greeting(hatchedBefore) {
    const now = Date.now(), seen = Number(localStorage.getItem(SEEN) || 0);
    if (!hatchedBefore || !seen) return null;
    const away = (now - seen) / 60000;   // minutes
    if (away < 15) return null;
    if (away < 240) return { text: pick(['Ты вернулся! Ура!', 'О, привет! Я тебя ждал!']), gift: 0 };
    if (away < 1440) return { text: pick(['Я скучал по тебе!', 'Наконец-то ты пришёл!']), gift: away > 720 ? 10 : 0 };
    return { text: 'Ура, ты пришёл! Я так долго ждал!', gift: 10 };
  }
  function markSeen() { try { localStorage.setItem(SEEN, String(Date.now())); } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.hidden) markSeen(); });
  addEventListener('pagehide', markSeen);

  return {
    say,
    greeting,
    complete,
    active: () => Boolean(current()),
    hint: () => current()?.hint || null,
    reset() { step = 0; save(); light(null); },
    // called every frame; head = screen point over the dragon's head or null when he is not on screen
    update(dt, clock, { head, hatched, busy, egg }) {
      clockNow = clock;
      if (Math.floor(clock / 10) !== Math.floor((clock - dt) / 10)) markSeen();
      const s = current();
      light(hatched && !busy && s ? s.target : null);
      if (hatched && !busy && s && clock > askedAt && clock - lastSay > 7) { say(s.say, 3.4); askedAt = clock + 14; }
      if (clock >= bubbleUntil && queue.length) { const [t, sec] = queue.shift(); bubbleUntil = 0; say(t, sec); }
      if (egg && !hatched) {   // before hatching the arrow points at the egg itself
        arrow.classList.remove('up'); arrow.style.display = 'block';
        arrow.style.left = egg.x + 'px'; arrow.style.top = (egg.y - 26) + 'px';
      } else if (lit && lit.offsetParent) {   // a bouncing arrow over the lit button
        const r = lit.getBoundingClientRect();
        const below = r.top < 70;   // a button at the top of the screen gets the arrow underneath, pointing up
        arrow.classList.toggle('up', below);
        arrow.style.display = 'block'; arrow.style.left = (r.left + r.width / 2) + 'px'; arrow.style.top = (below ? r.bottom + 8 : r.top - 8) + 'px';
      } else arrow.style.display = 'none';
      const sheet = document.querySelector('#games-sheet:not([hidden]),#tricks-sheet:not([hidden]),#upgrade-sheet:not([hidden]),#stats-sheet:not([hidden])');
      const show = clock < bubbleUntil && head && !busy && !sheet;
      bubble.classList.toggle('on', Boolean(show));
      if (show) bubble.style.left = head.x + 'px', bubble.style.top = (head.y - 14) + 'px';
    }
  };
}
