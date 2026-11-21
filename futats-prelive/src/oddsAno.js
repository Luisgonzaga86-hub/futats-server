// oddsAno.js
// 21/11 — Baixa, DIA A DIA, as odds pré-jogo do ano (api-games-odds-day: Over 2,5 back
// e BTTS sim back) e guarda um arquivo por dia no volume (data/odds_ano/AAAA-MM-DD.json).
//
// • Roda sozinho à noite (janela configurável, horário de Brasília), 1 chamada a cada
//   ODDS_ANO_PAUSA_MS (padrão 25 s). Sai da janela → para; entra de novo na noite seguinte
//   e continua de onde parou (dias já baixados são pulados). Quando termina o histórico,
//   passa a baixar só o dia novo (ontem) em cada noite.
// • Páginas (com ?senha=, igual ao resto do site):
//     /odds-ano                 → andamento + links
//     /odds-ano/iniciar         → começa AGORA (ignora a janela da noite)
//     /odds-ano/parar           → para o download
//     /odds-ano.json            → todos os jogos juntos (JSON)
//     /odds-ano.csv             → todos os jogos juntos (CSV)
//     /odds-ano/dia/AAAA-MM-DD.json → um dia só
//
// Variáveis (todas opcionais): ODDS_ANO_INICIO (2025-10-24), ODDS_ANO_PAUSA_MS (25000),
// ODDS_ANO_HORA_INICIO (21), ODDS_ANO_HORA_FIM (7), ODDS_ANO_DIR, FUTATS_ODDS_DAY_URL.
// Usa FUTATS_PRE_URL e FUTATS_TOKEN, já existentes no Railway (mesma API de odds).

const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');

const DATA_DIR = path.join(__dirname, '..', 'data');
const PASTA = process.env.ODDS_ANO_DIR || path.join(DATA_DIR, 'odds_ano');
const ESTADO = path.join(PASTA, '_estado.json');

const INICIO = process.env.ODDS_ANO_INICIO || '2025-10-24';
const PAUSA_MS = Number(process.env.ODDS_ANO_PAUSA_MS || 25000);
const HORA_INICIO = Number(process.env.ODDS_ANO_HORA_INICIO || 21);
const HORA_FIM = Number(process.env.ODDS_ANO_HORA_FIM || 7);

