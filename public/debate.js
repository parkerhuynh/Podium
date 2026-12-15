'use strict';
/* Debate topic data and map templates. */

const TOPIC = {
  season: '2026-27',
  resolution: 'Resolved: The United States federal government should establish national health insurance in the United States.',
  affs: [
    ['Single payer', 'Government is the one payer for all care. Advantages: inequality, coverage, costs, economy, admin savings, drug prices, trust, job lock.'],
    ['Public option', 'A government plan on the ACA exchanges. Advantages: coverage and costs, stabilizing the ACA, job lock.'],
    ['ACA fixes', 'Universalize the ACA: auto-enrollment, reinsurance, rate caps, bring back the EPTCs, raise the mandate penalty.'],
    ['Catastrophic coverage', 'Covers only very high costs. Advantage: medical bankruptcy. Built to dodge the best DAs.'],
    ['Vouchers / premium support', 'Fixed-value voucher for a private plan. Market and fiscal advantages; expect T-NHI.'],
    ['Population subsets', 'NHI for one group: undocumented immigrants, military, Native nations (IHS), territories, prisoners, the poor, the elderly.'],
    ['Care subsets', 'One kind of care for everyone: mental health, long-term care, reproductive, gender-affirming, telehealth, drugs.'],
    ['Courts / right to health', 'The Supreme Court recognizes a Fourteenth Amendment right to healthcare.'],
  ],
  neg: [
    ['DAs', 'Politics (after the midterms: veto fights, lame duck, 2028), Pharma/biotech innovation, Economy and market shock, IRS / HHS tradeoff, budget tradeoff, federalism, gradualism, movements, payment-model innovation, taxes and capital flight.'],
    ['CPs', 'Uniform 50-state CP, NHS / nationalization, public option, free markets, funding CPs, PICs (group or coverage type), cities, international, advantage CPs.'],
    ['Ks', 'Cap (NHS alt, movements alt, socialism alt), Libertarian anarchism, Fiat K, antiblackness, settler colonialism, disability / medicalization, biopolitics, security, degrowth.'],
    ['T', 'NHI excludes single payer / includes single payer, T-establish, T-universal, T-comprehensive (the 10 EHBs), T-mandatory, T-subsets, T-USFG vs K affs.'],
    ['Impact turns', 'Inequality good, democracy collapse good, growth bad, cap good.'],
  ],
};

