// fichaOdds.js
// 30/11 — Odds do corretor que o Luis digita na "Ficha do jogo" (por jogo e por
// mercado). Só acrescenta linhas (JSONL) em data/ficha_odds.jsonl (volume
// persistente do Railway). Cada linha guarda também a justa/mínima do "Meu
// perfil" no momento, pra estudar depois quanto da odd digitada tinha valor.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const ARQUIVO = path.join(DATA_DIR, 'ficha_odds.jsonl');

function garantirPasta() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function parseOdd(v) {
  const n = parseFloat(String(v == null ? '' : v).trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 1.01 && n <= 50 ? n : null;
}

function brt(d) {
  const b = new Date(d.getTime() - 3 * 3600 * 1000).toISOString();
  return { data: b.slice(0, 10), hora: b.slice(11, 19) };
}

function salvar(registro) {
  garantirPasta();
  const agora = new Date();
  const b = brt(agora);
  const linha = { salvo_em: agora.toISOString(), salvo_data_brt: b.data, salvo_hora_brt: b.hora, ...registro };
  fs.appendFileSync(ARQUIVO, JSON.stringify(linha) + '\n');
  return linha;
}

function ler() {
  garantirPasta();
  if (!fs.existsSync(ARQUIVO)) return [];
  const out = [];
  for (const l of fs.readFileSync(ARQUIVO, 'utf-8').split('\n')) {
    if (!l) continue;
    try { out.push(JSON.parse(l)); } catch (_) {}
  }
  return out;
}

// Última odd digitada por mercado: { mercado: {odd, hora} }
function ultimasDoJogo(id) {
  const mapa = {};
  for (const r of ler()) {
    if (String(r.id) !== String(id)) continue;
    mapa[r.mercado] = { odd: r.odd, hora: r.salvo_hora_brt, data: r.salvo_data_brt };
  }
  return mapa;
}

module.exports = { parseOdd, salvar, ultimasDoJogo, ler };
