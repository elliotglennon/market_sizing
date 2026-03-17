'use strict';

// ── State ──────────────────────────────────────────────────────────────────
const state = {
  allMarkets: [],       // full dataset from JSON
  pool: [],             // filtered + shuffled queue
  current: null,        // current market object
  hintUsed: false,
  score: 0,
  streak: 0,
  answered: 0,
};

// ── DOM refs ───────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const els = {
  score:         $('score'),
  streak:        $('streak'),
  answered:      $('answered'),

  filterSector:     $('filter-sector'),
  filterDifficulty: $('filter-difficulty'),
  filterRegion:     $('filter-region'),
  btnApplyFilters:  $('btn-apply-filters'),

  noMarkets:     $('no-markets'),
  gameCard:      $('game-card'),
  sessionComplete: $('session-complete'),
  finalScore:    $('final-score'),
  finalAnswered: $('final-answered'),

  metaSector:    $('meta-sector'),
  metaDifficulty: $('meta-difficulty'),
  metaRegion:    $('meta-region'),
  marketName:    $('market-name'),
  marketUnit:    $('market-unit'),
  marketYear:    $('market-year'),
  marketCurrency: $('market-currency'),

  estimateInput: $('estimate-input'),
  btnHint:       $('btn-hint'),
  btnSubmit:     $('btn-submit'),
  hintBox:       $('hint-box'),
  hintText:      $('hint-text'),

  resultPanel:       $('result-panel'),
  resultBadge:       $('result-badge'),
  resultError:       $('result-error'),
  resultAnswer:      $('result-answer'),
  resultDecomposition: $('result-decomposition'),
  resultFunFact:     $('result-fun-fact'),
  resultSource:      $('result-source'),
  btnNext:           $('btn-next'),
  btnRestart:        $('btn-restart'),
};

// ── Utilities ──────────────────────────────────────────────────────────────
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function formatBn(n, currency) {
  const prefix = currency ? currency + ' ' : '';
  if (n >= 1000) return `${prefix}${(n / 1000).toFixed(1)} trillion`;
  if (n >= 1)    return `${prefix}${n.toFixed(1)} billion`;
  return `${prefix}${(n * 1000).toFixed(0)} million`;
}

/**
 * Compute log-scale score and human-readable error string.
 *
 * ratio = max(estimate, answer) / min(estimate, answer)
 * within 2x  → 5 pts (green)
 * within 5x  → 3 pts (amber)
 * within 10x → 1 pt  (amber/red boundary)
 * otherwise  → 0 pts (red)
 */
function scoreGuess(estimate, answer) {
  const ratio = Math.max(estimate, answer) / Math.min(estimate, answer);
  const pctError = ((estimate - answer) / answer) * 100;

  let points, tier;
  if (ratio <= 2)  { points = 5; tier = 'green'; }
  else if (ratio <= 5)  { points = 3; tier = 'amber'; }
  else if (ratio <= 10) { points = 1; tier = 'amber'; }
  else                  { points = 0; tier = 'red'; }

  // Human label
  let errorLabel;
  if (Math.abs(pctError) < 1) {
    errorLabel = 'Spot on!';
  } else if (pctError > 0) {
    errorLabel = `You were ${Math.abs(pctError).toFixed(0)}% too high`;
  } else {
    errorLabel = `You were ${Math.abs(pctError).toFixed(0)}% too low`;
  }

  return { points, tier, errorLabel, ratio };
}

// ── Populate filter dropdowns from meta ───────────────────────────────────
function populateFilters(meta) {
  (meta.sectors || []).forEach(s => {
    const opt = document.createElement('option');
    opt.value = s; opt.textContent = s;
    els.filterSector.appendChild(opt);
  });
  (meta.regions || []).forEach(r => {
    const opt = document.createElement('option');
    opt.value = r; opt.textContent = r;
    els.filterRegion.appendChild(opt);
  });
}

// ── Build filtered pool ────────────────────────────────────────────────────
function buildPool() {
  const sector = els.filterSector.value;
  const difficulty = els.filterDifficulty.value;
  const region = els.filterRegion.value;

  let filtered = state.allMarkets;
  if (sector)     filtered = filtered.filter(m => m.sector === sector);
  if (difficulty) filtered = filtered.filter(m => m.difficulty === difficulty);
  if (region)     filtered = filtered.filter(m => m.region === region);

  state.pool = shuffle(filtered);
}