let rodando = false;
let parar = false;
let forcar = false; // true = ignora a janela da noite
let ultimoErro = null;
let ultimoDia = null;
let diasVazios = [];
try { diasVazios = JSON.parse(fs.readFileSync(ESTADO, 'utf8')).dias_vazios || []; } catch (_) {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function baseUrl() {
  if (process.env.FUTATS_ODDS_DAY_URL) return process.env.FUTATS_ODDS_DAY_URL;
  const base = (process.env.FUTATS_PRE_URL || '').replace(/\/api-games-pre\/?$/, '');
  return `${base}/api-games-odds-day`;
}

function agoraBrasilia() {
  return new Date(Date.now() - 3 * 60 * 60 * 1000);
}
function ontemBrasilia() {
  const d = agoraBrasilia();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function dentroDaJanela() {
  const h = agoraBrasilia().getUTCHours();
  return HORA_INICIO > HORA_FIM ? h >= HORA_INICIO || h < HORA_FIM : h >= HORA_INICIO && h < HORA_FIM;
}

function dias(de, ate) {
  const out = [];
  const d = new Date(de + 'T00:00:00Z');
  const f = new Date(ate + 'T00:00:00Z');
  while (d <= f) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function garantirPasta() {
  if (!fs.existsSync(PASTA)) fs.mkdirSync(PASTA, { recursive: true });
}
const arqDia = (dia) => path.join(PASTA, `${dia}.json`);
const temDia = (dia) => fs.existsSync(arqDia(dia));

function pendentes() {
  return dias(INICIO, ontemBrasilia()).filter((d) => !temDia(d));
}

function achatar(json) {
  if (!Array.isArray(json)) json = [json];
  const out = [];
  for (const bloco of json) {
    const ev = bloco && Array.isArray(bloco.eventos) ? bloco.eventos : [];
    for (const e of ev) out.push(e);
  }
  return out;
}

async function baixarDia(dia) {
  const token = process.env.FUTATS_TOKEN;
  if (!token) throw new Error('FUTATS_TOKEN não definido');
  const url = `${baseUrl()}?data=${dia}`;
  let erro;
  for (let t = 1; t <= 4; t++) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 120000);
    try {
      const r = await fetch(url, { headers: { 'x-token': token }, signal: ctl.signal });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const texto = await r.text();
      // 21/11 — a API responde 200 com corpo vazio nos dias sem dados (ex.: 2025-10-26):
      // isso é "dia vazio", não erro. Fica registrado na lista de dias vazios.
      if (!texto.trim()) return { jogos: [], vazio: true };
      let json;
      try {
        json = JSON.parse(texto);
      } catch (e) {
        throw new Error('resposta não é JSON: ' + texto.slice(0, 80).replace(/\s+/g, ' '));
      }
      return { jogos: achatar(json), vazio: false };
    } catch (e) {
      erro = e;
      await sleep(2000 * t * t);
    } finally {
      clearTimeout(to);
    }
  }
  throw erro;
}

function salvarEstado(extra) {
  try {
    garantirPasta();
    fs.writeFileSync(
      ESTADO,
      JSON.stringify({ atualizado_em: new Date().toISOString(), ultimo_dia: ultimoDia, ultimo_erro: ultimoErro, dias_vazios: diasVazios, ...extra })
    );
  } catch (_) {}
}

async function rodar() {
  if (rodando) return;
  rodando = true;
  parar = false;
  ultimoErro = null;
  garantirPasta();
  console.log('[oddsAno] iniciando download (pausa', PAUSA_MS, 'ms)');
  try {
    for (const dia of pendentes()) {
      if (parar) break;
      if (!forcar && !dentroDaJanela()) break;
      let vazio = false;
      try {
        const r = await baixarDia(dia);
        vazio = r.vazio || r.jogos.length === 0;
        fs.writeFileSync(arqDia(dia), JSON.stringify(r.jogos));
        if (vazio) diasVazios.push(dia);
        ultimoDia = dia;
        salvarEstado({});
      } catch (e) {
        ultimoErro = `${dia}: ${e.message || e}`;
        console.error('[oddsAno] erro', ultimoErro);
        salvarEstado({});
        // não grava o dia, tenta de novo na próxima rodada
      }
      await sleep(vazio ? Math.min(PAUSA_MS, 3000) : PAUSA_MS);
    }
  } finally {
    rodando = false;
    forcar = false;
    console.log('[oddsAno] parou. Faltam', pendentes().length, 'dia(s).');
  }
}

function iniciarAgendador() {
  setInterval(() => {
    try {
      if (!rodando && dentroDaJanela() && pendentes().length) rodar().catch(console.error);
    } catch (e) {
      console.error('[oddsAno]', e);
    }
  }, 60 * 1000);
}

// ── leitura dos arquivos ──────────────────────────────────────────────
function listarDias() {
  garantirPasta();
  return fs
    .readdirSync(PASTA)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map((f) => f.slice(0, 10))
    .sort();
}
function todosOsJogos() {
  const out = [];
  for (const dia of listarDias()) {
    let arr = [];
    try {
      arr = JSON.parse(fs.readFileSync(arqDia(dia), 'utf8'));
    } catch (_) {}
    for (const j of arr) out.push({ dia, ...j });
  }
  return out;
}
const COLS = ['dia', 'id', 'data', 'hora', 'pais', 'campeonato', 'mandante', 'visitante', 'over_25_back', 'btts_yes_back'];
function csv(jogos) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [COLS.join(',')].concat(jogos.map((j) => COLS.map((c) => esc(j[c])).join(','))).join('\n');
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function registrar(app, checarSenha) {
  app.get('/odds-ano', checarSenha, (req, res) => {
    const feitos = listarDias();
    const pend = pendentes();
    const s = encodeURIComponent(req.query.senha || '');
    let estado = {};
    try {
      estado = JSON.parse(fs.readFileSync(ESTADO, 'utf8'));
    } catch (_) {}
    const eta = Math.round((pend.length * PAUSA_MS) / 60000);
    res.send(`<html><head><meta charset="utf-8" /><title>Odds do ano</title>
      <style>body{font-family:sans-serif;background:#111;color:#eee;padding:20px;line-height:1.6}a{color:#4fd1c5}</style></head><body>
      <h2>📥 Odds do ano (Over 2,5 e BTTS)</h2>
      <p>Status: <b>${rodando ? 'baixando agora' : 'parado'}</b> · janela da noite: ${HORA_INICIO}h às ${HORA_FIM}h (Brasília) · pausa: ${PAUSA_MS / 1000}s por chamada</p>
      <p>Dias baixados: <b>${feitos.length}</b> (${esc(feitos[0] || '–')} a ${esc(feitos[feitos.length - 1] || '–')}) · faltam <b>${pend.length}</b> (uns ${eta} min)</p>
      <p>Dias vazios (a API não trouxe jogos): <b>${diasVazios.length}</b>${diasVazios.length ? ' · últimos: ' + esc(diasVazios.slice(-5).join(', ')) : ''}</p>
      <p>Último dia baixado: ${esc(ultimoDia || estado.ultimo_dia || '–')} · último erro: ${esc(ultimoErro || estado.ultimo_erro || 'nenhum')}</p>
      <p><a href="/odds-ano/iniciar?senha=${s}">▶️ Começar agora</a> · <a href="/odds-ano/parar?senha=${s}">⏹ Parar</a></p>
      <p>⬇️ <a href="/odds-ano.json?senha=${s}">Baixar tudo (JSON)</a> · <a href="/odds-ano.csv?senha=${s}">Baixar tudo (CSV)</a></p>
      <p><a href="/?senha=${s}">Voltar</a></p></body></html>`);
  });

  app.get('/odds-ano/iniciar', checarSenha, (req, res) => {
    const s = encodeURIComponent(req.query.senha || '');
    if (!process.env.FUTATS_TOKEN) return res.status(500).send('FUTATS_TOKEN não está definido no Railway.');
    if (!rodando) {
      forcar = true;
      rodar().catch(console.error);
    }
    res.redirect(`/odds-ano?senha=${s}`);
  });

  app.get('/odds-ano/parar', checarSenha, (req, res) => {
    parar = true;
    res.redirect(`/odds-ano?senha=${encodeURIComponent(req.query.senha || '')}`);
  });

  app.get('/odds-ano.json', checarSenha, (req, res) => {
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="odds_ano.json"');
    res.send(JSON.stringify(todosOsJogos()));
  });

  app.get('/odds-ano.csv', checarSenha, (req, res) => {
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="odds_ano.csv"');
    res.send(csv(todosOsJogos()));
  });

  app.get('/odds-ano/dia/:dia.json', checarSenha, (req, res) => {
    const dia = req.params.dia;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !temDia(dia)) return res.status(404).send('Dia não encontrado.');
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.send(fs.readFileSync(arqDia(dia), 'utf8'));
  });
}

module.exports = { registrar, iniciarAgendador };
