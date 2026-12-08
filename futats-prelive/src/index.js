// index.js
// Servidor principal: sobe a página web onde você vê os jogos do dia e pede
// a análise de qualquer um manualmente. Também liga o agendador automático.

require('dotenv').config();
const express = require('express');
const store = require('./store');
const scheduler = require('./scheduler');
const futatsClient = require('./futatsClient');
const oddsStore = require('./oddsStore');
const oddsVista = require('./oddsVista');
const fichaOdds = require('./fichaOdds'); // 30/11 — odds digitadas na Ficha do jogo
const corretorMatch = require('./corretorMatch'); // 01/12 — casa o jogo lido na corretora com o jogo do prelive
const odds1x2 = require('./odds1x2'); // 30/11 — histórico do 1X2 (abertura → agora)
const fs = require('fs');
const path = require('path');
const oddsAno = require('./oddsAno'); // 21/11 — baixa as odds do ano (Over 2,5 e BTTS) à noite

const app = express();
app.use(express.json({ limit: '100kb' })); // 19/11 — corpo JSON do registro de odd ao vivo
const PORT = process.env.PORT || 3000;

// Proteção simples por senha (via ?senha=xxx na URL)
function checarSenha(req, res, next) {
  if (req.query.senha !== process.env.WEB_PASSWORD) {
    return res.status(401).send('Senha incorreta. Acesse com ?senha=SUASENHA na URL.');
  }
  next();
}

// Evita que o texto da análise quebre o HTML da página (escapa < > & etc.)
function escapeHtml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Data de hoje em horário de Brasília (UTC-3), no formato YYYY-MM-DD
function hojeBrasilia() {
  const agora = new Date();
  const brasilia = new Date(agora.getTime() - 3 * 60 * 60 * 1000);
  return brasilia.toISOString().slice(0, 10);
}

// Mapeia o nível calculado (Alta/Média/Baixa) pro emoji correspondente
function emojiNivel(nivel) {
  if (nivel === 'Alta') return '🟢';
  if (nivel === 'Baixa') return '🔴';
  return '🟡';
}

// 21/09 — descobre qual lado (casa/fora) é o favorito pré-jogo, pela odd
// inicial mais baixa. Mesmo critério usado no server live (getFavorito).
function ladoFavorito(jogo) {
  const oc = parseFloat(jogo.odd_casa);
  const of_ = parseFloat(jogo.odd_fora);
  if (isNaN(oc) || isNaN(of_)) return null;
  return oc <= of_ ? 'casa' : 'fora';
}


// ── 30/10 — Odds reais (api-games-odds) na página ─────────────────
// Odd mínima pra um jogo entrar na múltipla (a perna é o Over 1,5). Pode
// mudar aqui. Over 0,5 HT e Over 2,5 só aparecem como informação.
const TENDENCIA_MEDIA = 2.5; // 03/11 — corte da tendência de gols (calculadora e H2H)
const ODD_MIN_MULTIPLA = 1.30;
const ODD_MIN_HT = 1.30;
const ODD_MIN_O25 = 1.70;

// 30/11 — cache curto (20s): a lista do dia, a ficha e a regra do Under chamam isso várias vezes por minuto
// e cada chamada relia o arquivo de odds inteiro.
let _cacheOdds = { ts: 0, mapa: null };
function carregarOdds() {
  const agora = Date.now();
  if (_cacheOdds.mapa && agora - _cacheOdds.ts < 20000) return _cacheOdds.mapa;
  try {
    const mapa = oddsStore.ultimasOddsPorJogo();
    _cacheOdds = { ts: agora, mapa };
    return mapa;
  } catch (err) {
    console.error('[index] Falha ao ler odds:', err.message);
    return _cacheOdds.mapa || new Map();
  }
}

// O id das odds é o mesmo do pré-jogo; cai pro nome dos times se não achar.
function oddsDoJogo(mapa, j) {
  return mapa.get(`id:${j.id}`) || mapa.get(`${j.mandante}_${j.visitante}`) || null;
}

// Odd justa ESTIMADA pelos Overs médios dos dois times (calculadora.js):
// 100 / % — é uma referência bruta, não substitui o estudo calibrado.
function oddJusta(pct) {
  return pct && pct > 0 ? 100 / pct : null;
}

