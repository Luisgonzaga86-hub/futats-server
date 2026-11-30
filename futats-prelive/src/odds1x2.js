// odds1x2.js
// 30/11 — Histórico das odds 1X2 de cada jogo. O prelive sobrescreve odd_casa/odd_empate/odd_fora
// a cada pull, então a abertura se perdia. Aqui acrescentamos uma linha (JSONL) em
// data/odds_1x2.jsonl SÓ quando alguma das três odds mudou desde a última gravada daquele jogo.
// Tudo é à prova de falha: se algo der errado, nada quebra e a página segue normal.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const ARQUIVO = path.join(DATA_DIR, 'odds_1x2.jsonl');
const TAIL_BYTES = 6 * 1024 * 1024; // lê só o fim do arquivo (uns 4-5 dias de histórico)

let ultimo = null; // Map id -> "c|e|f" da última linha gravada (carregado do fim do arquivo na 1ª vez)
let cache = { ts: 0, mapa: null };

function garantirPasta() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function num(v) {
  const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
  return Number.isFinite(n) && n >= 1.01 ? n : null;
}

function lerFim() {
  garantirPasta();
  if (!fs.existsSync(ARQUIVO)) return [];
  const { size } = fs.statSync(ARQUIVO);
  const tam = Math.min(size, TAIL_BYTES);
  const fd = fs.openSync(ARQUIVO, 'r');
  const buf = Buffer.alloc(tam);
  fs.readSync(fd, buf, 0, tam, size - tam);
  fs.closeSync(fd);
  const linhas = buf.toString('utf-8').split('\n').filter(Boolean);
  if (size > tam) linhas.shift(); // 1ª linha pode estar cortada
  const out = [];
  for (const l of linhas) { try { out.push(JSON.parse(l)); } catch (_) {} }
  return out;
}

function carregarUltimo() {
  if (ultimo) return ultimo;
  ultimo = new Map();
  try { for (const r of lerFim()) ultimo.set(String(r.id), `${r.c}|${r.e}|${r.f}`); } catch (_) {}
  return ultimo;
}

// jogos = objetos do store (id, data, hora, odd_casa, odd_empate, odd_fora). Grava só o que mudou.
function snapshot(jogos) {
  try {
    const u = carregarUltimo();
    const agora = new Date().toISOString();
    const linhas = [];
    for (const j of jogos) {
      if (!j || j.id == null) continue;
      const c = num(j.odd_casa), e = num(j.odd_empate), f = num(j.odd_fora);
      if (c == null || f == null) continue;
      const chave = `${c}|${e}|${f}`;
      if (u.get(String(j.id)) === chave) continue;
      u.set(String(j.id), chave);
      linhas.push(JSON.stringify({ t: agora, id: j.id, d: j.data ? String(j.data).slice(0, 10) : null, h: j.hora || null, c, e, f }));
    }
    if (linhas.length) { garantirPasta(); fs.appendFileSync(ARQUIVO, linhas.join('\n') + '\n'); cache = { ts: 0, mapa: null }; }
    return linhas.length;
  } catch (err) {
    console.error('[odds1x2] snapshot falhou:', err.message);
    return 0;
  }
}

// Map id -> [{t,c,e,f}] em ordem de gravação (cache de 30s)
function historicoPorJogo() {
  const agora = Date.now();
  if (cache.mapa && agora - cache.ts < 30000) return cache.mapa;
  const mapa = new Map();
  try {
    for (const r of lerFim()) {
      const k = String(r.id);
      if (!mapa.has(k)) mapa.set(k, []);
      mapa.get(k).push(r);
    }
  } catch (err) { console.error('[odds1x2] leitura falhou:', err.message); }
  cache = { ts: agora, mapa };
  return mapa;
}

// Variação do FAVORITO (o lado de menor odd AGORA): { lado, abertura, agora, pct, n, desde } ou null se só há 1 registro
function movFavorito(id, mapa) {
  try {
    const lista = (mapa || historicoPorJogo()).get(String(id));
    if (!lista || lista.length < 2) return null;
    const ult = lista[lista.length - 1], ini = lista[0];
    const lado = ult.c <= ult.f ? 'casa' : 'fora';
    const k = lado === 'casa' ? 'c' : 'f';
    const pct = ini[k] ? ((ult[k] - ini[k]) / ini[k]) * 100 : 0;
    // o favorito da ABERTURA era outro lado? (favorito virou)
    const ladoIni = ini.c <= ini.f ? 'casa' : 'fora';
    return { lado, abertura: ini[k], agora: ult[k], pct, n: lista.length, desde: ini.t, virou: ladoIni !== lado };
  } catch (_) { return null; }
}

module.exports = { snapshot, historicoPorJogo, movFavorito };
