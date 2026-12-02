// corretorMatch.js — 01/12: casa o jogo lido na corretora (Sportmarket) com o jogo do prelive,
// por data + horário (BRT) + nome dos times. Módulo puro (sem dependências), testável sozinho.

const STOP = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'cd', 'ud', 'sd', 'cs', 'as', 'us', 'ss', 'sv', 'fk', 'sk', 'bk', 'if', 'club', 'de', 'del', 'la', 'el', 'the', 'and', 'ii', 'women', 'w']);
const ALIAS = [
  [/\bman\b/g, 'manchester'], [/\butd\b/g, 'united'], [/\bnott'?m\b/g, 'nottingham'], [/\binter\b/g, 'inter'],
  [/\bst\.?\b/g, 'saint'], [/\batl\b/g, 'atletico'], [/\bmgladbach\b/g, 'monchengladbach'], [/\bwolves\b/g, 'wolverhampton'],
  [/\bspurs\b/g, 'tottenham'], [/\bbayern munchen\b/g, 'bayern munich'], [/\bmunchen\b/g, 'munich'], [/\bkoln\b/g, 'cologne'], [/\bmg\b/g, 'mineiro'], [/\bda gama\b/g, ''],
];

function limpa(s) {
  let t = String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  t = t.replace(/&/g, ' and ').replace(/[''`´]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [rx, to] of ALIAS) t = t.replace(rx, to);
  return t;
}
function tokens(s) {
  const out = limpa(s).split(' ').filter((w) => w && !STOP.has(w));
  return out.length ? out : limpa(s).split(' ').filter(Boolean);
}
function igualTok(a, b) {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true; // "atletico" ~ "atletico-mg" ou "dortmund" ~ "dortmun"
  return false;
}
// 0..1 — quanto dois nomes de time parecem o mesmo time
function scoreTime(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.length || !B.length) return 0;
  if (limpa(a) === limpa(b)) return 1;
  let comuns = 0;
  const usados = new Set();
  for (const x of A) {
    const i = B.findIndex((y, k) => !usados.has(k) && igualTok(x, y));
    if (i >= 0) { usados.add(i); comuns++; }
  }
  if (!comuns) return 0;
  const jacc = comuns / (A.length + B.length - comuns);
  const sub = comuns / Math.min(A.length, B.length); // um nome contido no outro (ex.: "Sunderland FC" x "Sunderland")
  return Math.max(jacc, sub * 0.9);
}
function minutos(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}
// jogosPrelive: [{id, data:'YYYY-MM-DD', hora:'HH:MM', mandante, visitante}]; g: {data, hora, mandante, visitante}
// devolve {jogo, score} do melhor candidato (ou null)
function achar(jogosPrelive, g, tolMin = 75) {
  let melhor = null;
  const hg = minutos(g.hora);
  for (const j of jogosPrelive) {
    if (String(j.data || '').slice(0, 10) !== g.data) continue;
    const hj = minutos(j.hora);
    if (hg !== null && hj !== null && Math.abs(hg - hj) > tolMin) continue;
    const sh = scoreTime(j.mandante, g.mandante), sa = scoreTime(j.visitante, g.visitante);
    const ok = (sh >= 0.5 && sa >= 0.5) || (Math.max(sh, sa) >= 0.99 && Math.min(sh, sa) >= 0.3);
    if (!ok) continue;
    const sc = sh + sa;
    if (!melhor || sc > melhor.score) melhor = { jogo: j, score: sc, sh, sa };
  }
  return melhor;
}
module.exports = { achar, scoreTime, tokens, limpa };