function horaCaptura(o) {
  if (!o || !o.capturado_em) return '';
  const d = new Date(new Date(o.capturado_em).getTime() - 3 * 3600000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function fmtOdd(v) {
  return v == null ? '-' : Number(v).toFixed(2);
}

// Uma linha "O1.5 1.24 (justa 1.31)" — verde quando a odd real >= justa estimada
function htmlLinhaOdd(rotulo, real, pct) {
  if (real == null) return `<div style="color:#666;">${rotulo} -</div>`;
  const justa = oddJusta(pct);
  const valor = justa != null && real >= justa;
  const cor = valor ? '#3fb950' : '#c9d1d9';
  const txtJusta = justa != null ? ` <small style="color:#9a9a96;">(justa ${justa.toFixed(2)})</small>` : '';
  return `<div style="color:${cor};">${rotulo} <b>${fmtOdd(real)}</b>${txtJusta}</div>`;
}

function htmlOddsMercado(j, o) {
  if (!o) return '<small style="color:#666;">sem odd</small>';
  const g = (j.calculo && j.calculo.gols) || {};
  return (
    htmlLinhaOdd('O1.5', o.over_15_back, g.over15) +
    htmlLinhaOdd('O2.5', o.over_25_back, g.over25) +
    htmlLinhaOdd('O3.5', o.over_35_back, g.over35) +
    htmlLinhaOdd('BTTS', o.btts_yes_back, g.btts) +
    htmlLinhaOdd('HT0.5', o.over_05_ht_back, g.overHT) +
    `<small style="color:#666;">captura ${horaCaptura(o)}</small>`
  );
}

// 21/09 — jogos de HOJE onde o cálculo local bateu Favorito=Média E
// Gols=Alta ao mesmo tempo — a combinação que o Luis usa pra montar a
// múltipla do dia.
function getMultiplasDoDia(hoje) {
  return store
    .getAllGames()
    .filter((j) => j.data && j.data.slice(0, 10) === hoje)
    .filter(
      (j) =>
        j.calculado &&
        (j.calculo?.favorito?.nivel === 'Média' || j.calculo?.favorito?.nivel === 'Alta') &&
        j.calculo?.gols?.nivel === 'Alta'
    )
    .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
}

// 29/10 — resumo curto do H2H (visto do mandante atual), pra mostrar na página
function h2hTexto(j) {
  const h = j.calculo && j.calculo.h2h;
  if (!h || !h.disponivel || !h.n) return '';
  return ` · H2H ${h.mandanteV}V-${h.empates}E-${h.mandanteD}D, ${h.mediaGols.toFixed(1)} gols`;
}

// 30/10 — última captura de odds do jogo no formato que o servidor ao vivo usa
function oddsMercadoDoJogo(jogo) {
  const o = oddsDoJogo(carregarOdds(), jogo);
  if (!o) return null;
  return {
    over15: o.over_15_back,
    over25: o.over_25_back,
    over35: o.over_35_back,
    btts: o.btts_yes_back,
    overHT: o.over_05_ht_back,
    capturado_em: o.capturado_em,
    hora: horaCaptura(o),
  };
}

// 03/11 — Tendência de gols: média da calculadora × média do H2H (as duas > 2,5)
function fmtMedia(v) {
  return v == null ? '-' : Number(v).toFixed(1).replace('.', ',');
}

function tendenciaDoJogo(j) {
  return (j.calculo && j.calculo.tendencia) || null;
}

function htmlCalcH2H(j) {
  const t = tendenciaDoJogo(j);
  if (!t) return '<small style="color:#666;">—</small>';
  const chip =
    t.status === 'sim'
      ? '<span class="chip fogo">🔥 Tendência de gols</span>'
      : t.status === 'contra'
        ? '<span class="chip contra">⚠️ Calculadora e H2H contra</span>'
        : '<span class="chip neutro">sem tendência</span>';
  const calc = t.mediaCalc != null
    ? `Calculadora: <b>${fmtMedia(t.mediaCalc)}</b> gols`
    : '<small style="color:#666;">Calculadora: sem amostra</small>';
  const h2h = t.nH2H > 0
    ? `H2H: <b>${fmtMedia(t.mediaH2H)}</b> gols <small style="color:#9a9a96;">(${t.nH2H} confronto${t.nH2H > 1 ? 's' : ''}${t.nH2H < 3 ? ' — não conta' : ''})</small>`
    : '<small style="color:#666;">H2H: sem dados</small>';
  return `${chip}<br>${calc}<br>${h2h}`;
}

// 03/11 — placar final (se já encerrou) e resultado de cada mercado da tendência
const MERCADOS_TENDENCIA = [
  { rotulo: 'O1.5', campoOdd: 'over_15_back', campoPct: 'over15', acerto: (c, f) => c + f >= 2 },
  { rotulo: 'O2.5', campoOdd: 'over_25_back', campoPct: 'over25', acerto: (c, f) => c + f >= 3 },
  { rotulo: 'O3.5', campoOdd: 'over_35_back', campoPct: 'over35', acerto: (c, f) => c + f >= 4 },
  { rotulo: 'BTTS', campoOdd: 'btts_yes_back', campoPct: 'btts', acerto: (c, f) => c >= 1 && f >= 1 },
];

function placarFinalTexto(j) {
  const r = j.resultado_final;
  if (!r || r.golsCasa == null || r.golsFora == null) return '';
  const ht = r.htCasa != null && r.htFora != null ? ` <small style="color:#9a9a96;">(HT ${r.htCasa}x${r.htFora})</small>` : '';
  return `<b>FT ${r.golsCasa}x${r.golsFora}</b>${ht}`;
}

// Uma linha curta "O2.5 1.78 ✓ (justa 1.62)" — verde quando real >= justa.
// Com o jogo encerrado, acrescenta ✅/❌ e devolve as unidades (stake 1).
function textoOddCurta(m, o, g, r) {
  const real = o ? o[m.campoOdd] : null;
  if (real == null) return { html: '', units: null, valor: false };
  const justa = oddJusta(g[m.campoPct]);
  const valor = justa != null && real >= justa;
  const cor = valor ? '#3fb950' : '#c9d1d9';
  let marca = '', units = null;
  if (r && r.golsCasa != null && r.golsFora != null) {
    const green = m.acerto(r.golsCasa, r.golsFora);
    units = green ? real - 1 : -1;
    marca = green ? ' ✅' : ' ❌';
  }
  return {
    html: `<span style="color:${cor};">${m.rotulo} ${fmtOdd(real)}${valor ? ' ✓' : ''}${justa != null ? ` <small style="color:#9a9a96;">(justa ${justa.toFixed(2)})</small>` : ''}${marca}</span>`,
    units, valor,
  };
}

function htmlTendenciaGols(hoje) {
  const jogos = store
    .getAllGames()
    .filter((j) => j.data && j.data.slice(0, 10) === hoje && tendenciaDoJogo(j) && tendenciaDoJogo(j).status === 'sim')
    .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
  if (!jogos.length) return '';
  const mapaOdds = carregarOdds();
  let encerrados = 0, comGols3 = 0;
  const soma = { valor: 0, todos: 0 };
  const cont = { valor: 0, todos: 0 };
  const linhas = jogos
    .map((j) => {
      const t = tendenciaDoJogo(j);
      const o = oddsDoJogo(mapaOdds, j);
      const g = (j.calculo && j.calculo.gols) || {};
      const r = j.resultado_final && j.resultado_final.golsCasa != null ? j.resultado_final : null;
      let mercados;
      if (!o) {
        mercados = '<span style="color:#d29922;">❔ sem odd</span>';
      } else {
        const itens = MERCADOS_TENDENCIA.map((m) => textoOddCurta(m, o, g, r));
        mercados = itens.map((i) => i.html).filter(Boolean).join(' · ');
        for (const i of itens) {
          if (i.units == null) continue;
          soma.todos += i.units; cont.todos++;
          if (i.valor) { soma.valor += i.units; cont.valor++; }
        }
      }
      let placar = '<small style="color:#9a9a96;">⏳</small>';
      if (r) {
        encerrados++;
        if (r.golsCasa + r.golsFora >= 3) comGols3++;
        placar = placarFinalTexto(j);
      }
      return `• <b>${j.hora}</b> ${jogoComOdds(j)} — calc <b>${fmtMedia(t.mediaCalc)}</b> · H2H <b>${fmtMedia(t.mediaH2H)}</b> <small style="color:#9a9a96;">(${t.nH2H})</small> → ${mercados} &nbsp;|&nbsp; ${placar}`;
    })
    .join('<br>');
  const resumoDia = encerrados
    ? `<div style="font-size:13px;color:#c9d1d9;margin:0 0 10px;">📊 ${encerrados} de ${jogos.length} encerrado(s) · ${comGols3} com 3+ gols · soma do dia <b>só com valor ✓</b>: ${cont.valor ? fmtU(soma.valor) + ` <small style="color:#9a9a96;">(${cont.valor} entrada${cont.valor > 1 ? 's' : ''})</small>` : '<span style="color:#666;">sem entrada com valor</span>'} · <b>todos os mercados</b>: ${cont.todos ? fmtU(soma.todos) + ` <small style="color:#9a9a96;">(${cont.todos} entradas)</small>` : '<span style="color:#666;">—</span>'}</div>`
    : '';
  return `
    <div style="background:#1c1a0f;border:1px solid #f0b429;border-radius:10px;padding:16px 20px;margin-bottom:20px;">
      <div style="font-size:15px;font-weight:700;color:#f0b429;margin-bottom:6px;">🔥 Tendência de gols hoje — ${jogos.length} jogo(s)</div>
      <div style="font-size:13px;color:#9a9a96;margin-bottom:10px;">Média da calculadora &gt; ${TENDENCIA_MEDIA.toString().replace('.', ',')} <b>e</b> média do confronto direto &gt; ${TENDENCIA_MEDIA.toString().replace('.', ',')} (mín. 3 confrontos). Verde ✓ = odd real ≥ odd justa. Unidades: stake 1, green = odd − 1, red = −1 (sem comissão).</div>
      ${resumoDia}
      <div style="font-size:13px;color:#c9d1d9;line-height:1.9;">${linhas}</div>
    </div>`;
}

function htmlSugestaoMultipla(hoje, senha) {
  const jogos = getMultiplasDoDia(hoje);
  if (!jogos.length) return '';
  const mapaOdds = carregarOdds();
  let oddTotal = 1;
  let entram = 0;
  let semOdd = 0;
  let baixas = 0;

  const linhas = jogos
    .map((j) => {
      const o = oddsDoJogo(mapaOdds, j);
      const o15 = o ? o.over_15_back : null;
      const info = `<small style="color:#9a9a96;">(Favorito ${j.calculo.favorito.nivel} · Gols Alta${h2hTexto(j)})</small>`;
      let marca, estilo = '';
      if (o15 == null) {
        semOdd++;
        marca = '<span style="color:#d29922;">❔ sem odd</span>';
      } else if (o15 >= ODD_MIN_MULTIPLA) {
        entram++;
        oddTotal *= o15;
        marca = `<span style="color:#3fb950;">✅ O1.5 @${fmtOdd(o15)}</span>`;
      } else {
        baixas++;
        marca = `<span style="color:#f85149;">⛔ O1.5 @${fmtOdd(o15)} (mín ${ODD_MIN_MULTIPLA.toFixed(2)})</span>`;
        estilo = 'opacity:.55;';
      }
      const extras = o
        ? ` <small style="color:#9a9a96;">· O2.5 ${fmtOdd(o.over_25_back)} · HT0.5 ${fmtOdd(o.over_05_ht_back)}</small>`
        : '';
      return `<div style="${estilo}">• <b>${j.hora}</b> — ${jogoComOdds(j)} ${marca}${extras} ${info}</div>`;
    })
    .join('');

  const resumo = entram
    ? `Odd da múltipla (só ✅, Over 1,5): <b>${oddTotal.toFixed(2)}</b> com ${entram} jogo(s)`
    : 'Nenhum jogo com odd válida ainda';
  const notas = [
    semOdd ? `${semOdd} sem odd (ainda não saiu na API)` : '',
    baixas ? `${baixas} abaixo da odd mínima` : '',
  ].filter(Boolean).join(' · ');

  return `
    <div style="background:#132a1a;border:1px solid #2ea043;border-radius:10px;padding:16px 20px;margin-bottom:20px;">
      <div style="font-size:15px;font-weight:700;color:#3fb950;margin-bottom:6px;">⭐ Sugestão de Múltipla do Dia — ${jogos.length} jogo(s)</div>
      <div style="font-size:13px;color:#9a9a96;margin-bottom:10px;">${resumo}${notas ? ` · ${notas}` : ''}</div>
      <div style="font-size:13px;color:#c9d1d9;line-height:1.9;">${linhas}</div>
    </div>`;
}

// 19/11 — odd do favorito pré-jogo (a menor entre casa e fora)
function oddFavorito(j) {
  const oc = parseFloat(j.odd_casa);
  const of_ = parseFloat(j.odd_fora);
  if (isNaN(oc) || isNaN(of_)) return null;
  return Math.min(oc, of_);
}

// 30/11 — REGRA DO UNDER 2,5 (estudo de 30/11: Under 66% em 162 jogos, justa 1,51 / mín 1,59):
// favorito > 2,00 + Over 2,5 de mercado > 2,01 + H2H médio de gols < 2,4 (só vale com 3+ confrontos).
// Jogo que se encaixa é jogo de UNDER: a ficha não deixa marcar valor em gols (Over 1,5, Over 2,5, Ambas marcam),
// porque a odd alta do Over aí é o mercado avisando que vem pouco gol, não valor.
const MERCADOS_GOLS_FICHA = ['o15', 'o25', 'bt'];
function regraUnder(j, mapa) {
  try {
    if (!j) return { ativa: false };
    const fo = oddFavorito(j);
    const o = oddsDoJogo(mapa || carregarOdds(), j);
    const o25 = o && o.over_25_back != null && isFinite(Number(o.over_25_back)) ? Number(o.over_25_back) : null;
    const t = j.calculo && j.calculo.tendencia;
    const h = j.calculo && j.calculo.h2h;
    const n = (t && t.nH2H) || (h ? (h.mandanteV || 0) + (h.empates || 0) + (h.mandanteD || 0) : 0);
    const med = t && t.mediaH2H != null ? Number(t.mediaH2H) : (h && h.mediaGols != null ? Number(h.mediaGols) : null);
    const ativa = fo != null && fo > 2.0 && o25 != null && o25 > 2.01 && med != null && isFinite(med) && n >= 3 && med < 2.4;
    return { ativa, fo, o25, med, n };
  } catch (e) { return { ativa: false }; }
}

// 30/11 — store.getGame() relê e decodifica o arquivo inteiro de jogos a cada chamada.
// Nas listas (várias entradas) lê UMA vez e consulta por id na memória.
function jogosPorId() {
  const m = new Map();
  for (const g of store.getAllGames()) if (g && g.id != null) m.set(String(g.id), g);
  return m;
}

// 30/11 — variação do favorito no 1X2 (abertura → agora), igual à seta do Over 2,5.
// Só aparece quando há 2+ registros. ▼ verde = favorito encurtou (mais confiança), ▲ vermelho = alongou (notícia/escalação).
function txtMov1x2(j, mapa) {
  const m = odds1x2.movFavorito(j.id, mapa);
  if (!m) return '';
  const pct = Math.round(Math.abs(m.pct));
  const f = (v) => Number(v).toFixed(2);
  let seta = '<span style="color:#9a9a96;">▬ 0%</span>';
  if (m.pct >= 3) seta = `<span style="color:#f85149;">▲ ${pct}%</span>`;
  else if (m.pct <= -3) seta = `<span style="color:#3fb950;">▼ ${pct}%</span>`;
  const virou = m.virou ? ' <span style="color:#f0b429;">⚠ favorito virou</span>' : '';
  return `<br><small style="color:#9a9a96;">fav ${f(m.agora)} ${seta} · abriu ${f(m.abertura)}${virou}</small>`;
}

// 29/11 — odds 1X2 de cada time entre parênteses ao lado do nome (sugestão de múltipla e tendência de gols)
function oddTxt(v) {
  const n = parseFloat(v);
  return isNaN(n) ? '-' : n.toFixed(2);
}
function botaoFicha(j) {
  return `<button type="button" class="fbtn" data-id="${j.id}">Ficha</button>`;
}

function jogoComOdds(j) {
  return `${j.mandante} <small style="color:#9a9a96;">(${oddTxt(j.odd_casa)})</small> x ${j.visitante} <small style="color:#9a9a96;">(${oddTxt(j.odd_fora)})</small> ${botaoFicha(j)}`;
}

// 29/11 — confiabilidade do jogo (análise paga se houver, senão cálculo local) em 'alta' | 'media' | 'baixa' | null
function nivelNorm(x) {
  const t = String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return t.startsWith('alta') ? 'alta' : t.startsWith('media') ? 'media' : t.startsWith('baixa') ? 'baixa' : null;
}
function confDoJogo(j) {
  const paga = j.analisado ? j.analise_estruturada || {} : null;
  const loc = j.calculado ? j.calculo || {} : null;
  return {
    fav: nivelNorm((paga && paga.favorito) || (loc && loc.favorito && loc.favorito.nivel)),
    gols: nivelNorm((paga && paga.gols) || (loc && loc.gols && loc.gols.nivel)),
  };
}

// 29/11 — grupos dos estudos (mesmos do observador). Mínima = odd justa x 1,05.
const GRUPOS_PRE = [
  { k: 's1', label: 'Fav < 1,30 + Over 2,5 < 1,49', mercado: 'Favorito vence + Over 1,5', min: '1,35',
    ok: (x) => x.fav != null && x.fav < 1.30 && x.o25 != null && x.o25 < 1.49 },
  { k: 's2', label: 'Over 2,5 < 1,49', mercado: 'Over 2,5', min: '1,43',
    ok: (x) => x.o25 != null && x.o25 < 1.49 },
  { k: 's3', label: '\u{1F7E1} Fav + \u{1F7E1} Gols', mercado: 'Dupla chance do favorito', min: '1,19 (fav até 1,60) · 1,44 (1,61–2,00) · 1,53 (acima de 2,00)',
    ok: (x) => x.fav != null && x.cf === 'media' && x.cg === 'media' },
  { k: 's4', label: '\u{1F7E2} Fav', mercado: 'Favorito vence + Over 1,5', min: '≈ 1,74',
    ok: (x) => x.fav != null && x.cf === 'alta' },
  { k: 's5', label: '\u{1F7E2} Fav + \u{1F7E2} Gols', mercado: 'Favorito vence + Over 2,5', min: '≈ 2,10',
    ok: (x) => x.fav != null && x.cf === 'alta' && x.cg === 'alta' },
  { k: 's6', label: 'Over 2,5 e BTTS < 1,49', mercado: 'Over 2,5', min: '1,43',
    ok: (x) => x.o25 != null && x.o25 < 1.49 && x.btts != null && x.btts < 1.49 },
  { k: 'na', label: 'Recorte: fav + Over 2,5', mercado: 'Favorito vence + Over 2,5 (preferência em casa) · recorte = Fav Média/Alta + Gols Alta + Over 2,5 < 1,49 · favorito até 1,39', min: '≈ 1,52 (fav até 1,22) · ≈ 1,72 (até 1,30) · ≈ 1,98 (1,31–1,39)',
    ok: (x) => x.fav != null && x.fav <= 1.39 && x.rec },
  { k: 'nb', label: 'Recorte: fav + ambas marcam', mercado: 'Favorito vence + ambas marcam (casa ou fora) · recorte = Fav Média/Alta + Gols Alta + Over 2,5 < 1,49 · favorito 1,40 a 1,80', min: '2,59',
    ok: (x) => x.fav != null && x.fav >= 1.40 && x.fav <= 1.80 && x.rec },
];

function gruposDoJogo(j, o) {
  const c = confDoJogo(j);
  const num = (v) => (v != null && v !== '' && isFinite(Number(v)) ? Number(v) : null);
  const x = { fav: oddFavorito(j), cf: c.fav, cg: c.gols, o25: o ? num(o.over_25_back) : null, btts: o ? num(o.btts_yes_back) : null };
  x.rec = (x.cf === 'media' || x.cf === 'alta') && x.cg === 'alta' && x.o25 != null && x.o25 < 1.49;
  return { grupos: GRUPOS_PRE.filter((g) => g.ok(x)).map((g) => g.k), cf: c.fav || '', cg: c.gols || '' };
}

// 19/11 — célula "Odd Over HT ao vivo": só jogos com favorito até 1,60.
function celulaOddVista(j, o) {
  const fav = oddFavorito(j);
  if (fav === null || fav > 1.6) return '<small style="color:#555;">—</small>';
  const salvos = oddsVista.doJogo(j.id);
  const ult = salvos.length ? salvos[salvos.length - 1] : null;
  const txtUlt = ult
    ? `última: ${Number(ult.odd_vista).toFixed(2).replace('.', ',')} às ${ult.salvo_hora_brt.slice(0, 5)}${salvos.length > 1 ? ` (${salvos.length} registros)` : ''}`
    : '';
  const pre = o && o.over_05_ht_back ? Number(o.over_05_ht_back).toFixed(2).replace('.', ',') : null;
  return `<div class="ov" data-id="${j.id}">
      <div style="font-size:11px;color:#9a9a96;">fav ${fav.toFixed(2).replace('.', ',')}${pre ? ` · pré HT ${pre}` : ''}</div>
      <input type="text" inputmode="decimal" placeholder="odd vista" style="width:70px;background:#1c1c1c;color:#eee;border:1px solid #444;border-radius:4px;padding:4px;">
      <button type="button" class="sv" style="padding:4px 8px;">Salvar</button>
      <div class="ult" style="font-size:11px;color:#9a9a96;">${txtUlt}</div>
    </div>`;
}

// Página principal: lista só os jogos de HOJE
app.get('/', checarSenha, (req, res) => {
  const hoje = hojeBrasilia();
  const todosJogos = store.getAllGames();
  try { odds1x2.snapshot(todosJogos.filter((j) => j.data && j.data.slice(0, 10) >= hoje)); } catch (_) {} // 30/11 — grava o 1X2 se mudou
  // 03/12 — ?dia=amanha (ou ?data=AAAA-MM-DD) mostra os jogos de outro dia, com o botão Ficha de cada um
  let diaLista = hoje;
  if (String(req.query.dia || '') === 'amanha') { const d = new Date(hoje + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); diaLista = d.toISOString().slice(0, 10); }
  else if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.data || ''))) diaLista = String(req.query.data);
  const jogos = todosJogos
    .filter((j) => j.data && j.data.slice(0, 10) === diaLista)
    .sort((a, b) => a.hora.localeCompare(b.hora));

  const mapaOddsPagina = carregarOdds();
  const mapaMov1x2 = odds1x2.historicoPorJogo();
  const contGrupos = {};
  const linhas = jogos
    .map((j) => {
      let status;
      if (j.analisado) status = '✅ analisado';
      else if (j.processando) status = '⏳ processando...';
      else if (j.calculado) status = '🧮 calculado';
      else status = '⏳ pendente';

      const conf = j.analise_estruturada;
      const confianca = j.analisado && conf
        ? `<br><small>🎯 ${conf.favorito} · ⚽ ${conf.gols} · 🔒 ${conf.lay}</small>`
        : (j.calculado && j.calculo
            ? `<br><small style="color:#999;">🎯 ${emojiNivel(j.calculo.favorito.nivel)} ${j.calculo.favorito.nivel} · ⚽ ${emojiNivel(j.calculo.gols.nivel)} ${j.calculo.gols.nivel} · 🔒 ${emojiNivel(j.calculo.placar.nivel)} ${j.calculo.placar.nivel} (cálculo local)${h2hTexto(j)}</small>`
            : '');

      const acao = j.analisado
        ? `<a href="/analise/${j.id}?senha=${req.query.senha}" style="color:#4fd1c5;">Ver análise</a>`
        : `<form method="POST" action="/analisar/${j.id}?senha=${req.query.senha}">
             <button type="submit" ${j.processando ? 'disabled' : ''}>Analisar e mandar pro Telegram</button>
           </form>`;

      const tend = tendenciaDoJogo(j);
      const gj = gruposDoJogo(j, oddsDoJogo(mapaOddsPagina, j));
      gj.grupos.forEach((k) => { contGrupos[k] = (contGrupos[k] || 0) + 1; });
      const tagsGrupo = gj.grupos.length
        ? '<br>' + gj.grupos.map((k) => `<span class="gtag">${GRUPOS_PRE.find((g) => g.k === k).label}</span>`).join('')
        : '';
      return `
        <tr data-g="${gj.grupos.join(' ')}" data-cf="${gj.cf}" data-cg="${gj.cg}"${tend && tend.status === 'sim' ? ' class="tend"' : ''}>
          <td>${j.hora}</td>
          <td>${j.pais} — ${j.campeonato}</td>
          <td>${j.mandante} x ${j.visitante} ${botaoFicha(j)}${tagsGrupo}</td>
          <td>${j.odd_casa} / ${j.odd_empate} / ${j.odd_fora}${txtMov1x2(j, mapaMov1x2)}</td>
          <td style="font-size:12px;line-height:1.6;">${htmlCalcH2H(j)}</td>
          <td style="font-size:12px;line-height:1.5;">${htmlOddsMercado(j, oddsDoJogo(mapaOddsPagina, j))}</td>
          <td>${j.selecao_ia || '-'}</td>
          <td>${celulaOddVista(j, oddsDoJogo(mapaOddsPagina, j))}</td>
          <td>${status}${confianca}${placarFinalTexto(j) ? `<br>${placarFinalTexto(j)}` : ''}</td>
          <td>${acao}</td>
        </tr>`;
    })
    .join('');

  res.send(`
    <html>
    <head>
      <meta charset="utf-8" />
      <title>FUTATS Pré-Live</title>
      <style>
        body { font-family: sans-serif; background: #111; color: #eee; padding: 20px; }
        table { width: 100%; border-collapse: collapse; }
        td, th { padding: 8px; border-bottom: 1px solid #333; text-align: left; font-size: 14px; }
        button { background: #2b6cb0; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; }
        button:disabled { background: #444; cursor: not-allowed; }
        a.atualizar { color: #4fd1c5; }
        tr.tend { background: #1a1a2e; }
        .chip { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px; margin-bottom: 4px; }
        .chip.fogo { background: #f0b42920; color: #f0b429; }
        .chip.neutro { background: #2c2c30; color: #9a9a96; }
        .chip.contra { background: #3a1b1b; color: #f85149; }
        .fbtn { background: transparent; color: #4fd1c5; border: 1px solid #2c6e68; border-radius: 6px; padding: 1px 8px; font-size: 11px; margin-left: 4px; }
        .fbtn:hover { background: #12302d; }
        #fov { display: none; position: fixed; inset: 0; background: rgba(0,0,0,.65); z-index: 50; overflow-y: auto; padding: 24px 12px; }
        #fpanel { max-width: 760px; margin: 0 auto; background: #151518; border: 1px solid #2c2c30; border-radius: 12px; padding: 16px 18px; position: relative; }
        #fpanel .fx { position: absolute; right: 12px; top: 10px; background: transparent; color: #9a9a96; font-size: 20px; padding: 0 8px; }
        #fpanel table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        #fpanel th { font-size: 11px; color: #9a9a96; font-weight: 600; padding: 4px; border-bottom: 1px solid #3a3a40; }
        #fpanel td { font-size: 12px; padding: 6px 4px; border-bottom: 1px solid #2c2c30; }
        #fpanel input.fo { width: 60px; background: #1c1c1c; color: #eee; border: 1px solid #444; border-radius: 4px; padding: 4px; text-align: center; }
        .fv { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 6px; }
        .fv.g { background: #12301c; color: #3fb950; } .fv.y { background: #33290d; color: #d29922; } .fv.r { background: #3a1b1b; color: #f85149; } .fv.n { background: #2c2c30; color: #9a9a96; }
        .gtag { display: inline-block; font-size: 10px; padding: 1px 6px; border-radius: 5px; background: #2c2c30; color: #c9d1d9; margin: 3px 3px 0 0; }
        .fbar { background: #151518; border: 1px solid #2c2c30; border-radius: 10px; padding: 12px 16px; margin: 0 0 16px; }
        .fbar .tit { font-size: 12px; color: #9a9a96; margin: 0 0 6px; }
        .fbar .linha { margin-bottom: 10px; }
        .fchip { background: transparent; color: #e4e4e7; border: 1px solid #5a5a62; border-radius: 8px; padding: 5px 11px; margin: 0 6px 6px 0; font-size: 13px; }
        .fchip.on { background: #0f6e56; border-color: #0f6e56; color: #fff; font-weight: 700; }
        .fchip.on.conf { background: #3a2f0a; border-color: #f0b429; color: #ffe08a; }
        .fchip .n { display: inline-block; margin-left: 5px; font-size: 12px; background: #2b2b31; border-radius: 9px; padding: 0 6px; }
        #infogrupo { font-size: 13px; color: #c9d1d9; line-height: 1.7; }
      </style>
    </head>
    <body>
      <h2>⚽ FUTATS — Jogos de ${diaLista === hoje ? 'hoje' : diaLista.split('-').reverse().join('/')}</h2>
      <p><a class="atualizar" href="/atualizar?senha=${req.query.senha}">🔄 Puxar jogos novos agora</a></p>
      <p><a class="atualizar" href="/historico?senha=${req.query.senha}">📜 Ver histórico de análises</a></p>
      <p><a class="atualizar" href="/historico-confiabilidade?senha=${req.query.senha}">📊 Ver histórico de confiabilidade (cálculo local)</a></p>
      <p><a class="atualizar" href="/valor-historico?senha=${req.query.senha}">💰 Ver histórico de valor (green/red e unidades)</a></p>
      <p><a class="atualizar" href="/odds-vista?senha=${req.query.senha}">📝 Ver odds ao vivo do Over HT salvas (e baixar CSV)</a></p>
      ${htmlSugestaoMultipla(hoje, req.query.senha)}
      ${htmlTendenciaGols(hoje)}
      <div class="fbar" id="fbar">
        <div class="linha"><div class="tit">Grupos dos estudos · marcando, mostra os jogos de qualquer um dos marcados</div>
          ${GRUPOS_PRE.map((g) => `<button type="button" class="fchip" data-gf="${g.k}">${g.label}<span class="n">${contGrupos[g.k] || 0}</span></button>`).join('')}</div>
        <div class="linha"><div class="tit">Confiabilidade · Favorito</div>
          ${['alta', 'media', 'baixa'].map((n) => `<button type="button" class="fchip conf" data-cf="${n}">${n === 'alta' ? '\u{1F7E2} Alta' : n === 'media' ? '\u{1F7E1} Média' : '\u{1F534} Baixa'}</button>`).join('')}
          <span style="display:inline-block;width:18px;"></span>
          <span class="tit" style="display:inline;">Gols</span>
          ${['alta', 'media', 'baixa'].map((n) => `<button type="button" class="fchip conf" data-cg="${n}">${n === 'alta' ? '\u{1F7E2} Alta' : n === 'media' ? '\u{1F7E1} Média' : '\u{1F534} Baixa'}</button>`).join('')}
          <button type="button" class="fchip" id="flimpa">Limpar</button></div>
        <div id="infogrupo"></div>
        <div class="tit" id="fcont" style="margin:6px 0 0;"></div>
      </div>
      <div style="margin:6px 0;font-size:13px;"><a href="/ficha-lista?senha=${encodeURIComponent(String(req.query.senha || ''))}" style="color:#58a6ff;">📋 Entradas com valor do dia (fichas)</a></div>
      <div id="fov"><div id="fpanel"></div></div>
      <table id="tbljogos">
        <tr><th>Hora</th><th>Liga</th><th>Jogo</th><th>Odds 1X2</th><th>Calculadora × H2H</th><th>Odds mercado</th><th>Seleção IA</th><th>Odd Over HT ao vivo<br><small>(fav até 1,60)</small></th><th>Status</th><th></th></tr>
        ${linhas}
      </table>
      <script>
        const GINFO = ${JSON.stringify(Object.fromEntries(GRUPOS_PRE.map((g) => [g.k, { label: g.label, mercado: g.mercado, min: g.min }]))).replace(/</g, '\\u003c')};
        (function () {
          const G = new Set(), CF = new Set(), CG = new Set();
          const rows = Array.from(document.querySelectorAll('#tbljogos tr[data-g]'));
          function aplica() {
            let n = 0;
            rows.forEach((r) => {
              const gs = (r.dataset.g || '').split(' ').filter(Boolean);
              const okG = !G.size || gs.some((g) => G.has(g));
              const okF = !CF.size || CF.has(r.dataset.cf);
              const okO = !CG.size || CG.has(r.dataset.cg);
              const ver = okG && okF && okO;
              r.style.display = ver ? '' : 'none';
              if (ver) n++;
            });
            document.querySelectorAll('[data-gf]').forEach((b) => b.classList.toggle('on', G.has(b.dataset.gf)));
            document.querySelectorAll('button[data-cf]').forEach((b) => b.classList.toggle('on', CF.has(b.dataset.cf)));
            document.querySelectorAll('button[data-cg]').forEach((b) => b.classList.toggle('on', CG.has(b.dataset.cg)));
            document.getElementById('infogrupo').innerHTML = Array.from(G).map((k) => '<div><b>' + GINFO[k].label + '</b> · ' + GINFO[k].mercado + ' · mínima <b>' + GINFO[k].min + '</b></div>').join('');
            document.getElementById('fcont').textContent = (G.size || CF.size || CG.size) ? n + ' de ' + rows.length + ' jogo(s) com os filtros marcados' : rows.length + ' jogo(s)';
          }
          function toggle(set, v) { if (set.has(v)) set.delete(v); else set.add(v); aplica(); }
          document.getElementById('fbar').addEventListener('click', (e) => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.id === 'flimpa') { G.clear(); CF.clear(); CG.clear(); aplica(); return; }
            if (b.dataset.gf) toggle(G, b.dataset.gf);
            else if (b.dataset.cf) toggle(CF, b.dataset.cf);
            else if (b.dataset.cg) toggle(CG, b.dataset.cg);
          });
          aplica();
        })();

        // 30/11 — Ficha do jogo (janela aberta pelo botão "Ficha")
        (function () {
          const ov = document.getElementById('fov'), pn = document.getElementById('fpanel');
          const SEN = ${JSON.stringify(String(req.query.senha || '')).replace(/</g, '\\u003c')};
          function f2(x) { return x.toFixed(2).replace('.', ','); }
          function ver(inp) {
            const td = inp.closest('tr').querySelector('.fv');
            const j = parseFloat(inp.dataset.j), mn = parseFloat(inp.dataset.m);
            const o = parseFloat((inp.value || '').replace(',', '.'));
            if (inp.dataset.bloq === 'under') { td.className = 'fv r'; td.textContent = '🚫 jogo de Under — não vale'; return; }
            if (!(j > 0)) { td.className = 'fv n'; td.textContent = 'sem amostra'; return; }
            if (!o) { td.className = 'fv n'; td.textContent = 'sem odd'; return; }
            if (inp.dataset.mercado === 'vence' && inp.dataset.lo) {
              const lo = parseFloat(inp.dataset.lo), hi = parseFloat(inp.dataset.hi), fo = parseFloat(inp.dataset.fo);
              if (o < lo || o >= hi) { td.className = 'fv n'; td.textContent = 'odd fora da faixa (pré ' + f2(fo) + ')'; td.style.color = '#d29922'; return; }
              td.style.color = '';
            }
            if (o >= mn) { td.className = 'fv g'; td.textContent = 'acima da mínima'; }
            else if (o >= j) { td.className = 'fv y'; td.textContent = 'entre justa e mínima'; }
            else { td.className = 'fv r'; td.textContent = 'abaixo da justa'; }
          }
          function fechar() { ov.style.display = 'none'; pn.innerHTML = ''; }
          document.addEventListener('click', async (e) => {
            const b = e.target.closest('.fbtn');
            if (b) {
              ov.style.display = 'block'; pn.innerHTML = '<div style="color:#9a9a96;padding:20px;">Carregando a ficha…</div>';
              try {
                const r = await fetch('/ficha/' + encodeURIComponent(b.dataset.id) + '?senha=' + encodeURIComponent(SEN));
                const d = await r.json();
                pn.innerHTML = '<button type="button" class="fx" aria-label="Fechar">×</button>' + (d.html || d.erro || 'sem dados');
                pn.querySelectorAll('input.fo').forEach(ver);
              } catch (err) { pn.innerHTML = '<div style="color:#f85149;padding:20px;">Erro de rede ao abrir a ficha.</div>'; }
              return;
            }
            if (e.target.closest('.fx') || e.target === ov) fechar();
          });
          document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') fechar();
            if (e.key === 'Enter' && e.target.matches('#fpanel input.fo')) { e.preventDefault(); e.target.blur(); }
          });
          document.addEventListener('input', (e) => { if (e.target.matches('#fpanel input.fo')) ver(e.target); });
          document.addEventListener('change', async (e) => {
            const inp = e.target; if (!inp.matches('#fpanel input.fo')) return;
            const st = inp.closest('tr').querySelector('.fs'); const odd = inp.value.trim();
            if (!odd) return;
            try {
              const r = await fetch('/ficha-odds/' + encodeURIComponent(inp.dataset.id) + '?senha=' + encodeURIComponent(SEN), {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mercado: inp.dataset.mercado, odd, justa: inp.dataset.j, minima: inp.dataset.m, n: inp.dataset.n, fonte: inp.dataset.fonte })
              });
              const d = await r.json();
              st.textContent = d.ok ? 'salvo às ' + d.hora.slice(0, 5) : (d.erro || 'não salvou');
              st.style.color = d.ok ? '#3fb950' : '#f85149';
            } catch (err) { st.textContent = 'erro de rede'; st.style.color = '#f85149'; }
          });
        })();
        const SENHA = ${JSON.stringify(String(req.query.senha || '')).replace(/</g, '\\u003c')};
        document.addEventListener('click', async (e) => {
          const b = e.target.closest('button.sv'); if (!b) return;
          const box = b.closest('.ov'); const inp = box.querySelector('input');
          const info = box.querySelector('.ult'); const odd = inp.value.trim();
          if (!odd) { inp.focus(); return; }
          b.disabled = true;
          try {
            const r = await fetch('/odd-vista/' + encodeURIComponent(box.dataset.id) + '?senha=' + encodeURIComponent(SENHA), {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ odd })
            });
            const d = await r.json();
            if (d.ok) { info.textContent = 'salvo: ' + d.odd.toFixed(2).replace('.', ',') + ' às ' + d.hora.slice(0, 5) + (d.total > 1 ? ' (' + d.total + ' registros)' : ''); info.style.color = '#3fb950'; inp.value = ''; }
            else { info.textContent = d.erro || 'não salvou'; info.style.color = '#f85149'; }
          } catch (err) { info.textContent = 'erro de rede'; info.style.color = '#f85149'; }
          b.disabled = false;
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && e.target.matches('.ov input')) { e.preventDefault(); e.target.closest('.ov').querySelector('button.sv').click(); }
        });
      </script>
    </body>
    </html>
  `);
});

