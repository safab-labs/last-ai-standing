const fs = require("fs");
const path = require("path");

const MODELS_PATH = path.join(__dirname, "models.json");
const DATA_DIR = path.join(__dirname, "data");
const STATE_PATH = path.join(DATA_DIR, "state.json");

const DEFAULT_ROUND_MS = (Number(process.env.ROUND_MINUTES) || 24 * 60) * 60 * 1000;

function loadModels() {
  return JSON.parse(fs.readFileSync(MODELS_PATH, "utf8"));
}

function createInitialState(now = Date.now(), roundDurationMs = DEFAULT_ROUND_MS) {
  const models = loadModels();
  return {
    season: 1,
    round: 1,
    roundDurationMs,
    roundEndsAt: now + roundDurationMs,
    winnerId: null,
    aliveIds: models.map((m) => m.id),
    eliminated: [],
    eliminates: {},
    shields: {},
    eliminatedByVoter: {},
    shieldedByVoter: {},
    feed: [
      {
        at: new Date(now).toISOString(),
        text: "Season 1 Arena opened. 16 AIs enter—only 1 leaves.",
      },
    ],
  };
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadState() {
  ensureDataDir();
  if (!fs.existsSync(STATE_PATH)) {
    const initial = createInitialState();
    saveState(initial);
    return initial;
  }
  const parsed = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
  // Migrate older v1 state files cleanly if present
  if (!parsed.eliminates) parsed.eliminates = {};
  if (!parsed.shields) parsed.shields = {};
  if (!parsed.eliminatedByVoter) parsed.eliminatedByVoter = {};
  if (!parsed.shieldedByVoter) parsed.shieldedByVoter = {};
  if (!parsed.feed) parsed.feed = [];
  return parsed;
}

function saveState(state) {
  ensureDataDir();
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8");
}

function pushFeed(state, text, now = Date.now()) {
  state.feed.unshift({ at: new Date(now).toISOString(), text });
  if (state.feed.length > 20) state.feed = state.feed.slice(0, 20);
}

function getDangerRanking(state) {
  return state.aliveIds
    .map((id) => {
      const elim = state.eliminates[id] || 0;
      const shld = state.shields[id] || 0;
      return {
        id,
        eliminates: elim,
        shields: shld,
        netDanger: elim - shld,
      };
    })
    .sort((a, b) => b.netDanger - a.netDanger || b.eliminates - a.eliminates);
}

function resolveRoundIfNeeded(state, now = Date.now()) {
  if (state.winnerId || state.aliveIds.length <= 1) {
    if (!state.winnerId && state.aliveIds.length === 1) {
      state.winnerId = state.aliveIds[0];
      saveState(state);
    }
    return state;
  }

  if (now < state.roundEndsAt) {
    return state;
  }

  const models = loadModels();
  const ranking = getDangerRanking(state);
  const totalActions = ranking.reduce((sum, r) => sum + r.eliminates + r.shields, 0);

  if (totalActions > 0 && ranking.length > 0) {
    const victim = ranking[0];
    const modelObj = models.find((m) => m.id === victim.id);
    state.aliveIds = state.aliveIds.filter((id) => id !== victim.id);
    state.eliminated.unshift({
      round: state.round,
      id: victim.id,
      eliminates: victim.eliminates,
      shields: victim.shields,
      netDanger: victim.netDanger,
      roast: modelObj ? modelObj.roast : `${victim.id} was eliminated.`,
      eliminatedAt: new Date(now).toISOString(),
    });
    pushFeed(
      state,
      `Round ${state.round} Cut: ${modelObj ? modelObj.roast : victim.id}`,
      now
    );
  } else {
    pushFeed(state, `Round ${state.round} ended with no votes—everyone survived!`, now);
  }

  if (state.aliveIds.length === 1) {
    state.winnerId = state.aliveIds[0];
    const champ = models.find((m) => m.id === state.winnerId);
    pushFeed(state, `CROWNED: ${champ ? champ.name : state.winnerId} is the Last AI Standing!`, now);
  } else {
    state.round += 1;
    state.roundEndsAt = now + (state.roundDurationMs || DEFAULT_ROUND_MS);
    state.eliminates = {};
    state.shields = {};
    state.eliminatedByVoter = {};
    state.shieldedByVoter = {};
  }

  saveState(state);
  return state;
}

function castAction({ voterKey, targetId, action = "eliminate", now = Date.now() }) {
  const state = resolveRoundIfNeeded(loadState(), now);
  const models = loadModels();
  const targetModel = models.find((m) => m.id === targetId);

  if (state.winnerId) {
    return { ok: false, status: 400, error: "Season has already ended.", state };
  }
  if (!state.aliveIds.includes(targetId)) {
    return { ok: false, status: 400, error: "This AI is not active in the current round.", state };
  }
  if (action !== "eliminate" && action !== "shield") {
    return { ok: false, status: 400, error: "Invalid action. Use 'eliminate' or 'shield'.", state };
  }

  if (action === "eliminate") {
    if (state.eliminatedByVoter[voterKey]) {
      return { ok: false, status: 409, error: "You already used your Eliminate vote this round.", state };
    }
    if (state.shieldedByVoter[voterKey] === targetId) {
      return { ok: false, status: 400, error: "You can't eliminate the same AI you shielded!", state };
    }
    state.eliminatedByVoter[voterKey] = targetId;
    state.eliminates[targetId] = (state.eliminates[targetId] || 0) + 1;
    pushFeed(state, `Someone launched a strike at ${targetModel ? targetModel.name : targetId}!`, now);
  } else {
    if (state.shieldedByVoter[voterKey]) {
      return { ok: false, status: 409, error: "You already used your Shield this round.", state };
    }
    if (state.eliminatedByVoter[voterKey] === targetId) {
      return { ok: false, status: 400, error: "You can't shield the same AI you voted to eliminate!", state };
    }
    state.shieldedByVoter[voterKey] = targetId;
    state.shields[targetId] = (state.shields[targetId] || 0) + 1;
    pushFeed(state, `Someone deployed a Shield for ${targetModel ? targetModel.name : targetId}!`, now);
  }

  saveState(state);
  return { ok: true, status: 200, state };
}

function getPublicView(voterKey, now = Date.now()) {
  const models = loadModels();
  const state = resolveRoundIfNeeded(loadState(), now);
  const myEliminate = voterKey ? state.eliminatedByVoter[voterKey] || null : null;
  const myShield = voterKey ? state.shieldedByVoter[voterKey] || null : null;

  const ranking = getDangerRanking(state);
  const dangerZone = ranking.slice(0, 5).map((r) => {
    const m = models.find((x) => x.id === r.id);
    return {
      id: r.id,
      name: m ? m.name : r.id,
      short: m ? m.short : r.id,
      accent: m ? m.accent : "#ef4444",
      eliminates: r.eliminates,
      shields: r.shields,
      netDanger: r.netDanger,
    };
  });

  return {
    season: state.season,
    round: state.round,
    roundEndsAt: state.roundEndsAt,
    serverNow: now,
    winnerId: state.winnerId,
    myEliminate,
    myShield,
    dangerZone,
    feed: state.feed,
    eliminated: state.eliminated,
    models: models.map((m) => {
      const alive = state.aliveIds.includes(m.id);
      const elimInfo = state.eliminated.find((e) => e.id === m.id) || null;
      const eliminates = state.eliminates[m.id] || 0;
      const shields = state.shields[m.id] || 0;
      return {
        ...m,
        alive,
        eliminatedRound: elimInfo ? elimInfo.round : null,
        eliminates,
        shields,
        netDanger: eliminates - shields,
      };
    }),
  };
}

module.exports = {
  createInitialState,
  loadState,
  saveState,
  resolveRoundIfNeeded,
  castAction,
  getPublicView,
};
