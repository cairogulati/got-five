// Got Five! — Game of the Month, December 2026.
// This month's rules. Used by the leaderboard (index.html) and by the
// score-entry site (gotm-admin), which loads this file from the repo.

export const meta = {
  game: "Got Five!",
  month: "December 2026",
  minPlayers: 3,          // only 3–4 player games count
  maxPlayers: 4,
  bestOf: 6,              // best 6 games count
};

// Points for the 1st, 2nd, 3rd and 4th correct "GOT FIVE!".
export const PLACE_POINTS = [10, 6, 2, 0];
const HATTRICK_BONUS = 5;
const GIANT_KILLER_BONUS = 5;
const GIANT_KILLER_FROM = "2026-12-05";

export const TAGS = {
  hattrick:    { emoji: "🎩", name: "Hat-trick" },
  giantkiller: { emoji: "🗡️", name: "Giant Killer" },
};

const counts = g => g.players.length >= meta.minPlayers && g.players.length <= meta.maxPlayers;
const key = s => String(s).trim().toLowerCase();

/* ---------- scoring ---------- */

// Returns the standings, best first:
// [{ name, rank, total, games, firsts, wrongs, solves, accuracy, scores, best, tags }]
export function compute(data) {
  const games = (data.games || []).filter(counts);
  const achByGame = {};
  for (const a of data.achievements || []) (achByGame[a.game] ??= []).push(a);

  const P = {};
  const get = name => (P[key(name)] ??= {
    name, games: 0, firsts: 0, wrongs: 0, solves: 0, scores: [], tags: {},
  });

  for (const g of games) {
    for (const name of g.players) {
      const p = get(name);
      const pos = g.order.findIndex(n => key(n) === key(name));
      const wrong = (g.wrong || []).some(n => key(n) === key(name));
      const parts = [];
      let score = 0;

      if (pos >= 0) {
        const pts = PLACE_POINTS[pos] ?? 0;
        score += pts;
        parts.push(`${ordinal(pos + 1)} correct +${pts}`);
        p.solves++;
        if (pos === 0) p.firsts++;
      } else if (wrong) {
        p.wrongs++;
        parts.push("Wrong call +0");
      }

      for (const a of achByGame[g.id] || []) {
        if (key(a.player) !== key(name)) continue;
        score += a.points;
        parts.push(`${a.emoji} ${a.name} +${a.points}`);
        addTag(p, a.key, a);
      }

      p.games++;
      p.scores.push({ game: g.id, date: g.date, place: pos >= 0 ? pos + 1 : null, wrong, score, parts, table: g.players.length });
    }
  }

  const rows = Object.values(P).map(p => {
    const best = [...p.scores].sort((a, b) => b.score - a.score).slice(0, meta.bestOf);
    return {
      name: p.name, games: p.games, firsts: p.firsts, wrongs: p.wrongs, solves: p.solves,
      accuracy: p.games ? p.solves / p.games : 0,
      total: best.reduce((s, x) => s + x.score, 0),
      best, scores: p.scores,
      tags: Object.values(p.tags),
    };
  });

  rows.sort((a, b) => b.total - a.total || b.firsts - a.firsts || a.wrongs - b.wrongs || a.name.localeCompare(b.name));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.total === r.total && prev.firsts === r.firsts && prev.wrongs === r.wrongs ? prev.rank : i + 1;
  });
  return rows;
}

function addTag(p, k, def) {
  const t = (p.tags[k] ??= { key: k, emoji: def.emoji, name: def.name, count: 0 });
  t.count++;
}