// Botão de "puxar jogos novos agora" (pull manual, fora dos 4 horários automáticos)
app.get('/atualizar', checarSenha, async (req, res) => {
  await futatsClient.buscarJogosDoDia();
  res.redirect(`/?senha=${req.query.senha}`);
});

// ── ROTA INTERNA — consumida pelo server live (server_45.js) via rede
// privada do Railway, pra anexar a confiabilidade pré-live nos alertas.
// Protegida por INTERNAL_TOKEN (variável de ambiente, igual nos dois
// serviços) em vez de senha de usuário — não é pra ser acessada de fora.
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN;

function checarTokenInterno(req, res, next) {
  if (!INTERNAL_TOKEN || req.headers['x-internal-token'] !== INTERNAL_TOKEN) {
    return res.status(401).json({ error: 'Token interno inválido ou ausente' });
  }
  next();
}

// Extrai o texto de uma seção da análise (entre um título e o próximo título
// que aparecer primeiro dentre os informados). Texto vem sem formatação
// especial, então isso é uma busca simples por substring.
function extrairSecao(texto, tituloInicio, titulosFim) {
  const idxInicio = texto.indexOf(tituloInicio);
  if (idxInicio === -1) return '';
  let idxFim = texto.length;
  for (const t of titulosFim) {
    const i = texto.indexOf(t, idxInicio + tituloInicio.length);
    if (i !== -1 && i < idxFim) idxFim = i;
  }
  return texto.slice(idxInicio + tituloInicio.length, idxFim).trim();
}

// Pega só as linhas de bullet ("- ...") de uma seção
function extrairBullets(secaoTexto) {
  return secaoTexto
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('-'))
    .map((l) => l.replace(/^-\s*/, ''));
}

