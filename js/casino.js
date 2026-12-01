// The Gilded Wheel: slots, blackjack (6-deck shoe, dealer stands on all 17s, BJ pays 3:2) and European
// roulette. In-game money only, crypto RNG, odds shown to the player.
import { el, fmt } from './menus.js';

const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const BETS = [10, 50, 100, 500, 1000, 5000];
const SYM = [['7', 1, 100], ['★', 2, 40], ['🔔', 3, 20], ['🍋', 4, 10], ['🍒', 5, 6]];
const SYM_TOTAL = SYM.reduce((s, x) => s + x[1], 0);
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

function spinReel() { let r = rnd(SYM_TOTAL); for (const s of SYM) { r -= s[1]; if (r < 0) return s; } return SYM[4]; }
const cardVal = c => (c >= 10 ? 10 : c === 1 ? 11 : c);
const cardName = c => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[c] || String(c);
function handValue(h) { let v = 0, aces = 0; for (const c of h) { v += cardVal(c); if (c === 1) aces++; } while (v > 21 && aces--) v -= 10; return v; }

export function openCasino(G) {
  const E = G.economy;
  const st = { bet: 50, slots: ['7', '7', '7'], slotMsg: 'Pull the lever!', bj: null, shoe: [], rl: { kind: 'red', num: 17, msg: '', last: null } };
  const betRow = rer => el('div', { class: 'btnrow' }, 'Bet: ', ...BETS.map(b => el('button', { class: st.bet === b ? 'on' : '', onclick: () => { st.bet = b; rer(); } }, fmt(b))));
  const pay = (amount, rer) => { if (!E.spend(st.bet, true)) return false; if (amount) E.add(amount); rer(); return true; };
  const header = () => el('p', { class: 'money' }, 'Balance: ', fmt(E.money));
  const draw = () => { if (st.shoe.length < 52) { st.shoe = []; for (let d = 0; d < 6; d++) for (let s = 0; s < 4; s++) for (let c = 1; c <= 13; c++) st.shoe.push(c); } return st.shoe.splice(rnd(st.shoe.length), 1)[0]; };

  const slots = {
    name: 'Slots', render(b, rer) {
      b.append(header(), betRow(rer), el('div', { class: 'reels' }, ...st.slots.map(s => el('span', {}, s))), el('p', {}, st.slotMsg),
        el('button', { class: 'primary', onclick: () => {
          if (E.money < st.bet) { G.ui.toast('Not enough money'); return; }
          const r = [spinReel(), spinReel(), spinReel()];
          st.slots = r.map(s => s[0]);
          let mult = 0;
          if (r[0] === r[1] && r[1] === r[2]) mult = r[0][2];
          else if (st.slots.filter(s => s === '🍒').length === 2) mult = 1;
          st.slotMsg = mult ? `Win! ${mult}× → ${fmt(st.bet * mult)}` : 'No luck.';
          pay(st.bet * mult, rer);
        } }, 'SPIN'),
        el('p', { class: 'small' }, 'Paytable (3 of a kind): 7 ×100 · ★ ×40 · 🔔 ×20 · 🍋 ×10 · 🍒 ×6 · two 🍒 ×1. Return to player ≈ 92%.'));
    },
  };

  const bj = {
    name: 'Blackjack', render(b, rer) {
      const h = st.bj;
      b.append(header());
      if (!h || h.done) {
        b.append(betRow(rer));
        if (h) b.append(el('p', {}, h.msg));
        b.append(el('button', { class: 'primary', onclick: () => {
          if (!E.spend(st.bet, true)) return;
          st.bj = { bet: st.bet, p: [draw(), draw()], d: [draw(), draw()], done: false, msg: '' };
          if (handValue(st.bj.p) === 21) finish(true);
          rer();
        } }, 'DEAL'));
      } else {
        const show = (cards, hide) => el('div', { class: 'cards' }, ...cards.map((c, i) => el('span', { class: 'card' }, hide && i === 1 ? '?' : cardName(c))));
        b.append(el('p', {}, `Dealer`), show(h.d, true), el('p', {}, `You: ${handValue(h.p)}`), show(h.p, false),
          el('div', { class: 'btnrow' },
            el('button', { onclick: () => { h.p.push(draw()); if (handValue(h.p) > 21) finish(); rer(); } }, 'Hit'),
            el('button', { onclick: () => { finish(); rer(); } }, 'Stand'),
            el('button', { disabled: h.p.length > 2 || E.money < h.bet, onclick: () => { E.spend(h.bet, true); h.bet *= 2; h.p.push(draw()); finish(); rer(); } }, 'Double')));
      }
      b.append(el('p', { class: 'small' }, 'Dealer stands on 17. Blackjack pays 3:2, wins 1:1, pushes return your bet.'));
      function finish(natural = false) {
        const h = st.bj, pv = handValue(h.p);
        if (pv <= 21 && !natural) while (handValue(h.d) < 17) h.d.push(draw());
        const dv = handValue(h.d), dealerBJ = dv === 21 && h.d.length === 2;
        let win = 0, msg;
        if (pv > 21) msg = `Bust with ${pv}. You lose ${fmt(h.bet)}.`;
        else if (natural && !dealerBJ) { win = h.bet * 2.5; msg = `Blackjack! You win ${fmt(h.bet * 1.5)}.`; }
        else if (dv > 21 || pv > dv) { win = h.bet * 2; msg = `You win ${fmt(h.bet)} (${pv} vs ${dv}).`; }
        else if (pv === dv) { win = h.bet; msg = `Push at ${pv}.`; }
        else msg = `Dealer wins (${dv} vs ${pv}).`;
        if (win) E.add(win);
        h.done = true; h.msg = `Dealer: ${h.d.map(cardName).join(' ')} — ${msg}`;
      }
    },
  };

  const roulette = {
    name: 'Roulette', render(b, rer) {
      const R = st.rl;
      const kinds = [['red', 'Red 1:1'], ['black', 'Black 1:1'], ['even', 'Even 1:1'], ['odd', 'Odd 1:1'], ['low', '1–18 1:1'], ['high', '19–36 1:1'],
        ['d1', '1st 12 2:1'], ['d2', '2nd 12 2:1'], ['d3', '3rd 12 2:1'], ['num', 'Number 35:1']];
      const num = el('input', { type: 'number', min: 0, max: 36, value: R.num, style: 'width:60px' });
      num.oninput = () => { R.num = Math.max(0, Math.min(36, parseInt(num.value) || 0)); };
      b.append(header(), betRow(rer),
        el('div', { class: 'btnrow wrap' }, ...kinds.map(([k, l]) => el('button', { class: R.kind === k ? 'on' : '', onclick: () => { R.kind = k; rer(); } }, l))),
        R.kind === 'num' ? el('p', {}, 'Number: ', num) : null,
        el('button', { class: 'primary', onclick: () => {
          if (!E.spend(st.bet, true)) return;
          const n = rnd(37), red = REDS.has(n);
          const won = n !== 0 && ({ red, black: !red, even: n % 2 === 0, odd: n % 2 === 1, low: n <= 18, high: n >= 19,
            d1: n <= 12, d2: n > 12 && n <= 24, d3: n > 24 })[R.kind];
          const hit = R.kind === 'num' ? n === R.num : won;
          const mult = !hit ? 0 : R.kind === 'num' ? 36 : R.kind[0] === 'd' ? 3 : 2;
          if (mult) E.add(st.bet * mult);
          R.last = n; R.msg = `Ball lands on ${n} ${n === 0 ? '(green)' : red ? '(red)' : '(black)'} — ${mult ? `you win ${fmt(st.bet * (mult - 1))}` : 'you lose'}.`;
          rer();
        } }, 'SPIN'),
        el('p', {}, R.msg), el('p', { class: 'small' }, 'European wheel, single zero (house edge 2.7%).'));
    },
  };

  G.menus.open('The Gilded Wheel Casino', [slots, bj, roulette], () => G.save());
}