/* ---------- map templates (x, y in world units) ---------- */
const TEMPLATES = {
  blank: { name: 'Blank board', nodes: [], edges: [] },
  aff: { name: 'Aff — 1AC', nodes: [
      ['p', 'topic', 'Plan text', 420, 40, 'Thus: the USFG should …'],
      ['a1', 'aff', 'Advantage 1', 120, 200, 'Uniqueness → link → internal link → impact'],
      ['u1', 'card', 'Uniqueness: status quo failing now', 0, 360, '[CUT] most recent evidence'],
      ['l1', 'card', 'Link / internal link', 0, 500, ''],
      ['i1', 'card', 'Impact → extinction / nuclear war', 0, 640, ''],
      ['a2', 'aff', 'Advantage 2', 720, 200, ''],
      ['i2', 'card', 'Impact', 760, 380, ''],
      ['s', 'aff', 'Solvency: the plan solves', 420, 360, 'Mechanism, only the plan, funding'],
      ['pre', 'question', 'Pre-empts: CPs, DAs, impact turns', 420, 540, ''],
    ], edges: [['a1', 'p'], ['a2', 'p'], ['u1', 'a1'], ['l1', 'a1'], ['i1', 'a1'], ['i2', 'a2'], ['s', 'p'], ['pre', 's', 'answer']] },
  da: { name: 'Disadvantage', nodes: [
      ['da', 'topic', 'DA name', 380, 30, 'Uniqueness · link · internal link · impact'],
      ['u', 'neg', 'Uniqueness', 40, 200, ''], ['l', 'neg', 'Link', 300, 200, ''], ['il', 'neg', 'Internal link', 560, 200, ''], ['i', 'neg', 'Impact', 820, 200, ''],
      ['ov', 'note', 'Block overview: impact calculus + turns case', 380, 360, ''],
      ['a1', 'aff', '2AC: non-unique / thumpers', 40, 480, ''], ['a2', 'aff', '2AC: no link / link turn', 300, 480, ''],
      ['a3', 'aff', '2AC: impact defense / turn', 820, 480, ''],
    ], edges: [['u', 'da'], ['l', 'da'], ['il', 'da'], ['i', 'da'], ['a1', 'u', 'answer'], ['a2', 'l', 'answer'], ['a3', 'i', 'answer']] },
  cp: { name: 'Counterplan', nodes: [
      ['cp', 'topic', 'CP text', 380, 30, 'What the neg does instead'],
      ['sol', 'neg', 'Solvency / function card', 80, 200, ''], ['nb', 'neg', 'Net benefit → impact', 680, 200, ''],
      ['comp', 'question', 'Competition: functional / textual?', 380, 220, ''],
      ['p1', 'aff', 'Perm do both', 120, 420, ''], ['p2', 'aff', 'Perm do the CP', 380, 420, ''], ['def', 'aff', 'Solvency deficits', 640, 420, ''],
      ['th', 'note', 'Theory: condo, PICs, process, multi-actor', 380, 580, ''],
    ], edges: [['sol', 'cp'], ['nb', 'cp'], ['comp', 'cp'], ['p1', 'comp', 'answer'], ['p2', 'comp', 'answer'], ['def', 'sol', 'answer']] },
  k: { name: 'Kritik', nodes: [
      ['k', 'topic', 'K name', 380, 30, ''],
      ['l', 'neg', 'Link(s)', 40, 200, 'To the aff’s assumptions, reps or method'], ['i', 'neg', 'Impact', 300, 200, ''],
      ['alt', 'neg', 'Alternative', 560, 200, ''], ['fw', 'neg', 'Framework / role of the ballot', 820, 200, ''],
      ['p', 'aff', 'Perm: plan + alt', 560, 400, ''], ['nl', 'aff', 'No link / link turn', 40, 400, ''], ['afw', 'aff', 'Aff framework: weigh the plan', 820, 400, ''],
      ['co', 'aff', 'Case outweighs', 300, 400, ''],
    ], edges: [['l', 'k'], ['i', 'k'], ['alt', 'k'], ['fw', 'k'], ['p', 'alt', 'answer'], ['nl', 'l', 'answer'], ['afw', 'fw', 'answer'], ['co', 'i', 'answer']] },
  t: { name: 'Topicality', nodes: [
      ['t', 'topic', 'T — [word]', 380, 30, ''],
      ['in', 'neg', 'Interpretation (definition card)', 40, 200, ''], ['v', 'neg', 'Violation', 300, 200, ''],
      ['st', 'neg', 'Standards: limits, ground, predictability', 560, 200, ''], ['vo', 'neg', 'Voters: fairness, education', 820, 200, ''],
      ['wm', 'aff', 'We meet', 300, 400, ''], ['ci', 'aff', 'Counter-interpretation', 40, 400, ''], ['r', 'aff', 'Reasonability', 820, 400, ''],
    ], edges: [['in', 't'], ['v', 't'], ['st', 't'], ['vo', 't'], ['wm', 'v', 'answer'], ['ci', 'in', 'answer'], ['r', 'vo', 'answer']] },
  theory: { name: 'Theory', nodes: [
      ['th', 'topic', 'Theory — [what’s illegitimate]', 380, 30, ''],
      ['in', 'neg', 'Interpretation', 40, 200, ''], ['v', 'neg', 'Violation / we meet', 300, 200, ''],
      ['st', 'neg', 'Standards — Prefer it:', 560, 200, ''], ['r', 'neg', 'Remedy', 820, 200, ''],
      ['d', 'aff', 'Now, defense:', 560, 400, ''],
    ], edges: [['in', 'th'], ['v', 'th'], ['st', 'th'], ['r', 'th'], ['d', 'st', 'answer']] },
  opp: { name: 'Opponent prep', nodes: [
      ['team', 'topic', 'Opponent — school / team', 380, 30, 'Check their disclosure on the caselist'],
      ['aff', 'aff', 'Their aff: plan, advantages', 60, 200, ''], ['neg', 'neg', 'Their neg: past 2NRs', 700, 200, ''],
      ['s1', 'question', 'Strategy vs. their aff', 60, 400, ''], ['s2', 'question', 'Answers to their best 2NR', 700, 400, ''],
      ['j', 'note', 'Judge preferences', 380, 300, ''],
    ], edges: [['aff', 'team'], ['neg', 'team'], ['s1', 'aff', 'answer'], ['s2', 'neg', 'answer']] },
};