// Corta uma linha de bullet no primeiro travessão/hífen ou parêntese,
// pra pegar só o "rótulo" (ex: "G.Mandante", "1x0") sem a explicação depois
function primeiraParte(linha) {
  const match = linha.match(/^(.*?)(\s*:\s*|\s+[—–-]\s+|\s*\()/);
  return (match ? match[1] : linha).trim();
}

function extrairLayImprovavelMantidos(analiseTexto) {
  const secao = extrairSecao(analiseTexto, '🎯 Lay Improvável', [
    '⚠️ Onde perdemos', '🦓 Zebra geral', '📰 Notícia', 'Bloco final',
  ]);
  return extrairBullets(secao)
    .filter((l) => /mantid/i.test(l))
    .map(primeiraParte);
}

function extrairTop3Placares(analiseTexto) {
  const secao = extrairSecao(analiseTexto, '🎯 Top 3 placares', [
    '🤝 H2H', '🎯 Lay Improvável', '⚠️ Onde perdemos',
  ]);
  return extrairBullets(secao).slice(0, 3).map(primeiraParte);
}

// GET /interno/confiabilidade?mandante=X&visitante=Y
// Normaliza nome de time antes de comparar — evita falso negativo quando um
// endpoint da Futats usa apóstrofo reto (') e outro usa tipográfico (' ou ‘),
// ou quando sobra espaço duplo/nas pontas. Achado em 24/07 (St. Patrick's Ath
// batendo visualmente igual mas não casando na comparação exata).
function normalizarNomeTime(nome) {
  return (nome || '')
    .replace(/[\u2018\u2019\u02BC`]/g, "'") // aspas tipográficas → apóstrofo reto
    .replace(/\s+/g, ' ')
    .trim();
}

// 25/08 — endpoint atualizado:
// 1) Agora aceita jogos que só têm o cálculo LOCAL (j.calculado), não só
//    os que já passaram pela análise paga (j.analisado). Antes, um jogo
//    sem análise completa nunca aparecia aqui, mesmo tendo os números
//    locais prontos — isso deixava de fora a maioria dos jogos do dia,
//    já que a análise paga só roda pros jogos com estratégia batida.
// 2) Devolve também os percentuais de Over (over05/15/25/35/overHT/
//    over15HT), vindos de j.calculo.gols (calculadora.js) — usado pelo
//    server_45.js pra montar a "odd justa do jogo" nos alertas, inclusive
//    nos jogos que não têm nenhuma das nossas estratégias batendo.
app.get('/interno/confiabilidade', checarTokenInterno, (req, res) => {
  const mandante = normalizarNomeTime(req.query.mandante);
  const visitante = normalizarNomeTime(req.query.visitante);
  if (!mandante || !visitante) {
    return res.status(400).json({ error: 'mandante e visitante são obrigatórios' });
  }

  const jogo = store
    .getAllGames()
    .find((j) =>
      normalizarNomeTime(j.mandante) === mandante &&
      normalizarNomeTime(j.visitante) === visitante &&
      (j.analisado || j.calculado)
    );

  if (!jogo) {
    return res.json({ encontrado: false });
  }

  // Fonte dos 3 baldes: prioriza a análise paga (mais completa); cai pro
  // cálculo local se a paga ainda não rodou nesse jogo.
  const confPaga = jogo.analisado ? jogo.analise_estruturada || {} : null;
  const confLocal = jogo.calculado ? jogo.calculo || {} : null;

  const favorito = confPaga?.favorito || confLocal?.favorito?.nivel || '-';
  const gols     = confPaga?.gols     || confLocal?.gols?.nivel     || '-';
  const lay      = confPaga?.lay      || confLocal?.placar?.nivel  || '-';

  // Os percentuais de Over só existem no cálculo local (calculadora.js) —
  // a análise paga não devolve esses números brutos, só o balde final.
  // Por isso sempre pega do confLocal quando existir, independente de
  // qual fonte decidiu o nível Alta/Média/Baixa acima.
  const overs = confLocal?.gols
    ? {
        over05: confLocal.gols.over05,
        over15: confLocal.gols.over15,
        over25: confLocal.gols.over25,
        over35: confLocal.gols.over35,
        overHT: confLocal.gols.overHT,     // = Over 0,5 HT combinado
        over15HT: confLocal.gols.over15HT, // = Over 1,5 HT combinado
        btts: confLocal.gols.btts,         // 22/11 — Ambas marcam da calculadora (%), pro observador mostrar BTTS mercado x calc
      }
    : null;

  res.json({
    encontrado: true,
    favorito,
    gols,
    lay,
    overs, // { over05, over15, over25, over35, overHT, over15HT } em % (0-100), ou null
    oddsMercado: oddsMercadoDoJogo(jogo), // 30/10 — odds reais pré-jogo (última captura), ou null
    tendencia: confLocal?.tendencia || null, // 03/11 — calculadora × H2H
    h2h: confLocal?.h2h || null, // 29/10 — resumo do confronto direto (campo novo, não quebra quem já consome)
    layImprovavelMantidos: jogo.analisado ? extrairLayImprovavelMantidos(jogo.analise || '') : [],
    top3Placares: jogo.analisado ? extrairTop3Placares(jogo.analise || '') : [],
  });
});


// 22/11 — Lista dos jogos de HOJE (com odds de mercado, justas da calculadora e placar final),
// consumida pelo observador do server live pras listas pré-jogo (Favoritos, Over 2,5 < 1,49, BTTS, Múltiplas).
// Mesma proteção do /interno/confiabilidade (INTERNAL_TOKEN, rede privada).
app.get('/interno/jogos-do-dia', checarTokenInterno, (req, res) => {
  try {
    const hoje = hojeBrasilia();
    const mapa = carregarOdds();
    const num = (v) => (v != null && v !== '' && isFinite(Number(v)) ? Number(v) : null);
    const par = (real, pct) => {
      const justa = oddJusta(pct);
      return { m: num(real), j: justa != null ? Number(justa.toFixed(2)) : null };
    };
    const todosHoje = store.getAllGames();
    odds1x2.snapshot(todosHoje.filter((j) => j.data && j.data.slice(0, 10) >= hoje)); // 30/11 — grava o 1X2 se mudou (hoje e dias seguintes)
    const mapaMov = odds1x2.historicoPorJogo();
    const jogos = todosHoje
      .filter((j) => j.data && j.data.slice(0, 10) === hoje)
      .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''))
      .map((j) => {
        const o = oddsDoJogo(mapa, j);
        const g = (j.calculo && j.calculo.gols) || {};
        const r = j.resultado_final && j.resultado_final.golsCasa != null && j.resultado_final.golsFora != null ? j.resultado_final : null;
        const confPaga = j.analisado ? j.analise_estruturada || {} : null;
        const ur = regraUnder(j, mapa);
        const confLocal = j.calculado ? j.calculo || {} : null;
        return {
          id: j.id,
          hora: j.hora,
          liga: `${j.pais || ''} — ${j.campeonato || ''}`,
          mandante: j.mandante,
          visitante: j.visitante,
          odd_casa: num(j.odd_casa),
          odd_empate: num(j.odd_empate),
          odd_fora: num(j.odd_fora),
          odds: o
            ? {
                o15: par(o.over_15_back, g.over15),
                o25: par(o.over_25_back, g.over25),
                o35: par(o.over_35_back, g.over35),
                btts: par(o.btts_yes_back, g.btts),
                ht05: par(o.over_05_ht_back, g.overHT),
              }
            : null,
          captura: o ? horaCaptura(o) : null,
          conf: {
            favorito: (confPaga && confPaga.favorito) || (confLocal && confLocal.favorito && confLocal.favorito.nivel) || '-',
            gols: (confPaga && confPaga.gols) || (confLocal && confLocal.gols && confLocal.gols.nivel) || '-',
          },
          ft: r ? { c: r.golsCasa, f: r.golsFora, htc: r.htCasa != null ? r.htCasa : null, htf: r.htFora != null ? r.htFora : null } : null,
          under: ur.ativa ? { ativa: true, fav: ur.fo, o25: ur.o25, h2h: ur.med, n: ur.n } : null, // 30/11 — regra do Under
          mov1x2: (() => { const m = odds1x2.movFavorito(j.id, mapaMov); return m ? { abertura: m.abertura, agora: m.agora, pct: Math.round(m.pct * 10) / 10, virou: m.virou, n: m.n } : null; })(), // 30/11 — fav abertura → agora
        };
      });
    // 30/11 — entradas da Ficha que passaram (odd salva >= mínima): o observador do live marca esses jogos.
    const fichaDia = [];
    try {
      const ult = new Map();
      for (const r of fichaOdds.ler()) {
        if (!r || r.id == null || !r.mercado) continue;
        if (String(r.data || '').slice(0, 10) !== hoje) continue;
        ult.set(`${r.id}|${r.mercado}`, r);
      }
      const porId = new Map(todosHoje.map((g) => [String(g.id), g]));
      for (const r of ult.values()) {
        if (!(r.minima_perfil > 0 && r.odd >= r.minima_perfil)) continue;
        if (MERCADOS_GOLS_FICHA.includes(r.mercado) && regraUnder(porId.get(String(r.id)), mapa).ativa) continue; // gols em jogo de Under não conta
        fichaDia.push({
          id: r.id, mandante: r.mandante, visitante: r.visitante, mercado: r.mercado,
          odd: r.odd, minima: r.minima_perfil, justa: r.justa_perfil || null,
          fonte: r.fonte || null, n: r.n_perfil || null, odd_fav: r.odd_fav || null,
          hora_salvo: r.salvo_hora_brt || null,
        });
      }
    } catch (e2) {
      console.error('[interno] jogos-do-dia (ficha):', e2.message);
    }
    res.json({ data: hoje, total: jogos.length, jogos, ficha: fichaDia });
  } catch (e) {
    console.error('[interno] jogos-do-dia:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// ── 31/10 — Histórico de valor ────────────────────────────────────────
// Pra cada jogo encerrado: pega a ÚLTIMA odd capturada antes do início
// (odd de fechamento), compara com a odd justa do jogo (calculadora: 100/%
// de Over dos 2 times) e marca "valor" quando real >= justa. Green/red pelo
// placar final; unidades = stake fixa de 1 (green = odd-1, red = -1, sem
// comissão — igual ao seu P&L bruto).
const MERCADOS_VALOR = [
  { key: 'over15', label: 'Over 1,5', campoOdd: 'over_15_back', campoPct: 'over15', acerto: (c, f) => c + f >= 2 },
  { key: 'over25', label: 'Over 2,5', campoOdd: 'over_25_back', campoPct: 'over25', acerto: (c, f) => c + f >= 3 },
  { key: 'over35', label: 'Over 3,5', campoOdd: 'over_35_back', campoPct: 'over35', acerto: (c, f) => c + f >= 4 },
  { key: 'btts', label: 'Ambas marcam', campoOdd: 'btts_yes_back', campoPct: 'btts', acerto: (c, f) => c >= 1 && f >= 1 },
  { key: 'overHT', label: 'Over 0,5 HT', campoOdd: 'over_05_ht_back', campoPct: 'overHT', ht: true, acerto: (c, f) => c + f >= 1 },
];

function inicioDoJogoUTC(j) {
  const [y, m, d] = (j.data || '').slice(0, 10).split('-').map(Number);
  const [h, mi] = (j.hora || '00:00').split(':').map(Number);
  if (!y) return null;
  return Date.UTC(y, m - 1, d, h + 3, mi || 0, 0); // hora do FUTATS é Brasília (UTC-3)
}

function fmtU(v) {
  const s = (v >= 0 ? '+' : '') + v.toFixed(2);
  return `<b style="color:${v > 0.0001 ? '#3fb950' : v < -0.0001 ? '#f85149' : '#9a9a96'};">${s}u</b>`;
}

app.get('/valor-historico', checarSenha, (req, res) => {
  const dias = Math.min(Math.max(parseInt(req.query.dias, 10) || 14, 1), 90);
  const modo = req.query.modo === 'todos' ? 'todos' : 'valor';
  const soTend = req.query.tend === '1'; // 03/11 — só jogos com tendência de gols
  const corteData = new Date(Date.now() - dias * 86400000 - 3 * 3600000).toISOString().slice(0, 10);

  let capturas;
  try {
    capturas = oddsStore.capturasPorJogo(new Date(Date.now() - (dias + 2) * 86400000).toISOString());
  } catch (err) {
    console.error('[valor-historico] Falha ao ler odds:', err.message);
    capturas = new Map();
  }

  const jogos = store
    .getAllGames()
    .filter((j) => j.resultado_final && j.calculo && j.calculo.gols && j.data && j.data.slice(0, 10) >= corteData)
    .filter((j) => !soTend || (j.calculo.tendencia && j.calculo.tendencia.status === 'sim'));

  const entradas = []; // todas as entradas possíveis (valor e sem valor)
  let semOdd = 0;
  let semHT = 0;
  for (const j of jogos) {
    const ini = inicioDoJogoUTC(j);
    const lista = capturas.get(`id:${j.id}`) || [];
    // última captura até 5 min depois do início marcado (tolerância)
    const antes = ini == null ? [] : lista.filter((o) => new Date(o.capturado_em).getTime() <= ini + 5 * 60000);
    const o = antes.length ? antes[antes.length - 1] : null;
    if (!o) { semOdd++; continue; }
    const c = j.resultado_final.golsCasa;
    const f = j.resultado_final.golsFora;
    for (const m of MERCADOS_VALOR) {
      const real = o[m.campoOdd];
      const pct = j.calculo.gols[m.campoPct];
      if (real == null || !pct || pct <= 0) continue;
      let gc = c, gf = f;
      if (m.ht) {
        if (j.resultado_final.htCasa == null || j.resultado_final.htFora == null) { semHT++; continue; }
        gc = j.resultado_final.htCasa; gf = j.resultado_final.htFora;
      }
      const justa = 100 / pct;
      const green = m.acerto(gc, gf);
      entradas.push({
        j, m, real, justa, valor: real >= justa - 0.001, green,
        units: green ? real - 1 : -1,
        dia: j.data.slice(0, 10), capt: o.capturado_em,
      });
    }
  }

  // Resumo por mercado: com valor x sem valor
  const resumo = MERCADOS_VALOR.map((m) => {
    const calc = (arr) => {
      const n = arr.length;
      const g = arr.filter((e) => e.green).length;
      const u = arr.reduce((a, e) => a + e.units, 0);
      return { n, g, u, hit: n ? (g / n) * 100 : 0, roi: n ? (u / n) * 100 : 0 };
    };
    const todas = entradas.filter((e) => e.m.key === m.key);
    return { m, valor: calc(todas.filter((e) => e.valor)), sem: calc(todas.filter((e) => !e.valor)) };
  });
  const linhaResumo = (r) =>
    r.n
      ? `${r.n} jogos · ${r.g} green (${r.hit.toFixed(0)}%) · ${fmtU(r.u)} · ROI ${r.roi.toFixed(0)}%`
      : '<span style="color:#666;">—</span>';
  const tabelaResumo = resumo
    .map(
      (r) => `<tr><td>${r.m.label}</td><td>${linhaResumo(r.valor)}</td><td>${linhaResumo(r.sem)}</td></tr>`
    )
    .join('');

  // Detalhe por dia
  const exibidas = entradas.filter((e) => modo === 'todos' || e.valor);
  const porDia = new Map();
  for (const e of exibidas) {
    if (!porDia.has(e.dia)) porDia.set(e.dia, []);
    porDia.get(e.dia).push(e);
  }
  const diasOrd = [...porDia.keys()].sort().reverse();
  let totalUnits = 0, totalG = 0, totalN = 0;
  const blocosDias = diasOrd
    .map((dia) => {
      const arr = porDia.get(dia).sort((a, b) => (a.j.hora || '').localeCompare(b.j.hora || ''));
      const u = arr.reduce((a, e) => a + e.units, 0);
      const g = arr.filter((e) => e.green).length;
      totalUnits += u; totalG += g; totalN += arr.length;
      const linhas = arr
        .map((e) => {
          const bg = e.green ? '#13301a' : '#3a1515';
          const placar = `${e.j.resultado_final.golsCasa}x${e.j.resultado_final.golsFora}` +
            (e.j.resultado_final.htCasa != null ? ` <small style="color:#9a9a96;">(HT ${e.j.resultado_final.htCasa}x${e.j.resultado_final.htFora})</small>` : '');
          const marcaValor = e.valor ? '<span style="color:#3fb950;">✓ valor</span>' : '<span style="color:#666;">sem valor</span>';
          return `<tr style="background:${bg};">
            <td>${(e.j.hora || '').slice(0, 5)}</td>
            <td>${e.j.mandante} x ${e.j.visitante}</td>
            <td>${e.m.label}</td>
            <td>${e.real.toFixed(2)} <small style="color:#9a9a96;">(justa ${e.justa.toFixed(2)})</small></td>
            <td>${marcaValor}</td>
            <td>${placar}</td>
            <td>${e.green ? '🟢 GREEN' : '🔴 RED'}</td>
            <td style="text-align:right;">${fmtU(e.units)}</td>
          </tr>`;
        })
        .join('');
      return `
        <h3 style="margin:22px 0 6px;">📅 ${dia.split('-').reverse().join('/')} — ${arr.length} entrada(s) · ${g} green / ${arr.length - g} red · soma do dia ${fmtU(u)}</h3>
        <table>
          <tr><th>Hora</th><th>Jogo</th><th>Mercado</th><th>Odd real</th><th>Valor?</th><th>Placar</th><th>Resultado</th><th style="text-align:right;">Unidades</th></tr>
          ${linhas}
        </table>`;
    })
    .join('');

  const tq = soTend ? '&tend=1' : '';
  const link = (txt, q) => `<a class="atualizar" href="/valor-historico?senha=${req.query.senha}&${q}${tq}">${txt}</a>`;
  res.send(`
    <html>
    <head>
      <meta charset="utf-8" />
      <title>FUTATS — Histórico de valor</title>
      <style>
        body { font-family: sans-serif; background: #111; color: #eee; padding: 20px; }
        table { width: 100%; border-collapse: collapse; }
        td, th { padding: 7px 8px; border-bottom: 1px solid #333; text-align: left; font-size: 13px; }
        a.atualizar { color: #4fd1c5; }
      </style>
    </head>
    <body>
      <h2>💰 Histórico de valor — últimos ${dias} dias</h2>
      <p><a class="atualizar" href="/?senha=${req.query.senha}">← Voltar pra hoje</a></p>
      <p style="color:#9a9a96;font-size:13px;">
        Odd real = última odd capturada antes do início · odd justa = 100 ÷ média de Over dos 2 times (calculadora) · "valor" = odd real ≥ justa ·
        unidades: stake 1, green = odd − 1, red = −1 (sem comissão).<br>
        Mostrando: <b>${modo === 'todos' ? 'todas as entradas (com e sem valor)' : 'só entradas com valor'}</b> ·
        ${link(modo === 'todos' ? 'ver só com valor' : 'ver todas', `dias=${dias}&modo=${modo === 'todos' ? 'valor' : 'todos'}`)} ·
        <a class="atualizar" href="/valor-historico?senha=${req.query.senha}&dias=${dias}&modo=${modo}${soTend ? '' : '&tend=1'}">${soTend ? '🔥 filtro tendência de gols: LIGADO (desligar)' : '🔥 ver só tendência de gols'}</a> ·
        ${link('7 dias', `dias=7&modo=${modo}`)} · ${link('14 dias', `dias=14&modo=${modo}`)} · ${link('30 dias', `dias=30&modo=${modo}`)}
      </p>
      <div style="background:#1a1a1d;border:1px solid #333;border-radius:10px;padding:14px 18px;margin:14px 0;">
        <div style="font-size:15px;font-weight:700;margin-bottom:8px;">Total do período (${modo === 'todos' ? 'todas' : 'com valor'}): ${totalN} entrada(s) · ${totalG} green / ${totalN - totalG} red · ${fmtU(totalUnits)}</div>
        <table>
          <tr><th>Mercado</th><th>Com valor (real ≥ justa)</th><th>Sem valor</th></tr>
          ${tabelaResumo}
        </table>
        <p style="color:#666;font-size:12px;margin:8px 0 0;">${jogos.length} jogo(s) encerrados no período · ${semOdd} sem nenhuma odd capturada antes do jogo · ${semHT} entradas de Over HT sem placar do 1º tempo (jogos anteriores a 31/10 não têm).</p>
      </div>
      ${blocosDias || '<p style="color:#9a9a96;">Ainda sem entradas no período — os dados começaram a ser coletados em 30/10.</p>'}
    </body>
    </html>
  `);
});

// Histórico de análises — todos os jogos já analisados (qualquer data), com
// filtro opcional por data (?data=YYYY-MM-DD) e/ou nome de time (?time=nome).
// Sem filtro nenhum, mostra tudo que já foi analisado, mais recente primeiro.
app.get('/historico', checarSenha, (req, res) => {
  const filtroData = (req.query.data || '').trim();
  const filtroTime = (req.query.time || '').trim().toLowerCase();

  let jogos = store.getAllGames().filter((j) => j.analisado);

  if (filtroData) {
    jogos = jogos.filter((j) => j.data && j.data.slice(0, 10) === filtroData);
  }
  if (filtroTime) {
    jogos = jogos.filter(
      (j) =>
        (j.mandante || '').toLowerCase().includes(filtroTime) ||
        (j.visitante || '').toLowerCase().includes(filtroTime)
    );
  }

  // Mais recente primeiro
  jogos.sort((a, b) => (b.analisado_em || '').localeCompare(a.analisado_em || ''));

  const linhas = jogos
    .map((j) => {
      const conf = j.analise_estruturada;
      const confianca = conf
        ? `<br><small>🎯 ${conf.favorito} · ⚽ ${conf.gols} · 🔒 ${conf.lay}</small>`
        : '';
      const dataJogo = j.data ? j.data.slice(0, 10) : '-';

      return `
        <tr>
          <td>${dataJogo} ${j.hora || ''}</td>
          <td>${j.pais || ''} — ${j.campeonato || ''}</td>
          <td>${j.mandante} x ${j.visitante}</td>
          <td>${j.selecao_ia || '-'}${confianca}</td>
          <td><a href="/analise/${j.id}?senha=${req.query.senha}" style="color:#4fd1c5;">Ver análise</a></td>
        </tr>`;
    })
    .join('');

  res.send(`
    <html>
    <head>
      <meta charset="utf-8" />
      <title>FUTATS — Histórico</title>
      <style>
        body { font-family: sans-serif; background: #111; color: #eee; padding: 20px; }
        table { width: 100%; border-collapse: collapse; }
        td, th { padding: 8px; border-bottom: 1px solid #333; text-align: left; font-size: 14px; }
        a { color: #4fd1c5; }
        form.filtros { margin-bottom: 16px; }
        input { background: #222; border: 1px solid #444; color: #eee; padding: 6px 8px; border-radius: 4px; margin-right: 8px; }
        button { background: #2b6cb0; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; }
      </style>
    </head>
    <body>
      <p><a href="/?senha=${req.query.senha}">← Voltar pra hoje</a></p>
      <h2>📜 FUTATS — Histórico de análises (${jogos.length})</h2>
      <form class="filtros" method="GET" action="/historico">
        <input type="hidden" name="senha" value="${req.query.senha}" />
        <input type="date" name="data" value="${escapeHtml(filtroData)}" />
        <input type="text" name="time" placeholder="nome do time" value="${escapeHtml(req.query.time || '')}" />
        <button type="submit">Filtrar</button>
        ${filtroData || filtroTime ? `<a href="/historico?senha=${req.query.senha}" style="margin-left:8px;">Limpar filtro</a>` : ''}
      </form>
      <table>
        <tr><th>Data / Hora</th><th>Liga</th><th>Jogo</th><th>Seleção IA</th><th></th></tr>
        ${linhas}
      </table>
    </body>
    </html>
  `);
});

// 21/09 — Histórico de Confiabilidade: separado do /historico (que é da
// análise PAGA via API). Esse aqui é só do CÁLCULO LOCAL (calculadora.js,
// grátis) — mostra todo jogo onde Favorito e/ou Gols bateu pelo menos
// Média, com o resultado final ao lado e fundo verde quando acertou.
//   Fundo verde Favorito = o time apontado como favorito venceu o jogo
//   Fundo verde Gols = bateu o corte (Média→Over 1,5 · Alta→Over 2,5)

// 30/11 — Histórico de confiabilidade: movimento da odd do Over 2,5 pré-jogo
// (abertura, mínima, máxima e fechamento), calculado das capturas já gravadas
// em odds_historico.jsonl (a cada ~30 min, desde 31/10).
let _capHistCache = { t: 0, mapa: null };
function capturasHistorico() {
  if (_capHistCache.mapa && Date.now() - _capHistCache.t < 120000) return _capHistCache.mapa;
  let mapa;
  try { mapa = oddsStore.capturasPorJogo('2026-10-31T00:00:00.000Z'); }
  catch (err) { console.error('[historico-confiabilidade] Falha ao ler odds:', err.message); mapa = new Map(); }
  _capHistCache = { t: Date.now(), mapa };
  return mapa;
}

function f2(v) { return v == null ? '-' : Number(v).toFixed(2).replace('.', ','); }

function movimentoOver25(j, capturas) {
  const lista = (capturas.get(`id:${j.id}`) || []).filter((o) => o.over_25_back != null);
  if (!lista.length) return '<small style="color:#666;">sem odd</small>';
  const ini = inicioDoJogoUTC(j);
  const jaComecou = ini != null && Date.now() >= ini;
  // até 5 min depois do início = ainda é odd pré-jogo
  const pre = ini == null ? lista : lista.filter((o) => new Date(o.capturado_em).getTime() <= ini + 5 * 60000);
  const base = pre.length ? pre : lista;
  const odds = base.map((o) => o.over_25_back);
  const abertura = odds[0];
  const ultima = odds[odds.length - 1];
  const min = Math.min(...odds);
  const max = Math.max(...odds);
  const varPct = abertura ? ((ultima - abertura) / abertura) * 100 : 0;
  let seta = '<span style="color:#9a9a96;">▬ 0%</span>';
  if (varPct >= 3) seta = `<span style="color:#f85149;">▲ ${Math.round(varPct)}%</span>`;
  else if (varPct <= -3) seta = `<span style="color:#3fb950;">▼ ${Math.round(Math.abs(varPct))}%</span>`;
  return `<b>${f2(ultima)}</b> <small style="color:#9a9a96;">${jaComecou ? 'fech.' : 'agora'}</small> ${seta}` +
    `<br><small style="color:#9a9a96;">abriu ${f2(abertura)} · mín ${f2(min)} · máx ${f2(max)}</small>` +
    `<br><small style="color:#666;">${base.length} capturas · últ. ${horaCaptura(base[base.length - 1])}</small>`;
}

function bttsHistorico(j, capturas) {
  const lista = (capturas.get(`id:${j.id}`) || []).filter((o) => o.btts_yes_back != null);
  if (!lista.length) return '<small style="color:#666;">sem odd</small>';
  const ini = inicioDoJogoUTC(j);
  const pre = ini == null ? lista : lista.filter((o) => new Date(o.capturado_em).getTime() <= ini + 5 * 60000);
  const base = pre.length ? pre : lista;
  const ult = base[base.length - 1].btts_yes_back;
  const justa = oddJusta(j.calculo && j.calculo.gols && j.calculo.gols.btts);
  return `<b>${f2(ult)}</b>` + (justa != null ? `<br><small style="color:#9a9a96;">justa ${f2(justa)}</small>` : '');
}

function h2hHistorico(j) {
  const h = j.calculo && j.calculo.h2h;
  if (!h) return '<small style="color:#666;">sem H2H</small>';
  const n = (j.calculo.tendencia && j.calculo.tendencia.nH2H) || (h.mandanteV + h.empates + h.mandanteD);
  return `${h.mandanteV}V-${h.empates}E-${h.mandanteD}D<br><small style="color:#9a9a96;">média ${Number(h.mediaGols).toFixed(1).replace('.', ',')}${n ? ` (${n})` : ''}</small>`;
}

function resultadoHistorico(rf) {
  if (!rf || rf.golsCasa == null || rf.golsFora == null) return '⏳ aguardando';
  const ht = rf.htCasa != null && rf.htFora != null ? `HT ${rf.htCasa}x${rf.htFora}<br>` : '';
  return `${ht}FT ${rf.golsCasa}x${rf.golsFora}`;
}

app.get('/historico-confiabilidade', checarSenha, (req, res) => {
  const filtroData = (req.query.data || '').trim();
  const filtroTime = (req.query.time || '').trim().toLowerCase();
  const capturasHist = capturasHistorico();
  const mapaMov1x2Hist = odds1x2.historicoPorJogo(); // 30/11 — variação do favorito no 1X2

  let jogos = store.getAllGames().filter((j) => {
    if (!j.calculado || !j.calculo) return false;
    const nivelFav = j.calculo.favorito?.nivel;
    const nivelGols = j.calculo.gols?.nivel;
    return nivelFav === 'Média' || nivelFav === 'Alta' || nivelGols === 'Média' || nivelGols === 'Alta';
  });

  if (filtroData) {
    jogos = jogos.filter((j) => j.data && j.data.slice(0, 10) === filtroData);
  }
  if (filtroTime) {
    jogos = jogos.filter(
      (j) =>
        (j.mandante || '').toLowerCase().includes(filtroTime) ||
        (j.visitante || '').toLowerCase().includes(filtroTime)
    );
  }

  // Mais recente primeiro (por data do jogo + hora)
  jogos.sort((a, b) => `${b.data || ''}${b.hora || ''}`.localeCompare(`${a.data || ''}${a.hora || ''}`));

  const linhas = jogos
    .map((j) => {
      const nivelFav = j.calculo.favorito?.nivel || '-';
      const nivelGols = j.calculo.gols?.nivel || '-';
      const dataJogo = j.data ? j.data.slice(0, 10) : '-';
      const rf = j.resultado_final;

      // ── Célula Favorito ──
      let favTexto = `${emojiNivel(nivelFav)} ${nivelFav}`;
      let favEstilo = '';
      if (rf) {
        const lado = ladoFavorito(j);
        const favoritoVenceu =
          lado === 'casa' ? rf.golsCasa > rf.golsFora : lado === 'fora' ? rf.golsFora > rf.golsCasa : null;
        if (favoritoVenceu === true) { favEstilo = 'background:#132a1a;'; favTexto += ' ✓'; }
        else if (favoritoVenceu === false) { favEstilo = 'background:#2a1616;'; favTexto += ' ✗'; }
      }

      // ── Célula Gols ──
      let golsTexto = `${emojiNivel(nivelGols)} ${nivelGols}`;
      let golsEstilo = '';
      if (rf && (nivelGols === 'Média' || nivelGols === 'Alta')) {
        const total = rf.golsCasa + rf.golsFora;
        const alvo = nivelGols === 'Alta' ? 3 : 2; // Alta→Over2,5 · Média→Over1,5
        const bateu = total >= alvo;
        golsEstilo = bateu ? 'background:#132a1a;' : 'background:#2a1616;';
        golsTexto += bateu ? ` ✓ (Over${alvo === 3 ? '2,5' : '1,5'})` : ` ✗`;
      }

      return `
        <tr>
          <td>${dataJogo}<br><small style="color:#9a9a96;">${j.hora || ''}</small></td>
          <td>${j.pais || ''} — ${j.campeonato || ''}</td>
          <td>${j.mandante} x ${j.visitante}<br><small style="color:#9a9a96;">${j.odd_casa} / ${j.odd_empate} / ${j.odd_fora}</small>${txtMov1x2(j, mapaMov1x2Hist)}</td>
          <td style="${favEstilo}">${favTexto}</td>
          <td style="${golsEstilo}">${golsTexto}</td>
          <td style="font-size:12px;line-height:1.5;">${movimentoOver25(j, capturasHist)}</td>
          <td style="font-size:12px;line-height:1.5;">${bttsHistorico(j, capturasHist)}</td>
          <td style="font-size:12px;line-height:1.5;">${h2hHistorico(j)}</td>
          <td style="font-size:12px;line-height:1.5;">${resultadoHistorico(rf)}</td>
        </tr>`;
    })
    .join('');

  res.send(`
    <html>
    <head>
      <meta charset="utf-8" />
      <title>FUTATS — Histórico de Confiabilidade</title>
      <style>
        body { font-family: sans-serif; background: #111; color: #eee; padding: 20px; }
        table { width: 100%; border-collapse: collapse; }
        td, th { padding: 8px; border-bottom: 1px solid #333; text-align: left; font-size: 14px; }
        a { color: #4fd1c5; }
        form.filtros { margin-bottom: 16px; }
        input { background: #222; border: 1px solid #444; color: #eee; padding: 6px 8px; border-radius: 4px; margin-right: 8px; }
        button { background: #2b6cb0; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; }
      </style>
    </head>
    <body>
      <p><a href="/?senha=${req.query.senha}">← Voltar pra hoje</a></p>
      <h2>📊 FUTATS — Histórico de Confiabilidade (${jogos.length})</h2>
      <p style="color:#9a9a96;font-size:12px;">Cálculo local (grátis) — favorito e/ou gols em Média/Alta. Fundo verde = acertou, fundo vermelho = errou, sem fundo = ainda sem resultado. Over 2,5: ▼ verde = odd caiu desde a abertura, ▲ vermelho = subiu (notícia/escalação). Odds capturadas desde 31/10.</p>
      <form class="filtros" method="GET" action="/historico-confiabilidade">
        <input type="hidden" name="senha" value="${req.query.senha}" />
        <input type="date" name="data" value="${escapeHtml(filtroData)}" />
        <input type="text" name="time" placeholder="nome do time" value="${escapeHtml(req.query.time || '')}" />
        <button type="submit">Filtrar</button>
        ${filtroData || filtroTime ? `<a href="/historico-confiabilidade?senha=${req.query.senha}" style="margin-left:8px;">Limpar filtro</a>` : ''}
      </form>
      <table>
        <tr><th>Data / Hora</th><th>Liga</th><th>Jogo e odds 1x2</th><th>Favorito</th><th>Gols</th><th>Over 2,5 pré-jogo</th><th>BTTS</th><th>H2H</th><th>Resultado</th></tr>
        ${linhas}
      </table>
    </body>
    </html>
  `);
});


// ═══ 30/11 — FICHA DO JOGO ═══════════════════════════════════════════════
// "Meu perfil" = jogos já encerrados do próprio histórico com a MESMA confiabilidade
// (Favorito e Gols), o MESMO lado do favorito e a MESMA faixa de odd do favorito.
// "Base geral" = baseGeral.json (base de ~34 mil jogos; só lado + faixa de odd do
// favorito, sem confiabilidade). Justa/mínima (justa × 1,05) saem do Meu perfil, e
// só com pelo menos AMOSTRA_MIN_FICHA jogos.
const AMOSTRA_MIN_FICHA = 30;
let _baseGeral = null;
function baseGeral() {
  if (!_baseGeral) {
    try { _baseGeral = JSON.parse(fs.readFileSync(path.join(__dirname, 'baseGeral.json'), 'utf8')); }
    catch (err) { console.error('[ficha] baseGeral.json não carregou:', err.message); _baseGeral = { bandas: [], celulas: {}, periodo: [null, null], total: 0 }; }
  }
  return _baseGeral;
}
function bandaFav(fo) {
  const B = baseGeral().bandas;
  for (let i = 0; i < B.length - 1; i++) if (fo >= B[i] && fo < B[i + 1]) return i;
  return null;
}
function txtFaixa(i) {
  const B = baseGeral().bandas;
  return B[i + 1] >= 99 ? `acima de ${f2(B[i])}` : `${f2(B[i])}–${f2(B[i + 1])}`;
}
function pct1(x) { return (x * 100).toFixed(1).replace('.', ',') + '%'; }

function resFav(g, ladoFixo) {
  const rf = g.resultado_final;
  if (!rf || rf.golsCasa == null || rf.golsFora == null) return null;
  // 30/11 — ladoFixo = lado do favorito NA HORA em que a odd foi salva na Ficha (as odds 1X2 do jogo mudam e o favorito pode virar)
  const lado = ladoFixo === 'casa' || ladoFixo === 'fora' ? ladoFixo : ladoFavorito(g);
  if (!lado) return null;
  const fg = lado === 'casa' ? rf.golsCasa : rf.golsFora;
  const ug = lado === 'casa' ? rf.golsFora : rf.golsCasa;
  return { fg, ug, tot: rf.golsCasa + rf.golsFora, bt: rf.golsCasa > 0 && rf.golsFora > 0 };
}

function somarMetricas(lista) {
  const m = { n: 0, v: 0, e: 0, p: 0, o15: 0, o25: 0, bt: 0, gols: 0 };
  for (const r of lista) {
    m.n++;
    if (r.fg > r.ug) m.v++; else if (r.fg === r.ug) m.e++; else m.p++;
    if (r.tot >= 2) m.o15++;
    if (r.tot >= 3) m.o25++;
    if (r.bt) m.bt++;
    m.gols += r.tot;
  }
  m.gols = m.n ? m.gols / m.n : 0;
  return m;
}

function meuPerfil(j, vizinhas) {
  const nf = j.calculo && j.calculo.favorito && j.calculo.favorito.nivel;
  const ng = j.calculo && j.calculo.gols && j.calculo.gols.nivel;
  const lado = ladoFavorito(j);
  const fo = oddFavorito(j);
  if (!nf || !ng || !lado || fo === null) return null;
  const banda = bandaFav(fo);
  const lista = [];
  for (const g of store.getAllGames()) {
    if (String(g.id) === String(j.id) || !g.calculo || !g.resultado_final) continue;
    if ((g.calculo.favorito && g.calculo.favorito.nivel) !== nf) continue;
    if ((g.calculo.gols && g.calculo.gols.nivel) !== ng) continue;
    if (ladoFavorito(g) !== lado) continue;
    const gf = oddFavorito(g);
    const bg2 = gf === null ? null : bandaFav(gf);
    if (bg2 === null || (vizinhas ? Math.abs(bg2 - banda) > 1 : bg2 !== banda)) continue;
    const r = resFav(g);
    if (r) lista.push(r);
  }
  return somarMetricas(lista);
}

function linhasMercado(m) {
  // [chave, rótulo, acertos, base de jogos]
  return {
    vence: m ? m.v / m.n : null,
    dc: m ? (m.v + m.e) / m.n : null,
    dnb: m && m.v + m.p > 0 ? m.v / (m.v + m.p) : null,
    o15: m ? m.o15 / m.n : null,
    o25: m ? m.o25 / m.n : null,
    bt: m ? m.bt / m.n : null,
  };
}

// 01/12 — justa/mínima de cada mercado da Ficha (mesma conta do htmlFicha), pra salvar junto com a odd lida da corretora
function justasFicha(j) {
  const lado = ladoFavorito(j);
  const fo = oddFavorito(j);
  const banda = fo !== null ? bandaFav(fo) : null;
  const perfilCheio = lado && banda !== null ? meuPerfil(j) : null;
  const perfilSF = lado && banda !== null && !(perfilCheio && perfilCheio.n >= AMOSTRA_MIN_FICHA) ? meuPerfil(j, true) : null;
  const bg = baseGeral();
  const cel = lado && banda !== null ? bg.celulas[`${lado}|${banda}`] : null;
  const mBase = cel && cel.n ? cel : null;
  let fonte = 'nenhuma', perfil = perfilCheio;
  if (perfilCheio && perfilCheio.n >= AMOSTRA_MIN_FICHA) fonte = 'perfil';
  else if (perfilSF && perfilSF.n >= AMOSTRA_MIN_FICHA) { fonte = 'semfaixa'; perfil = perfilSF; }
  else if (mBase) fonte = 'base';
  const mUsado = fonte === 'perfil' || fonte === 'semfaixa' ? perfil : (fonte === 'base' ? mBase : null);
  const mJusta = linhasMercado(mUsado && mUsado.n ? mUsado : null);
  const n = mUsado ? mUsado.n : 0;
  const out = {};
  for (const k of ['vence', 'dc', 'dnb', 'o15', 'o25', 'bt']) {
    const jj = mJusta[k];
    const justa = jj ? 1 / jj : 0;
    out[k] = { justa: justa || null, minima: justa ? justa * 1.05 : null, n, fonte };
  }
  return out;
}

function htmlFicha(j) {
  const lado = ladoFavorito(j);
  const fo = oddFavorito(j);
  const favNome = lado === 'casa' ? j.mandante : lado === 'fora' ? j.visitante : 'Favorito';
  const nf = (j.calculo && j.calculo.favorito && j.calculo.favorito.nivel) || '-';
  const ng = (j.calculo && j.calculo.gols && j.calculo.gols.nivel) || '-';
  const banda = fo !== null ? bandaFav(fo) : null;
  const perfilCheio = lado && banda !== null ? meuPerfil(j) : null;
  const perfilSF = lado && banda !== null && !(perfilCheio && perfilCheio.n >= AMOSTRA_MIN_FICHA) ? meuPerfil(j, true) : null; // 'true' = faixa do favorito e as vizinhas (±1)
  const bg = baseGeral();
  const cel = lado && banda !== null ? bg.celulas[`${lado}|${banda}`] : null;
  const mBase = cel && cel.n ? cel : null;
  // Fonte da justa/mínima: 1) perfil completo (≥30), 2) perfil sem a faixa de odd (≥30), 3) Base geral
  let fonte = 'nenhuma', perfil = perfilCheio;
  if (perfilCheio && perfilCheio.n >= AMOSTRA_MIN_FICHA) fonte = 'perfil';
  else if (perfilSF && perfilSF.n >= AMOSTRA_MIN_FICHA) { fonte = 'semfaixa'; perfil = perfilSF; }
  else if (mBase) fonte = 'base';
  const mUsado = fonte === 'perfil' || fonte === 'semfaixa' ? perfil : (fonte === 'base' ? mBase : null);
  const pf = linhasMercado(perfil && perfil.n ? perfil : null);
  const bs = linhasMercado(mBase);
  const mJusta = linhasMercado(mUsado && mUsado.n ? mUsado : null);
  const nPerfil = perfil ? perfil.n : 0;
  const nUsado = mUsado ? mUsado.n : 0;
  const ok = fonte === 'perfil' || fonte === 'semfaixa';
  const loBanda = banda !== null ? baseGeral().bandas[banda] : null;
  const hiBanda = banda !== null ? baseGeral().bandas[banda + 1] : null;
  const salvos = fichaOdds.ultimasDoJogo(j.id);
  const under = regraUnder(j);

  const defs = [
    ['vence', `${favNome} vence`],
    ['dc', `Dupla chance ${favNome}`],
    ['dnb', `Empate-anula ${favNome}`],
    ['o15', 'Over 1,5'],
    ['o25', 'Over 2,5'],
    ['bt', 'Ambas marcam'],
  ];
  const linhas = defs.map(([k, rot]) => {
    const a = pf[k], b = bs[k];
    const jj = mJusta[k];
    const justa = jj ? 1 / jj : 0;
    const sv = salvos[k];
    const val = sv ? String(sv.odd).replace('.', ',') : '';
    const stSalvo = sv ? `salvo às ${String(sv.hora).slice(0, 5)}` : '';
    const bloq = under.ativa && MERCADOS_GOLS_FICHA.includes(k);
    return `<tr>
      <td>${escapeHtml(rot)}</td>
      <td>${ok && a != null ? pct1(a) : '<span style="color:#666;">—</span>'}</td>
      <td>${b != null ? pct1(b) : '<span style="color:#666;">—</span>'}</td>
      <td>${justa ? f2(justa) : '—'}</td>
      <td>${justa ? f2(justa * 1.05) : '—'}</td>
      <td><input class="fo" type="text" inputmode="decimal" value="${val}" data-id="${j.id}" data-mercado="${k}" data-j="${justa ? justa.toFixed(4) : 0}" data-m="${justa ? (justa * 1.05).toFixed(4) : 0}" data-n="${nUsado}" data-fonte="${fonte}"${bloq ? ' data-bloq="under"' : ''}${k === 'vence' && fo !== null && loBanda !== null ? ` data-lo="${loBanda}" data-hi="${hiBanda}" data-fo="${fo}"` : ''}></td>
      <td>${bloq ? '<span class="fv r">🚫 jogo de Under — não vale</span>' : '<span class="fv n">sem odd</span>'}<div class="fs" style="font-size:10px;color:#9a9a96;">${stSalvo}</div></td>
    </tr>`;
  }).join('');

  // H2H (últimos 5 confrontos) do ponto de vista do favorito
  const h = j.calculo && j.calculo.h2h;
  const t = j.calculo && j.calculo.tendencia;
  let blocoH2H = '<div style="color:#666;font-size:12px;">Sem H2H para este jogo.</div>';
  if (h) {
    const favV = lado === 'casa' ? h.mandanteV : h.mandanteD;
    const azV = lado === 'casa' ? h.mandanteD : h.mandanteV;
    const nConf = (t && t.nH2H) || (h.mandanteV + h.empates + h.mandanteD);
    const caixa = (a, b) => `<div style="background:#1c1c20;border-radius:6px;padding:6px 8px;font-size:12px;line-height:1.4;"><b>${a}</b><br>${b}</div>`;
    blocoH2H = `<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;">
      ${caixa(escapeHtml(favNome), `${favV} vitória${favV === 1 ? '' : 's'}`)}
      ${caixa('Empates', String(h.empates))}
      ${caixa('Outro time', `${azV} vitória${azV === 1 ? '' : 's'}`)}
      ${caixa('Média de gols', `${Number(h.mediaGols).toFixed(1).replace('.', ',')} (${nConf} jogos)`)}
      ${caixa('Calculadora', t && t.mediaCalc != null ? fmtMedia(t.mediaCalc) + ' gols' : '—')}
    </div>
    <div style="font-size:11px;color:#9a9a96;margin-top:4px;">V-E-D do mandante: ${h.mandanteV}V-${h.empates}E-${h.mandanteD}D · só os últimos 5 confrontos (cerca de 2 anos).</div>`;
  }

  const caps = capturasHistorico();
  const o25txt = movimentoOver25(j, caps);
  const bttxt = bttsHistorico(j, caps);

  const faixa = banda !== null ? txtFaixa(banda) : '—';
  const ladoTxt = lado === 'casa' ? 'favorito em casa' : lado === 'fora' ? 'favorito visitante' : 'sem favorito definido';
  const nBase = mBase ? mBase.n : 0;
  const per = bg.periodo || [null, null];
  const nCheio = perfilCheio ? perfilCheio.n : 0;
  let aviso = '';
  if (!perfilCheio) aviso = 'Este jogo ainda não tem cálculo local de confiabilidade — justa e mínima saem da Base geral.';
  else if (fonte === 'semfaixa') aviso = `Meu perfil completo com poucos jogos (${nCheio}, mínimo ${AMOSTRA_MIN_FICHA}). Justa e mínima saem do perfil com a faixa de odd do favorito mais as vizinhas (Fav ${nf}, Gols ${ng}, ${ladoTxt}, odd entre ${f2(baseGeral().bandas[Math.max(0, banda - 1)])} e ${baseGeral().bandas[Math.min(baseGeral().bandas.length - 1, banda + 2)] >= 99 ? 'acima' : f2(baseGeral().bandas[Math.min(baseGeral().bandas.length - 1, banda + 2)])}): ${nPerfil} jogos.`;
  else if (fonte === 'base') aviso = `Meu perfil com poucos jogos (${nCheio}, mínimo ${AMOSTRA_MIN_FICHA}) e sem amostra suficiente mesmo sem a faixa de odd. Justa e mínima saem da <b>Base geral</b> (${nBase.toLocaleString('pt-BR')} jogos, sem olhar a confiabilidade): serve de piso, pode subestimar os gols em jogos de Gols Alta.`;
  else if (fonte === 'nenhuma') aviso = 'Sem amostra para calcular justa e mínima.';
  const fmtD = (d) => (d ? String(d).split('-').reverse().join('/') : '?');

  return `
    <div style="font-size:16px;font-weight:700;">${escapeHtml(j.mandante)} x ${escapeHtml(j.visitante)}</div>
    <div style="font-size:12px;color:#9a9a96;">${escapeHtml(j.pais || '')} — ${escapeHtml(j.campeonato || '')} · ${j.data ? String(j.data).slice(8, 10) + '/' + String(j.data).slice(5, 7) : ''} ${escapeHtml(j.hora || '')} · odds ${oddTxt(j.odd_casa)} / ${oddTxt(j.odd_empate)} / ${oddTxt(j.odd_fora)}${txtMov1x2(j)}</div>
    ${under.ativa ? `<div style="margin:10px 0;background:#3a1b1b;border:1px solid #8a2c2c;border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.5;color:#ffd7d4;">🚫 <b>JOGO DE UNDER</b> — favorito ${f2(under.fo)}, Over 2,5 de mercado ${f2(under.o25)}, H2H médio ${fmtMedia(under.med)} gols (${under.n} confrontos).<br>Regra testada: Under 2,5 acertou 66% em 162 jogos (justa 1,51, mínima 1,59). <b>Não vale entrar em gols</b> (Over 1,5, Over 2,5, Ambas marcam), mesmo com a odd alta: a odd alta do Over aqui é o mercado esperando pouco gol.</div>` : ''}
    <div style="margin:8px 0;">
      <span class="gtag">Fav ${escapeHtml(nf)}</span><span class="gtag">Gols ${escapeHtml(ng)}</span><span class="gtag">${ladoTxt} ${fo !== null ? f2(fo) : ''}</span>
    </div>
    <div style="font-size:11px;color:#9a9a96;margin:12px 0 6px;font-weight:700;">H2H — últimos 5 confrontos</div>
    ${blocoH2H}
    <div style="font-size:11px;color:#9a9a96;margin:12px 0 6px;font-weight:700;">Odds de mercado (pré-jogo)</div>
    <div style="font-size:12px;line-height:1.6;">Over 2,5: ${o25txt}<br>BTTS: ${bttxt}</div>
    <div style="font-size:11px;color:#9a9a96;margin:14px 0 6px;font-weight:700;">Meu perfil × Base geral · digite a odd do corretor</div>
    <table>
      <colgroup><col style="width:22%"><col style="width:12%"><col style="width:12%"><col style="width:9%"><col style="width:10%"><col style="width:14%"><col style="width:21%"></colgroup>
      <tr><th>Mercado</th><th>${fonte === 'semfaixa' ? 'Perfil faixas vizinhas' : 'Meu perfil'}<br>(${nPerfil} jogos)</th><th>Base geral<br>(${nBase.toLocaleString('pt-BR')} jogos)</th><th>Justa</th><th>Mínima</th><th>Odd corretor</th><th>Veredito</th></tr>
      ${linhas}
    </table>
    ${aviso ? `<div style="font-size:12px;color:#d29922;margin-top:8px;">${aviso}</div>` : ''}
    <div style="font-size:11px;color:#9a9a96;margin-top:8px;line-height:1.5;">
      <b>Meu perfil:</b> jogos encerrados do histórico com Favorito ${escapeHtml(nf)}, Gols ${escapeHtml(ng)}, ${ladoTxt} e odd do favorito entre ${faixa}. Justa e mínima (justa × 1,05) saem daqui quando há ao menos ${AMOSTRA_MIN_FICHA} jogos; senão, do perfil com as faixas de odd vizinhas, e por último da Base geral (que respeita a faixa).<br>
      <b>Base geral:</b> ${bg.total ? bg.total.toLocaleString('pt-BR') : 0} jogos (${fmtD(per[0])} a ${fmtD(per[1])}) com ${ladoTxt} na mesma faixa de odd, sem olhar a confiabilidade.<br>
      A odd que você digitar é salva (por jogo e mercado, com a hora).
    </div>`;
}

app.get('/ficha/:id', checarSenha, (req, res) => {
  const j = store.getGame(req.params.id);
  if (!j) return res.status(404).json({ ok: false, erro: 'Jogo não encontrado.' });
  try {
    res.json({ ok: true, html: htmlFicha(j) });
  } catch (err) {
    console.error('[ficha] erro:', err);
    res.status(500).json({ ok: false, erro: 'Erro ao montar a ficha.' });
  }
});

const MERCADOS_FICHA = ['vence', 'dc', 'dnb', 'o15', 'o25', 'bt'];
app.post('/ficha-odds/:id', checarSenha, (req, res) => {
  const j = store.getGame(req.params.id);
  if (!j) return res.status(404).json({ ok: false, erro: 'Jogo não encontrado.' });
  const b = req.body || {};
  if (!MERCADOS_FICHA.includes(b.mercado)) return res.status(400).json({ ok: false, erro: 'Mercado inválido.' });
  const odd = fichaOdds.parseOdd(b.odd);
  if (odd === null) return res.status(400).json({ ok: false, erro: 'Odd inválida (use 1,01 a 50).' });
  const justa = parseFloat(b.justa), minima = parseFloat(b.minima), n = parseInt(b.n, 10);
  const linha = fichaOdds.salvar({
    id: j.id,
    data: j.data ? String(j.data).slice(0, 10) : null,
    hora: j.hora || null,
    mandante: j.mandante,
    visitante: j.visitante,
    campeonato: j.campeonato,
    odd_fav: oddFavorito(j),
    lado_fav: ladoFavorito(j), // 30/11 — favorito na hora de salvar (casa/fora): o resultado usa esse lado
    mercado: b.mercado,
    odd,
    justa_perfil: justa > 0 ? justa : null,
    minima_perfil: minima > 0 ? minima : null,
    n_perfil: Number.isFinite(n) ? n : null,
    fonte: ['perfil', 'semfaixa', 'base'].includes(b.fonte) ? b.fonte : null,
    bloq_under: MERCADOS_GOLS_FICHA.includes(b.mercado) && regraUnder(j).ativa ? true : undefined,
  });
  res.json({ ok: true, odd, hora: linha.salvo_hora_brt });
});


// ═══ 01/12 — ODDS DA CORRETORA EM LOTE (script do Chrome lê a Sportmarket e manda pra cá) ═══
// Recebe os jogos lidos na corretora, casa com os jogos do prelive (data + horário + nome) e salva as odds
// nas Fichas, como se o Luis tivesse digitado (mesma gravação do /ficha-odds). Só salva se a odd mudou.
// Mercados: vence/dc/dnb saem do lado do favorito do PRELIVE (ladoFavorito); o15/o25 = linhas 1,5 e 2,5; bt = Ambas marcam Sim.
let _ultimoLoteCorretor = null;
app.post('/ficha-odds-lote', checarSenha, (req, res) => {
  try {
    const lista = Array.isArray(req.body && req.body.jogos) ? req.body.jogos : [];
    const todos = store.getAllGames();
    const ultimas = {};
    for (const r of fichaOdds.ler()) ultimas[`${r.id}|${r.mercado}`] = r.odd;
    const usados = new Set();
    const r = { ok: true, recebidos: lista.length, casados: 0, salvos: 0, iguais: 0, sem_odd: 0, bloq_under: 0, nao_casaram: [] };
    for (const g of lista) {
      const data = String(g.data || '').slice(0, 10);
      const cand = todos.filter((j) => j.data && String(j.data).slice(0, 10) === data);
      const m = corretorMatch.achar(cand, { data, hora: g.hora, mandante: g.mandante, visitante: g.visitante });
      if (!m) { r.nao_casaram.push(`${data} ${g.hora || ''} ${g.mandante} x ${g.visitante}`); continue; }
      const j = m.jogo;
      if (usados.has(String(j.id))) { r.nao_casaram.push(`${data} ${g.hora || ''} ${g.mandante} x ${g.visitante} (jogo do prelive já usado)`); continue; }
      usados.add(String(j.id));
      r.casados++;
      const lado = ladoFavorito(j);
      const pick = { o15: g.o15, o25: g.o25, bt: g.btSim };
      if (lado === 'casa') { pick.vence = g.h; pick.dc = g.dcHX; pick.dnb = g.dnbH; }
      else if (lado === 'fora') { pick.vence = g.a; pick.dc = g.dcXA; pick.dnb = g.dnbA; }
      const jus = justasFicha(j);
      const under = regraUnder(j).ativa;
      for (const k of MERCADOS_FICHA) {
        const odd = fichaOdds.parseOdd(pick[k]);
        if (odd === null) { r.sem_odd++; continue; }
        if (ultimas[`${j.id}|${k}`] === odd) { r.iguais++; continue; }
        const jm = jus[k] || {};
        fichaOdds.salvar({
          id: j.id,
          data: j.data ? String(j.data).slice(0, 10) : null,
          hora: j.hora || null,
          mandante: j.mandante,
          visitante: j.visitante,
          campeonato: j.campeonato,
          odd_fav: oddFavorito(j),
          lado_fav: lado,
          mercado: k,
          odd,
          justa_perfil: jm.justa > 0 ? jm.justa : null,
          minima_perfil: jm.minima > 0 ? jm.minima : null,
          n_perfil: Number.isFinite(jm.n) ? jm.n : null,
          fonte: ['perfil', 'semfaixa', 'base'].includes(jm.fonte) ? jm.fonte : null,
          bloq_under: MERCADOS_GOLS_FICHA.includes(k) && under ? true : undefined,
          origem: 'corretor-auto',
          leitura_corretor: g.leitura || null,
        });
        ultimas[`${j.id}|${k}`] = odd;
        r.salvos++;
        if (MERCADOS_GOLS_FICHA.includes(k) && under) r.bloq_under++;
      }
    }
    _ultimoLoteCorretor = { em: new Date().toISOString(), ...r, nao_casaram: r.nao_casaram.slice(0, 50) };
    res.json(r);
  } catch (err) {
    console.error('[ficha-odds-lote] erro:', err);
    res.status(500).json({ ok: false, erro: 'Erro ao salvar as odds da corretora.' });
  }
});
app.get('/ficha-odds-lote/status', checarSenha, (req, res) => res.json(_ultimoLoteCorretor || { ok: false, erro: 'Nenhum lote recebido desde que o servidor subiu.' }));

// ═══ 30/11 — LISTA DE ENTRADAS COM VALOR (fichas do dia) ═════════════════
// Pega a última odd salva por jogo+mercado na Ficha, mantém as que estavam
// ACIMA DA MÍNIMA na hora de salvar e cruza com o resultado quando o jogo acaba.
const NOMES_MERCADO = { vence: 'Favorito vence', dc: 'Dupla chance', dnb: 'Empate-anula', o15: 'Over 1,5', o25: 'Over 2,5', bt: 'Ambas marcam' };
function resultadoEntrada(g, mercado, odd, ladoSalvo) {
  const r = g && resFav(g, ladoSalvo);
  if (!r) return { st: 'pendente', un: null };
  let ok = null, anula = false;
  if (mercado === 'vence') ok = r.fg > r.ug;
  else if (mercado === 'dc') ok = r.fg >= r.ug;
  else if (mercado === 'dnb') { if (r.fg === r.ug) anula = true; else ok = r.fg > r.ug; }
  else if (mercado === 'o15') ok = r.tot >= 2;
  else if (mercado === 'o25') ok = r.tot >= 3;
  else if (mercado === 'bt') ok = r.bt;
  if (anula) return { st: 'anulada', un: 0, placar: `${r.fg}x${r.ug}` };
  const placar = g.resultado_final ? `${g.resultado_final.golsCasa}x${g.resultado_final.golsFora}` : '';
  return ok ? { st: 'green', un: odd - 1, placar } : { st: 'red', un: -1, placar };
}

// 02/12 — diagnóstico: quais textos de "tempo" o api-games-live manda que NÃO são Encerrado/minuto (prorrogação, pênaltis...)
app.get('/debug-tempos-live', checarSenha, async (req, res) => {
  try { await futatsClient.buscarResultadosFinais(); } catch (e) { /* segue */ }
  res.json(global._temposLiveEstranhos || { ok: false, erro: 'Ainda sem leitura do api-games-live.' });
});

app.get('/debug-pendentes-live', checarSenha, async (req, res) => {
  try { res.json(await futatsClient.diagnosticarPendentes()); } catch (e) { res.status(500).json({ erro: e.message }); }
});

// 03/12 — lançamento manual (único) dos placares dos 90 min de jogos que foram pra prorrogação em 02/12.
// Sem ?aplicar=1 só mostra o que casou (prévia). Com ?aplicar=1 grava resultado_final no store.
app.get('/backfill-prorrogacao', checarSenha, (req, res) => {
  const DATA = '2026-12-02';
  const LISTA = [
    ['Kahramanmara', 'Erzurumspor', 1, 1], ['Leverkusen', 'Leipzig', 3, 3], ['Ceuta', 'Cádiz', 1, 1],
    ['Zamora', 'Valladolid', 0, 0], ['Majadahonda', 'Mallorca', 0, 0], ['Batman', 'Yeşilyurt', 1, 1],
    ['Dynamo Kyiv', 'Livyi', 0, 0],
  ];
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  const todos = store.getAllGames().filter((g) => String(g.data || '').slice(0, 10) === DATA);
  const out = [], lote = [];
  for (const [m, v, gc, gf] of LISTA) {
    const achados = todos.filter((g) => norm(g.mandante).includes(norm(m)) && norm(g.visitante).includes(norm(v)));
    if (achados.length !== 1) { out.push({ busca: `${m} x ${v}`, resultado: achados.length ? 'AMBÍGUO (' + achados.length + ')' : 'NÃO ACHEI no store' }); continue; }
    const g = achados[0];
    out.push({ busca: `${m} x ${v}`, achou: `${g.mandante} x ${g.visitante}`, hora: g.hora, ja_tinha_resultado: g.resultado_final ? `${g.resultado_final.golsCasa}x${g.resultado_final.golsFora}` : null, vai_gravar: `${gc}x${gf}` });
    lote.push({ id: g.id, golsCasa: gc, golsFora: gf, htCasa: null, htFora: null });
  }
  if (req.query.aplicar === '1' && lote.length) { store.markResultadoFinalLote(lote); return res.json({ aplicado: lote.length, itens: out }); }
  res.json({ previa: true, dica: 'Se estiver certo, abra de novo com &aplicar=1', itens: out });
});

// 08/12 — H2H e média de gols dos confrontos na página Entradas com valor (V-E-D do mandante; abaixo de 3 jogos não conta; média > 2,6 em verde)
function h2hListaHTML(j) {
  const h = j && j.calculo && j.calculo.h2h;
  if (!h) return '<span style="color:#666;font-size:12px;">sem H2H</span>';
  const n = Number(h.n) || (Number(h.mandanteV || 0) + Number(h.empates || 0) + Number(h.mandanteD || 0));
  if (!n) return '<span style="color:#666;font-size:12px;">sem H2H</span>';
  const media = h.mediaGols != null && isFinite(Number(h.mediaGols)) ? Number(h.mediaGols) : null;
  const ved = `${h.mandanteV}V-${h.empates}E-${h.mandanteD}D`;
  if (n < 3) return `<b style="color:#8b949e;">${ved}</b><div style="font-size:11px;color:#8b949e;">${n} jogo${n === 1 ? '' : 's'} · não conta</div>`;
  const alta = media != null && media > 2.6;
  const mTxt = media != null ? `média ${media.toFixed(1).replace('.', ',')} gols` : 'sem média';
  return `<b>${ved}</b><div style="font-size:11px;color:${alta ? '#3fb950' : '#9a9a96'};">${mTxt} · ${n} jogos</div>`;
}

app.get('/ficha-lista', checarSenha, (req, res) => {
  // 01/12 — filtro por período: hoje, ontem, ontem+hoje, 7 dias, este mês, mês passado ou de/até; filtro por mercado;
  // resumo por dia + total em unidades (1u por entrada com valor; green = odd − 1, red = −1, anulada = 0)
  const agoraBrt = new Date(Date.now() - 3 * 3600 * 1000);
  const iso = (d) => d.toISOString().slice(0, 10);
  const somaDias = (dataIso, n) => { const d = new Date(dataIso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const hoje = iso(agoraBrt), ontem = somaDias(hoje, -1);
  const okData = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  const primeiroMes = hoje.slice(0, 8) + '01';
  const fimMesPassado = somaDias(primeiroMes, -1);
  const iniMesPassado = fimMesPassado.slice(0, 8) + '01';
  const P = {
    hoje: [hoje, hoje, 'Hoje'], ontem: [ontem, ontem, 'Ontem'], ontemhoje: [ontem, hoje, 'Ontem + hoje'],
    '7d': [somaDias(hoje, -6), hoje, 'Últimos 7 dias'], mes: [primeiroMes, hoje, 'Este mês'], mespassado: [iniMesPassado, fimMesPassado, 'Mês passado'],
  };
  let de, ate, rotuloPer, pAtivo = '';
  if (P[String(req.query.p || '')]) { pAtivo = String(req.query.p); [de, ate, rotuloPer] = P[pAtivo]; }
  else if (okData(req.query.de)) { de = String(req.query.de); ate = okData(req.query.ate) ? String(req.query.ate) : hoje; rotuloPer = 'Período'; }
  else if (okData(req.query.data)) { de = ate = String(req.query.data); rotuloPer = 'Dia'; }
  else { pAtivo = 'hoje'; [de, ate, rotuloPer] = P.hoje; }
  if (de > ate) { const t = de; de = ate; ate = t; }
  const todas = req.query.todas === '1';
  const mercFiltro = NOMES_MERCADO[String(req.query.m || '')] ? String(req.query.m) : '';
  const sen = encodeURIComponent(String(req.query.senha || ''));
  const base = `/ficha-lista?senha=${sen}`;
  const brData = (d) => String(d).split('-').reverse().join('/');

  const ultimas = new Map();
  for (const r of fichaOdds.ler()) {
    if (!r || r.id == null || !r.mercado) continue;
    const dj = String(r.data || '').slice(0, 10);
    if (dj < de || dj > ate) continue;
    if (mercFiltro && r.mercado !== mercFiltro) continue;
    ultimas.set(`${dj}|${r.id}|${r.mercado}`, r);
  }
  const linhas = [];
  const mapaOdds = carregarOdds();
  const porId = ultimas.size ? jogosPorId() : new Map();
  for (const r of ultimas.values()) {
    const g = porId.get(String(r.id)) || null;
    const bloqUnder = MERCADOS_GOLS_FICHA.includes(r.mercado) && regraUnder(g, mapaOdds).ativa;
    const temValor = !bloqUnder && r.minima_perfil > 0 && r.odd >= r.minima_perfil;
    const noLimite = !bloqUnder && !temValor && r.justa_perfil > 0 && r.odd >= r.justa_perfil;
    if (!todas && !temValor) continue;
    linhas.push({ r, g, dia: String(r.data || '').slice(0, 10), temValor, noLimite, bloqUnder, res: resultadoEntrada(g, r.mercado, r.odd, r.lado_fav) });
  }
  linhas.sort((a, b) => a.dia.localeCompare(b.dia) || String(a.r.hora || '').localeCompare(String(b.r.hora || '')) || String(a.r.mandante).localeCompare(String(b.r.mandante)));

  const novoTot = () => ({ n: 0, g: 0, r: 0, a: 0, p: 0, un: 0 });
  const acumula = (t, l) => {
    t.n++;
    if (l.res.st === 'green') t.g++; else if (l.res.st === 'red') t.r++; else if (l.res.st === 'anulada') t.a++; else t.p++;
    if (l.res.un != null) t.un += l.res.un;
  };
  const tot = novoTot(), porMerc = {}, porDia = {};
  for (const l of linhas) {
    if (!l.temValor) continue;
    acumula(tot, l);
    acumula((porMerc[l.r.mercado] = porMerc[l.r.mercado] || novoTot()), l);
    acumula((porDia[l.dia] = porDia[l.dia] || novoTot()), l);
  }
  const un = (x) => (x > 0 ? '+' : '') + x.toFixed(2).replace('.', ',') + 'u';
  const cor = { green: '#3fb950', red: '#f85149', anulada: '#9a9a96', pendente: '#d29922' };
  const rot = { green: 'GREEN', red: 'RED', anulada: 'ANULADA', pendente: 'em andamento / sem resultado' };
  const fonteTxt = { perfil: 'perfil', semfaixa: 'perfil faixas vizinhas (antes: sem faixa)', base: 'base' };
  const multiDia = de !== ate;
  const corUn = (x) => (x > 0 ? '#3fb950' : x < 0 ? '#f85149' : '#9a9a96');
  const trs = linhas.map((l) => {
    const r = l.r;
    const tag = l.bloqUnder ? ' <span style="color:#f85149;font-size:11px;">🚫 jogo de Under — gols não valem</span>' : l.temValor ? '' : (l.noLimite ? ' <span style="color:#d29922;font-size:11px;">(entre justa e mínima)</span>' : ' <span style="color:#f85149;font-size:11px;">(abaixo)</span>');
    return `<tr>
      ${multiDia ? `<td>${brData(l.dia).slice(0, 5)}</td>` : ''}<td>${escapeHtml(r.hora ? String(r.hora).slice(0, 5) : '')}</td>
      <td>${escapeHtml(r.mandante)} x ${escapeHtml(r.visitante)}<div style="font-size:11px;color:#9a9a96;">${escapeHtml(r.campeonato || '')}</div></td>
      <td>${escapeHtml(NOMES_MERCADO[r.mercado] || r.mercado)}${tag}${(() => {
        if (!['vence', 'dc', 'dnb'].includes(r.mercado)) return '';
        const lado = r.lado_fav === 'casa' || r.lado_fav === 'fora' ? r.lado_fav : (l.g ? ladoFavorito(l.g) : null);
        if (!lado) return '';
        const nomeFav = lado === 'casa' ? r.mandante : r.visitante;
        return `<div style="font-size:11px;color:#f0b429;">⭐ favorito: ${escapeHtml(nomeFav)}${r.odd_fav ? ' (' + f2(r.odd_fav) + ')' : ''}</div>`;
      })()}</td>
      <td>${f2(r.odd)}</td>
      <td>${r.justa_perfil ? f2(r.justa_perfil) : '—'} / ${r.minima_perfil ? f2(r.minima_perfil) : '—'}<div style="font-size:11px;color:#9a9a96;">${fonteTxt[r.fonte] || ''}${r.n_perfil ? ' · ' + r.n_perfil + ' jogos' : ''}</div></td>
      <td>${h2hListaHTML(l.g)}</td>
      <td style="color:${cor[l.res.st]};font-weight:700;">${rot[l.res.st]}${l.res.placar ? ` <span style="font-weight:400;color:#ccc;">(${l.res.placar})</span>` : ''}</td>
      <td style="color:${cor[l.res.st]};">${l.res.un == null ? '—' : un(l.res.un)}</td>
    </tr>`;
  }).join('');
  const taxa = (t) => { const fe = t.g + t.r; return fe ? ` (${Math.round(100 * t.g / fe)}%)` : ''; };
  const resumoMerc = Object.keys(porMerc).map((k) => {
    const m = porMerc[k];
    return `<span style="margin-right:14px;">${escapeHtml(NOMES_MERCADO[k] || k)}: ${m.g}G ${m.r}R ${un(m.un)}${taxa(m)}</span>`;
  }).join('');
  const diasOrd = Object.keys(porDia).sort();
  const tabDias = multiDia && diasOrd.length ? `<table style="margin-bottom:14px;"><tr><th>Dia</th><th>Com valor</th><th>Green</th><th>Red</th><th>Anul.</th><th>Em aberto</th><th>Unid.</th><th>Acumulado</th></tr>${(() => {
    let ac = 0;
    return diasOrd.map((d) => { const t = porDia[d]; ac += t.un; return `<tr><td>${brData(d)}</td><td>${t.n}</td><td style="color:#3fb950;">${t.g}</td><td style="color:#f85149;">${t.r}</td><td>${t.a}</td><td>${t.p}</td><td style="color:${corUn(t.un)};font-weight:700;">${un(t.un)}</td><td style="color:${corUn(ac)};">${un(ac)}</td></tr>`; }).join('');
  })()}</table>` : '';
  const qs = (extra) => {
    const o = { p: pAtivo, de: pAtivo ? '' : de, ate: pAtivo ? '' : ate, todas: todas ? '1' : '', m: mercFiltro, ...extra };
    return base + Object.keys(o).filter((k) => o[k]).map((k) => `&${k}=${encodeURIComponent(o[k])}`).join('');
  };
  const chip = (txt, href, ativo) => `<a href="${href}" style="display:inline-block;margin:2px 4px 2px 0;padding:4px 10px;border-radius:14px;font-size:12px;text-decoration:none;border:1px solid ${ativo ? '#3fb950' : '#333'};background:${ativo ? '#12301b' : '#161616'};color:${ativo ? '#7ee2b8' : '#c9d1d9'};">${txt}</a>`;
  const chipsPer = Object.keys(P).map((k) => chip(P[k][2], qs({ p: k, de: '', ate: '' }), pAtivo === k)).join('');
  const chipsMerc = chip('Todos os mercados', qs({ m: '' }), !mercFiltro) + Object.keys(NOMES_MERCADO).map((k) => chip(NOMES_MERCADO[k], qs({ m: k }), mercFiltro === k)).join('');
  const fe = tot.g + tot.r;
  res.send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="refresh" content="180"><title>Entradas com valor — ${brData(de)}${multiDia ? ' a ' + brData(ate) : ''}</title>
  <style>body{background:#0d0d0d;color:#eee;font-family:system-ui,Arial,sans-serif;margin:0;padding:16px;} table{border-collapse:collapse;width:100%;font-size:13px;} th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #222;vertical-align:top;} th{color:#9a9a96;font-weight:600;} a{color:#58a6ff;} input{background:#161616;color:#eee;border:1px solid #333;border-radius:6px;padding:4px 6px;}</style></head><body>
  <div style="font-size:18px;font-weight:700;">📋 Entradas com valor — ${escapeHtml(rotuloPer)}: ${brData(de)}${multiDia ? ' a ' + brData(ate) : ''}</div>
  <div style="margin:8px 0 2px;">${chipsPer}</div>
  <form method="get" action="/ficha-lista" style="margin:6px 0;font-size:12px;color:#9a9a96;">
    <input type="hidden" name="senha" value="${escapeHtml(String(req.query.senha || ''))}">${mercFiltro ? `<input type="hidden" name="m" value="${mercFiltro}">` : ''}${todas ? '<input type="hidden" name="todas" value="1">' : ''}
    De <input type="date" name="de" value="${de}"> até <input type="date" name="ate" value="${ate}"> <button type="submit" style="background:#238636;color:#fff;border:0;border-radius:6px;padding:5px 12px;cursor:pointer;">Consultar</button>
  </form>
  <div style="margin:2px 0 10px;">${chipsMerc}</div>
  <div style="font-size:12px;color:#9a9a96;margin:4px 0 12px;">Odds que você salvou na Ficha e que estavam <b>acima da mínima</b> na hora. A última odd salva por mercado (em cada jogo) vale. Atualiza sozinha a cada 3 minutos.
    · <a href="/?senha=${sen}">voltar</a> · <a href="${qs({ todas: todas ? '' : '1' })}">${todas ? 'só com valor' : 'mostrar todas as salvas'}</a></div>
  <div style="background:#161616;border:1px solid #2a2a2a;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:13px;line-height:1.7;">
    <b>${tot.n}</b> com valor · <span style="color:#3fb950;">${tot.g} green</span> · <span style="color:#f85149;">${tot.r} red</span> · ${tot.a} anulada · ${tot.p} em aberto · <b style="color:${corUn(tot.un)};">${un(tot.un)}</b>${fe ? ` · ${Math.round(100 * tot.g / fe)}% de acerto` : ''}
    <div style="font-size:12px;color:#bbb;">${resumoMerc}</div>
  </div>
  ${tabDias}
  ${linhas.length ? `<table><tr>${multiDia ? '<th>Dia</th>' : ''}<th>Hora</th><th>Jogo</th><th>Mercado</th><th>Odd</th><th>Justa / mínima</th><th>H2H e média de gols</th><th>Resultado</th><th>Unid.</th></tr>${trs}</table>` : '<div style="color:#9a9a96;">Nenhuma entrada com valor nesse período.</div>'}
  <div style="font-size:11px;color:#777;margin-top:12px;">H2H: V-E-D visto do mandante, só os últimos 5 confrontos; abaixo de 3 jogos não conta; média em verde = acima de 2,6 gols. Unidades: green = odd − 1, red = −1, anulada = 0, com 1u por entrada. Mês = 1º dia até hoje; "Mês passado" = mês fechado anterior.</div>
  </body></html>`);
});

// Mostra o texto completo de uma análise já feita
app.get('/analise/:id', checarSenha, (req, res) => {
  const jogo = store.getGame(req.params.id);
  if (!jogo) return res.status(404).send('Jogo não encontrado.');
  if (!jogo.analise) return res.status(404).send('Esse jogo ainda não tem análise salva.');

  res.send(`
    <html>
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(jogo.mandante)} x ${escapeHtml(jogo.visitante)}</title>
      <style>
        body { font-family: sans-serif; background: #111; color: #eee; padding: 20px; max-width: 700px; margin: 0 auto; }
        pre { white-space: pre-wrap; word-wrap: break-word; font-family: sans-serif; font-size: 15px; line-height: 1.5; }
        a { color: #4fd1c5; }
      </style>
    </head>
    <body>
      <p><a href="/?senha=${req.query.senha}">← Voltar pra lista</a></p>
      <h3>${escapeHtml(jogo.mandante)} x ${escapeHtml(jogo.visitante)}</h3>
      <p style="color:#888;">Analisado em: ${jogo.analisado_em || '-'}</p>
      <pre>${escapeHtml(jogo.analise)}</pre>
    </body>
    </html>
  `);
});

// Dispara a análise de um jogo específico (manual) e manda pro Telegram
app.post('/analisar/:id', checarSenha, async (req, res) => {
  const jogo = store.getGame(req.params.id);
  if (!jogo) return res.status(404).send('Jogo não encontrado.');
  if (jogo.analisado) return res.redirect(`/?senha=${req.query.senha}`);

  // dispara em segundo plano (não trava a página esperando a análise terminar)
  scheduler.processarAnaliseDoJogo(jogo, 'manual via web').catch(console.error);

  res.send(`
    <html><body style="font-family:sans-serif;background:#111;color:#eee;padding:20px;">
      <p>✅ Análise de <b>${jogo.mandante} x ${jogo.visitante}</b> disparada!</p>
      <p>Vai chegar no Telegram em alguns minutos.</p>
      <a href="/?senha=${req.query.senha}" style="color:#4fd1c5;">Voltar</a>
    </body></html>
  `);
});

// 19/11 — salva a odd do Over 0,5 HT vista ao vivo (caixa na página principal)
app.post('/odd-vista/:id', checarSenha, (req, res) => {
  const j = store.getGame(req.params.id);
  if (!j) return res.status(404).json({ ok: false, erro: 'Jogo não encontrado.' });
  const odd = oddsVista.parseOdd(req.body && req.body.odd);
  if (odd === null) return res.status(400).json({ ok: false, erro: 'Odd inválida (use 1,01 a 50).' });
  const o = oddsDoJogo(carregarOdds(), j);
  const fav = oddFavorito(j);
  const linha = oddsVista.salvar({
    id: j.id,
    data: j.data ? String(j.data).slice(0, 10) : null,
    hora: j.hora || null,
    mandante: j.mandante,
    visitante: j.visitante,
    campeonato: j.campeonato,
    odd_fav: fav,
    over05ht_pre: o && o.over_05_ht_back != null ? o.over_05_ht_back : null,
    odd_vista: odd,
  });
  res.json({ ok: true, odd, hora: linha.salvo_hora_brt, total: oddsVista.doJogo(j.id).length });
});

// 19/11 — todas as odds ao vivo salvas (tabela + CSV pra mandar pro Claude)
app.get('/odds-vista.csv', checarSenha, (req, res) => {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="odds_vista.csv"');
  res.send(oddsVista.csv(oddsVista.listar()));
});

app.get('/odds-vista', checarSenha, (req, res) => {
  const regs = oddsVista.listar().slice().reverse();
  const f = (v) => (v == null ? '–' : Number(v).toFixed(2).replace('.', ','));
  const linhas = regs
    .map((r) => `<tr><td>${r.salvo_data_brt} ${r.salvo_hora_brt}</td><td>${escapeHtml(r.mandante)} x ${escapeHtml(r.visitante)}</td><td>${f(r.odd_fav)}</td><td>${f(r.over05ht_pre)}</td><td><b>${f(r.odd_vista)}</b></td></tr>`)
    .join('');
  res.send(`<html><head><meta charset="utf-8" /><title>Odds ao vivo Over HT</title>
    <style>body{font-family:sans-serif;background:#111;color:#eee;padding:20px;}table{border-collapse:collapse;width:100%;}td,th{padding:8px;border-bottom:1px solid #333;text-align:left;font-size:14px;}a{color:#4fd1c5;}</style></head>
    <body><h2>📝 Odds ao vivo do Over 0,5 HT (favorito até 1,60)</h2>
    <p>${regs.length} registro(s) · <a href="/odds-vista.csv?senha=${req.query.senha}">⬇️ Baixar CSV</a> · <a href="/?senha=${req.query.senha}">Voltar</a></p>
    <table><tr><th>Salvo em (Brasília)</th><th>Jogo</th><th>Odd favorito</th><th>Over HT pré</th><th>Odd vista</th></tr>${linhas}</table></body></html>`);
});

oddsAno.registrar(app, checarSenha); // 21/11 — páginas /odds-ano

app.listen(PORT, () => {
  console.log(`[server] Rodando na porta ${PORT}`);
  scheduler.iniciar();
  oddsAno.iniciarAgendador(); // 21/11 — download noturno das odds do ano
});