export function ordinal(n) {
  return n + (["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
}

/* ---------- achievements the score-entry site should offer ---------- */

// data = everything saved so far; game = the game about to be saved.
// Returns [{ player, key, name, emoji, points, reason }] for you to confirm.
export function detect(data, game) {
  if (!counts(game)) return [];
  const found = [];
  const winner = game.order[0];

  // 🎩 Hat-trick: 1st place in 3 of your own games in a row. Resets after each one.
  if (winner) {
    let streak = 0;
    const mine = [...(data.games || []).filter(counts), game]
      .filter(g => g.players.some(n => key(n) === key(winner)));
    for (const g of mine) {
      streak = g.order[0] && key(g.order[0]) === key(winner) ? streak + 1 : 0;
      const awarded = (data.achievements || []).some(a => a.game === g.id && a.key === "hattrick" && key(a.player) === key(winner));
      if (awarded) streak = 0;
    }
    if (streak >= 3) found.push({ player: winner, key: "hattrick", ...TAGS.hattrick, points: HATTRICK_BONUS,
      reason: `${winner} has won 3 games in a row` });
  }

  // 🗡️ Giant Killer: solve before the current #1 at your table (from 5 Dec).
  // When the lead is shared, every joint-#1 counts: beating any one of them
  // earns it. Joint leaders can't claim it off each other.
  if (game.date >= GIANT_KILLER_FROM) {
    const standings = compute(data);
    const best = standings.length ? standings[0].total : 0;
    const leaders = best > 0 ? standings.filter(p => p.total === best) : [];
    const seated = leaders.filter(l => game.players.some(n => key(n) === key(l.name)));
    if (seated.length) {
      const place = l => game.order.findIndex(n => key(n) === key(l.name));
      game.order.forEach((name, pos) => {
        if (seated.some(l => key(l.name) === key(name))) return;
        const beaten = seated.filter(l => {
          const lp = place(l);
          return lp === -1 || pos < lp;
        });
        if (!beaten.length) return;
        const who = beaten.map(l => l.name).join(" and ");
        found.push({ player: name, key: "giantkiller", ...TAGS.giantkiller,
          points: GIANT_KILLER_BONUS,
          reason: `${name} solved before ${beaten.length > 1 ? "joint #1s" : "#1"} ${who}` });
      });
    }
  }
  return found;
}

/* ---------- result entry form (used by the score-entry site) ---------- */

// el: container, players: names at the table, ctx.h: tiny DOM helper.
// Returns { get() } — get() returns { order, wrong } or throws a message.
export function renderEntry(el, players) {
  const state = Object.fromEntries(players.map(p => [p, null])); // number = place, "x" = wrong
  el.innerHTML = `<p class="hint">Tap players in the order they got it right. Mark wrong calls with ✗.</p><div class="res"></div>
    <button type="button" class="ghost reset">↺ Reset</button>`;
  const box = el.querySelector(".res");
  const next = () => Object.values(state).filter(v => typeof v === "number").length + 1;
  const draw = () => {
    box.innerHTML = "";
    for (const p of players) {
      const v = state[p];
      const row = document.createElement("div");
      row.className = "res-row" + (v === "x" ? " wrong" : v ? " right" : "");
      const label = v === "x" ? "✗ Wrong call" : v ? `${ordinal(v)} · +${PLACE_POINTS[v - 1] ?? 0}` : "—";
      row.innerHTML = `<span class="who"></span><span class="what">${label}</span>
        <button type="button" class="ok">✓</button><button type="button" class="no">✗</button>`;
      row.querySelector(".who").textContent = p;
      row.querySelector(".ok").onclick = () => { if (v === null) { state[p] = next(); draw(); } };
      row.querySelector(".no").onclick = () => { if (v === null) { state[p] = "x"; draw(); } };
      box.appendChild(row);
    }
  };
  el.querySelector(".reset").onclick = () => { for (const p of players) state[p] = null; draw(); };
  draw();
  return {
    get() {
      const missing = players.filter(p => state[p] === null);
      if (missing.length) throw `Set a result for ${missing.join(", ")}`;
      const order = players.filter(p => typeof state[p] === "number").sort((a, b) => state[a] - state[b]);
      return { order, wrong: players.filter(p => state[p] === "x") };
    },
  };
}

// One-line summary of a saved game, for the games list.
export function describe(g) {
  const parts = g.order.map((n, i) => `${ordinal(i + 1)} ${n}`);
  if (g.wrong?.length) parts.push(`✗ ${g.wrong.join(", ")}`);
  return parts.join(" · ") + (counts(g) ? "" : " (practice, doesn't count)");
}