// ── Render a market card ───────────────────────────────────────────────────
function showMarket(market) {
  state.current = market;
  state.hintUsed = false;

  // Meta tags
  els.metaSector.textContent = market.sector || '';
  els.metaDifficulty.textContent = market.difficulty || '';
  els.metaDifficulty.dataset.value = (market.difficulty || '').toLowerCase();
  els.metaRegion.textContent = market.region || '';

  // Title & details
  els.marketName.textContent = market.name;
  els.marketUnit.textContent = market.unit || 'market size';
  els.marketYear.textContent = market.year || '';
  els.marketCurrency.textContent = market.currency || '';

  // Reset UI
  els.estimateInput.value = '';
  els.estimateInput.disabled = false;
  els.btnHint.disabled = false;
  els.btnSubmit.disabled = false;
  els.hintBox.hidden = true;
  els.hintText.textContent = '';
  els.resultPanel.hidden = true;

  // Show card, hide others
  els.gameCard.hidden = false;
  els.noMarkets.hidden = true;
  els.sessionComplete.hidden = true;

  els.estimateInput.focus();
}

// ── Next market ────────────────────────────────────────────────────────────
function nextMarket() {
  if (state.pool.length === 0) {
    // Session complete
    els.gameCard.hidden = true;
    els.sessionComplete.hidden = false;
    els.finalScore.textContent = state.score;
    els.finalAnswered.textContent = state.answered;
    return;
  }
  showMarket(state.pool.pop());
}

// ── Submit guess ───────────────────────────────────────────────────────────
function submitGuess() {
  const raw = parseFloat(els.estimateInput.value);
  if (isNaN(raw) || raw <= 0) {
    els.estimateInput.focus();
    return;
  }

  const market = state.current;
  const answer = market.answer_bn;
  const { points, tier, errorLabel } = scoreGuess(raw, answer);

  // Update session stats
  state.score += points;
  state.answered += 1;
  state.streak = points > 0 ? state.streak + 1 : 0;

  els.score.textContent = state.score;
  els.streak.textContent = state.streak;
  els.answered.textContent = state.answered;

  // Disable inputs
  els.estimateInput.disabled = true;
  els.btnHint.disabled = true;
  els.btnSubmit.disabled = true;

  // Score badge
  const pointsLabel = points === 1 ? '1 pt' : `${points} pts`;
  els.resultBadge.textContent = pointsLabel;
  els.resultBadge.className = `result-badge ${tier}`;

  // Error label
  els.resultError.textContent = errorLabel;

  // Answer details
  els.resultAnswer.textContent = formatBn(answer, market.currency);
  els.resultDecomposition.textContent = market.decomposition || 'No decomposition provided.';
  els.resultFunFact.textContent = market.fun_fact || '';
  els.resultSource.textContent = market.source || '';

  els.resultPanel.hidden = false;
  els.resultPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── Hint ───────────────────────────────────────────────────────────────────
function showHint() {
  if (state.hintUsed) return;
  state.hintUsed = true;
  els.hintText.textContent = state.current.hint || 'No hint available.';
  els.hintBox.hidden = false;
  els.btnHint.disabled = true;
}

// ── Restart (reshuffle same filters) ──────────────────────────────────────
function restart() {
  state.score = 0;
  state.streak = 0;
  state.answered = 0;
  els.score.textContent = 0;
  els.streak.textContent = 0;
  els.answered.textContent = 0;
  els.sessionComplete.hidden = true;
  applyFiltersAndStart();
}

// ── Apply filters ──────────────────────────────────────────────────────────
function applyFiltersAndStart() {
  buildPool();
  if (state.pool.length === 0) {
    els.gameCard.hidden = true;
    els.sessionComplete.hidden = true;
    els.noMarkets.hidden = false;
    return;
  }
  nextMarket();
}

// ── Event listeners ────────────────────────────────────────────────────────
els.btnHint.addEventListener('click', showHint);
els.btnSubmit.addEventListener('click', submitGuess);
els.btnNext.addEventListener('click', nextMarket);
els.btnRestart.addEventListener('click', restart);
els.btnApplyFilters.addEventListener('click', applyFiltersAndStart);

els.estimateInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !els.btnSubmit.disabled) submitGuess();
});

// ── Boot ───────────────────────────────────────────────────────────────────
(async function init() {
  try {
    const res = await fetch('data/markets.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.allMarkets = data.markets || [];

    if (state.allMarkets.length === 0) {
      els.gameCard.hidden = true;
      els.noMarkets.hidden = false;
      els.noMarkets.querySelector('p').textContent =
        'No markets found. Drop your markets.json into data/ and reload.';
      return;
    }

    populateFilters(data.meta || {});
    applyFiltersAndStart();

  } catch (err) {
    console.error('Failed to load markets.json:', err);
    els.gameCard.hidden = true;
    els.noMarkets.hidden = false;
    els.noMarkets.querySelector('p').textContent =
      'Could not load data/markets.json. Make sure the file exists and you\'re serving this page over HTTP (not file://).';
  }
})();
