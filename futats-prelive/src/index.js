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

function carregarOdds() {
  try {
    return oddsStore.ultimasOddsPorJogo();
  } catch (err) {
    console.error('[index] Falha ao ler odds:', err.message);
    return new Map();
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

// 29/11 — odds 1X2 de cada time entre parênteses ao lado do nome (sugestão de múltipla e tendência de gols)
function oddTxt(v) {
  const n = parseFloat(v);
  return isNaN(n) ? '-' : n.toFixed(2);
}
function jogoComOdds(j) {
  return `${j.mandante} <small style="color:#9a9a96;">(${oddTxt(j.odd_casa)})</small> x ${j.visitante} <small style="color:#9a9a96;">(${oddTxt(j.odd_fora)})</small>`;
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
  const jogos = store
    .getAllGames()
    .filter((j) => j.data && j.data.slice(0, 10) === hoje)
    .sort((a, b) => a.hora.localeCompare(b.hora));

  const mapaOddsPagina = carregarOdds();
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
          <td>${j.mandante} x ${j.visitante}${tagsGrupo}</td>
          <td>${j.odd_casa} / ${j.odd_empate} / ${j.odd_fora}</td>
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
      <h2>⚽ FUTATS — Jogos de hoje</h2>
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
    const jogos = store
      .getAllGames()
      .filter((j) => j.data && j.data.slice(0, 10) === hoje)
      .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''))
      .map((j) => {
        const o = oddsDoJogo(mapa, j);
        const g = (j.calculo && j.calculo.gols) || {};
        const r = j.resultado_final && j.resultado_final.golsCasa != null && j.resultado_final.golsFora != null ? j.resultado_final : null;
        const confPaga = j.analisado ? j.analise_estruturada || {} : null;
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
        };
      });
    res.json({ data: hoje, total: jogos.length, jogos });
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
          <td>${j.mandante} x ${j.visitante}<br><small style="color:#9a9a96;">${j.odd_casa} / ${j.odd_empate} / ${j.odd_fora}</small></td>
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
