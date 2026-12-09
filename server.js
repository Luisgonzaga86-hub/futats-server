const express  = require('express');
const fetch    = require('node-fetch');
const cors     = require('cors');
const fs       = require('fs');
const path     = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

const TG_TOKEN    = process.env.TG_TOKEN    || '8826929533:AAH5CdY8yBf9p-2CM-JDYLz_ppu7bkxN5wQ';
const TG_CHAT_ID  = process.env.TG_CHAT_ID  || '7324646421';
const TG_CHAT_IDS = [TG_CHAT_ID, '-1003914910677'];
const TG_CHAT_ID_VALIDACAO = process.env.TG_CHAT_ID_VALIDACAO || '-5508923205';
const PORT        = process.env.PORT        || 3000;
const FUTATS_TOKEN = 'w8e6q2xa';
const FUTATS_BASE  = 'https://gz.futats.com/opta';

const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN;
const FUTATS_PRELIVE_INTERNAL_URL = process.env.FUTATS_PRELIVE_INTERNAL_URL || 'http://futats-server.railway.internal:8080';
const CONFIABILIDADE_RETRY_MS = 5 * 60 * 1000;

async function buscarConfiabilidadePreLive(jogo) {
  if (!INTERNAL_TOKEN) return null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `${FUTATS_PRELIVE_INTERNAL_URL}/interno/confiabilidade?mandante=${encodeURIComponent(jogo.mandante)}&visitante=${encodeURIComponent(jogo.visitante)}`;
    const r = await fetch(url, { headers: { 'x-internal-token': INTERNAL_TOKEN }, signal: controller.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    console.error('[confiabilidade] Falha ao buscar do futats-prelive:', e.message);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

// 16/11 — níveis com 🟢🟡🔴 (Alta em maiúsculas) e SEM a linha de Lay.
function emojiNivelConf(nv) { return nv === 'Alta' ? '🟢' : nv === 'Baixa' ? '🔴' : nv === 'Média' ? '🟡' : '⚪'; }
function rotuloNivelConf(nv) { return nv === 'Alta' ? 'ALTA' : (nv || '-'); }

function formatarBlocoConfiabilidade(conf) {
  const linhas = [
    '🎯 Confiabilidade pré-live',
    `${emojiNivelConf(conf.favorito)} Favorito: ${rotuloNivelConf(conf.favorito)}`,
    `${emojiNivelConf(conf.gols)} Gols: ${rotuloNivelConf(conf.gols)}`,
  ];
  if (conf.layImprovavelMantidos && conf.layImprovavelMantidos.length) {
    linhas.push(`🎯 Lay Improvável (mantidos): ${conf.layImprovavelMantidos.join(' · ')}`);
  }
  if (conf.top3Placares && conf.top3Placares.length) {
    linhas.push(`🎯 Top 3 placares: ${conf.top3Placares.join(' · ')}`);
  }
  return linhas.join('\n');
}

const MIN_TAB={"ate1.3":{"0":{"10":[1.09,1.1,1.27,1.35],"15":[1.1,1.11,1.31,1.42],"20":[1.11,1.12,1.36,1.5],"25":[1.12,1.13,1.42,1.62],"30":[1.13,1.15,1.48,1.75],"35":[1.14,1.18,1.57,1.95],"40":[1.16,1.21,1.64,2.16],"50":[1.23,1.35,2.04,3.32],"55":[1.27,1.45,2.3,4.4],"60":[1.34,1.62,2.66,5.64],"65":[1.44,1.91,3.19,7.93],"70":[1.56,2.38,4.07,13.12],"HT":[1.2,1.29,1.87,2.8]},"1":{"10":[1.1,1.1,1.26,1.33],"15":[1.1,1.11,1.29,1.4],"20":[1.11,1.12,1.33,1.46],"25":[1.11,1.13,1.37,1.55],"30":[1.13,1.15,1.43,1.68],"35":[1.15,1.17,1.48,1.81],"40":[1.18,1.23,1.59,2.07],"50":[1.27,1.4,2.01,3.28],"55":[1.32,1.51,2.24,4.11],"60":[1.4,1.73,2.69,6.23],"65":[1.54,2.12,3.33,9.31],"70":[1.68,2.64,4.25,15.86],"75":[1.91,3.84,6.2,40.38],"HT":[1.23,1.31,1.8,2.65]}},"1.3a1.6":{"0":{"10":[1.12,1.14,1.39,1.54],"15":[1.14,1.16,1.44,1.63],"20":[1.15,1.18,1.5,1.76],"25":[1.17,1.21,1.57,1.9],"30":[1.19,1.24,1.66,2.09],"35":[1.21,1.29,1.76,2.33],"40":[1.25,1.35,1.92,2.74],"50":[1.36,1.62,2.48,4.88],"55":[1.45,1.86,2.95,6.79],"60":[1.55,2.17,3.48,9.89],"65":[1.71,2.75,4.41,16.0],"70":[1.86,3.34,5.24,23.46],"75":[2.13,4.55,6.89,36.47],"HT":[1.31,1.49,2.21,3.63]},"1":{"10":[1.11,1.13,1.35,1.48],"15":[1.13,1.15,1.41,1.6],"20":[1.14,1.16,1.46,1.7],"25":[1.16,1.19,1.52,1.84],"30":[1.18,1.22,1.61,2.05],"35":[1.2,1.27,1.7,2.26],"40":[1.23,1.31,1.8,2.52],"50":[1.34,1.54,2.24,3.91],"55":[1.42,1.73,2.64,5.4],"60":[1.52,2.01,3.11,7.73],"65":[1.66,2.47,3.85,12.05],"70":[1.85,3.19,4.95,20.11],"75":[2.13,4.67,7.15,34.37],"HT":[1.29,1.44,2.08,3.35]}},"acima1.6":{"0":{"10":[1.16,1.2,1.52,1.79],"15":[1.18,1.22,1.59,1.93],"20":[1.2,1.26,1.67,2.11],"25":[1.22,1.3,1.77,2.34],"30":[1.25,1.34,1.87,2.61],"35":[1.28,1.41,2.01,2.98],"40":[1.31,1.49,2.19,3.55],"50":[1.45,1.86,2.93,6.26],"55":[1.55,2.18,3.49,9.04],"60":[1.67,2.62,4.25,13.68],"65":[1.83,3.34,5.38,21.21],"70":[2.05,4.5,7.09,33.7],"75":[2.36,6.5,9.81,57.9],"HT":[1.39,1.69,2.6,4.96]},"1":{"10":[1.14,1.16,1.44,1.65],"15":[1.15,1.19,1.49,1.76],"20":[1.17,1.21,1.56,1.91],"25":[1.19,1.24,1.64,2.1],"30":[1.21,1.28,1.73,2.33],"35":[1.24,1.33,1.85,2.62],"40":[1.27,1.39,1.97,3.02],"50":[1.39,1.67,2.57,5.05],"55":[1.48,1.92,3.02,7.2],"60":[1.59,2.29,3.66,10.76],"65":[1.73,2.86,4.61,16.39],"70":[1.93,3.83,6.1,27.41],"75":[2.24,5.64,8.65,51.81],"HT":[1.34,1.54,2.3,4.07]}}};
const MIN_FATOR={"ate1.3":{"alta":[0.975,0.964,0.936,0.903],"baixa":[1.047,1.07,1.137,1.225]},"1.3a1.6":{"alta":[0.987,0.973,0.928,0.862],"baixa":[1.0,1.01,1.058,1.141]},"acima1.6":{"alta":[0.97,0.95,0.93,0.859],"baixa":[1.022,1.046,1.076,1.166]}};

// ── 17/11 — 📐 MÍNIMAS POR LINHA ASIÁTICA (gols do jogo todo) ───────────────────────────
// Base: 33,5 mil jogos finalizados × placar (0x0 / 1 gol) × minuto × faixa do favorito.
// mínima = odd justa +5%. Linhas da coluna "Mais" da corretora. Gols do 1T incluem acréscimos.
// Vale só para 0x0 e 1 gol (1x0 ou 0x1) até o min 75. Calculadora (média dos times) ajusta só o 0x0.
// Ajustes das estratégias (3 Ind ≤20' 0x0, Ambas xG/Felipe) NÃO entram aqui.
// Over 0,5 HT (0x0, até o min 15): mínima = justa +5%, estado no minuto 5/10/15 (próximo degrau acima), gols do 1T com acréscimos
const MIN_HT = {"ate1.3":{"5":1.39,"10":1.47,"15":1.58},"1.3a1.6":{"5":1.46,"10":1.56,"15":1.68},"acima1.6":{"5":1.60,"10":1.72,"15":1.88}};
const MIN_LINHAS_REL = { 0: [0.5, 1, 1.5, 2], 1: [1.5, 2, 2.5, 3] };
const fmtMin = (v) => Number(v).toFixed(2).replace('.', ',');
const fmtLinha = (v) => String(v).replace('.', ',');
function minimasLinhas(estado) {
  try {
    const jogo = estado && estado.jogo;
    if (!jogo) return null;
    const gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
    const g = gc + gf;
    if (g > 1) return null;
    const oddFav = oddFavoritoDoJogo(jogo);
    if (oddFav == null) return null;
    const banda = oddFav <= 1.3 ? 'ate1.3' : (oddFav <= 1.6 ? '1.3a1.6' : 'acima1.6');
    const tempoTxt = String(jogo.tempo || '');
    const ehInterv = /interv/i.test(tempoTxt);
    const m = parseInt(tempoTxt) || 0;
    let key, rotulo;
    if (ehInterv || (!estado.passouHT && m > 40)) {
      key = 'HT'; rotulo = ehInterv ? 'intervalo' : "41' até o intervalo";
    } else if (!estado.passouHT) {
      key = m <= 10 ? '10' : m <= 15 ? '15' : m <= 20 ? '20' : m <= 25 ? '25' : m <= 30 ? '30' : m <= 35 ? '35' : '40';
      rotulo = `até ${key}'`;
    } else {
      if (m > 75 || m <= 0) return null;
      key = m <= 50 ? '50' : m <= 55 ? '55' : m <= 60 ? '60' : m <= 65 ? '65' : m <= 70 ? '70' : '75';
      rotulo = `até ${key}'`;
    }
    const linhaTab = (((MIN_TAB[banda] || {})[g]) || {})[key];
    if (!linhaTab || linhaTab.some(v => v == null)) return null;
    let valores = linhaTab.slice();
    let calcTxt = '';
    const t = estado.tendenciaGols;
    const calc = t && t.mediaCalc != null ? Number(t.mediaCalc) : NaN;
    const doPrimeiroTempo = ehInterv || !estado.passouHT;
    if (g === 0 && doPrimeiroTempo && isFinite(calc)) {
      const fat = MIN_FATOR[banda];
      if (calc >= 3.2) { valores = valores.map((v, i) => v * fat.alta[i]); calcTxt = `calc alta (${fmtLinha(calc.toFixed(1))}) — mínimas ajustadas`; }
      else if (calc <= 2.4) { valores = valores.map((v, i) => v * fat.baixa[i]); calcTxt = `calc baixa (${fmtLinha(calc.toFixed(1))}) — mínimas ajustadas`; }
    }
    const L = MIN_LINHAS_REL[g];
    let htTxt = '';
    if (g === 0 && !estado.passouHT && !ehInterv && m > 0 && m <= 15) {
      const kh = m <= 5 ? '5' : m <= 10 ? '10' : '15';
      htTxt = `Over 0,5 HT ≥ ${fmtMin(MIN_HT[banda][kh])}`;
    }
    return {
      htTxt,
      nums: { g, L, valores: valores.slice(), htMin: htTxt ? MIN_HT[banda][m <= 5 ? '5' : m <= 10 ? '10' : '15'] : null, minuto: m },
      cab: `fav ${fmtLinha(oddFav.toFixed(2))} · ${gc}x${gf} · ${rotulo}`,
      mais1: [0, 1].map(i => `Over ${fmtLinha(L[i])} ≥ ${fmtMin(valores[i])}`).join(' · '),
      mais2: [2, 3].map(i => `Over ${fmtLinha(L[i])} ≥ ${fmtMin(valores[i])}`).join(' · '),
      calcTxt,
    };
  } catch (e) { return null; }
}
function blocoMinimasMsg(estado) {
  const r = minimasLinhas(estado);
  if (!r) return '';
  const out = [
    `📐 <b>Mínimas — odd "Mais" da corretora</b> (${r.cab})`,
    `+1 gol: ${r.mais1}`,
    `+2 gols: ${r.mais2}`,
  ];
  if (r.htTxt) out.push(`HT (até o min 15): ${r.htTxt}`);
  if (r.calcTxt) out.push(`<i>${r.calcTxt}</i>`);
  out.push('só entra se a odd for igual ou maior');
  return out.join('\n');
}
function minimasHTML(estado) {
  const r = minimasLinhas(estado);
  if (!r) return '';
  return `<div style="margin:6px 0 10px;background:#0f1d14;border:1px solid #2ea043;border-radius:8px;padding:8px 12px;font-size:13px;line-height:1.7;color:#c9d1d9;">` +
    `📐 <b style="color:#3fb950;">Entrar só se a odd "Mais" for ≥</b> <span style="color:#8b949e;font-size:12px;">(${r.cab})</span>` +
    (r.calcTxt ? ` <span style="color:#e3b341;font-size:12px;">· ${r.calcTxt}</span>` : '') +
    `<br>+1 gol: ${r.mais1}<br>+2 gols: ${r.mais2}` + (r.htTxt ? `<br>HT (até o min 15): ${r.htTxt}` : '') + `</div>`;
}

// 16/11 — bloco completo pro Telegram: níveis (Favorito/Gols) + tendência de gols.
// Tendência vem do prelive (calculadora × H2H, mín. 3 confrontos), a mesma do observador:
//   status 'sim'    → 🔥 TENDÊNCIA DE GOLS entre duas linhas de 🟨
//   status 'contra' → ⚠️ TENDÊNCIA CONTRA
// Sem confiabilidade carregada → string vazia (o bloco é omitido).
function blocoConfiabilidadeMsg(estado) {
  const mnBloco = blocoMinimasMsg(estado); // 17/11 — 📐 mínimas por linha (todo alerta com 0x0 ou 1 gol)
  if (!estado || !estado.confiabilidadeBloco) return mnBloco;
  // blocos antigos (guardados antes do restart) ainda podem ter a linha de Lay — tira
  const base = String(estado.confiabilidadeBloco).replace(/\n?🔒 Placar\/Lay:[^\n]*/g, '');
  const linhas = mnBloco ? [mnBloco, base] : [base];
  const t = estado.tendenciaGols;
  if (t && (t.status === 'sim' || t.status === 'contra')) {
    const fm = (v) => (v == null || !isFinite(Number(v)) ? '–' : Number(v).toFixed(1).replace('.', ','));
    const n = t.nH2H || 0;
    const nums = `calc ${fm(t.mediaCalc)} · H2H ${fm(t.mediaH2H)} (${n} ${n === 1 ? 'jogo' : 'jogos'})`;
    if (t.status === 'sim') {
      const moldura = '🟨🟨🟨🟨🟨🟨🟨🟨🟨🟨';
      linhas.push(moldura, '🔥 TENDÊNCIA DE GOLS', nums, moldura);
    } else {
      linhas.push(`⚠️ TENDÊNCIA CONTRA: ${nums}`);
    }
  }
  return linhas.join('\n');
}

// 16/11 — espera a busca da confiabilidade terminar (se estiver rodando) antes de montar
// os alertas de entrada que não passam pelo montarCorpoAlerta. Timeout da busca: 8s.
const confEmAndamento = new Map();
async function aguardarConfiabilidade(jogoId, estado, jogo) {
  try {
    if (estado.confiabilidadeBloco) return;
    const p = confEmAndamento.get(jogoId);
    if (p) { await p; return; }
    await garantirConfiabilidade(jogoId, estado, jogo);
  } catch (e) { console.error(`[confiabilidade] aguardar ${jogoId}:`, e.message); }
}

// 30/10 — odds reais pré-jogo (api-games-odds, guardadas pelo futats-prelive).
// Se a confiabilidade já veio mas as odds ainda não existiam, tenta de novo
// de tempos em tempos (não re-renderiza alertas: só a página lê isso).
async function atualizarOddsMercado(jogoId, estado, jogo) {
  if ((estado.oddsMercado && estado.tendenciaGols && estado.confNiveis !== undefined) || estado.encerrado) return; // 16/11: tendência null também tenta de novo // 09/11: também busca tendência de gols e níveis calculados
  const agora = Date.now();
  if (estado.oddsMercadoUltimaTentativa && (agora - estado.oddsMercadoUltimaTentativa) < CONFIABILIDADE_RETRY_MS) return;
  estado.oddsMercadoUltimaTentativa = agora;
  const conf = await buscarConfiabilidadePreLive(jogo);
  if (conf && conf.encontrado) {
    if (!estado.tendenciaGols) estado.tendenciaGols = conf.tendencia || null; // 09/11 — calculadora × H2H (null se o prelive ainda não manda)
    if (estado.confNiveis === undefined) { estado.confNiveis = { favorito: conf.favorito || '-', gols: conf.gols || '-', lay: conf.lay || '-' }; estado.h2hResumo = conf.h2h || null; } // 09/11 — linha 'calculado' ao lado do jogo
    if (conf.oddsMercado && !estado.oddsMercado) {
      estado.oddsMercado = conf.oddsMercado;
      console.log(`[confiabilidade] ${jogoId} → odds de mercado carregadas.`);
    }
  }
}

async function garantirConfiabilidade(jogoId, estado, jogo) {
  if (estado.confiabilidadeBloco) { await atualizarOddsMercado(jogoId, estado, jogo); return; }
  if (estado.encerrado) return;
  const agora = Date.now();
  if (estado.confiabilidadeUltimaTentativa && (agora - estado.confiabilidadeUltimaTentativa) < CONFIABILIDADE_RETRY_MS) return;
  estado.confiabilidadeUltimaTentativa = agora;

  const conf = await buscarConfiabilidadePreLive(jogo);
  if (!conf || !conf.encontrado) {
    console.log(`[confiabilidade] ${jogoId} → não encontrado ainda (tenta de novo em até ${CONFIABILIDADE_RETRY_MS / 60000}min).`);
    return;
  }

  estado.confiabilidadeBloco = formatarBlocoConfiabilidade(conf);
  estado.overs = conf.overs || null;
  estado.oddsMercado = conf.oddsMercado || null; // 30/10 — odds reais pré-jogo (pode ser null)
  estado.tendenciaGols = conf.tendencia || null; // 09/11 — tendência de gols (calculadora × H2H)
  estado.confNiveis = { favorito: conf.favorito || '-', gols: conf.gols || '-', lay: conf.lay || '-' }; // 09/11 — níveis 🎯 ⚽ 🔒 calculados no pré-live
  estado.h2hResumo = conf.h2h || null;
  console.log(`[confiabilidade] ${jogoId} → bloco carregado.${estado.overs ? ' (com overs)' : ''}`);

  if (estado.encerrado) {
    console.log(`[confiabilidade] ${jogoId} → jogo já encerrado, não re-renderiza (evita sobrescrever o resultado final).`);
    return;
  }

  console.log(`[confiabilidade] ${jogoId} → re-renderizando alertas ativos.`);
  for (const [stratKey, info] of Object.entries(estado.msgIds || {})) {
    if (!info?.ids?.length) continue;
    if (info.grupo1Status) continue;
    await rerenderizarAlerta(jogo, estado, stratKey, info);
  }
  if (estado.msgConsolidada?.ids?.length && !estado.msgConsolidada.travado) {
    await rerenderizarConsolidado(jogo, estado);
  }

  if (estado.novoIndicador?.jaAlertado && estado.validacaoMsgIds?.length) {
    await reeditarValidacaoComOdds(jogo, estado);
  }
}

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DATA_FILE   = path.join(DATA_DIR, 'dados.json');
const PEND_FILE   = path.join(DATA_DIR, 'pendentes.json');
const ESTADO_FILE = path.join(DATA_DIR, 'estado_live.json');
const MOMENTUM_HISTORICO_FILE = path.join(DATA_DIR, 'momentum_historico.json');
const VALIDACAO_FILE = path.join(DATA_DIR, 'validacao_novos_indicadores.json');
const OBSERVADOR_FILE = path.join(DATA_DIR, 'observador_log.json');
const ARQUIVAR_APOS_MS = 60 * 60 * 1000;

function lerArquivo(file, fallback) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); }
  catch { return fallback; } // arquivo ainda não existe
  try { return JSON.parse(txt); }
  catch (e) {
    // 30/11: blindagem — se o JSON estiver corrompido (ex.: deploy no meio da gravação),
    // NÃO deixa o próximo salvamento sobrescrever: guarda uma cópia ao lado e avisa no log.
    try {
      const copia = `${file}.corrompido-${Date.now()}`;
      fs.copyFileSync(file, copia);
      console.error(`[BLINDAGEM] ${path.basename(file)} ilegível (${e.message}). Cópia guardada em ${path.basename(copia)}.`);
    } catch (e2) {
      console.error(`[BLINDAGEM] ${path.basename(file)} ilegível e a cópia falhou: ${e2.message}`);
    }
    return fallback;
  }
}
function salvarArquivo(file, data) {
  // 30/11: gravação atômica (escreve em .tmp e renomeia) — um SIGTERM no meio não deixa o arquivo pela metade.
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, file);
}

let dadosHist = lerArquivo(DATA_FILE, []);
let pendentes = lerArquivo(PEND_FILE, []);
let momentumHistorico = lerArquivo(MOMENTUM_HISTORICO_FILE, {});
let validacaoNovosIndicadores = lerArquivo(VALIDACAO_FILE, []);
const RESUMO_ALERTAS_FILE = path.join(DATA_DIR, 'resumo_alertas_dia.json');
let resumoAlertasDia = lerArquivo(RESUMO_ALERTAS_FILE, []);
let observadorLog = lerArquivo(OBSERVADOR_FILE, []);

let estadoLive = lerArquivo(ESTADO_FILE, {});
for (const k of Object.keys(estadoLive)) {
  if (estadoLive[k]) estadoLive[k].ultimaVez = Date.now();
}
if (Object.keys(estadoLive).length) {
  console.log(`[ESTADO] Restaurado estado de ${Object.keys(estadoLive).length} jogo(s) do arquivo (estado_live.json).`);
}

function dataHoje() {
  return new Date(new Date().getTime() - 3*60*60*1000).toISOString().split('T')[0];
}
function agoraBRT() {
  return new Date(new Date().getTime() - 3*60*60*1000);
}
function horaBRT() {
  return agoraBRT().toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
}
function dataOffsetBRT(diasAtras) {
  const d = new Date(new Date().getTime() - 3*60*60*1000);
  d.setDate(d.getDate() - diasAtras);
  return d.toISOString().split('T')[0];
}

function linksExchanges(urls) {
  if (!urls) return '';
  const links = [];
  if (urls.url_betfair)       links.push(`<a href="${urls.url_betfair}">Betfair</a>`);
  if (urls.url_bolsadeaposta) links.push(`<a href="${urls.url_bolsadeaposta}">Bolsa</a>`);
  if (urls.url_betbra)        links.push(`<a href="${urls.url_betbra}">BetBra</a>`);
  if (urls.url_fulltbet)      links.push(`<a href="${urls.url_fulltbet}">FulltBet</a>`);
  if (urls.url_oddjusta)      links.push(`<a href="${urls.url_oddjusta}">OddJusta</a>`);
  return links.length ? '\n🔗 ' + links.join(' · ') : '';
}

async function sendTelegram(msg, extra = {}) {
  const ids = [];
  for (const chatId of TG_CHAT_IDS) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: msg, parse_mode: 'HTML', disable_web_page_preview: true, ...extra })
      });
      const d = await r.json();
      if (d.ok) ids.push({ chatId, messageId: d.result.message_id });
    } catch(e) { console.error('TG send error:', e.message); }
  }
  return ids;
}

async function sendTelegramPessoal(msg, extra = {}) {
  const ids = [];
  try {
    const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT_ID_VALIDACAO, text: msg, parse_mode: 'HTML', disable_web_page_preview: true, ...extra })
    });
    const d = await r.json();
    if (d.ok) ids.push({ chatId: TG_CHAT_ID_VALIDACAO, messageId: d.result.message_id });
  } catch(e) { console.error('TG send (validação) error:', e.message); }
  return ids;
}

// ── 16/10 — Alertas OFICIAIS (fim da validação) ─────────────────────
// Só Combo Forte, Combo HT, 3 Indicadores, Reforço de chutes e Cantos
// vão pro Telegram. Destino padrão = grupos principais (sendTelegram).
// ALERTAS_OFICIAIS_DESTINO=validacao volta a mandar pro grupo de validação.
const ALERTAS_OFICIAIS_DESTINO = process.env.ALERTAS_OFICIAIS_DESTINO || 'principal';
async function sendTelegramOficial(msg, extra = {}) {
  return ALERTAS_OFICIAIS_DESTINO === 'validacao' ? sendTelegramPessoal(msg, extra) : sendTelegram(msg, extra);
}

async function editTelegram(msgIds, novoTexto) {
  for (const { chatId, messageId } of (msgIds || [])) {
    try {
      await fetch(`https://api.telegram.org/bot${TG_TOKEN}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message_id: messageId, text: novoTexto, parse_mode: 'HTML', disable_web_page_preview: true })
      });
    } catch(e) {}
  }
}

async function futatsGet(endpoint) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const r = await fetch(`${FUTATS_BASE}/${endpoint}`, {
      headers: { 'x-token': FUTATS_TOKEN },
      signal: controller.signal,
    });
    return await r.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

const TELEGRAM_LIMITE_CHARS = 3800;

async function enviarEmPartes(cabecalho, blocos, rodape = '') {
  const partes = [];
  let atual = cabecalho;

  for (const bloco of blocos) {
    if ((atual + bloco).length > TELEGRAM_LIMITE_CHARS && atual !== cabecalho) {
      partes.push(atual);
      atual = '';
    }
    atual += bloco;
  }
  if (atual) partes.push(atual);

  if (rodape && partes.length) {
    partes[partes.length - 1] += rodape;
  } else if (rodape) {
    partes.push(rodape);
  }

  const total = partes.length;
  for (let i = 0; i < total; i++) {
    const prefixo = total > 1 ? `<i>(parte ${i+1}/${total})</i>\n` : '';
    await sendTelegram(prefixo + partes[i]);
  }
}

function getFavorito(jogo) {
  const oc  = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa || 99);
  const of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora || 99);
  return oc <= of_ ? 'casa' : 'fora';
}

function getIndicadores(jogo, periodo) {
  const rp = jogo.resumo_pressao?.[periodo];
  if (!rp) return { pctCasa: 0, pctFora: 0, idxCasa: 0, idxFora: 0, efCasa: 0, efFora: 0 };
  return {
    pctCasa: rp.porcentagem_pressao?.casa || 0,
    pctFora: rp.porcentagem_pressao?.fora || 0,
    idxCasa: rp.indice_pressao?.casa || 0,
    idxFora: rp.indice_pressao?.fora || 0,
    efCasa:  rp.eficiencia_pressao?.casa || 0,
    efFora:  rp.eficiencia_pressao?.fora || 0,
  };
}

function round2(n) { return Math.round(n * 100) / 100; }

function ladoOposto(lado) { return lado === 'casa' ? 'fora' : 'casa'; }

function valorMomento(jogo, minuto, lado) {
  const m = (jogo.momentum || []).find(x => x.minuto === minuto);
  if (!m) return 0;
  return (lado === 'casa' ? m.valor_casa : m.valor_fora) || 0;
}

function janelaUltimos5(jogo, ladoAlvo, minutoAtual) {
  const janela = [];
  for (let min = minutoAtual - 4; min <= minutoAtual; min++) {
    janela.push({
      minuto: min,
      alvo: valorMomento(jogo, min, ladoAlvo),
      oposto: valorMomento(jogo, min, ladoOposto(ladoAlvo)),
    });
  }
  return janela;
}

function getEficienciaPeriodoAtual(jogo, estado, lado) {
  const tempoNum = parseInt(jogo.tempo) || 0;
  let periodo = 'ult_10min';
  if (estado.passouHT && estado.minutoInicio2T != null) {
    const minutosNo2T = tempoNum - estado.minutoInicio2T;
    if (minutosNo2T >= 0 && minutosNo2T < 10) periodo = '2_tempo';
  }
  const ind = getIndicadores(jogo, periodo);
  return lado === 'casa' ? ind.efCasa : ind.efFora;
}

function checaPressaoGonza(jogo, estado, ladoAlvo, minutoAtual) {
  if (!minutoAtual || minutoAtual < 5) return null;
  const janela = janelaUltimos5(jogo, ladoAlvo, minutoAtual);
  if (!janela.every(j => j.oposto === 0)) return null;

  const media   = janela.reduce((s, j) => s + Math.abs(j.alvo), 0) / 5;
  const minutos = janela.map(j => j.minuto);
  const chutes  = (jogo.eventos || []).filter(e =>
    e.lado === ladoAlvo && minutos.includes(e.minuto) && e.tipo_evento.startsWith('chute')
  );
  const chuteGol = chutes.find(c => c.tipo_evento === 'chute_no_gol');
  const chuteQualquer = chutes[0];

  if (media >= 136 && chuteGol) {
    const efNosso = getEficienciaPeriodoAtual(jogo, estado, ladoAlvo);
    if (efNosso >= 0.17) {
      return { tipo: 'completo', media: round2(media), minutoChute: chuteGol.minuto, eficiencia: round2(efNosso) };
    }
  }
  if (media >= 136 && chuteQualquer) {
    return { tipo: 'gonza2', media: round2(media), minutoChute: chuteQualquer.minuto };
  }
  if (media >= 180) {
    return { tipo: 'sem_eficiencia', media: round2(media) };
  }
  return null;
}

function checaReacaoOponente(jogo, ladoOponente, minutoAtual) {
  if (!minutoAtual || minutoAtual < 5) return null;
  const janela  = janelaUltimos5(jogo, ladoOponente, minutoAtual);
  const minutos = janela.map(j => j.minuto);

  for (const j of janela) {
    if (Math.abs(j.alvo) >= 150) {
      const chute = (jogo.eventos || []).find(e =>
        e.lado === ladoOponente && e.minuto === j.minuto &&
        (e.tipo_evento === 'chute_no_gol' || e.tipo_evento === 'chute_para_fora')
      );
      if (chute) return { tipo: 'momentum_forte', minuto: j.minuto, valor: j.alvo, chute: chute.tipo_evento };
    }
  }

  const media = janela.reduce((s, j) => s + Math.abs(j.alvo), 0) / 5;
  if (media > 100) return { tipo: 'media_sustentada', media: round2(media) };

  const chutesNaJanela = (jogo.eventos || []).filter(e =>
    e.lado === ladoOponente && minutos.includes(e.minuto) && e.tipo_evento.startsWith('chute')
  );
  if (chutesNaJanela.length >= 2) return { tipo: 'dois_chutes', qtd: chutesNaJanela.length };

  return null;
}

function checaJogoAberto(jogo, minutoAtual) {
  if (!minutoAtual || minutoAtual < 2) return null;
  function ultimoPicoComChute(lado) {
    for (let min = minutoAtual; min >= Math.max(1, minutoAtual - 9); min--) {
      const valor = valorMomento(jogo, min, lado);
      if (Math.abs(valor) >= 150) {
        const temChute = (jogo.eventos || []).some(e =>
          e.lado === lado && e.minuto === min && e.tipo_evento.startsWith('chute')
        );
        if (temChute) return min;
      }
    }
    return null;
  }
  const minCasa = ultimoPicoComChute('casa');
  const minFora = ultimoPicoComChute('fora');
  if (minCasa == null || minFora == null) return null;
  if (Math.abs(minCasa - minFora) <= 2) return { minCasa, minFora };
  return null;
}

const TIPOS_CHUTE = ['chute_no_gol', 'chute_para_fora', 'chute_bloqueado', 'chute_na_trave'];

function checaTrocacaoGonza(jogo, minutoAtual) {
  if (!minutoAtual || minutoAtual < 1) return null;
  const eventos = jogo.eventos || [];
  const casaPorMin = {};
  const foraPorMin = {};
  for (const e of eventos) {
    if (!TIPOS_CHUTE.includes(e.tipo_evento)) continue;
    if (e.minuto > minutoAtual || e.minuto > 45) continue;
    const alvo = e.lado === 'casa' ? casaPorMin : foraPorMin;
    (alvo[e.minuto] = alvo[e.minuto] || []).push(e.tipo_evento);
  }
  const comuns = Object.keys(casaPorMin)
    .map(Number)
    .filter(m => foraPorMin[m])
    .sort((a, b) => a - b);
  return comuns.length ? comuns[0] : null;
}

function checaTrocacaoGonza2T(jogo, ateMin) {
  const eventos = jogo.eventos || [];
  const casaPorMin = {};
  const foraPorMin = {};
  for (const e of eventos) {
    if (!TIPOS_CHUTE.includes(e.tipo_evento)) continue;
    if (e.minuto < 46 || e.minuto > ateMin) continue;
    const alvo = e.lado === 'casa' ? casaPorMin : foraPorMin;
    (alvo[e.minuto] = alvo[e.minuto] || []).push(e.tipo_evento);
  }
  const comuns = Object.keys(casaPorMin)
    .map(Number)
    .filter(m => foraPorMin[m])
    .sort((a, b) => a - b);
  return comuns.length ? comuns[0] : null;
}

function checaTempestadeCruzadaGonza(jogo, minutoAtual) {
  if (!minutoAtual || minutoAtual < 2) return null;
  const eventos = jogo.eventos || [];
  const casaPorMin = {};
  const foraPorMin = {};
  for (const e of eventos) {
    if (!TIPOS_CHUTE.includes(e.tipo_evento)) continue;
    if (e.minuto > minutoAtual || e.minuto > 45) continue;
    const alvo = e.lado === 'casa' ? casaPorMin : foraPorMin;
    (alvo[e.minuto] = alvo[e.minuto] || []).push(e.tipo_evento);
  }
  const todosMin = [...new Set([...Object.keys(casaPorMin), ...Object.keys(foraPorMin)].map(Number))].sort((a, b) => a - b);
  for (const m of todosMin) {
    if (casaPorMin[m] && foraPorMin[m + 1] && m + 1 <= 45) return m + 1;
    if (foraPorMin[m] && casaPorMin[m + 1] && m + 1 <= 45) return m + 1;
  }
  return null;
}

function checaTempestadeCruzadaGonza2T(jogo, ateMin) {
  const eventos = jogo.eventos || [];
  const casaPorMin = {};
  const foraPorMin = {};
  for (const e of eventos) {
    if (!TIPOS_CHUTE.includes(e.tipo_evento)) continue;
    if (e.minuto < 46 || e.minuto > ateMin) continue;
    const alvo = e.lado === 'casa' ? casaPorMin : foraPorMin;
    (alvo[e.minuto] = alvo[e.minuto] || []).push(e.tipo_evento);
  }
  const todosMin = [...new Set([...Object.keys(casaPorMin), ...Object.keys(foraPorMin)].map(Number))].sort((a, b) => a - b);
  for (const m of todosMin) {
    if (casaPorMin[m] && foraPorMin[m + 1] && m + 1 <= ateMin) return m + 1;
    if (foraPorMin[m] && casaPorMin[m + 1] && m + 1 <= ateMin) return m + 1;
  }
  return null;
}

function getBucketDinamico(golsCasa, golsFora) {
  const total = golsCasa + golsFora;
  if (total === 0) return '05';
  if (total === 1) return '15';
  if (total === 2) return '25';
  return '35';
}

function pctParaOdd(pct0a100) {
  if (pct0a100 == null || pct0a100 <= 0) return null;
  return Math.round((100 / pct0a100) * 100) / 100;
}

const ESTRATEGIAS_COMBO_HT  = ['favorito_ht_gonza', 'back_gonza_xg', 'lay_away_manu', 'lay_manu4', 'over05_ht', 'over15_ia', 'lay_0x1_ia'];
const ESTRATEGIAS_COMBO_GOL = ['over05_ht', 'over15_ia', 'lay_0x1_ia', 'favorito_ht_gonza', 'back_gonza_xg', 'lay_away_manu'];

function checaComboEstrategia(jogo, hoje, listaEstrategias) {
  const pendJogo = pendentes.filter(p =>
    p.data === hoje && p.tipo === 'pre' &&
    (p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`)
  );
  return [...new Set(pendJogo.filter(p => listaEstrategias.includes(p.strat)).map(p => p.strat))];
}

const contadorCasoBPorHora = {};
function registrarCasoBNaHora() {
  const chave = agoraBRT().toISOString().slice(0, 13);
  contadorCasoBPorHora[chave] = (contadorCasoBPorHora[chave] || 0) + 1;
  return contadorCasoBPorHora[chave];
}

function contaChutesAteMin(jogo, ateMin) {
  const eventos = jogo.eventos || [];
  const totais = eventos.filter(e => e.periodo === '1_tempo' && TIPOS_CHUTE.includes(e.tipo_evento) && e.minuto <= ateMin).length;
  const noGol = eventos.filter(e => e.periodo === '1_tempo' && e.tipo_evento === 'chute_no_gol' && e.minuto <= ateMin).length;
  return { totais, noGol };
}

function montarTextoValidacao(ni, jogo, estado, tempoDisplay, placarAtualDisplay) {
  const links = linksExchanges(jogo.urls_exchanges || {});
  const partes = [];

  if (ni.comboTag) partes.push(ni.comboTag);
  partes.push(`${ni.label}`);
  partes.push(`⚽ <b>${jogo.mandante} x ${jogo.visitante}</b>`);
  partes.push(`⏱ ${ni.minutoBatido}' · 📊 ${ni.placarNoMomento}`);
  partes.push('─────────────────');
  if (ni.caso === 'B_janela_41_45') {
    partes.push(`⏱ Placar segue igual até o ${ni.minutoConfirmacao}'`);
  }
  if (ni.estrategiasTexto) partes.push(ni.estrategiasTexto);
  partes.push(`➜ ENTRAR: ${ni.mercadoTexto}`);
  if (ni.minimaTxt) partes.push(ni.minimaTxt); // 26/11 (v96)
  if (ni.linhaOddJogo) partes.push(ni.linhaOddJogo);
  if (ni.linhaOddJogoHT) partes.push(ni.linhaOddJogoHT);
  partes.push(`📊 Placar atual: ${placarAtualDisplay} · ${tempoDisplay}'`);
  const cbConf = blocoConfiabilidadeMsg(estado); // 16/11
  if (cbConf) partes.push(cbConf);

  return partes.filter(Boolean).join('\n') + links;
}

async function reeditarValidacaoComOdds(jogo, estado) {
  const ni = estado.novoIndicador;
  if (!ni || !estado.overs) return;
  if (ni.oddJogoJaPreenchida) return;

  if (ni.caso === 'A_ate_min10') {
    const mercadoHT = `over${ni.bucketNoMomento}HT`;
    const oddJogoHT = estado.overs[mercadoHT];
    if (oddJogoHT != null) {
      const odd = pctParaOdd(oddJogoHT);
      if (odd != null) {
        ni.linhaOddJogo = `📊 Odd justa do jogo (pré-live, ${ni.mercadoTexto}): ${odd.toFixed(2)} (${oddJogoHT.toFixed(0)}%)`;
        ni.oddJogoJaPreenchida = true;
      }
    }
  } else if (ni.caso === 'B_janela_41_45') {
    const mercadoFT = `over${ni.bucketNoMomento}`;
    const oddJogoFT = estado.overs[mercadoFT];
    if (oddJogoFT != null) {
      const odd = pctParaOdd(oddJogoFT);
      if (odd != null) {
        ni.oddJogoJaPreenchida = true; // 17/11 — justa FT pré-live removida (vale a 📐)
      }
    }
    const mercadoHT = `over${ni.bucketNoMomento}HT`;
    const oddJogoHT = estado.overs[mercadoHT];
    if (oddJogoHT != null) {
      const oddHT = pctParaOdd(oddJogoHT);
      if (oddHT != null) {
        const labelHT = { '05': 'Over 0,5 HT', '15': 'Over 1,5 HT' }[ni.bucketNoMomento] || 'Over HT';
        ni.linhaOddJogoHT = `🧮 Prévia HT (placar do 41' como base) — ${labelHT}: ${oddHT.toFixed(2)} (${oddJogoHT.toFixed(0)}%)`;
      }
    }
  }

  if (!ni.oddJogoJaPreenchida && !ni.linhaOddJogoHT) return;

  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const placarAtual = `${golsCasa}x${golsFora}`;
  const tempoNum = parseInt(jogo.tempo) || ni.minutoBatido;
  const texto = montarTextoValidacao(ni, jogo, estado, tempoNum, placarAtual);
  await editTelegram(estado.validacaoMsgIds, texto);
}

async function processarTrocacaoTempestade(jogo, estado, jogoId, hoje) {
  if (estado.passouHT) return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (!tempoNum || jogo.tempo === 'Intervalo') return;

  estado.novoIndicador = estado.novoIndicador || null;

  const tr = checaTrocacaoGonza(jogo, tempoNum);
  const te = checaTempestadeCruzadaGonza(jogo, tempoNum);
  const candidatos = [];
  if (tr != null) candidatos.push({ tipo: 'trocacao_gonza', min: tr, label: '🥊 Trocação Gonza' });
  if (te != null) candidatos.push({ tipo: 'tempestade_cruzada_gonza', min: te, label: '⛈️ Tempestade Cruzada Gonza' });
  if (!candidatos.length) return;

  if (!estado.novoIndicador) {
    candidatos.sort((a, b) => a.min - b.min);
    const escolhido = candidatos[0];
    const golsCasa = parseInt(jogo.gols_casa) || 0;
    const golsFora = parseInt(jogo.gols_fora) || 0;
    estado.novoIndicador = {
      tipo: escolhido.tipo,
      label: escolhido.label,
      minutoBatido: escolhido.min,
      placarNoMomento: `${golsCasa}x${golsFora}`,
      bucketNoMomento: getBucketDinamico(golsCasa, golsFora),
      jaAlertado: false,
    };
  }

  const ni = estado.novoIndicador;
  if (ni.jaAlertado) return;

  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const placarAtual = `${golsCasa}x${golsFora}`;

  if (ni.minutoBatido <= 10) {
    ni.jaAlertado = true;
    ni.caso = 'A_ate_min10';

    const mercadoLabel = {
      '05': 'Over 0,5 HT', '15': 'Over 1,5 HT', '25': 'Over 2,5 HT', '35': 'Over 3,5 HT',
    }[ni.bucketNoMomento] || 'Over HT';
    ni.mercadoTexto = mercadoLabel;

    const oddJogoHT = estado.overs ? estado.overs[`over${ni.bucketNoMomento}HT`] : null;
    if (oddJogoHT != null) {
      const odd = pctParaOdd(oddJogoHT);
      if (odd != null) {
        ni.linhaOddJogo = `📊 Odd justa do jogo (pré-live, ${mercadoLabel}): ${odd.toFixed(2)} (${oddJogoHT.toFixed(0)}%)`;
        ni.oddJogoJaPreenchida = true;
      }
    }

    const comboHT = checaComboEstrategia(jogo, hoje, ESTRATEGIAS_COMBO_HT);
    if (comboHT.length) {
      ni.comboTag = '⭐🥇 COMBO FORTE ⭐';
      ni.estrategiasTexto = comboHT.map(k => STRAT_DISPLAY[k] || k).join(' · ');
    }

    const registro = {
      jogoId, jogo: `${jogo.mandante} x ${jogo.visitante}`, data: hoje,
      tipo: ni.tipo, minutoBatido: ni.minutoBatido, placarNoMomento: ni.placarNoMomento,
      bucket: ni.bucketNoMomento, mercado: mercadoLabel, caso: 'A_ate_min10',
      comboEstrategias: comboHT.length ? comboHT : null,
      oficial: comboHT.length > 0,
      status: 'pendente',
    };
    validacaoNovosIndicadores.push(registro);
    salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);
    estado.validacaoIndex = validacaoNovosIndicadores.length - 1;

    if (registro.oficial) {
      registro.noCard = true; // 26/11 (v96): o Combo agora é uma linha do card do jogo (sem mensagem/green-red separados)
      estado.comboNoCard = true; // v97: observador continua registrando o Combo como antes
      await aguardarConfiabilidade(jogoId, estado, jogo); // 16/11
      await dispararOuAtualizarConsolidado(jogo, estado, 'combo_forte', tempoNum, placarAtual, {
        comboEntrada: { tipo: 'over_ht', texto: mercadoLabel, placarBase: placarAtual },
        comboMinimaTxt: null,
        detalhe: `${ni.label} (${ni.minutoBatido}')${ni.estrategiasTexto ? ' + ' + ni.estrategiasTexto : ''}`,
      });
    }
    return;
  }

  if (tempoNum >= 41 && tempoNum <= 45) {
    if (placarAtual !== ni.placarNoMomento) {
      ni.jaAlertado = true;
      return;
    }
    ni.jaAlertado = true;
    ni.caso = 'B_janela_41_45';
    ni.minutoConfirmacao = tempoNum;

    const mercadoLabelFT = {
      '05': 'Over 0,5', '15': 'Over 1,5', '25': 'Over 2,5', '35': 'Over 3,5',
    }[ni.bucketNoMomento] || 'Over';
    ni.mercadoTexto = `${mercadoLabelFT} Limite (jogo todo)`;

    const oddJogoFT = estado.overs ? estado.overs[`over${ni.bucketNoMomento}`] : null;
    if (oddJogoFT != null) {
      const odd = pctParaOdd(oddJogoFT);
      if (odd != null) {
        ni.oddJogoJaPreenchida = true; // 17/11 — justa FT pré-live removida (vale a 📐)
      }
    }
    const oddJogoHT = estado.overs ? estado.overs[`over${ni.bucketNoMomento}HT`] : null;
    if (oddJogoHT != null) {
      const oddHT = pctParaOdd(oddJogoHT);
      if (oddHT != null) {
        const labelHT = { '05': 'Over 0,5 HT', '15': 'Over 1,5 HT' }[ni.bucketNoMomento] || 'Over HT';
        ni.linhaOddJogoHT = `🧮 Prévia HT (placar do 41' como base) — ${labelHT}: ${oddHT.toFixed(2)} (${oddJogoHT.toFixed(0)}%)`;
      }
    }

    const comboGol = checaComboEstrategia(jogo, hoje, ESTRATEGIAS_COMBO_GOL);
    let filtroChutesInfo = null;
    if (comboGol.length) {
      ni.comboTag = '⭐🥇 COMBO FORTE ⭐';
      ni.estrategiasTexto = comboGol.map(k => STRAT_DISPLAY[k] || k).join(' · ');
    } else {
      const contagemHora = registrarCasoBNaHora();
      if (contagemHora >= 3) {
        const { totais, noGol } = contaChutesAteMin(jogo, 41);
        filtroChutesInfo = { totais, noGol, passou: totais >= 14 && noGol >= 3 };
        if (filtroChutesInfo.passou) {
          ni.comboTag = `⚡🥊 Combo (filtro de chutes, ${totais} chutes / ${noGol} no gol) ⚡`;
        } else {
          ni.semDestaqueHoraCheia = true;
          ni.filtroChutesTexto = `Não passou no filtro de chutes dessa hora cheia (${totais} totais / ${noGol} no gol)`;
        }
      }
    }

    // 26/11 (v96) — Combo do 41': só alerta com favorito até 1,60 (estudo: 88–94% de +1 gol; acima de 1,60 cai pra 81% e a odd não paga)
    const oddFavB = oddFavoritoDoJogo(jogo);
    const favOkB = oddFavB != null && oddFavB <= COMBO41_FAV_MAX;
    if (favOkB) {
      const minB = oddFavB <= 1.3 ? 1.11 : 1.20;
      ni.minimaTxt = `📐 Combo do 41' (estudo 26/11): Over limite (+1 gol) só com odd ≥ ${fmtMin(minB)} (favorito ${fmtLinha(oddFavB.toFixed(2))})`;
    }
    const registro = {
      jogoId, jogo: `${jogo.mandante} x ${jogo.visitante}`, data: hoje,
      tipo: ni.tipo, minutoBatido: ni.minutoBatido, placarNoMomento: ni.placarNoMomento,
      bucket: ni.bucketNoMomento, mercado: ni.mercadoTexto, caso: 'B_janela_41_45',
      comboEstrategias: comboGol.length ? comboGol : null,
      filtroChutes: filtroChutesInfo,
      oddFavorito: oddFavB,
      oficial: (comboGol.length > 0 || !!(filtroChutesInfo && filtroChutesInfo.passou)) && favOkB,
      status: 'pendente',
    };
    validacaoNovosIndicadores.push(registro);
    salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);
    estado.validacaoIndex = validacaoNovosIndicadores.length - 1;

    if (registro.oficial) {
      registro.noCard = true; // 26/11 (v96)
      estado.comboNoCard = true; // v97
      await aguardarConfiabilidade(jogoId, estado, jogo); // 16/11
      await dispararOuAtualizarConsolidado(jogo, estado, 'combo_forte', tempoNum, placarAtual, {
        comboEntrada: { tipo: 'over_limite', texto: 'Over limite (+1 gol)', placarBase: placarAtual },
        comboMinimaTxt: ni.minimaTxt || null,
        rotulo: comboGol.length ? null : '⚡🥊 Combo (filtro de chutes)',
        detalhe: `${ni.label} (${ni.minutoBatido}') · placar segue igual até o ${tempoNum}'${ni.estrategiasTexto ? ' + ' + ni.estrategiasTexto : ''}`,
      });
    }
    return;
  }
}

async function confirmarValidacaoNoHT(jogo, estado) {
  if (estado.validacaoIndex == null) return;
  const registro = validacaoNovosIndicadores[estado.validacaoIndex];
  if (!registro || registro.status !== 'pendente') return;
  if (registro.caso !== 'A_ate_min10') return;

  const [baseCasa, baseFora] = registro.placarNoMomento.split('x').map(Number);
  const golsCasaHT = parseInt(jogo.gols_casa_ht);
  const golsForaHT = parseInt(jogo.gols_fora_ht);
  if (isNaN(golsCasaHT) || isNaN(golsForaHT)) return;

  const totalBase = baseCasa + baseFora;
  const totalHT = golsCasaHT + golsForaHT;
  const green = totalHT > totalBase;

  registro.status = green ? 'green' : 'red';
  registro.htFinal = `${golsCasaHT}x${golsForaHT}`;
  salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);
  if (!registro.oficial || registro.noCard) return;

  const emoji = green ? '✅ GREEN' : '❌ RED';
  const texto = `${emoji} — ${registro.tipo === 'trocacao_gonza' ? '🥊 Trocação Gonza' : '⛈️ Tempestade Cruzada Gonza'}\n⚽ ${registro.jogo}\n⏱ ${registro.minutoBatido}' · 📊 ${registro.placarNoMomento} → HT: ${registro.htFinal}\n➜ Mercado: ${registro.mercado}`;
  await sendTelegramOficial(texto);
}

async function confirmarValidacaoNoFim(estado, golsCasaFT, golsForaFT, placarFT) {
  if (estado.validacaoIndex == null) return;
  const registro = validacaoNovosIndicadores[estado.validacaoIndex];
  if (!registro || registro.status !== 'pendente') return;
  if (registro.caso !== 'B_janela_41_45') return;

  const [baseCasa, baseFora] = registro.placarNoMomento.split('x').map(Number);
  const totalBase = baseCasa + baseFora;
  const totalFT = golsCasaFT + golsForaFT;
  const green = totalFT > totalBase;

  registro.status = green ? 'green' : 'red';
  registro.ftFinal = placarFT;
  salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);
  if (!registro.oficial || registro.noCard) return;

  const emoji = green ? '✅ GREEN' : '❌ RED';
  const texto = `${emoji} — ${registro.tipo === 'trocacao_gonza' ? '🥊 Trocação Gonza' : '⛈️ Tempestade Cruzada Gonza'}\n⚽ ${registro.jogo}\n⏱ ${registro.minutoBatido}' · 📊 ${registro.placarNoMomento} → FT: ${registro.ftFinal}\n➜ Mercado: ${registro.mercado}`;
  await sendTelegramOficial(texto).catch(() => {});
}

// ════════════════════════════════════════════════════════════════
// ── 29/09 — NOVOS ALERTAS (itens 2, 3 e 5 do combinado de 28/09) ──
// ── Tudo aditivo: Caso A, Caso B, Combo HT e Combo Forte seguem  ──
// ── exatamente como estavam.                                     ──
// ════════════════════════════════════════════════════════════════

// Linha de indicação de valor pro texto do Telegram — mesma regra do
// observador (29/09): valor = odd do indicador >= odd da calculadora.
function linhaValorTelegram(oddIndicador, bucket, estado) {
  if (!estado.overs) return null;
  const pct = estado.overs[`over${bucket}`];
  if (pct == null) return null;
  const oddCalc = pctParaOdd(pct);
  if (oddCalc == null) return null;
  const temValor = oddIndicador >= oddCalc - 0.001;
  return `🧮 Calculadora ${oddCalc.toFixed(2)} (${pct.toFixed(0)}%) x indicador ${oddIndicador.toFixed(2)} → ${temValor ? '✓ valor' : 'sem valor'}`;
}

function oddFavoritoDoJogo(jogo) {
  const oc  = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa);
  const of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora);
  const vals = [oc, of_].filter(v => isFinite(v));
  return vals.length ? Math.min(...vals) : null;
}

const LABEL_BUCKET_LIMITE = { '05': 'Over 0,5', '15': 'Over 1,5', '25': 'Over 2,5', '35': 'Over 3,5' };

// ── ITEM 2 — Caso B isolado + filtro de chutes (reforço no HT) ──────────
// Caso B que NÃO é Combo Gol. No intervalo, se o 1T inteiro teve >=14
// chutes totais e >=3 no gol (os dois times somados), manda um SEGUNDO
// alerta separado (não edita o original). Só manda se o placar do HT
// ainda é o placar do alerta (se saiu gol até o HT, o Caso B já deu green).
// Referência: real Telegram n=163, 86,5%, odd justa 1,16 · entrada mín. 1,25.
const REFORCO_CHUTES_ODD_JUSTA = 1.16;

async function processarReforcoChutesCasoB(jogo, estado, jogoId, hoje) {
  if (!REFORCO_CASO_B_ATIVO) return; // 26/11 (v96): Reforço Caso B removido dos alertas
  if (estado.reforcoChutesAvaliado) return;
  const ni = estado.novoIndicador;
  if (!ni || ni.caso !== 'B_janela_41_45') return;
  if (estado.validacaoIndex == null) return;
  const regOrigem = validacaoNovosIndicadores[estado.validacaoIndex];
  if (!regOrigem || regOrigem.caso !== 'B_janela_41_45') return;
  estado.reforcoChutesAvaliado = true;

  if (regOrigem.comboEstrategias && regOrigem.comboEstrategias.length) return; // Combo Forte não muda
  if (!estado.htPlacar || estado.htPlacar !== regOrigem.placarNoMomento) return;
  const placarAgora = `${parseInt(jogo.gols_casa)||0}x${parseInt(jogo.gols_fora)||0}`;
  if (placarAgora !== regOrigem.placarNoMomento) return;

  const { totais, noGol } = contaChutesAteMin(jogo, 999); // 1T inteiro
  if (!(totais >= 14 && noGol >= 3)) return;

  const registro = {
    jogoId, jogo: `${jogo.mandante} x ${jogo.visitante}`, data: hoje,
    tipo: 'reforco_chutes_caso_b', indicadorOrigem: regOrigem.tipo,
    minutoBatido: regOrigem.minutoBatido, placarNoMomento: regOrigem.placarNoMomento,
    bucket: regOrigem.bucket, mercado: regOrigem.mercado, caso: 'B_reforco_chutes',
    chutes1T: { totais, noGol }, oddJusta: REFORCO_CHUTES_ODD_JUSTA,
    oficial: true, status: 'pendente',
  };
  validacaoNovosIndicadores.push(registro);
  salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);
  estado.reforcoChutes = { index: validacaoNovosIndicadores.length - 1, totais, noGol };

  const labelOrigem = regOrigem.tipo === 'trocacao_gonza' ? '🥊 Trocação Gonza' : '⛈️ Tempestade Cruzada Gonza';
  const partes = [
    '💪 REFORÇO — CASO B + FILTRO DE CHUTES',
    `${labelOrigem}`,
    `⚽ <b>${jogo.mandante} x ${jogo.visitante}</b>`,
    `⏱ HT · 📊 ${estado.htPlacar}`,
    '─────────────────',
    `Indicador bateu no ${regOrigem.minutoBatido}' e o placar seguiu igual até o HT`,
    `🎯 1T: ${totais} chutes / ${noGol} no gol`,
    `➜ ENTRAR: ${regOrigem.mercado}`,
    `📈 Odd justa ${REFORCO_CHUTES_ODD_JUSTA.toFixed(2).replace('.', ',')} · entrada mínima 1,25`,
    linhaValorTelegram(REFORCO_CHUTES_ODD_JUSTA, regOrigem.bucket, estado),
  ];
  await aguardarConfiabilidade(jogoId, estado, jogo); // 16/11
  const cbConf = blocoConfiabilidadeMsg(estado);
  if (cbConf) partes.push('─────────────────', cbConf);
  const texto = partes.filter(Boolean).join('\n') + linksExchanges(jogo.urls_exchanges || {});
  estado.reforcoChutes.msgIds = await sendTelegramOficial(texto);
  console.log(`[reforço chutes] ${jogoId} → alerta enviado (${totais}/${noGol}).`);
}

// ── ITEM 3 — 3 Indicadores (regra v77, 29/09) ─────────────────────────────
// 3+ dos 7 indicadores validados batendo em 3+ minutos diferentes no 1T,
// placar 0x0 ou 1 gol. Com 1 gol, os 3 indicadores contam só DEPOIS do gol
// (a contagem recomeça do zero, como se fosse 0x0).
// ALERTA (Telegram + borda dourada + 🔥) com favorito <= 1,6, em QUALQUER
// minuto do 1T (igual ao v76):
//   • Entrada 1 — Gol Limite (+1 gol): 0x0 → Over 0,5 · 1 gol → Over 1,5
//   • Entrada 2 — SÓ se o 3º disparo for até o min 35: +2 gols
//       0x0 → Over 1,5 (jogo todo) · 1 gol → Over 2,5 (jogo todo)
// Favorito >1,6 → só aparece no observador, sem destaque e sem Telegram.
// 2+ gols no 3º disparo → ignora.
// Base 01/01 a 16/09/2026, fav<=1,6:
//   +1 gol: 3º disparo até 35 → 92,5% / 1,08 · 36-45 → ~86% / 1,16
//   +2 gols (até 35): n=1.584, 73,6% / 1,36 · simulação a 1,50: +R$12.710
const TRES_IND_FAV_MAX = 1.6;
const TRES_IND_MIN_MAX = 35;          // corte do +2 gols
const TRES_IND_ODD_MINIMA = 1.50;     // entrada mínima do +2 gols
const TRES_IND_ODDS = {
  0: { f1_15: 1.27, f16_25: 1.43, f26_35: 1.44, mais1_ate35: 1.08, mais1_36_45: 1.16 },
  1: { f1_15: 1.21, f16_25: 1.25, f26_35: 1.44, mais1_ate35: 1.07, mais1_36_45: 1.17 }, // 3 indicadores depois do gol (n=518)
};
function oddJustaTresIndMais1(golsNoDisparo, minuto) {
  const t = TRES_IND_ODDS[golsNoDisparo];
  if (!t) return null;
  return minuto <= TRES_IND_MIN_MAX ? t.mais1_ate35 : t.mais1_36_45;
}
function oddJustaTresInd(golsNoDisparo, minuto) {
  const t = TRES_IND_ODDS[golsNoDisparo];
  if (!t || minuto > TRES_IND_MIN_MAX) return null;
  if (minuto <= 15) return t.f1_15;
  if (minuto <= 25) return t.f16_25;
  return t.f26_35;
}
// 09/11 — 3 Indicadores com favorito ACIMA de 1,6 (só página/observador, sem Telegram).
// "Sobe" = borda dourada + destaque. Regras:
//   • 3º disparo até o min 15 → sobe na hora.
//   • 3º disparo depois do min 15 (1T) → NÃO sobe; se chegar ao intervalo sem gol depois
//     do disparo (placar do HT = placar do disparo), sobe no intervalo e fica até o fim.
//   • saiu gol depois do disparo, antes do HT → não sobe.
// Odd justa DO DISPARO (base 29k jogos, fav>1,6, n=4.549): ht = Over HT · lim = +1 gol até o fim · m2 = +2 gols
const TRES_IND_FAV_ALTO = {
  0: { f1_15: { ht: 1.70, lim: 1.11, m2: 1.47 } },
  1: { f1_15: { ht: 1.52, lim: 1.07, m2: 1.38 } },
};
// Odd justa A PARTIR DO INTERVALO (jogo que chegou ao HT sem gol depois do disparo).
// 0x0 no HT → Over limite 2T = 1,30 (77,2%, fav>1,6, disparo até 35, n=1.351). O resto
// (+2 gols, e o caso 1x0) fica null até recalcular na base — o card só mostra o que existe.
const TRES_IND_INTERVALO = {
  0: { lim: 1.30, m2: null },
  1: { lim: null, m2: null },
};
const TRES_IND_CORTE_SOBE = 15; // fav >1,6: até esse minuto sobe na hora

// chamado a cada ciclo do jogo (inclusive no intervalo)
function atualizarTresIndSobe(jogo, estado) {
  const ti = estado.tresInd;
  if (!ti || ti.terceiroMin == null || ti.favoritoOk || ti.oddFav == null || ti.sobe || ti.naoSobe) return;
  if (ti.terceiroMin <= TRES_IND_CORTE_SOBE) return; // já subiu no disparo
  const total = (parseInt(jogo.gols_casa) || 0) + (parseInt(jogo.gols_fora) || 0);
  if (!estado.passouHT) {
    if (total !== ti.golsNoDisparo && jogo.tempo !== 'Intervalo') ti.naoSobe = 'gol depois do disparo';
    if (jogo.tempo !== 'Intervalo') return;
  }
  // chegou ao intervalo (ou já passou): confere o placar do HT
  let totalHT = total;
  if (estado.htPlacar) {
    const [a, b] = String(estado.htPlacar).split('x').map(Number);
    if (!isNaN(a) && !isNaN(b)) totalHT = a + b;
  } else if (estado.passouHT && jogo.tempo !== 'Intervalo') {
    return; // passou do HT sem placar do intervalo — não decide
  }
  if (totalHT === ti.golsNoDisparo) {
    ti.sobe = true;
    ti.sobeMotivo = 'intervalo';
    ti.oddsAlto = { ...(TRES_IND_INTERVALO[ti.golsNoDisparo] || {}) };
    console.log(`[3 indicadores] ${jogo.mandante} x ${jogo.visitante} → sobe no intervalo (fav acima de 1,6 · 3º disparo ${ti.terceiroMin}')`);
  } else {
    ti.naoSobe = 'gol depois do disparo';
  }
}

// 09/11 — etiqueta "calculado" ao lado do jogo: 🎯 Favorito · ⚽ Gols · 🔒 Placar + H2H (V-E-D do mandante).
// O contorno pontilhado segue a confiabilidade dos GOLS: verde = Alta · amarelo = Média · vermelho = Baixa.
function chipCalculadoHTML(estado) {
  const base = 'font-size:11px;padding:3px 8px;border-radius:6px;margin-left:8px;white-space:nowrap;background:#202023;color:#b4b4b0;';
  const n = estado.confNiveis;
  if (!n) return ` <span style="${base}">⏳ sem cálculo ainda</span>`;
  const emoji = (nv) => (nv === 'Alta' ? '🟢' : nv === 'Baixa' ? '🔴' : nv === 'Média' ? '🟡' : '⚪');
  const cor = n.gols === 'Alta' ? '#3fb950' : n.gols === 'Baixa' ? '#f85149' : n.gols === 'Média' ? '#e3b341' : null;
  const h = estado.h2hResumo;
  const h2h = h && h.disponivel && h.n ? ` · H2H ${h.mandanteV}V-${h.empates}E-${h.mandanteD}D` : '';
  const contorno = cor ? `outline:2px dotted ${cor};outline-offset:3px;` : '';
  return ` <span style="${base}${contorno}">🎯 ${emoji(n.favorito)} ${n.favorito} · ⚽ ${emoji(n.gols)} ${n.gols} · 🔒 ${emoji(n.lay)} ${n.lay}${h2h}</span>`;
}

// etiqueta resumida ao lado do nome do jogo — calculadora × H2H (vem do futats-prelive)
function chipTendenciaHTML(estado) {
  const t = estado.tendenciaGols;
  const fm = (v) => (v == null ? '–' : Number(v).toFixed(1).replace('.', ','));
  const base = 'font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px;margin-left:8px;white-space:nowrap;';
  if (!t) return ` <span style="${base}background:#2c2c30;color:#7d7d79;">calc – · H2H – <span style="font-weight:400;">(sem dados)</span></span>`;
  const n = t.nH2H || 0;
  const nTxt = n > 0 ? `(${n}${n < 3 ? ' — não conta' : ''})` : '(sem dados)';
  const nums = `calc ${fm(t.mediaCalc)} · H2H ${fm(t.mediaH2H)} <span style="font-weight:400;">${nTxt}</span>`;
  if (t.status === 'sim') return ` <span style="${base}background:#f0b42920;color:#f0b429;">🔥 Tendência de gols · ${nums}</span>`;
  if (t.status === 'contra') return ` <span style="${base}background:#3a1b1b;color:#f85149;">⚠️ contra · ${nums}</span>`;
  return ` <span style="${base}background:#2c2c30;color:#9a9a96;">${nums}</span>`;
}

const TRES_IND_LABEL = {
  trocacao_gonza: '🥊 Trocação Gonza', tempestade_gonza: '⛈️ Tempestade Cruzada',
  pressao_gonza: '🟣 Pressão Gonza', janela6min180: '📊 Janela 6min/180',
  chuva_de_cantos: '🌧️🚩 Chuva de Cantos', ta_relampegando: '⚡⚡⚡ Tá Relampegando',
  relampago_triangular: '⚡🔺 Relâmpago Triangular',
};


// ── 17/11 — LINHA "📊 Estudo" nos alertas: odd justa/mínima pelo minuto do alerta ─────────
// Base: 34 mil jogos (histórico) × jogos selecionados pelos backtests de cada estratégia.
// mínima = justa + 6%. Só informativo — não muda o mercado principal (Over limite).
const fmtO = (o) => Number(o).toFixed(2).replace('.', ',');
const minO = (j) => fmtO(j * 1.06);
function faixaEstudo(min) { return min <= 20 ? 0 : min <= 35 ? 1 : min <= 45 ? 2 : -1; }
const FAIXA_TXT = ['1–20', '21–35', '36–45'];
// [justa virada, justa Over 2,5, justa Over 3,5, n] por faixa de minuto (favorito 0x1 atrás, favorito até 1,6)
const ESTUDO_FAV_ATRAS = {
  favorito_ht_gonza: [[1.89,1.18,1.67,100],[2.19,1.30,2.22,184],[2.57,1.55,3.10,180]],
  back_gonza_xg:     [[1.93,1.21,1.76, 58],[2.19,1.38,2.41, 94],[2.68,1.72,3.64, 91]],
  lay_away_manu:     [[1.86,1.39,1.70, 39],[2.03,1.66,3.00, 63],[2.68,2.19,5.36, 59]],
  lay_manu4:         [[1.82,1.54,2.00, 20],[1.91,1.91,3.50, 21],[2.88,2.88,7.67, 23]],
  _pool:             [[1.85,1.22,1.69,115],[2.20,1.38,2.36,205],[2.53,1.64,3.46,197]],
};
const ESTUDO_FAV_ATRAS_KEY = { lay_0x1_ia: '_pool' };
const ESTUDO_AMOSTRA_PEQUENA = 30;

function linhasEstudoFavAtras(jogo, estrategias) {
  const cand = (estrategias || []).filter(e => ESTUDO_FAV_ATRAS[e.stratKey] || ESTUDO_FAV_ATRAS_KEY[e.stratKey]);
  if (!cand.length) return [];
  const e = cand[0];
  const m = String(e.placarAlerta || '').match(/^(\d+)x(\d+)$/);
  if (!m || e.tempoNum > 45) return [];
  const gc = +m[1], gf = +m[2];
  const oc = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa), of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora);
  if (!isFinite(oc) || !isFinite(of_)) return [];
  const favCasa = oc < of_; const favOdd = Math.min(oc, of_);
  const gFav = favCasa ? gc : gf, gOpp = favCasa ? gf : gc;
  if (gFav >= gOpp) return [];                       // favorito não está atrás
  if (favOdd > 1.6) return ['📊 Favorito acima de 1,6 atrás — virada rara, só observar'];
  if (gOpp - gFav >= 2) return ['📊 Favorito atrás por 2+ gols — virada só ~13%, só observar'];
  const fx = faixaEstudo(e.tempoNum); if (fx < 0) return [];
  const k = ESTUDO_FAV_ATRAS[e.stratKey] ? e.stratKey : (ESTUDO_FAV_ATRAS_KEY[e.stratKey] || '_pool');
  const [v, o25, o35, n] = ESTUDO_FAV_ATRAS[k][fx];
  const pq = n < ESTUDO_AMOSTRA_PEQUENA ? ' · amostra pequena' : '';
  const out = [`📊 Estudo — alerta aos ${e.tempoNum}' (favorito atrás por 1, faixa ${FAIXA_TXT[fx]}${pq}):`,
    `  • Virada (favorito vence) — justa ${fmtO(v)} · mín ${minO(v)}`,
    `  • Over 2,5 — justa ${fmtO(o25)} · mín ${minO(o25)}`];
  if (e.tempoNum <= 35) out.push(`  • Over 3,5 — justa ${fmtO(o35)} · mín ${minO(o35)}`);
  return out;
}

// Felipe Over 1,5 e Ambas Marcam: só lembra a regra de entrada
function linhasEstudoRegras(estrategias) {
  const out = [];
  for (const e of (estrategias || [])) {
    const m = String(e.placarAlerta || '').match(/^(\d+)x(\d+)$/); const tot = m ? (+m[1] + +m[2]) : null;
    if (e.stratKey === 'felipe_over15') {
      if (tot === 0) out.push('📊 Entrada: Over 1,5 (jogo todo) só com odd ≥ 1,50 — vale até o 45\'');
      else if (tot === 1) out.push('📊 Entrada: Over limite (+1 gol) — vale até o 35\'');
    } else if (AM_STRATS_FILTRADAS.includes(e.stratKey)) {
      out.push('📊 Entrada: Ambas Marcam — odd mínima ~1,45');
    }
  }
  return out;
}

// 3 Indicadores (favorito até 1,6): depois do min 15 o Over HT não vale — mostra o mercado do minuto
const ESTUDO_3IND_0X0 = [  // [de, até, mercado, justa]
  [16, 29, 'Over 2,5 (jogo todo)', 2.00], [16, 29, 'Over 1,5 (jogo todo)', 1.37],
  [30, 45, 'Over 1,5 (jogo todo)', 1.59],
];
const ESTUDO_3IND_1GOL = [ // +2 gols = Over 2,5
  [1, 20, 'Over 2,5 (jogo todo, +2 gols)', 1.25], [21, 35, 'Over 2,5 (jogo todo, +2 gols)', 1.38],
  [36, 45, 'Over 2,5 (jogo todo, +2 gols)', 1.62],
];
function linhasEstudo3Ind(golsNoDisparo, terceiro, placar) {
  if (terceiro <= 15) return [];                    // até o 15 vale o Over HT (regra dele)
  const tab = golsNoDisparo === 0 ? ESTUDO_3IND_0X0 : ESTUDO_3IND_1GOL;
  const lin = tab.filter(([a, b]) => terceiro >= a && terceiro <= b);
  if (!lin.length) return [];
  return [`📊 Estudo — alerta aos ${terceiro}' (${placar}, favorito até 1,6):`,
    ...lin.map(([, , mk, j]) => `  • ${mk} — justa ${fmtO(j)} · mín ${minO(j)}`),
    '  • Over HT não vale depois do min 15'];
}


// ── 17/11 — ⭐ TIME FORTE: superfavorito (odd até 1,30) de uma lista de times que, no histórico, marcam
// com mais frequência que o esperado depois do 1º disparo de indicador (0x0, até o min 15).
// Só orienta entrada no Over HT / Over 1,5 HT (não mexe nos outros alertas). Lista: base de 34 mil jogos
// (out/2025–nov/2026); revisar em ~fev/2027 com base maior. [n, % gol até o HT, % esperado, % Over 1,5 HT]
const TIMES_FORTES = {
  'mancity':      { nome: 'Man City',     n: 8,  ht: 100, esp: 73, o15: 62, modo: 'ht_15' },
  'realmadrid':   { nome: 'Real Madrid',  n: 17, ht: 88,  esp: 73, o15: 59, modo: 'ht_15' },
  'alwaysready':  { nome: 'Always Ready', n: 12, ht: 83,  esp: 73, o15: 58, modo: 'ht_15' },
  'alnassr':      { nome: 'Al-Nassr',     n: 24, ht: 96,  esp: 73, o15: 54, modo: 'ht_15' },
  'dinamo':       { nome: 'Dinamo',       n: 15, ht: 93,  esp: 73, o15: 53, modo: 'ht_15' },
  'levadia':      { nome: 'Levadia',      n: 14, ht: 100, esp: 75, o15: 43, modo: 'so_ht' },
  'shakhtar':     { nome: 'Shakhtar',     n: 8,  ht: 88,  esp: 73, o15: 38, modo: 'so_ht', aviso: 'tendência de queda nesta temporada: 2,35 → 1,53 gols por jogo' },
  'psv':          { nome: 'PSV',          n: 8,  ht: 88,  esp: 74, o15: 38, modo: 'so_ht' },
  'bodoglimt':    { nome: 'Bodø/Glimt',   n: 12, ht: 92,  esp: 72, o15: 33, modo: 'so_ht', aviso: 'tendência de queda nesta temporada: gol no 1T em 97% → 71% dos jogos' },
  'alhilal':      { nome: 'Al-Hilal',     n: 22, ht: 95,  esp: 73, o15: 41, modo: 'so_ht' },
};
const TF_FAV_MAX = 1.30;
const TF_MAX_MIN = 15;          // só 1º disparo até o min 15
const TF_ODD_HT = 1.42;         // Over HT: entrada mínima no alerta
const TF_ODD_HT_ESPERA10 = 1.45;// disparo antes do min 9: espera o min 10
const TF_ODD_HT_REFORCO20 = 1.60;// ainda 0x0 aos 20'
const TF_ODD_15 = 2.00;         // Over 1,5 HT mínimo (disparo até o min 10)
const nzTime = (t) => String(t || '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

async function alertaTimeForte(jogo, estado, jogoId, hoje, ti, golsAgora, tempoNum) {
  if (estado.timeForteEnviado || golsAgora !== 0 || tempoNum > TF_MAX_MIN + 5) return;
  const chaves = Object.entries(ti.mins || {});
  if (!chaves.length) return;
  const [kInd, mInd] = chaves.sort((a, b) => a[1] - b[1])[0];
  if (mInd > TF_MAX_MIN || tempoNum - mInd > 5) return;
  const oddFav = oddFavoritoDoJogo(jogo);
  if (oddFav == null || oddFav > TF_FAV_MAX) return;
  const favNome = getFavorito(jogo) === 'casa' ? jogo.mandante : jogo.visitante;
  const t = TIMES_FORTES[nzTime(favNome)];
  if (!t) return;
  estado.timeForteEnviado = true;
  const f = (o) => Number(o).toFixed(2).replace('.', ',');
  const linhas = [
    `⭐ TIME FORTE — ${t.nome} (superfavorito ${f(oddFav)})`,
    `⚽ <b>${nomesComOdd(jogo)}</b>`,
    `⏱ ${mInd}' · 📊 0x0 · ${TRES_IND_LABEL[kInd] || kInd} (1º indicador)`,
    '─────────────────',
    `📊 Neste time, depois do 1º disparo: gol até o HT em ${t.ht}% (${t.n} jogos) · esperado ${t.esp}%`,
  ];
  {
    if (mInd < 9) linhas.push(`➜ Over HT: espere o min 10 (se ainda 0x0) e entre a ${f(TF_ODD_HT_ESPERA10)} ou mais`);
    else linhas.push(`➜ Over HT: entrar agora a ${f(TF_ODD_HT)} ou mais`);
    linhas.push(`➜ Reforço: se ainda 0x0 aos 20' → Over HT a ${f(TF_ODD_HT_REFORCO20)} ou mais`);
    if (t.modo === 'ht_15') {
      if (mInd <= 10) linhas.push(`➜ Over 1,5 HT: ${t.o15}% neste time → entrar a ${f(TF_ODD_15)} ou mais`);
      else linhas.push(`➜ Over 1,5 HT: ${t.o15}% neste time, mas disparo depois do min 10 — melhor só Over HT`);
    } else {
      linhas.push(`➜ Over 1,5 HT fraco neste time (${t.o15}%) — só Over HT`);
    }
  }
  if (t.aviso) linhas.push(`📉 ${t.aviso}`);
  linhas.push('⚠️ Amostra pequena — lista a rever em fev/2027');
  estado.timeForteInfo = { nome: t.nome, minuto: tempoNum, resumo: `1º indicador: ${TRES_IND_LABEL[kInd] || kInd} aos ${mInd}'`, entradas: linhas.filter(l => String(l).startsWith('➜')).map(l => String(l).replace(/^➜\s*/, '')) };
  console.log(`[time forte] ${jogoId} → ${t.nome} · ${kInd} ${mInd}' · fav ${oddFav}`);
  const texto = linhas.join('\n') + linksExchanges(jogo.urls_exchanges || {});
  estado.timeForteMsgIds = await sendTelegramOficial(texto);
}

// ── 17/11 — 🔥 3 INDICADORES (favorito ACIMA de 1,6) + estratégia pré-jogo Ambas Marcam xG ou Felipe Over 1,5 ──
// Estudo (base 34 mil jogos, out/2025–nov/2026, fav >1,6, jogos de 3 Indicadores que também estavam no
// backtest do Ambas Marcam xG ou do Felipe; n=440 em 0x0 e n=158 com 1 gol). Odd justa = 100 ÷ % de acerto;
// mínima = justa +6%. 0x0 → Over 1,5 (jogo todo). 1 gol → Over 1,5 (+1 gol) e Over 2,5 (+2 gols).
// Seleção IA NÃO entra (não melhorou o resultado). Entrada pela odd mínima no minuto do alerta; Over HT não entra.
const FA_ESTR_KEYS = ['ambas_marcam_xg', 'felipe_over15'];
const FA_0X0  = [ // [de, até, justa Over 1,5 jogo todo, n]
  [1, 15, 1.32, 83], [16, 25, 1.42, 122], [26, 35, 1.57, 127], [36, 45, 2.00, 108],
];
const FA_1GOL = [ // [de, até, justa Over 1,5 (+1 gol), justa Over 2,5 (+2 gols), n]
  [1, 25, 1.21, 1.48, 40], [26, 35, 1.17, 1.59, 54], [36, 45, 1.14, 1.49, 64],
];
async function alertaTresIndFavAltoEstr(jogo, estado, jogoId, hoje, ti, escolhidos, terceiro, golsNoDisparo, oddFav) {
  const strats = getEstrategiasKeys(jogo, hoje).filter(k => FA_ESTR_KEYS.includes(k));
  if (!strats.length) return;
  const placar = `${parseInt(jogo.gols_casa) || 0}x${parseInt(jogo.gols_fora) || 0}`;
  const f = fmtO;
  const linhasEntrada = [];
  const regs = [];
  let nTxt = 0;
  if (golsNoDisparo === 0) {
    const r = FA_0X0.find(([a, b]) => terceiro >= a && terceiro <= b);
    if (!r) return;
    nTxt = r[3];
    linhasEntrada.push('➜ ENTRAR: Over 1,5 (jogo todo, +2 gols)');
    regs.push({ mercado: 'Over 1,5 (jogo todo)', oddJusta: r[2], golsNecessarios: 2, bucket: '15', k: 'indexFA1' });
  } else {
    const r = FA_1GOL.find(([a, b]) => terceiro >= a && terceiro <= b);
    if (!r) return;
    nTxt = r[4];
    linhasEntrada.push('➜ ENTRAR 1: Over 1,5 (jogo todo, +1 gol)');
    linhasEntrada.push('➜ ENTRAR 2: Over 2,5 (jogo todo, +2 gols)');
    regs.push({ mercado: 'Over 1,5 (jogo todo, +1 gol)', oddJusta: r[2], golsNecessarios: 1, bucket: '15', k: 'indexFA1' });
    regs.push({ mercado: 'Over 2,5 (jogo todo, +2 gols)', oddJusta: r[3], golsNecessarios: 2, bucket: '25', k: 'indexFA2' });
  }
  ti.faEstr = strats;
  const baseRegistro = {
    jogoId, jogo: `${jogo.mandante} x ${jogo.visitante}`, data: hoje,
    indicadores: escolhidos.map(([k, m]) => ({ indicador: k, minuto: m })),
    minutoBatido: terceiro, placarNoMomento: placar, oddFavorito: oddFav,
    estrategias: strats, status: 'pendente',
  };
  for (const r of regs) {
    validacaoNovosIndicadores.push({
      ...baseRegistro, tipo: 'tres_ind_fav_alto_estr', caso: 'tres_ind_fav_alto_estr',
      bucket: r.bucket, mercado: r.mercado, oddJusta: r.oddJusta, golsNecessarios: r.golsNecessarios,
    });
    ti[r.k] = validacaoNovosIndicadores.length - 1;
  }
  salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);
  await aguardarConfiabilidade(jogoId, estado, jogo);
  const partes = [
    '🔥 3 INDICADORES + ESTRATÉGIA 🔥',
    `⚽ <b>${nomesComOdd(jogo)}</b>`,
    `⏱ ${terceiro}' · 📊 ${placar} · favorito ${f(oddFav)} (acima de 1,6)`,
    '─────────────────',
    ...escolhidos.map(([k, m]) => `• ${TRES_IND_LABEL[k] || k} — ${m}'`),
    strats.map(k => STRAT_DISPLAY[k] || k).join(' · '),
    ...linhasEntrada,
    '⚠️ Em validação — amostra pequena. Over HT não entra neste alerta.',
  ];
  const cb = blocoConfiabilidadeMsg(estado);
  if (cb) partes.push('─────────────────', cb);
  console.log(`[3ind fav>1,6 + estr] ${jogoId} → ${strats.join(',')} · ${terceiro}' · ${placar} · fav ${oddFav}`);
  const texto = partes.filter(Boolean).join('\n') + linksExchanges(jogo.urls_exchanges || {});
  ti.faMsgIds = await sendTelegramOficial(texto);
}

async function processarTresIndicadores(jogo, estado, jogoId, hoje) {
  if (estado.passouHT) return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (!tempoNum || jogo.tempo === 'Intervalo') return;

  estado.tresInd = estado.tresInd || { mins: {}, terceiroMin: null, descartado: false };
  const ti = estado.tresInd;
  if (ti.terceiroMin != null || ti.descartado) return;

  // Com 1 gol: a contagem RECOMEÇA depois do gol — os 3 indicadores têm
  // que bater todos depois dele, em minutos diferentes, como se fosse um
  // 0x0 novo. Gol no meio da contagem zera o que já tinha batido.
  const golsAgora = (parseInt(jogo.gols_casa) || 0) + (parseInt(jogo.gols_fora) || 0);
  if (ti.golsBase == null || golsAgora !== ti.golsBase) {
    if (golsAgora >= 2) { ti.descartado = true; return; }
    if (golsAgora === 1) {
      const golsEv = (jogo.eventos || [])
        .filter(e => e.tipo_evento === 'gol' && e.minuto <= tempoNum)
        .map(e => e.minuto);
      ti.after = golsEv.length ? Math.max(...golsEv) : tempoNum;
      ti.mins = {};
    } else {
      ti.after = 0;
    }
    ti.golsBase = golsAgora;
  }
  const after = ti.after || 0;
  const jv = after > 0 ? {
    ...jogo,
    eventos: (jogo.eventos || []).filter(e => e.minuto > after),
    momentum: (jogo.momentum || []).filter(m => m.minuto > after),
  } : jogo;

  const ate = Math.min(tempoNum, 45);
  const novos = {
    trocacao_gonza:       checaTrocacaoGonza(jv, ate),
    tempestade_gonza:     checaTempestadeCruzadaGonza(jv, ate),
    janela6min180:        checaJanela6min180(jv, ate),
    chuva_de_cantos:      checaChuvaDeCantos(jv, after + 1, ate),
    ta_relampegando:      checaTaRelampegando(jv, after + 1, ate),
    relampago_triangular: checaRelampagoTriangular(jv, after + 1, ate),
  };
  // Pressão Gonza só existe "no minuto atual" — grava a 1ª vez que bate.
  // Definição corrigida (17/09): só o lado do favorito. Com gol, a janela
  // de 5 min tem que estar inteira depois do gol.
  if (ti.mins.pressao_gonza == null && tempoNum <= 45 && tempoNum - 4 > after) {
    const pg = checaPressaoGonza(jv, estado, getFavorito(jogo), tempoNum);
    if (pg) novos.pressao_gonza = pg.minutoChute || tempoNum;
  }
  for (const [k, m] of Object.entries(novos)) {
    if (m != null && m > after && m <= 45 && ti.mins[k] == null) ti.mins[k] = m;
  }
  // 17/11 — ⭐ time forte (superfavorito da lista): 1º indicador em 0x0 até o min 15
  try { await alertaTimeForte(jogo, estado, jogoId, hoje, ti, golsAgora, tempoNum); }
  catch (e) { console.error(`[time forte] ${jogoId}:`, e.message); }

  // 3 indicadores diferentes em 3 minutos diferentes
  const ordenados = Object.entries(ti.mins).sort((a, b) => a[1] - b[1]);
  const escolhidos = [];
  const minutosUsados = new Set();
  for (const [k, m] of ordenados) {
    if (minutosUsados.has(m)) continue;
    minutosUsados.add(m);
    escolhidos.push([k, m]);
    if (escolhidos.length === 3) break;
  }
  if (escolhidos.length < 3) return;

  const terceiro = escolhidos[2][1];
  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const golsNoDisparo = golsCasa + golsFora;
  // 2+ gols no 3º disparo fica fora da regra · e não alerta atrasado (ex.: restart do server)
  if (golsNoDisparo > 1 || tempoNum - terceiro > 5) {
    ti.descartado = true;
    return;
  }

  const oddFav = oddFavoritoDoJogo(jogo);
  ti.terceiroMin = terceiro;
  ti.escolhidos = escolhidos;
  ti.oddFav = oddFav;
  ti.golsNoDisparo = golsNoDisparo;
  ti.favoritoOk = oddFav != null && oddFav <= TRES_IND_FAV_MAX;
  ti.alerta = ti.favoritoOk;                       // qualquer minuto do 1T
  ti.mais2 = ti.favoritoOk && terceiro <= TRES_IND_MIN_MAX;
  ti.motivoSemAlerta = ti.favoritoOk ? null : 'favorito acima de 1,6';
  ti.resumo = escolhidos.map(([k, m]) => `${TRES_IND_LABEL[k] || k} ${m}'`).join(' · ');
  ti.mercadoLimite = golsNoDisparo === 0 ? 'Over 0,5 Limite (jogo todo)' : 'Over 1,5 Limite (jogo todo)';
  ti.oddLimite = oddJustaTresIndMais1(golsNoDisparo, terceiro);
  ti.mercadoMais2 = golsNoDisparo === 0 ? 'Over 1,5 (jogo todo)' : 'Over 2,5 (jogo todo)';
  ti.oddMais2 = ti.mais2 ? oddJustaTresInd(golsNoDisparo, terceiro) : null;
  console.log(`[3 indicadores] ${jogoId} → ${ti.resumo} · fav ${oddFav} · ${golsNoDisparo} gol(s) · ${ti.alerta ? 'ALERTA' + (ti.mais2 ? ' (+2 gols também)' : ' (só Limite)') : 'só observador (' + ti.motivoSemAlerta + ')'}`);

  if (ti.favoritoOk && terceiro > ALERTA_CORTE_MIN) { // 26/11 (v96): 3º disparo depois do min 25 não alerta mais
    ti.alerta = false; ti.mais2 = false; ti.foraDoCorte = true;
    ti.motivoSemAlerta = `3º disparo depois do min ${ALERTA_CORTE_MIN}`;
    return;
  }

  if (!ti.alerta) {
    // 09/11 — favorito acima de 1,6: até o min 15 sobe na hora; depois, só se chegar ao intervalo sem gol
    const mercLim = golsNoDisparo === 0 ? 'Over 0,5 Limite' : 'Over 1,5 Limite';
    const mercM2 = golsNoDisparo === 0 ? 'Over 1,5' : 'Over 2,5';
    const mercHT = golsNoDisparo === 0 ? 'Over 0,5 HT' : 'Over 1,5 HT';
    ti.mercadosAlto = { ht: mercHT, lim: mercLim, m2: mercM2 };
    if (oddFav != null && terceiro <= TRES_IND_CORTE_SOBE) {
      const o = (TRES_IND_FAV_ALTO[golsNoDisparo] || {}).f1_15;
      ti.sobe = true;
      ti.sobeMotivo = 'ate15';
      ti.oddsAlto = o ? { ...o } : {};
    }
    // 17/11 — fav >1,6 + Ambas Marcam xG / Felipe Over 1,5: alerta no Telegram com odd mínima do minuto
    // 26/11 (v96): alerta '3 Indicadores + estratégia (fav > 1,6)' removido do Telegram (alertaTresIndFavAltoEstr não é mais chamado)
    return;
  }

  const placar = `${golsCasa}x${golsFora}`;
  const baseRegistro = {
    jogoId, jogo: `${jogo.mandante} x ${jogo.visitante}`, data: hoje,
    indicadores: escolhidos.map(([k, m]) => ({ indicador: k, minuto: m })),
    minutoBatido: terceiro, placarNoMomento: placar, oddFavorito: oddFav,
    status: 'pendente',
  };
  // Entrada 1 — Gol Limite (+1 gol), sempre
  validacaoNovosIndicadores.push({
    ...baseRegistro, tipo: 'tres_indicadores', caso: 'tres_indicadores',
    bucket: golsNoDisparo === 0 ? '05' : '15', mercado: ti.mercadoLimite,
    oddJusta: ti.oddLimite, golsNecessarios: 1,
  });
  ti.index = validacaoNovosIndicadores.length - 1;
  // Entrada 2 — +2 gols, só com 3º disparo até o min 35
  if (ti.mais2) {
    validacaoNovosIndicadores.push({
      ...baseRegistro, tipo: 'tres_indicadores_mais2', caso: 'tres_indicadores_mais2',
      bucket: golsNoDisparo === 0 ? '15' : '25', mercado: ti.mercadoMais2,
      oddJusta: ti.oddMais2, golsNecessarios: 2,
    });
    ti.indexMais2 = validacaoNovosIndicadores.length - 1;
  }
  salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);

  await aguardarConfiabilidade(jogoId, estado, jogo); // 16/11
  const fmt = (o) => o.toFixed(2).replace('.', ',');
  const strats = getEstrategiasKeys(jogo, hoje);
  const partes = [
    '🔥 3 INDICADORES 🔥',
    `⚽ <b>${nomesComOdd(jogo)}</b>`,
    `⏱ ${terceiro}' · 📊 ${placar}`,
    '─────────────────',
    ...escolhidos.map(([k, m]) => `• ${TRES_IND_LABEL[k] || k} — ${m}'`),
    strats.length ? strats.map(k => STRAT_DISPLAY[k] || k).join(' · ') : null,
    `➜ ENTRAR 1: ${ti.mercadoLimite}`,
    ti.mais2 ? `➜ ENTRAR 2: ${ti.mercadoMais2} (+2 gols)` : null,
  ];
  const cbConf = blocoConfiabilidadeMsg(estado); // 16/11
  if (cbConf) partes.push('─────────────────', cbConf);
  const texto = partes.filter(Boolean).join('\n') + linksExchanges(jogo.urls_exchanges || {});
  ti.msgIds = await sendTelegramOficial(texto);
}

// ── ITEM 5 — green/red dos 2 alertas novos (no fim do jogo) ─────────────
// Mesma lógica do Caso B: GREEN se o total de gols no FT (tempo normal)
// for maior que o total no momento do alerta.
async function confirmarNovosAlertasNoFim(jogo, estado) {
  let golsCasaFT = parseInt(jogo.gols_casa) || 0;
  let golsForaFT = parseInt(jogo.gols_fora) || 0;
  if (estado.placarTempoNormal) {
    const [pc, pf] = estado.placarTempoNormal.split('x').map(Number);
    if (!isNaN(pc) && !isNaN(pf)) { golsCasaFT = pc; golsForaFT = pf; }
  }
  const placarFT = `${golsCasaFT}x${golsForaFT}`;

  const fechar = (index) => {
    if (index == null) return null;
    const registro = validacaoNovosIndicadores[index];
    if (!registro || registro.status !== 'pendente') return null;
    const [baseCasa, baseFora] = registro.placarNoMomento.split('x').map(Number);
    const golsDepois = (golsCasaFT + golsForaFT) - (baseCasa + baseFora);
    const green = golsDepois >= (registro.golsNecessarios || 1);
    registro.status = green ? 'green' : 'red';
    registro.ftFinal = placarFT;
    registro.golsDepois = golsDepois;
    return registro;
  };

  // Reforço Caso B + chutes
  const rReforco = fechar(estado.reforcoChutes?.index);
  // 3 Indicadores — Limite e (se houver) +2 gols, numa mensagem só
  const rLimite = fechar(estado.tresInd?.index);
  const rMais2 = fechar(estado.tresInd?.indexMais2);
  const rFA1 = fechar(estado.tresInd?.indexFA1);   // 17/11 — fav >1,6 + estratégia
  const rFA2 = fechar(estado.tresInd?.indexFA2);
  if (rReforco || rLimite || rMais2 || rFA1 || rFA2) salvarArquivo(VALIDACAO_FILE, validacaoNovosIndicadores);

  const emo = (r) => r.status === 'green' ? '✅ GREEN' : '❌ RED';
  if (rReforco) {
    const texto = `${emo(rReforco)} — 💪 Reforço Caso B + chutes\n⚽ ${rReforco.jogo}\n⏱ ${rReforco.minutoBatido}' · 📊 ${rReforco.placarNoMomento} → FT: ${placarFT}\n➜ Mercado: ${rReforco.mercado}`;
    await sendTelegramOficial(texto).catch(() => {});
  }
  if (rFA1 || rFA2) {
    const ref = rFA1 || rFA2;
    const linhasFA = [
      `🔥 3 Indicadores + estratégia (favorito acima de 1,6)`,
      `⚽ ${ref.jogo}`,
      `⏱ ${ref.minutoBatido}' · 📊 ${ref.placarNoMomento} → FT: ${placarFT}`,
    ];
    if (rFA1) linhasFA.push(`${emo(rFA1)} — ${rFA1.mercado}`);
    if (rFA2) linhasFA.push(`${emo(rFA2)} — ${rFA2.mercado}`);
    await sendTelegramOficial(linhasFA.join('\n')).catch(() => {});
  }
  if (rLimite || rMais2) {
    const ref = rLimite || rMais2;
    const linhas = [
      `🔥 3 Indicadores`,
      `⚽ ${ref.jogo}`,
      `⏱ ${ref.minutoBatido}' · 📊 ${ref.placarNoMomento} → FT: ${placarFT}`,
    ];
    if (rLimite) linhas.push(`${emo(rLimite)} — Entrada 1: ${rLimite.mercado}`);
    if (rMais2) linhas.push(`${emo(rMais2)} — Entrada 2: ${rMais2.mercado} (+2 gols)`);
    await sendTelegramOficial(linhas.join('\n')).catch(() => {});
  }
}

// ── ITEM 4 — Tendência de escanteios (observador + alerta Telegram desde 16/10) ──────
// Raio + 2 escanteios do favorito, ambos até o min10, jogo 0x0 no
// momento, favorito <=1,7. Estudo 23/09, n=1.116.
async function processarTendenciaCantos(jogo, estado) {
  if (estado.tendenciaCantos || estado.tendenciaCantosDescartada) return;
  if (estado.passouHT) return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (!tempoNum || jogo.tempo === 'Intervalo') return;
  if (tempoNum > 15) { estado.tendenciaCantosDescartada = true; return; }

  const oddFav = oddFavoritoDoJogo(jogo);
  if (oddFav == null || oddFav > 1.7) { estado.tendenciaCantosDescartada = true; return; }
  const fav = getFavorito(jogo);

  const eventos = jogo.eventos || [];
  const raios = eventos.filter(e => e.tipo_evento === 'raio' && e.lado === fav && e.minuto <= 10).sort((a, b) => a.minuto - b.minuto);
  const cantos = eventos.filter(e => e.tipo_evento === 'escanteio' && e.lado === fav && e.minuto <= 10).sort((a, b) => a.minuto - b.minuto);
  if (!raios.length || cantos.length < 2) return;

  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  if (golsCasa + golsFora > 0) { estado.tendenciaCantosDescartada = true; return; }

  estado.tendenciaCantos = { minuto: Math.max(raios[0].minuto, cantos[1].minuto) };

  // 16/10 — vira alerta oficial (uma vez por jogo)
  const nomeFav = fav === 'casa' ? jogo.mandante : jogo.visitante;
  const texto = [
    '🚩 TENDÊNCIA DE ESCANTEIOS 🚩',
    `⚽ <b>${nomesComOdd(jogo)}</b>`,
    `⏱ ${estado.tendenciaCantos.minuto}' · 📊 0x0`,
    '─────────────────',
    `Raio + 2 escanteios do favorito (${nomeFav}) até o ${estado.tendenciaCantos.minuto}'`,
    '➜ +3 cantos até o fim do HT — odd justa 1,33 (75%)',
    '➜ 6+ cantos no jogo todo — odd justa 1,02 (98%)',
    '➜ 8+ cantos no jogo todo — odd justa 1,11 (90%)',
  ].join('\n');
  const linksTC = linksExchanges(jogo.urls_exchanges || {});
  estado.tendenciaCantos.textoBase = texto;     // v101 — guardado pra editar no HT e no FT
  estado.tendenciaCantos.links = linksTC;
  estado.tendenciaCantos.msgIds = await sendTelegramOficial(texto + linksTC);
}

// 04/12 (v101) — Tendência de escanteios: no intervalo e no fim do jogo a mensagem é editada com o placar e o total de escanteios (os dois times).
function contarCantosTotal(jogo) {
  return (jogo.eventos || []).filter(e => e.tipo_evento === 'escanteio').length;
}
async function atualizarTendenciaCantos(jogo, estado, fase, placarTxt) {
  const tc = estado && estado.tendenciaCantos;
  if (!tc || !tc.msgIds || !tc.textoBase) return;
  const n = contarCantosTotal(jogo);
  if (fase === 'ht') tc.linhaHT = `⏸ HT: 📊 ${placarTxt} · 🚩 ${n} escanteios`;
  else if (fase === 'ft') tc.linhaFT = `🏁 FT: 📊 ${placarTxt} · 🚩 ${n} escanteios`;
  const linhas = [tc.linhaHT, tc.linhaFT].filter(Boolean);
  if (!linhas.length) return;
  await editTelegram(tc.msgIds, tc.textoBase + '\n─────────────────\n' + linhas.join('\n') + (tc.links || ''));
}


// ── 19/11 — 🔵 BACK FAVORITO CLAUDINHO (validação) ───────────────────────────────────
// Estudo 19/11 (34 mil jogos, abr–nov/2026, 552 jogos no filtro): aos 20' em 0x0, favorito com odd inicial
// ACIMA de 1,30 e chutes do favorito (no gol + fora + bloqueado + trave, até o min 20) 5 ou mais a mais que o
// adversário. Mercados: favorito vence · dupla chance (fav não perde) · Over 0,5 · Over 1,5 · Over 2,5 (jogo todo).
// Odds justas por faixa do favorito; mínima = justa +5%. Pré-jogo sozinho não tem edge — alerta só para validar.
const CLAUDINHO_FILE = path.join(DATA_DIR, 'validacao_claudinho.json');
let validacaoClaudinho = lerArquivo(CLAUDINHO_FILE, []);
const CLAUDINHO_MIN_CHUTES = 5;
const CLAUDINHO_FAIXAS = [
  { ate: 1.6,  rot: '1,31–1,60', n: 170, win: [68.8, 1.45, 1.53], dc: [88.8, 1.13, 1.18], o05: [94.1, 1.06, 1.12], o15: [74.1, 1.35, 1.42], o25: [47.1, 2.12, 2.23] },
  { ate: 2.0,  rot: '1,61–2,00', n: 213, win: [59.6, 1.68, 1.76], dc: [85.0, 1.18, 1.24], o05: [90.1, 1.11, 1.16], o15: [68.1, 1.47, 1.54], o25: [46.5, 2.15, 2.26] },
  { ate: 99,   rot: 'acima de 2,00', n: 169, win: [47.3, 2.11, 2.22], dc: [72.2, 1.39, 1.45], o05: [88.8, 1.13, 1.18], o15: [62.7, 1.59, 1.67], o25: [33.7, 2.96, 3.11] },
];
const CLAUDINHO_TIPOS_CHUTE = ['chute_no_gol', 'chute_para_fora', 'chute_bloqueado', 'chute_na_trave'];

async function processarBackFavClaudinho(jogo, estado, jogoId, hoje) {
  if (estado.claudinho || estado.claudinhoDescartado) return;
  if (estado.passouHT) return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (!tempoNum || jogo.tempo === 'Intervalo') return;
  if (tempoNum < 20) return;
  if (tempoNum > 23) { estado.claudinhoDescartado = true; return; }   // não viu o min 20 a tempo
  const golsCasa = parseInt(jogo.gols_casa) || 0, golsFora = parseInt(jogo.gols_fora) || 0;
  if (golsCasa + golsFora > 0) { estado.claudinhoDescartado = true; return; }
  const oddFav = oddFavoritoDoJogo(jogo);
  if (oddFav == null || oddFav <= 1.3) { estado.claudinhoDescartado = true; return; }
  const fav = getFavorito(jogo), opo = ladoOposto(fav);
  const ev = jogo.eventos || [];
  const chutes = (lado) => ev.filter(e => CLAUDINHO_TIPOS_CHUTE.includes(e.tipo_evento) && e.lado === lado && e.minuto <= 20).length;
  const cf = chutes(fav), co = chutes(opo), dif = cf - co;
  if (dif < CLAUDINHO_MIN_CHUTES) { estado.claudinhoDescartado = true; return; }

  const faixa = CLAUDINHO_FAIXAS.find(f => oddFav <= f.ate);
  const nomeFav = fav === 'casa' ? jogo.mandante : jogo.visitante;
  const fm = (v) => v.toFixed(2).replace('.', ',');
  const lin = (rot, a) => `• ${rot}: justa <b>${fm(a[1])}</b> · mínima <b>${fm(a[2])}</b> (${String(a[0]).replace('.', ',')}%)`;
  await aguardarConfiabilidade(jogoId, estado, jogo);
  const partes = [
    '👾 BACK FAVORITO CLAUDINHO 👾',
    `⚽ <b>${nomesComOdd(jogo)}</b>`,
    `⏱ 20' · 📊 0x0`,
    '─────────────────',
    `Favorito: <b>${nomeFav}</b> (odd ${fm(oddFav)}) · chutes até o 20': ${cf} x ${co} (+${dif})`,
    `📐 Odds justas — faixa ${faixa.rot} (base ${faixa.n} jogos):`,
    lin('Favorito vence', faixa.win),
    lin('Dupla chance (fav não perde)', faixa.dc),
    lin('Over 0,5 gol (jogo todo)', faixa.o05),
    lin('Over 1,5 gols (jogo todo)', faixa.o15),
    lin('Over 2,5 gols (jogo todo)', faixa.o25),
    'só entra se a odd da corretora for igual ou maior que a mínima',
    '⚠️ Em validação — pré-jogo sozinho não dá edge; registrar a odd real da corretora',
  ];
  const cbConf = blocoConfiabilidadeMsg(estado);
  if (cbConf) partes.push('─────────────────', cbConf);
  const texto = partes.filter(Boolean).join('\n') + linksExchanges(jogo.urls_exchanges || {});
  const ids = await sendTelegramOficial(texto);
  validacaoClaudinho.push({
    jogoId, jogo: `${jogo.mandante} x ${jogo.visitante}`, data: hoje, fav, nomeFav, oddFav,
    chutesFav: cf, chutesOpo: co, minuto: tempoNum, faixa: faixa.rot, status: 'pendente',
  });
  salvarArquivo(CLAUDINHO_FILE, validacaoClaudinho);
  estado.claudinho = { index: validacaoClaudinho.length - 1, msgIds: ids };
  console.log(`[claudinho] ${jogoId} → fav ${nomeFav} ${oddFav} · chutes ${cf}x${co} · faixa ${faixa.rot}`);
}

async function confirmarClaudinhoNoFim(jogo, estado) {
  const idx = estado.claudinho?.index;
  if (idx == null) return;
  const r = validacaoClaudinho[idx];
  if (!r || r.status !== 'pendente') return;
  let gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
  if (estado.placarTempoNormal) {
    const [pc, pf] = estado.placarTempoNormal.split('x').map(Number);
    if (!isNaN(pc) && !isNaN(pf)) { gc = pc; gf = pf; }
  }
  const gFav = r.fav === 'casa' ? gc : gf, gOpo = r.fav === 'casa' ? gf : gc, tot = gc + gf;
  r.res = { win: gFav > gOpo, dc: gFav >= gOpo, o05: tot >= 1, o15: tot >= 2, o25: tot >= 3 };
  r.ftFinal = `${gc}x${gf}`; r.status = 'resolvido';
  salvarArquivo(CLAUDINHO_FILE, validacaoClaudinho);
  const e = (b) => b ? '✅' : '❌';
  const texto = [
    '👾 BACK FAVORITO CLAUDINHO — resultado',
    `⚽ ${r.jogo}`,
    `⏱ ${r.minuto}' · 📊 0x0 → FT: ${r.ftFinal} · fav ${r.nomeFav} (${String(r.oddFav.toFixed(2)).replace('.', ',')})`,
    `${e(r.res.win)} Favorito vence · ${e(r.res.dc)} Dupla chance · ${e(r.res.o05)} Over 0,5 · ${e(r.res.o15)} Over 1,5 · ${e(r.res.o25)} Over 2,5`,
  ].join('\n');
  await sendTelegramOficial(texto).catch(() => {});
}


// ── 26/11 (v96) — 📈 OVER 2,5 EM JOGO COM ODD DE FECHAMENTO < 1,49 ────────────────────────────
// Estudo 26/11 (2.580 jogos com Over 2,5 < 1,49): 0x0 aos 10' → Over 2,5 sai em 67,5% (justa 1,48 · mínima 1,56);
// 0x0 aos 20' → 60,2% (justa 1,66 · mínima 1,74). Com 1 gol a justa é ~1,15–1,20 (a odd ao vivo quase nunca paga).
// Alerta 1: quando o jogo começa (até o min 5) e o Over 2,5 de fechamento está abaixo de 1,49.
// Alertas 2 e 3 (liga/desliga em OVER25_FECH_AVISOS_10_20): aos 10' e aos 20', se segue 0x0, com a odd mínima do minuto.
const OVER25_FECH_MAX = 1.49;
const OVER25_FECH_MIN_10 = 1.56;
const OVER25_FECH_MIN_20 = 1.74;
const OVER25_FECH_AVISOS_10_20 = true;
// 04/12 (v101) — alertas do Over 2,5 de fechamento (início, 10' e 20' + fechamento GREEN/RED) DESLIGADOS a pedido do Luis.
// Ficam só os alertas de estratégia. A lista pré-jogo "Over 2,5 < 1,49" do observador continua.
const OVER25_FECH_ATIVO = false;

async function processarOver25Fechamento(jogo, estado, jogoId, hoje) {
  if (!OVER25_FECH_ATIVO) return; // v101 — desligado
  if (estado.over25FechDescartado) return;
  if (estado.passouHT || jogo.tempo === 'Intervalo' || jogo.tempo === 'Encerrado') return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (!tempoNum) return;
  const golsCasa = parseInt(jogo.gols_casa) || 0, golsFora = parseInt(jogo.gols_fora) || 0;
  const total = golsCasa + golsFora;
  const f = (o) => Number(o).toFixed(2).replace('.', ',');

  if (!estado.over25Fech) {
    if (tempoNum > 5) { estado.over25FechDescartado = true; return; } // só quem o server viu começar
    if (total > 0) { estado.over25FechDescartado = true; return; }
    await aguardarConfiabilidade(jogoId, estado, jogo);
    const o25 = estado.oddsMercado ? Number(estado.oddsMercado.over25) : NaN;
    if (!isFinite(o25) || o25 <= 1) return;                       // odd ainda não chegou: tenta no próximo ciclo (até o min 5)
    if (o25 >= OVER25_FECH_MAX) { estado.over25FechDescartado = true; return; }
    const partes = [
      '📈 OVER 2,5 — ODD DE FECHAMENTO ABAIXO DE 1,49',
      `⚽ <b>${nomesComOdd(jogo)}</b>`,
      `⏱ ${tempoNum}' · 📊 ${golsCasa}x${golsFora}`,
      '─────────────────',
      `Over 2,5 de fechamento: ${f(o25)}`,
      '➜ Acompanhar ao vivo — Over 2,5 (jogo todo) só se segue 0x0 e a odd for:',
      `• aos 10': ≥ ${f(OVER25_FECH_MIN_10)}`,
      `• aos 20': ≥ ${f(OVER25_FECH_MIN_20)}`,
    ];
    const cb = blocoConfiabilidadeMsg(estado);
    if (cb) partes.push('─────────────────', cb);
    const texto = partes.filter(Boolean).join('\n') + linksExchanges(jogo.urls_exchanges || {});
    estado.over25Fech = { odd: o25, avisos: {}, avisoIds: {}, avisoTextos: {}, textoInicio: texto, msgIds: await sendTelegramOficial(texto) };
    console.log(`[over 2,5 fechamento] ${jogoId} → ${f(o25)} · alerta de início enviado`);
    return;
  }

  if (!OVER25_FECH_AVISOS_10_20) return;
  const of = estado.over25Fech;
  const avisa = async (min, minimaOdd) => {
    if (of.avisos[min] || total !== 0) return;
    if (tempoNum < min || tempoNum > min + 3) return;
    of.avisos[min] = true;
    const texto = [
      `📈 OVER 2,5 — ${min}' · 0x0`,
      `⚽ <b>${nomesComOdd(jogo)}</b>`,
      `➜ Over 2,5 (jogo todo): entrar só com odd ≥ ${f(minimaOdd)} (fechamento ${f(of.odd)})`,
    ].join('\n') + linksExchanges(jogo.urls_exchanges || {});
    of.avisoTextos = of.avisoTextos || {}; of.avisoIds = of.avisoIds || {};
    of.avisoTextos[min] = texto;
    of.avisoIds[min] = await sendTelegramOficial(texto);
    console.log(`[over 2,5 fechamento] ${jogoId} → aviso do min ${min}`);
  };
  await avisa(10, OVER25_FECH_MIN_10);
  await avisa(20, OVER25_FECH_MIN_20);
}

function tendenciaCantosHTML(estado) {
  const tc = estado.tendenciaCantos;
  if (!tc) return '';
  return `<div class="obs-linha" style="margin-top:8px;background:#101012;border-radius:8px;padding:6px 10px;font-size:12px;color:#9a9a96;">
    🚩 <b>Tendência de escanteios</b> (raio + 2 cantos do favorito até o ${tc.minuto}')<br>
    +3 cantos até o fim do HT: <b>1,33</b> (75%)<br>
    6+ cantos no jogo todo: <b>1,02</b> (98%)<br>
    8+ cantos no jogo todo: <b>1,11</b> (90%)${(() => {
      // v101 — placar e escanteios ao vivo + HT/FT quando já passaram
      const jg = estado.jogo || {};
      const gc = parseInt(jg.gols_casa) || 0, gf = parseInt(jg.gols_fora) || 0;
      const tmp = jg.tempo === 'Intervalo' ? 'Intervalo' : (jg.tempo === 'Encerrado' ? 'Encerrado' : (jg.tempo ? jg.tempo + "'" : ''));
      let h = `<br>⏱ ${tmp} · 📊 ${gc}x${gf} · 🚩 <b>${contarCantosTotal(jg)}</b> escanteios (ao vivo)`;
      if (tc.linhaHT) h += `<br>${tc.linhaHT}`;
      if (tc.linhaFT) h += `<br>${tc.linhaFT}`;
      return h;
    })()}
  </div>`;
}

// ── 15/10 — Padrão Min10 (só observador, sem Telegram) ───────────────
// Estudo 15/10 (base 29 mil jogos, 22.508 jogos 0x0 aos 10 min, regras
// escolhidas até 31/05 e validadas de 01/06 em diante). Avalia UMA vez,
// quando o relógio passa do min 10 (minuto 10 completo), com o jogo 0x0
// ao fim do min 10. Só usa informação até o min 10.
//  Bloco ≥1 gol : 1.800 jogos · gol no jogo 95,2% (odd justa 1,05) ·
//                 Over 0,5 HT 70,6% (1,42)
//  Bloco ≥2 gols: 2.397 jogos · +2 gols no jogo 79,3% (odd justa 1,26) ·
//                 Over 0,5 HT 69,7% (1,43)
//  Se seguir 0x0 até o min 20 (união, 1.932 jogos): Over 0,5 HT 57,9% (1,73),
//                 gol no jogo 92,9% (1,08), +2 gols 73,1% (1,37)
// "Favorito" = menor odd inicial; "azarão" = o outro. Momentum em valor
// absoluto, minutos 1 a 10. Chutes = no gol + para fora + bloqueado + trave.
function calcularPadraoMin10(jogo) {
  const oc = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa);
  const of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora);
  if (!isFinite(oc) || !isFinite(of_)) return null;
  const fav = oc <= of_ ? 'casa' : 'fora';
  const azr = fav === 'casa' ? 'fora' : 'casa';
  const favodd = Math.min(oc, of_);

  const abs = (x) => Math.abs(parseFloat(x) || 0);
  const mom = (jogo.momentum || []).filter(m => m.minuto >= 1 && m.minuto <= 10);
  let msum = 0, fMax = 0, uMax = 0;
  for (const m of mom) {
    const c = abs(m.valor_casa), f = abs(m.valor_fora);
    msum += c + f;
    const vf = fav === 'casa' ? c : f, vu = fav === 'casa' ? f : c;
    if (vf > fMax) fMax = vf;
    if (vu > uMax) uMax = vu;
  }
  const ev = (jogo.eventos || []).filter(e => e.minuto >= 1 && e.minuto <= 10);
  const SHOTS = ['chute_no_gol', 'chute_para_fora', 'chute_bloqueado', 'chute_na_trave'];
  const cnt = (lado, tipos) => ev.filter(e => e.lado === lado && tipos.includes(e.tipo_evento)).length;
  const fCor = cnt(fav, ['escanteio']), uCor = cnt(azr, ['escanteio']);
  const fSh = cnt(fav, SHOTS), uSh = cnt(azr, SHOTS);
  const cor = fCor + uCor, sh = fSh + uSh;

  const regrasUm = [];
  if (of_ >= 6.5 && fMax >= 237) regrasUm.push('visitante ≥6,5 + pico do fav ≥237');
  if (of_ >= 6.5 && fCor >= 2) regrasUm.push('visitante ≥6,5 + fav ≥2 cantos');
  if (of_ >= 6.5 && msum >= 819) regrasUm.push('visitante ≥6,5 + momentum total ≥819');
  if (favodd <= 1.6 && uMax >= 204) regrasUm.push('fav ≤1,6 + pico do azarão ≥204');
  if (favodd <= 1.6 && uSh >= 2) regrasUm.push('fav ≤1,6 + azarão ≥2 chutes');

  const regrasDois = [];
  if (favodd <= 1.6 && uSh >= 2) regrasDois.push('fav ≤1,6 + azarão ≥2 chutes');
  if (favodd <= 1.6 && fCor >= 2) regrasDois.push('fav ≤1,6 + fav ≥2 cantos');
  if (favodd <= 1.6 && sh >= 3) regrasDois.push('fav ≤1,6 + ≥3 chutes');
  if (favodd <= 1.6 && uMax >= 204) regrasDois.push('fav ≤1,6 + pico do azarão ≥204');
  if (of_ >= 6.5 && cor >= 2) regrasDois.push('visitante ≥6,5 + ≥2 cantos');

  return {
    bloco1: regrasUm.length > 0, bloco2: regrasDois.length > 0,
    regrasUm, regrasDois,
    feats: { favodd, of: of_, msum: Math.round(msum), fMax, uMax, fCor, uCor, fSh, uSh, cor, sh },
  };
}

function processarPadraoMin10(jogo, estado, jogoId) {
  if (estado.padraoMin10Descartado) return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (jogo.tempo === 'Intervalo' || estado.passouHT) { if (!estado.padraoMin10) estado.padraoMin10Descartado = true; return; }

  // 1) avaliação única, quando o relógio passa do min 10
  if (!estado.padraoMin10) {
    if (tempoNum < 11) return;                                   // espera o min 10 fechar
    if (tempoNum > 16) { estado.padraoMin10Descartado = true; return; } // chegou tarde demais
    const golsAte10 = (jogo.eventos || []).filter(e => e.tipo_evento === 'gol' && e.minuto <= 10).length;
    if (golsAte10 > 0) { estado.padraoMin10Descartado = true; return; }  // tem que estar 0x0 no min 10
    const r = calcularPadraoMin10(jogo);
    if (!r || (!r.bloco1 && !r.bloco2)) { estado.padraoMin10Descartado = true; return; }
    estado.padraoMin10 = r;
    console.log(`[padrão min10] ${jogoId} → bloco1=${r.bloco1} bloco2=${r.bloco2} · ${JSON.stringify(r.feats)}`);
    if (r.bloco1) registrarObservacao(jogoId, jogo, 'padrao_min10_gol', 10, 'Gol no jogo (Over 0,5 Limite)', '1,05', estado);
    if (r.bloco2) registrarObservacao(jogoId, jogo, 'padrao_min10_mais2', 10, '+2 gols no jogo (Over 1,5 Limite)', '1,26', estado);
  }

  // 2) entrada do min 20: segue 0x0 depois dos 20 min (anota pro histórico)
  const pm = estado.padraoMin10;
  if (pm && !pm.min20 && tempoNum >= 20 && tempoNum <= 24) {
    const gols = (parseInt(jogo.gols_casa) || 0) + (parseInt(jogo.gols_fora) || 0);
    if (gols === 0) {
      pm.min20 = true;
      registrarObservacao(jogoId, jogo, 'padrao_min10_entrada20', 20, 'Over 0,5 HT (segue 0x0 no min 20)', '1,73', estado);
    }
  }
}

function padraoMin10HTML(estado) {
  const pm = estado.padraoMin10;
  if (!pm) return '';
  const jogo = estado.jogo || {};
  const tempoNum = parseInt(jogo.tempo) || 0;
  const gols = (parseInt(jogo.gols_casa) || 0) + (parseInt(jogo.gols_fora) || 0);
  const f = pm.feats;
  const linhas = [];
  if (pm.bloco1) linhas.push(`<b>Bloco ≥1 gol</b> — gol no jogo (Over 0,5 Limite): <b>1,05</b> (95%) · Over 0,5 HT <b>1,42</b> (71%)<br><span style="opacity:.75;">${pm.regrasUm.join(' · ')}</span>`);
  if (pm.bloco2) linhas.push(`<b>Bloco ≥2 gols</b> — +2 gols no jogo (Over 1,5 Limite): <b>1,26</b> (79%) · Over 0,5 HT <b>1,43</b> (70%)<br><span style="opacity:.75;">${pm.regrasDois.join(' · ')}</span>`);
  let ent20 = '';
  if (!jogo.tempo || jogo.tempo === 'Intervalo' || estado.passouHT) {
    ent20 = '';
  } else if (tempoNum >= 20 && gols === 0) {
    ent20 = `<div style="margin-top:6px;color:#f0b429;"><b>Segue 0x0 no ${tempoNum}'</b> — entrada do min 20: Over 0,5 HT <b>1,73</b> (58%) · gol no jogo <b>1,08</b> (93%) · +2 gols <b>1,37</b> (73%)</div>`;
  } else if (tempoNum < 20 && gols === 0) {
    ent20 = `<div style="margin-top:6px;opacity:.75;">Se seguir 0x0 até o 20': Over 0,5 HT 1,73 (58%) · gol no jogo 1,08 (93%) · +2 gols 1,37 (73%)</div>`;
  }
  return `<div class="obs-linha" style="margin-top:8px;background:#101012;border-radius:8px;padding:6px 10px;font-size:12px;color:#9a9a96;">
    📐 <b>Padrão Min10</b> (0x0 aos 10') — fav ${f.favodd.toFixed(2)} · visitante ${f.of.toFixed(2)} · momentum total ${f.msum}<br>
    ${linhas.join('<br>')}
    ${ent20}
  </div>`;
}

const REGRAS_ODDS_JUSTAS = {
  favorito_ht_gonza: {
    geral: { n:2848, over05HT:0.7626, over15HT:0.4129, over05:0.9554, over15:0.8153, over25:0.6225, over35:0.3789 },
    ht0: { n:676, over05:0.8121, over15:0.4778, over25:0.2263, over35:0.0754 },
    ht1: { n:996, over05:1.0, over15:0.8263, over25:0.5341, over35:0.254 },
    ht2: { n:1176, over05:1.0, over15:1.0, over25:0.9252, over35:0.659 },
  },
  back_gonza_xg: {
    geral: { n:1518, over05HT:0.7661, over15HT:0.419, over05:0.9578, over15:0.8195, over25:0.6173, over35:0.3834 },
    ht0: { n:355, over05:0.8197, over15:0.493, over25:0.2, over35:0.0761 },
    ht1: { n:527, over05:1.0, over15:0.8216, over25:0.5332, over35:0.2543 },
    ht2: { n:636, over05:1.0, over15:1.0, over25:0.9198, over35:0.6619 },
  },
  lay_away_manu: {
    geral: { n:1145, over05HT:0.7546, over15HT:0.3895, over05:0.9581, over15:0.8105, over25:0.5974, over35:0.3616 },
    ht0: { n:281, over05:0.8292, over15:0.5125, over25:0.1993, over35:0.0641 },
    ht1: { n:418, over05:1.0, over15:0.8086, over25:0.512, over35:0.2153 },
    ht2: { n:446, over05:1.0, over15:1.0, over25:0.9283, over35:0.6861 },
  },
  lay_manu4: {
    geral: { n:493, over05HT:0.7748, over15HT:0.3996, over05:0.9615, over15:0.8377, over25:0.6308, over35:0.3834 },
    ht0: { n:111, over05:0.8288, over15:0.5766, over25:0.2613, over35:0.0631 },
    ht1: { n:185, over05:1.0, over15:0.8216, over25:0.5297, over35:0.2108 },
    ht2: { n:197, over05:1.0, over15:1.0, over25:0.934, over35:0.7259 },
  },
  felipe_over15: {
    geral: { n:2265, over05HT:0.721, over15HT:0.3762, over05:0.9435, over15:0.7965, over25:0.5753, over35:0.3426 },
    ht0: { n:632, over05:0.7975, over15:0.4731, over25:0.1994, over35:0.0759 },
    ht1: { n:781, over05:1.0, over15:0.8361, over25:0.5288, over35:0.2292 },
    ht2: { n:852, over05:1.0, over15:1.0, over25:0.8967, over35:0.6444 },
  },
  ambas_marcam_xg: {
    geral: { n:2157, over05HT:0.7246, over15HT:0.3639, over05:0.9416, over15:0.7854, over25:0.5559, over35:0.3421 },
    ht0: { n:594, over05:0.7879, over15:0.4579, over25:0.1869, over35:0.0774 },
    ht1: { n:778, over05:1.0, over15:0.8188, over25:0.4987, over35:0.2249 },
    ht2: { n:785, over05:1.0, over15:1.0, over25:0.8917, over35:0.6586 },
  },
  over05: {
    geral: { n:794, over05HT:0.6612, over15HT:0.364, over05:0.9484, over15:0.7796, over25:0.5655, over35:0.3753 },
    ht0: { n:269, over05:0.8476, over15:0.513, over25:0.2528, over35:0.1301 },
    ht1: { n:236, over05:1.0, over15:0.8136, over25:0.4958, over35:0.2542 },
    ht2: { n:289, over05:1.0, over15:1.0, over25:0.9135, over35:0.7024 },
  },
  gol_no_final: {
    geral: { n:433, over05HT:0.6767, over15HT:0.3533, over05:0.9284, over15:0.7436, over25:0.515, over35:0.2933 },
    ht0: { n:140, over05:0.7786, over15:0.4429, over25:0.1786, over35:0.0857 },
    ht1: { n:140, over05:1.0, over15:0.7643, over25:0.4429, over35:0.2071 },
    ht2: { n:153, over05:1.0, over15:1.0, over25:0.8889, over35:0.5621 },
  },
  over05_ht: {
    geral: { n:398, over05HT:0.7513, over15HT:0.4447, over05:0.9623, over15:0.8492, over25:0.6608, over35:0.4598 },
    ht0: { n:99, over05:0.8485, over15:0.5354, over25:0.2727, over35:0.1212 },
    ht1: { n:122, over05:1.0, over15:0.8852, over25:0.582, over35:0.3033 },
    ht2: { n:177, over05:1.0, over15:1.0, over25:0.9322, over35:0.7571 },
  },
  over15_ia: {
    geral: { n:352, over05HT:0.7926, over15HT:0.446, over05:0.9659, over15:0.8466, over25:0.6506, over35:0.4659 },
    ht0: { n:73, over05:0.8356, over15:0.5479, over25:0.274, over35:0.1096 },
    ht1: { n:122, over05:1.0, over15:0.8279, over25:0.5328, over35:0.3197 },
    ht2: { n:157, over05:1.0, over15:1.0, over25:0.9172, over35:0.7452 },
  },
  ambas_marcam: {
    geral: { n:246, over05HT:0.7154, over15HT:0.4228, over05:0.9309, over15:0.8008, over25:0.6016, over35:0.4024 },
    ht0: { n:70, over05:0.7571, over15:0.4571, over25:0.2, over35:0.1143 },
    ht1: { n:72, over05:1.0, over15:0.8472, over25:0.5417, over35:0.2639 },
    ht2: { n:104, over05:1.0, over15:1.0, over25:0.9135, over35:0.6923 },
  },
  lay_0x1_ia: {
    geral: { n:579, over05HT:0.7789, over15HT:0.418, over05:0.9758, over15:0.8359, over25:0.6149, over35:0.4249 },
    ht0: { n:128, over05:0.8906, over15:0.5625, over25:0.2422, over35:0.1484 },
    ht1: { n:209, over05:1.0, over15:0.8134, over25:0.5024, over35:0.2727 },
    ht2: { n:242, over05:1.0, over15:1.0, over25:0.9091, over35:0.7025 },
  },
  lay_1x0_ia: {
    geral: { n:286, over05HT:0.7308, over15HT:0.3986, over05:0.9545, over15:0.8182, over25:0.6049, over35:0.4231 },
    ht0: { n:77, over05:0.8312, over15:0.5455, over25:0.2597, over35:0.1818 },
    ht1: { n:95, over05:1.0, over15:0.8211, over25:0.5053, over35:0.2526 },
    ht2: { n:114, over05:1.0, over15:1.0, over25:0.9211, over35:0.7281 },
  },
  lay_gol_visit: {
    geral: { n:487, over05HT:0.6612, over15HT:0.3142, over05:0.9302, over15:0.7351, over25:0.4784, over35:0.2793 },
    ht0: { n:165, over05:0.7939, over15:0.4303, over25:0.1697, over35:0.0667 },
    ht1: { n:169, over05:1.0, over15:0.7929, over25:0.426, over35:0.2071 },
    ht2: { n:153, over05:1.0, over15:1.0, over25:0.8693, over35:0.5882 },
  },
  lay_gol_mand: {
    geral: { n:216, over05HT:0.6991, over15HT:0.2917, over05:0.9306, over15:0.7639, over25:0.5093, over35:0.3194 },
    ht0: { n:65, over05:0.7692, over15:0.4308, over25:0.1692, over35:0.1077 },
    ht1: { n:88, over05:1.0, over15:0.8409, over25:0.4886, over35:0.2045 },
    ht2: { n:63, over05:1.0, over15:1.0, over25:0.8889, over35:0.6984 },
  },
};

function taxaEstrategia(stratKey, contexto, mercado) {
  const bloco = REGRAS_ODDS_JUSTAS[stratKey];
  if (!bloco || !bloco[contexto]) return null;
  const v = bloco[contexto][mercado];
  return (v == null) ? null : v;
}

function montarLinhasOdds(stratKey, is1T, golsCasa, golsFora, htTotal, overs) {
  const linhas = [];
  const bucket = getBucketDinamico(golsCasa, golsFora);
  const mercadoFT = `over${bucket}`;
  const labelFT = { '05':'Over 0,5', '15':'Over 1,5', '25':'Over 2,5', '35':'Over 3,5' }[bucket];

  const contexto = is1T ? 'geral' : (htTotal === 0 ? 'ht0' : (htTotal === 1 ? 'ht1' : 'ht2'));

  if (is1T) {
    const mercadoHT = bucket === '05' ? 'over05HT' : 'over15HT';
    const labelHT = bucket === '05' ? 'Over 0,5 HT' : 'Over 1,5 HT';
    const taxaEstHT = stratKey ? taxaEstrategia(stratKey, 'geral', mercadoHT) : null;
    const taxaJogoHT = overs ? overs[mercadoHT] : null;

    if (taxaEstHT != null) {
      linhas.push(`📈 Odd justa estratégia (${labelHT}, pré-live): ${(1/taxaEstHT).toFixed(2)}`);
    }
    if (taxaJogoHT != null) {
      const oddJogoHT = pctParaOdd(taxaJogoHT);
      if (oddJogoHT != null) {
        linhas.push(`📊 Odd justa do jogo (pré-live, ${labelHT}): ${oddJogoHT.toFixed(2)} (${taxaJogoHT.toFixed(0)}%)`);
      }
    }
    if (taxaEstHT != null && taxaJogoHT != null) {
      const media = (taxaEstHT + (taxaJogoHT/100)) / 2;
      linhas.push(`🎯 Odd justa combinada (${labelHT}): ${(1/media).toFixed(2)}`);
    }
  }

  // 17/11 — odd justa FT (Limite) pré-live removida dos alertas: a 📐 Mínimas dá a odd por linha, minuto e placar

  return linhas;
}

function registrarPendente(jogo, strat, tipo = 'pre') {
  const id    = Date.now() + Math.random();
  const hoje  = dataHoje();
  const entrada = {
    id, tipo,
    fixture_id: jogo.fixture_id || null,
    data: jogo.data?.slice(0,10) || hoje,
    hora: jogo.hora?.slice(0,5) || '00:00',
    jogo: `${jogo.mandante} x ${jogo.visitante}`,
    home: jogo.mandante,
    away: jogo.visitante,
    strat,
    odd_casa:  parseFloat(jogo.odd_atual_casa || jogo.odd_casa || 0) || null,
    odd_visit: parseFloat(jogo.odd_atual_fora || jogo.odd_fora || 0) || null,
    result: 'pendente',
    selecao_ia:          jogo.selecao_ia          || null,
    filtro:              jogo.filtros_partida      || null,
    estrategia_futats:   jogo.estrategias_partida  || null,
    cor_futats:          jogo.cores_estrategias_partida || null,
    urls:                jogo.urls_exchanges       || null,
  };
  const jaExiste = pendentes.some(p =>
    p.jogo === entrada.jogo && p.strat === strat &&
    p.data === entrada.data && p.tipo  === tipo
  );
  if (!jaExiste) {
    pendentes.push(entrada);
    salvarArquivo(PEND_FILE, pendentes);
  }
  return entrada;
}

function calcularResultado(strat, ftH, ftA, htH = 0, htA = 0) {
  const s   = strat.replace(/_live$|_pre$/, '');
  const tot = ftH + ftA;
  switch(s) {
    case 'lay_0x1_ia':           return (ftH === 0 && ftA === 1) ? 'red' : 'green';
    case 'lay_1x0_ia':           return (ftH === 1 && ftA === 0) ? 'red' : 'green';
    case 'lay_gol_visit':        return (ftA - ftH >= 4 && ftA > ftH) ? 'red' : 'green';
    case 'lay_gol_mand':         return (ftH - ftA >= 4 && ftH > ftA) ? 'red' : 'green';
    case 'favorito_ht_gonza':
    case 'lay_away_manu':
    case 'lay_manu4':            return ftA > ftH ? 'red' : 'green';
    case 'lay_xg':                return null;
    case 'back_fav_ht':
    case 'back_gonza_xg':        return ftH > ftA ? 'green' : 'red';
    case 'over05':               return (htH === 0 && htA === 0) ? (tot > 0 ? 'green' : 'red') : 'nao_entra';
    case 'over15_ia':
    case 'felipe_over15':        return tot > 1 ? 'green' : 'red';
    case 'over05_ht':            return tot > 0 ? 'green' : 'red';
    case 'over15_ht':            return tot > 1 ? 'green' : 'red';
    case 'ambas_marcam':
    case 'am_xg':                return (ftH > 0 && ftA > 0) ? 'green' : 'red';
    case 'ambas_marcam_xg':       return (ftH > 0 && ftA > 0) ? 'green' : 'red';
    case 'gol_no_final':         return (ftH + ftA) > (htH + htA) ? 'green' : 'red';
    default:                     return tot > 0 ? 'green' : 'red';
  }
}

const STRAT_DISPLAY = {
  gol_no_final:         '🤖 Gol no Final',
  over05_ht:            '🤖 Over 0.5 HT',
  over15_ht:            '🤖 Over 1.5 HT',
  over15_ia:            '🤖 Over 1.5',
  ambas_marcam:         '🤖 Ambas Marcam',
  lay_0x1_ia:           '🤖 Lay Resultado 0x1',
  lay_1x0_ia:           '🤖 Lay Resultado 1x0',
  lay_gol_visit:        '🤖 Lay Goleada Visitante',
  lay_gol_mand:         '🤖 Lay Goleada Mandante',
  favorito_ht_gonza:    '🔵 Favorito ht Gonza',
  felipe_over15:        '🟠 Felipe Over 1.5',
  lay_away_manu:        '⚪ Lay Away Manu',
  lay_manu4:            '⚪ Lay Manu 4',
  back_gonza_xg:        '🔵 Back Gonza com xG',
  lay_xg:               '🟣 Lay xG',
  combo_forte:          '⭐🥇 Combo Forte',
  am_xg:                '🟤 AM xG',
  over05:               '🟢 Over 0,5 Gonza',
  ambas_marcam_xg:       '🟤 Ambas Marcam xG',
};

const REGRAS_ENTRADA = {
  favorito_ht_gonza: {
    corte2T: 65,
    oddJustaOverLimite1T: 1.06,
    oddJustaLay1Zebra2T: 1.17,
  },
  over05: {
    oddJustaCombinado: 1.05,
    oddJustaOverHT: 1.06,
    oddJustaOverLimiteIsolado: 1.05,
  },
  gol_no_final: {
    limiteMinuto: 60, // 26/11 (v96): alerta só do min 46 ao 60 (depois do 61' o +1 gol cai pra 62%)
    oddJusta: 1.36,
  },
};

const GOLS_STRATS_SO_2T = [];

const IA_PARA_STRAT = {
  'Gol no Final':           'gol_no_final',
  'Over 0.5 HT':            'over05_ht',
  'Over 1.5':               'over15_ia',
  'Ambas Marcam':           'ambas_marcam',
  'Lay Resultado 0x1':      'lay_0x1_ia',
  'Lay Resultado 1x0':      'lay_1x0_ia',
  'Lay Goleada Visitante':  'lay_gol_visit',
  'Lay Goleada Mandante':   'lay_gol_mand',
};

const FILTRO_PARA_STRAT = {
  'Favorito ht Gonza':  'favorito_ht_gonza',
  'Felipe over 1.5':    'felipe_over15',
  'lay away Manu':      'lay_away_manu',
  'Lay Manu 4':         'lay_manu4',
  'back gonza com xg':  'back_gonza_xg',
  'ambas marcam xg':    'ambas_marcam_xg',
};

const ESTRAT_PARA_STRAT = {
  'Over 0,5 Gonza':   'over05',
  'Lay xg':           'lay_xg',
  'ambos xg pro':     'am_xg',
};

async function enviarCardMatinal(dataAlvo = null) {
  const hoje = dataAlvo || dataHoje();
  const [dd, mm, yyyy] = hoje.split('-').reverse();
  const pendHoje = pendentes.filter(p => p.data === hoje && p.tipo === 'pre');

  if (!pendHoje.length) {
    await sendTelegram(`📋 <b>FUTATS — ${dd}/${mm}/${yyyy}</b>\n\nNenhum jogo registrado hoje ainda.`);
    return;
  }

  const byJogo = {};
  for (const p of pendHoje) {
    const k = p.hora + '|' + p.jogo;
    if (!byJogo[k]) byJogo[k] = { hora: p.hora, jogo: p.jogo, strats: [] };
    byJogo[k].strats.push(p.strat);
  }

  const jogosOrdenados = Object.values(byJogo).sort((a, b) => a.hora.localeCompare(b.hora));

  const byHora = {};
  for (const j of jogosOrdenados) {
    if (!byHora[j.hora]) byHora[j.hora] = [];
    byHora[j.hora].push(j);
  }

  const cabecalho = `📋 <b>FUTATS — Jogos do dia ${dd}/${mm}/${yyyy}</b>\n`;

  const blocos = [];
  for (const [hora, jogos] of Object.entries(byHora)) {
    let bloco = `\n🕐 <b>${hora}</b>\n`;
    for (const j of jogos) {
      const stratsDisplay = j.strats.map(s => STRAT_DISPLAY[s] || s).join(' · ');
      bloco += `⚽ ${j.jogo}\n${stratsDisplay}\n`;
    }
    blocos.push(bloco);
  }

  const rodape = `\n📊 ${jogosOrdenados.length} jogo(s) · ${pendHoje.length} estratégia(s)`;

  await enviarEmPartes(cabecalho, blocos, rodape);
  console.log('[CARD] Card matinal enviado.');
}

async function enviarResumoDia(dataAlvo = null) {
  const hoje = dataAlvo || dataHoje();
  const [dd, mm, yyyy] = hoje.split('-').reverse();
  const pendHoje = pendentes.filter(p => p.data === hoje);

  if (!pendHoje.length) {
    await sendTelegram(`📊 <b>FUTATS — Resumo ${dd}/${mm}/${yyyy}</b>\n\nNenhum registro hoje.`);
    return;
  }

  const byJogo = {};
  for (const p of pendHoje) {
    const k = p.hora + '|' + p.jogo;
    if (!byJogo[k]) byJogo[k] = { hora: p.hora, jogo: p.jogo, strats: [] };
    byJogo[k].strats.push(p);
  }

  const jogosOrdenados = Object.values(byJogo).sort((a, b) => a.hora.localeCompare(b.hora));

  let greens = 0, reds = 0, pendCount = 0;

  const blocos = [];
  for (const j of jogosOrdenados) {
    const stratsStr = j.strats.map(p => {
      const nome = STRAT_DISPLAY[p.strat.replace(/_live$/, '')] || p.strat;
      const tipo = p.tipo === 'live' ? ' 🔴live' : '';
      if (p.result === 'green') { greens++; return `${nome}${tipo} ✅`; }
      if (p.result === 'red')   { reds++;   return `${nome}${tipo} ❌`; }
      pendCount++;
      return `${nome}${tipo} ⏳`;
    }).join('\n  ');

    blocos.push(`\n⚽ <b>${j.jogo}</b> · ${j.hora}\n  ${stratsStr}\n`);
  }

  const cabecalho = `📊 <b>FUTATS — Resumo ${dd}/${mm}/${yyyy}</b>`;
  const rodape = greens + reds > 0
    ? `\n✅ ${greens} GREEN · ❌ ${reds} RED · ⏳ ${pendCount} pendente(s)`
    : `\n⏳ ${pendCount} pendente(s)`;

  await enviarEmPartes(cabecalho, blocos, rodape);
  console.log('[RESUMO] Resumo do dia enviado.');
}

async function enviarResumoECard() {
  const ontem = dataOffsetBRT(1);
  console.log(`[00H] Enviando resumo final de ${ontem} + card do novo dia`);
  await enviarResumoDia(ontem);
  await enviarCardMatinal();
  await enviarResumoAlertasDia(ontem); // 01/12 (v100) — por último: resumo dos alertas ao vivo do dia que acabou
}

async function resolverPendentesAntigos() {
  const hoje = dataHoje();
  const antigos = pendentes.filter(p => p.result === 'pendente' && p.data < hoje);
  if (!antigos.length) return;
  console.log(`[ANTIGOS] ${antigos.length} pendentes de dias anteriores encontrados`);

  let jogosLive = [];
  try {
    const rLive = await futatsGet('api-games-live');
    jogosLive = rLive[0]?.eventos || [];
  } catch(e) {}

  const jogosLiveIds = new Set(jogosLive.map(j => `${j.mandante}_${j.visitante}`));

  let resolvidos = 0;
  for (const p of antigos) {
    const jogoId = `${p.home}_${p.away}`;
    if (jogosLiveIds.has(jogoId)) continue;
    p.result = 'resolvido';
    p.final  = p.final || '?x?';
    resolvidos++;
  }

  if (resolvidos > 0) {
    salvarArquivo(PEND_FILE, pendentes);
    console.log(`[ANTIGOS] ${resolvidos} pendentes marcados como resolvidos (edição manual necessária)`);
    await sendTelegram(
      `⚠️ <b>FUTATS — Pendentes antigos</b>\n` +
      `${resolvidos} jogo(s) de ontem precisam de placar manual no index:\n` +
      antigos.filter(p => p.result === 'resolvido').map(p => `• ${p.jogo} (${p.strat})`).join('\n')
    );
  }
}

async function buscarPreJogo() {
  console.log('[PRÉ] Buscando jogos das APIs do futats...');

  await resolverPendentesAntigos();

  try {
    const [rIA, rFiltros, rEst] = await Promise.all([
      futatsGet('api-games-ia'),
      futatsGet('api-games-filtros'),
      futatsGet('api-games-estrategias'),
    ]);
    const jogosIA      = rIA[0]?.eventos      || [];
    const jogosFiltros = rFiltros[0]?.eventos || [];
    const jogosEst     = rEst[0]?.eventos     || [];
    let registrados = 0;

    for (const jogo of jogosIA) {
      const selecoes = (jogo.selecao_ia || '').split(',').map(s => s.trim()).filter(Boolean);
      for (const sel of selecoes) {
        const strat = IA_PARA_STRAT[sel];
        if (!strat) continue;
        registrarPendente({ ...jogo, selecao_ia: sel }, strat, 'pre');
        registrados++;
      }
    }
    for (const jogo of jogosFiltros) {
      const filtros = (jogo.filtros_partida || '').split(',').map(s => s.trim()).filter(Boolean);
      for (const filtro of filtros) {
        const strat = FILTRO_PARA_STRAT[filtro];
        if (!strat) continue;
        registrarPendente({ ...jogo, filtros_partida: filtro }, strat, 'pre');
        registrados++;
      }
    }
    for (const jogo of jogosEst) {
      const ests = (jogo.estrategias_partida || '').split(', ').map(s => s.trim()).filter(Boolean);
      for (const est of ests) {
        const strat = ESTRAT_PARA_STRAT[est];
        if (!strat) continue;
        registrarPendente({ ...jogo, estrategias_partida: est }, strat, 'pre');
        registrados++;
      }
    }
    console.log(`[PRÉ] ${registrados} estratégias registradas.`);
  } catch(e) {
    console.error('[PRÉ] Erro:', e.message);
  }
}

// 30/11 — odd 1X2 de fechamento: pega o 1X2 do jogo quando ele aparece ao vivo (até o min 2, 0x0).
// Se o servidor só viu o jogo depois disso, a odd já é ao vivo e não serve (fica null).
function capturarOddsFech(jogo) {
  try {
    const m = parseInt(jogo.tempo);
    if (!(m <= 2)) return null;
    if (Number(jogo.gols_casa) !== 0 || Number(jogo.gols_fora) !== 0) return null;
    const n = (x) => { const v = parseFloat(x); return isFinite(v) ? v : null; };
    const c = n(jogo.odd_atual_casa), e = n(jogo.odd_atual_empate), f = n(jogo.odd_atual_fora);
    if (c == null || f == null || c < 1.01 || f < 1.01) return null;
    return { c, e, f, min: m, ts: Date.now() };
  } catch (_) { return null; }
}

async function monitorarLive() {
  try {
    const rLive   = await futatsGet('api-games-live');
    const jogosLive = rLive[0]?.eventos || [];
    const agora   = Date.now();
    const hoje    = dataHoje();
    const idsLive = new Set(jogosLive.map(j => j.mandante + '_' + j.visitante));

    for (const [jogoId, estado] of Object.entries(estadoLive)) {
      if (!idsLive.has(jogoId) && !estado.encerrado) {
        const minSemDados = (agora - estado.ultimaVez) / 60000;
        const ultimoMin = estado.ultimoMinuto || 0;
        if (minSemDados >= 3 && ultimoMin >= 90) {
          estado.encerrado = true;
          estado.encerradoEm = agora;
          console.log(`[FIM AUTO] ${jogoId} · último min: ${ultimoMin} · sem dados há ${minSemDados.toFixed(1)}min`);
          await processarFimDeJogo(jogoId, estado, hoje);
        }
        else if (minSemDados >= 10) {
          estado.encerrado = true;
          estado.encerradoEm = agora;
          console.log(`[FIM FORÇADO] ${jogoId} · sem dados há ${minSemDados.toFixed(1)}min`);
          await processarFimDeJogo(jogoId, estado, hoje);
        }
      }
    }

    for (const jogo of jogosLive) {
      const jogoId = jogo.mandante + '_' + jogo.visitante;
      if (!estadoLive[jogoId]) {
        estadoLive[jogoId] = {
          jogo, momentum: [], eventos: [], ultimoMinuto: 0,
          ultimaVez: agora, encerrado: false,
          msgIds: {},
          ultimoPlacar: null,
          oddsFech: capturarOddsFech(jogo), // 30/11 — 1X2 na hora em que o jogo entra ao vivo (≈ fechamento)
        };
      }
      const estado = estadoLive[jogoId];
      estado.ultimaVez = agora;
      estado.jogo = jogo;

      const pConf = garantirConfiabilidade(jogoId, estado, jogo).catch((e) =>
        console.error(`[confiabilidade] Erro inesperado em ${jogoId}:`, e.message)
      );
      confEmAndamento.set(jogoId, pConf);
      pConf.finally(() => { if (confEmAndamento.get(jogoId) === pConf) confEmAndamento.delete(jogoId); });

      for (const m of (jogo.momentum || [])) {
        const idxMom = estado.momentum.findIndex(x => x.minuto === m.minuto);
        if (idxMom === -1) estado.momentum.push(m);
        else estado.momentum[idxMom] = m;
      }
      for (const ev of (jogo.eventos || [])) {
        const jaExiste = estado.eventos.find(x =>
          x.minuto === ev.minuto && x.tipo_evento === ev.tipo_evento && x.lado === ev.lado
        );
        if (!jaExiste) estado.eventos.push(ev);
      }
      const tempoAtualNum = parseInt(jogo.tempo) || estado.ultimoMinuto || 0;
      if (jogo.tempo !== 'Intervalo' && tempoAtualNum > 0) {
        estado.ultimoMinuto = tempoAtualNum;
      }

      if (jogo.tempo === 'Encerrado' && !estado.encerrado) {
        estado.encerrado = true;
        estado.encerradoEm = agora;
        await processarFimDeJogo(jogoId, estado, hoje);
        continue;
      }

      const placarAtual = `${parseInt(jogo.gols_casa)||0}x${parseInt(jogo.gols_fora)||0}`;
      if (estado.ultimoPlacar && estado.ultimoPlacar !== placarAtual) {
        await atualizarPlacarNasMensagens(jogo, estado, placarAtual, hoje);
      }
      estado.ultimoPlacar = placarAtual;

      if (jogo.tempo === 'Intervalo' && !estado.htPlacar) {
        const htCasaApi = parseInt(jogo.gols_casa_ht);
        const htForaApi = parseInt(jogo.gols_fora_ht);
        estado.htPlacar = (!isNaN(htCasaApi) && !isNaN(htForaApi))
          ? `${htCasaApi}x${htForaApi}`
          : placarAtual;
        estado.passouHT = true;
        console.log(`[HT] ${jogoId} → HT: ${estado.htPlacar}`);
        await atualizarTendenciaCantos(jogo, estado, 'ht', estado.htPlacar).catch(() => {}); // v101
        await confirmarValidacaoNoHT(jogo, estado).catch(() => {});
        await processarReforcoChutesCasoB(jogo, estado, jogoId, hoje).catch((e) =>
          console.error(`[reforço chutes] Erro em ${jogoId}:`, e.message)
        );
      }
      if (!estado.passouHT && (parseInt(jogo.tempo) || 0) > 60) {
        estado.passouHT = true;
        console.log(`[HT-FORÇADO] ${jogoId} → API nunca reportou Intervalo, forçando passouHT no minuto ${jogo.tempo}`);
        if (!estado.htPlacar) {
          const htCasaApi = parseInt(jogo.gols_casa_ht);
          const htForaApi = parseInt(jogo.gols_fora_ht);
          estado.htPlacar = (!isNaN(htCasaApi) && !isNaN(htForaApi))
            ? `${htCasaApi}x${htForaApi}`
            : null;
        }
        await confirmarValidacaoNoHT(jogo, estado).catch(() => {});
        await processarReforcoChutesCasoB(jogo, estado, jogoId, hoje).catch((e) =>
          console.error(`[reforço chutes] Erro em ${jogoId}:`, e.message)
        );
      }

      if (estado.passouHT && estado.minutoInicio2T == null && jogo.tempo !== 'Intervalo') {
        const tNumInicio2T = parseInt(jogo.tempo) || 0;
        if (tNumInicio2T > 0) estado.minutoInicio2T = tNumInicio2T;
      }

      const tempoStr    = String(jogo.tempo   || '').toLowerCase();
      const ehPenaltisOuProrrogacao =
        tempoStr.includes('penalt') || tempoStr.includes('prorrog');
      if (ehPenaltisOuProrrogacao && !estado.placarTempoNormal) {
        estado.placarTempoNormal = estado.ultimoPlacarTempoNormalCandidato || placarAtual;
        console.log(`[PRORROGAÇÃO/PÊNALTIS] ${jogoId} → congelando placar do tempo normal: ${estado.placarTempoNormal}`);
      }
      if (!ehPenaltisOuProrrogacao && !estado.placarTempoNormal) {
        estado.ultimoPlacarTempoNormalCandidato = placarAtual;
      }

      await processarAlertasLive(jogo, estado, jogoId, hoje);
      await processarIndicadoresProprios(jogo, estado, jogoId, hoje);
      await processarEstadoGrupo1(jogo, estado, jogoId, hoje);
      await processarTrocacaoTempestade(jogo, estado, jogoId, hoje).catch((e) =>
        console.error(`[trocacao/tempestade] Erro em ${jogoId}:`, e.message)
      );
      await processarTresIndicadores(jogo, estado, jogoId, hoje).catch((e) =>
        console.error(`[3 indicadores] Erro em ${jogoId}:`, e.message)
      );
      try { atualizarTresIndSobe(jogo, estado); }
      catch (e) { console.error(`[3 indicadores sobe] Erro em ${jogoId}:`, e.message); }
      try { await processarTendenciaCantos(jogo, estado); }
      catch (e) { console.error(`[tendência cantos] Erro em ${jogoId}:`, e.message); }
      try { await processarBackFavClaudinho(jogo, estado, jogoId, hoje); }
      catch (e) { console.error(`[claudinho] Erro em ${jogoId}:`, e.message); }
      try { await processarOver25Fechamento(jogo, estado, jogoId, hoje); }
      catch (e) { console.error(`[over 2,5 fechamento] Erro em ${jogoId}:`, e.message); }
      // 08/12 (v102) — validação do azarão (v98) DESLIGADA; entra a validação dos grupos (roda depois do atualizarAlertasObs, que guarda os alertas)
      try { processarPadraoMin10(jogo, estado, jogoId); }
      catch (e) { console.error(`[padrão min10] Erro em ${jogoId}:`, e.message); }
      try { atualizarAlertasObs(jogo, estado); }
      catch (e) { console.error(`[alertas observador] Erro em ${jogoId}:`, e.message); }
      try { await processarValidacaoGrupos(jogo, estado, jogoId); }
      catch (e) { console.error(`[validação grupos] Erro em ${jogoId}:`, e.message); }
    }

    arquivarJogosEncerrados();
    salvarArquivo(ESTADO_FILE, estadoLive);
  } catch(e) {
    console.error('[LIVE] Erro:', e.message);
  }
}

function arquivarJogosEncerrados() {
  const agora = Date.now();
  let arquivados = 0;
  for (const [jogoId, estado] of Object.entries(estadoLive)) {
    if (!estado.encerrado) continue;
    const encerradoEm = estado.encerradoEm || estado.ultimaVez || 0;
    if ((agora - encerradoEm) < ARQUIVAR_APOS_MS) continue;

    momentumHistorico[jogoId] = momentumHistorico[jogoId] || [];
    momentumHistorico[jogoId].push({
      jogo: estado.jogo,
      momentum: estado.momentum,
      eventos: estado.eventos,
      htPlacar: estado.htPlacar || null,
      ultimoPlacar: estado.ultimoPlacar || null,
      encerradoEm,
      oddsFech: estado.oddsFech || null,
    });
    delete estadoLive[jogoId];
    arquivados++;
  }
  if (arquivados > 0) {
    salvarArquivo(MOMENTUM_HISTORICO_FILE, momentumHistorico);
    console.log(`[ARQUIVO] ${arquivados} jogo(s) movido(s) pro histórico (estado_live.json aliviado).`);
  }
}

function montarMsgAlerta(display, jogo, tempo, placarAlerta, placarAtual, links, statusLinha = null) {
  const fixo    = `${display}\n⚽ <b>${nomesComOdd(jogo)}</b>\n⏱ ${tempo}' · 📊 ${placarAlerta}`; // 26/11 (v96): odd pré-jogo dos times
  const sep     = '\n─────────────────';
  const editavel = statusLinha
    ? `\n${statusLinha}`
    : `\n📊 Placar atual: ${placarAtual}`;
  return fixo + sep + editavel + links;
}

const INDICADOR_LABEL = {
  gonza:  '🟣 Pressão Gonza',
  gonza2: '🟣 Pressão Gonza 2',
  semEf:  '🟣 Pressão sem eficiência',
  aberto: '🟠 Jogo Aberto',
};
const ORDEM_INDICADORES = ['gonza', 'gonza2', 'semEf', 'aberto'];

function novoRegistroIndicadores() {
  const r = {};
  for (const tipo of ORDEM_INDICADORES) r[tipo] = { '1T': [], '2T': [] };
  return r;
}

function registrarIndicador(info, tipo, periodoLabel, valor) {
  info.indicadores = info.indicadores || novoRegistroIndicadores();
  const lista = info.indicadores[tipo][periodoLabel];
  if (!lista.includes(valor)) { lista.push(valor); return true; }
  return false;
}

function montarLinhasIndicadores(info) {
  if (!info.indicadores) return [];
  const linhas = [];
  for (const tipo of ORDEM_INDICADORES) {
    for (const periodo of ['1T', '2T']) {
      const vals = info.indicadores[tipo][periodo];
      if (vals && vals.length) {
        linhas.push(`${INDICADOR_LABEL[tipo]} (${periodo}) — min ${vals.join(', ')}`);
      }
    }
  }
  return linhas;
}

function placarValidoParaGols(stratKey, golsCasa, golsFora) {
  const total = golsCasa + golsFora;
  switch (stratKey) {
    case 'over15_ia':
    case 'felipe_over15':
      return total <= 1;
    case 'ambas_marcam':
    case 'ambas_marcam_xg':
    case 'am_xg':
      return !(golsCasa > 0 && golsFora > 0);
    case 'over05':
      return total <= 3;
    default:
      return true;
  }
}

function montarCorpoAlerta(info, estado, placarAtual, tempoDisplay, stratKey, jogo) {
  const partes = [...montarLinhasIndicadores(info)];
  if (info.avisoSaida) partes.push(info.avisoSaida);

  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const is1T = !estado.passouHT;
  let htTotal = null;
  if (!is1T && estado.htPlacar) {
    const [hc, hf] = estado.htPlacar.split('x').map(Number);
    if (!isNaN(hc) && !isNaN(hf)) htTotal = hc + hf;
  }
  const linhasOdds = montarLinhasOdds(stratKey, is1T, golsCasa, golsFora, htTotal, estado.overs);
  partes.push(...linhasOdds);
  if (stratKey === 'gol_no_final') partes.push(`📐 Gol no Final (alerta do min 46 ao 60): Over limite (+1 gol) só com odd ≥ ${fmtMin(REGRAS_ENTRADA.gol_no_final.oddJusta)}`); // 26/11 (v96)

  // 17/11 — linhas 'Estudo' removidas: a 📐 Mínimas cobre as linhas por minuto/placar/favorito
  partes.push(`📊 Placar atual: ${placarAtual} · ${tempoDisplay}'`);
  { const cb = blocoConfiabilidadeMsg(estado); if (cb) partes.push(cb); } // 16/11
  return partes.join('\n');
}

const STRATS_FORA_DO_CONSOLIDADO = ['gol_no_final'];

function golsDoEstado(estado) {
  return (estado.eventos || [])
    .filter(e => e.tipo_evento === 'gol')
    .sort((a, b) => a.minuto - b.minuto);
}

function ladoZebra(jogo) { return ladoOposto(getFavorito(jogo)); }

function calcularAlvoLayPlacar(placarBase, zebraLado, incremento) {
  const [gc, gf] = placarBase.split('x').map(Number);
  if (zebraLado === 'casa') return `${gc + incremento}x${gf}`;
  return `${gc}x${gf + incremento}`;
}

function determinarEntradaOver05Isolado(jogo, placarBase, tempoNum) {
  const [gc, gf] = placarBase.split('x').map(Number);
  const favorito = getFavorito(jogo);
  const total = gc + gf;

  if (total === 0) {
    if (tempoNum < 20) {
      return { tipo: 'over_ht_recuperacao', texto: 'Over HT (se não sair, Lay 1x0/0x1 zebra)', placarBase, oddJusta: REGRAS_ENTRADA.over05.oddJustaOverHT };
    }
    return { tipo: 'over_limite', texto: 'Over Limite', placarBase, oddJusta: REGRAS_ENTRADA.over05.oddJustaOverLimiteIsolado };
  }

  if (total === 1) {
    const lider = gc === 1 ? 'casa' : 'fora';
    const liderEhFavorito = lider === favorito;
    if (!liderEhFavorito) {
      if (lider === 'fora') return { tipo: 'lay_placar_fixo', texto: 'Lay 0x2', alvoLay: '0x2', placarBase };
      return { tipo: 'over_limite', texto: 'Over Limite', placarBase };
    }
    if (lider === 'casa') return { tipo: 'lay_placar_fixo', texto: 'Lay 1x1', alvoLay: '1x1', placarBase };
    return { tipo: 'over_limite', texto: 'Over Limite', placarBase };
  }

  return { tipo: 'over_limite', texto: 'Over Limite', placarBase };
}

const LADO_MESMA_REGRA_FAVORITO = ['lay_away_manu', 'lay_manu4', 'back_gonza_xg', 'lay_gol_mand', 'lay_gol_visit'];

function determinarEntradaSugerida(jogo, estrategiasTodas) {
  // 26/11 (v96): se o último disparo do card é o Combo Forte, a entrada é a dele; senão vale a regra das estratégias
  const ultimo = estrategiasTodas[estrategiasTodas.length - 1];
  if (ultimo && ultimo.stratKey === 'combo_forte' && ultimo.entradaCombo) return { ...ultimo.entradaCombo };
  const estrategias = estrategiasTodas.filter(e => e.stratKey !== 'combo_forte');
  if (!estrategias.length) {
    const cf = estrategiasTodas.find(e => e.entradaCombo);
    return cf ? { ...cf.entradaCombo } : null;
  }
  const keys = estrategias.map(e => e.stratKey);
  const temFavorito = keys.includes('favorito_ht_gonza');
  const temOver = keys.includes('over05');
  const outrasLado = keys.some(k => LADO_MESMA_REGRA_FAVORITO.includes(k));

  const maisTardio = estrategias.reduce((a, b) => (b.tempoNum > a.tempoNum ? b : a));
  const tempoNum = maisTardio.tempoNum;
  const placarBase = maisTardio.placarAlerta;
  const is1T = tempoNum < 45;
  const zebra = ladoZebra(jogo);

  if (temOver && estrategias.length > 1) {
    return { tipo: 'over_limite', texto: 'Over Limite', placarBase, oddJusta: REGRAS_ENTRADA.over05.oddJustaCombinado };
  }

  if (temFavorito || outrasLado) {
    if (is1T) {
      const alvoLay = calcularAlvoLayPlacar(placarBase, zebra, 2);
      return {
        tipo: 'duas_opcoes_1T', texto: `Lay ${alvoLay}  ou  Over Limite`,
        alvoLay, placarBase, oddJusta: REGRAS_ENTRADA.favorito_ht_gonza.oddJustaOverLimite1T,
      };
    }
    if (tempoNum <= REGRAS_ENTRADA.favorito_ht_gonza.corte2T) {
      return { tipo: 'over_limite', texto: 'Over Limite', placarBase };
    }
    const alvoLay = calcularAlvoLayPlacar(placarBase, zebra, 1);
    return {
      tipo: 'lay_placar', texto: `Lay ${alvoLay}`, alvoLay, placarBase,
      oddJusta: REGRAS_ENTRADA.favorito_ht_gonza.oddJustaLay1Zebra2T,
    };
  }

  if (temOver) {
    if (!is1T) return { tipo: 'over_limite', texto: 'Over Limite', placarBase, oddJusta: REGRAS_ENTRADA.over05.oddJustaOverLimiteIsolado };
    return determinarEntradaOver05Isolado(jogo, placarBase, tempoNum);
  }

  return null;
}

function checarGreenConsolidado(jogo, estado, entradaSugerida) {
  if (!entradaSugerida) return { green: false };
  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const gols = golsDoEstado(estado);
  const [baseCasa, baseFora] = (entradaSugerida.placarBase || '0x0').split('x').map(Number);

  if (entradaSugerida.tipo === 'over_ht') { // 26/11 (v96): Combo HT — gol até o intervalo
    const totalBase = baseCasa + baseFora;
    let atual = golsCasa + golsFora;
    if (estado.passouHT && estado.htPlacar) {
      const [hc, hf] = estado.htPlacar.split('x').map(Number);
      if (!isNaN(hc) && !isNaN(hf)) atual = hc + hf;
    }
    if (atual > totalBase) {
      const golQueDecide = gols[totalBase];
      return { green: true, minutoGreen: golQueDecide ? golQueDecide.minuto : null };
    }
    return { green: false };
  }

  if (['over_limite', 'duas_opcoes_1T', 'over_ht_recuperacao'].includes(entradaSugerida.tipo)) {
    const totalBase = baseCasa + baseFora;
    if ((golsCasa + golsFora) > totalBase) {
      const golQueDecide = gols[totalBase];
      return { green: true, minutoGreen: golQueDecide ? golQueDecide.minuto : null };
    }
    return { green: false };
  }

  if (['lay_placar', 'lay_placar_fixo'].includes(entradaSugerida.tipo)) {
    const [alvoCasa, alvoFora] = entradaSugerida.alvoLay.split('x').map(Number);
    if (golsCasa > alvoCasa || golsFora > alvoFora) {
      const ladoQueEstourou = golsCasa > alvoCasa ? 'casa' : 'fora';
      const alvoDesseLado = ladoQueEstourou === 'casa' ? alvoCasa : alvoFora;
      const golsDesseLado = gols.filter(g => g.lado === ladoQueEstourou);
      const golQueDecide = golsDesseLado[alvoDesseLado];
      return { green: true, minutoGreen: golQueDecide ? golQueDecide.minuto : null };
    }
    if (jogo.tempo === 'Encerrado' && !(golsCasa === alvoCasa && golsFora === alvoFora)) {
      return { green: true, minutoGreen: null };
    }
    return { green: false };
  }

  return { green: false };
}

function montarLinhaEntradaSugerida(info) {
  if (!info.entradaSugerida) return '';
  let linha = `➜ ENTRAR: ${info.entradaSugerida.texto}`;
  if (info.entradaGreen) {
    linha += `\n✅ GREEN confirmado` + (info.entradaMinutoGreen ? ` — gol aos ${info.entradaMinutoGreen}'` : '');
  }
  return linha;
}

// ── 26/11 (v96) — Combo Forte entra na lista "Alertas ativos" do card único do jogo ──
// Combo Forte sempre na 1ª linha; cada linha mostra o minuto e o placar do disparo (e ✅/❌ no fim do jogo).
function linhasAlertasAtivos(msgCons, rotuloG1, emojiPorStrat) {
  const ordem = [...msgCons.estrategias].sort((a, b) => (b.stratKey === 'combo_forte') - (a.stratKey === 'combo_forte'));
  const linhas = [];
  for (const e of ordem) {
    const display = e.rotulo || STRAT_DISPLAY[e.stratKey] || e.stratKey;
    const statusTxt = (rotuloG1 && rotuloG1[e.grupo1Status]) || '';
    const emo = emojiPorStrat ? emojiPorStrat(e) : '';
    linhas.push(`  ${emo ? emo + ' ' : ''}${display} (${e.tempoNum}' · ${e.placarAlerta})${statusTxt}`);
    if (e.detalhe) linhas.push(`      ↳ ${e.detalhe}`);
  }
  return linhas.join('\n');
}

function resultadoEntradaCombo(entrada, golsCasa, golsFora, htH, htA) {
  if (!entrada) return null;
  const [bc, bf] = String(entrada.placarBase || '0x0').split('x').map(Number);
  const base = (bc || 0) + (bf || 0);
  const total = entrada.tipo === 'over_ht' ? (htH + htA) : (golsCasa + golsFora);
  return total > base ? 'green' : 'red';
}

function montarMsgConsolidada(jogo, estado, msgCons, placarAtual, tempoDisplay) {
  const ROTULO_GRUPO1 = {
    atencao: ' — ⚠️ atenção (contra na frente)',
    reacao: ' — 🔄 reação confirmada',
    red: ' — ❌ sem reação',
  };
  const linhasEstrategias = linhasAlertasAtivos(msgCons, ROTULO_GRUPO1, null);

  const fixo = `⚽ <b>${nomesComOdd(jogo)}</b>\n⏱ Alertas ativos:\n${linhasEstrategias}`;
  const sep = '\n─────────────────';

  const partes = [...montarLinhasIndicadores(msgCons)];
  if (msgCons.avisoSaida) partes.push(msgCons.avisoSaida);
  const linhaEntrada = montarLinhaEntradaSugerida(msgCons);
  if (linhaEntrada) partes.push(linhaEntrada);
  if (msgCons.comboMinimaTxt) partes.push(msgCons.comboMinimaTxt); // 26/11 (v96): mínima do Combo do 41'

  if (msgCons.estrategias.length) {
    const golsCasa = parseInt(jogo.gols_casa) || 0;
    const golsFora = parseInt(jogo.gols_fora) || 0;
    const is1T = !estado.passouHT;
    let htTotal = null;
    if (!is1T && estado.htPlacar) {
      const [hc, hf] = estado.htPlacar.split('x').map(Number);
      if (!isNaN(hc) && !isNaN(hf)) htTotal = hc + hf;
    }
    const stratRef = msgCons.estrategias[0].stratKey;
    partes.push(...montarLinhasOdds(stratRef, is1T, golsCasa, golsFora, htTotal, estado.overs));
  }

  partes.push(`📊 Placar atual: ${placarAtual} · ${tempoDisplay}'`);
  { const cb = blocoConfiabilidadeMsg(estado); if (cb) partes.push(cb); } // 16/11

  const links = linksExchanges(jogo.urls_exchanges || {});
  return fixo + sep + '\n' + partes.join('\n') + links;
}

async function dispararOuAtualizarConsolidado(jogo, estado, stratKey, tempoNum, placarAlerta, opcoes = {}) {
  estado.msgConsolidada = estado.msgConsolidada || null;
  let cons = estado.msgConsolidada;

  // 26/11 (v96): card fechado (GREEN) ou placar mudou desde o último disparo → arquiva e abre um card novo
  const placarAgora = `${parseInt(jogo.gols_casa)||0}x${parseInt(jogo.gols_fora)||0}`;
  if (cons && (cons.travado || (cons.ultimoPlacar && cons.ultimoPlacar !== placarAgora))) {
    estado.msgConsolidadasAnt = estado.msgConsolidadasAnt || [];
    estado.msgConsolidadasAnt.push(cons);
    estado.msgConsolidada = null;
    cons = null;
  }

  const tempoDisplay = jogo.tempo === 'Intervalo' ? 'HT' : tempoNum;
  const placarAtual = `${parseInt(jogo.gols_casa)||0}x${parseInt(jogo.gols_fora)||0}`;
  const periodoAtual = tempoNum < 45 ? '1T' : '2T';

  if (!cons) {
    estado.msgConsolidada = {
      ids: null,
      estrategias: [{ stratKey, tempoNum, placarAlerta, entradaCombo: opcoes.comboEntrada || null, rotulo: opcoes.rotulo || null, detalhe: opcoes.detalhe || null }],
      ultimoPlacar: placarAgora,
      indicadores: novoRegistroIndicadores(),
      avisoSaida: null,
      semEfAtivoPeriodo: {},
      travado: false,
    };
  } else {
    if (!cons.estrategias.some(e => e.stratKey === stratKey)) {
      cons.estrategias.push({ stratKey, tempoNum, placarAlerta, entradaCombo: opcoes.comboEntrada || null, rotulo: opcoes.rotulo || null, detalhe: opcoes.detalhe || null });
    }
    cons.ultimoPlacar = placarAgora;
  }
  const msgCons = estado.msgConsolidada;
  if (opcoes.comboMinimaTxt !== undefined) msgCons.comboMinimaTxt = opcoes.comboMinimaTxt;
  msgCons.__tempoAtualParaSemEf = tempoNum;
  msgCons.__jogoParaRegistro = jogo;
  if (opcoes.tipoIndicador) {
    registrarIndicador(msgCons, opcoes.tipoIndicador, periodoAtual, opcoes.valorIndicador);
  }
  if (opcoes.entradaReal) msgCons.entradaConfirmada = true;
  msgCons.entradaSugerida = determinarEntradaSugerida(jogo, msgCons.estrategias);
  const gr = checarGreenConsolidado(jogo, estado, msgCons.entradaSugerida);
  msgCons.entradaGreen = gr.green;
  msgCons.entradaMinutoGreen = gr.minutoGreen;
  if (gr.green) msgCons.travado = true;

  const texto = montarMsgConsolidada(jogo, estado, msgCons, placarAtual, tempoDisplay);

  if (!msgCons.ids) {
    msgCons.ids = await sendTelegram(texto);
  } else {
    await editTelegram(msgCons.ids, texto);
  }

  if (opcoes.entradaReal) {
    const pendLive = registrarPendente({ ...jogo }, `${stratKey}_live`, 'live');
    pendLive.condicao = opcoes.tipoIndicador || null;
    pendLive.msgIds = msgCons.ids;
    salvarArquivo(PEND_FILE, pendentes);
  }
  return true;
}

async function rerenderizarConsolidado(jogo, estado, msgConsParam) {
  const msgCons = msgConsParam || estado.msgConsolidada;
  if (!msgCons || !msgCons.ids) return;
  if (msgCons.travado) return;

  const tempoNum = parseInt(jogo.tempo) || estado.ultimoMinuto || 0;
  const tempoDisplay = jogo.tempo === 'Intervalo' ? 'HT' : tempoNum;
  const placarAtual = `${parseInt(jogo.gols_casa)||0}x${parseInt(jogo.gols_fora)||0}`;

  msgCons.entradaSugerida = determinarEntradaSugerida(jogo, msgCons.estrategias);
  const gr = checarGreenConsolidado(jogo, estado, msgCons.entradaSugerida);
  msgCons.entradaGreen = gr.green;
  msgCons.entradaMinutoGreen = gr.minutoGreen;
  if (gr.green) msgCons.travado = true;

  const texto = montarMsgConsolidada(jogo, estado, msgCons, placarAtual, tempoDisplay);
  await editTelegram(msgCons.ids, texto);
}

async function dispararAlertaIndicador(jogo, estado, stratKey, tipoIndicador, periodo, valor, opcoes = {}) {
  if (estado.msgIds[stratKey]) return false;

  const tempoNum = parseInt(jogo.tempo) || estado.ultimoMinuto || 0;
  const tempoDisplay = jogo.tempo === 'Intervalo' ? 'HT' : tempoNum;
  const golsCasa = parseInt(jogo.gols_casa) || 0, golsFora = parseInt(jogo.gols_fora) || 0;
  const placar = `${golsCasa}x${golsFora}`;
  const links = linksExchanges(jogo.urls_exchanges || {});
  const display = STRAT_DISPLAY[stratKey] || stratKey;

  const indicadores = novoRegistroIndicadores();
  indicadores[tipoIndicador][periodo].push(valor);
  const infoTemp = { indicadores, avisoSaida: null };

  let corpo = montarCorpoAlerta(infoTemp, estado, placar, tempoDisplay, stratKey, jogo);
  if (opcoes.entradaEspecialTexto) {
    corpo = `➜ ENTRAR: ${opcoes.entradaEspecialTexto}\n${corpo}`;
  }
  const texto = montarMsgAlerta(display, jogo, tempoDisplay, placar, placar, links, corpo);
  const ids = await sendTelegram(texto);

  estado.msgIds[stratKey] = {
    ids, placarAlerta: placar, tempoAlerta: tempoDisplay, stratKey,
    indicadores, semEfAtivoPeriodo: {},
    ladoAlvo: opcoes.ladoAlvo || null,
    entradaConfirmada: !!opcoes.entradaReal,
  };

  if (opcoes.entradaReal) {
    const pendLive = registrarPendente({ ...jogo }, `${stratKey}_live`, 'live');
    pendLive.condicao = tipoIndicador;
    pendLive.msgIds = ids;
    salvarArquivo(PEND_FILE, pendentes);
  }
  return true;
}

async function rerenderizarAlerta(jogo, estado, stratKey, info) {
  const tempoNum = parseInt(jogo.tempo) || estado.ultimoMinuto || 0;
  const tempoDisplay = jogo.tempo === 'Intervalo' ? 'HT' : tempoNum;
  const golsCasa = parseInt(jogo.gols_casa) || 0, golsFora = parseInt(jogo.gols_fora) || 0;
  const placarAtual = `${golsCasa}x${golsFora}`;
  const links = linksExchanges(jogo.urls_exchanges || {});
  const display = STRAT_DISPLAY[stratKey] || stratKey;

  const corpo = montarCorpoAlerta(info, estado, placarAtual, tempoDisplay, stratKey, jogo);
  const texto = montarMsgAlerta(display, jogo, info.tempoAlerta, info.placarAlerta, `${placarAtual} · ${tempoDisplay}'`, links, corpo);
  await editTelegram(info.ids, texto);
}

async function atualizarPlacarNasMensagens(jogo, estado, placarAtual, hoje) {
  for (const [stratKey, info] of Object.entries(estado.msgIds || {})) {
    if (!info?.ids?.length) continue;
    if (info.grupo1Status) continue;
    await rerenderizarAlerta(jogo, estado, stratKey, info);
  }
  if (estado.msgConsolidada?.ids?.length && !estado.msgConsolidada.travado) {
    await rerenderizarConsolidado(jogo, estado);
  }
  for (const antigo of (estado.msgConsolidadasAnt || [])) { // 26/11 (v96): cards antigos (placar anterior) seguem editando até o GREEN
    if (antigo?.ids?.length && !antigo.travado) await rerenderizarConsolidado(jogo, estado, antigo);
  }
}

const LADO_STRATS_PROPRIOS = [
  'favorito_ht_gonza', 'lay_away_manu', 'lay_manu4', 'back_gonza_xg',
  'lay_xg',
  'lay_0x1_ia', 'lay_1x0_ia',
  'lay_gol_visit', 'lay_gol_mand',
];

const LADO_STRATS_LIMITE_MIN20 = [
  'lay_0x1_ia', 'lay_1x0_ia', 'lay_gol_visit', 'lay_gol_mand',
];

// ── 26/11 (v96) — REDUÇÃO DE ALERTAS (estudo de 26/11: alertas do Telegram x gols depois do alerta) ──
// • Todo alerta de estratégia (bot e com nome) só dispara pela 1ª vez até o min 25 (o que já disparou segue atualizando).
// • Saem do Telegram: Ambas Marcam, Ambas Marcam xG, Felipe Over 1.5, Lay Goleada Mandante/Visitante e Over 1.5 do bot.
//   (continuam valendo como estratégia pré-jogo, nas listas do observador e nos combos)
// • Exceções ao corte de 25': Gol no Final (min 46–60), Combo Forte do 41' (favorito até 1,60) e o novo alerta de Over 2,5.
const ALERTA_CORTE_MIN = 25;
const STRATS_SEM_ALERTA_TG = ['ambas_marcam', 'ambas_marcam_xg', 'am_xg', 'felipe_over15', 'lay_gol_visit', 'lay_gol_mand', 'over15_ia'];
const REFORCO_CASO_B_ATIVO = false;      // Reforço Caso B + chutes removido dos alertas
const COMBO41_FAV_MAX = 1.6;             // Combo Forte do 41': só com favorito até 1,60

const GOLS_STRATS_PROPRIOS = [
  'over05', 'over15_ia', 'ambas_marcam', 'ambas_marcam_xg',
  'am_xg', 'felipe_over15', 'gol_no_final', 'over05_ht',
];

// ── 16/11 (v85) — Ambas Marcam / Ambas Marcam xG: so alerta com 1 gol no
// ── placar, no 1T entre os min 10 e 30, quando o time que AINDA NAO marcou
// ── teve pelo menos 1 raio / chute no gol / chute na trave nos ultimos 10
// ── minutos. Estudo de 16/11: no 0x0 o Ambas Marcam bate so 47% (justa 2,13);
// ── com 1 gol (min 10-30) sobe pra ~71-74% (justa ~1,35-1,41). Fora disso
// ── a estrategia NAO alerta mais (nem alerta de indicador, nem consolidado).
const AM_STRATS_FILTRADAS = ['ambas_marcam', 'ambas_marcam_xg', 'am_xg'];
const AM_MIN_JANELA = 10;
const AM_MAX_JANELA = 30;
const AM_EVENTOS_MIN = 1;
const AM_JANELA_EVENTOS = 10;
const AM_TIPOS_PRESSAO = ['raio', 'chute_no_gol', 'chute_na_trave'];

// ── 16/11 (v85) — Felipe Over 1.5: so alerta no 1T, com 0x0 ate o min 45
// ── (entrada Over 1,5 com odd acima de 1,50 · justa ~1,43) ou com 1 gol ate
// ── o min 35 (entrada Over limite +1 · justa ~1,03-1,06). Fora disso nao alerta
// ── (1 gol apos o min 35 = 67% / 2T = 58% no historico de 332 alertas).
const FELIPE_MAX_MIN_0X0 = 45;
const FELIPE_MAX_MIN_1GOL = 35;
function felipeOver15Liberado(golsCasa, golsFora, tempoNum, is1T) {
  if (!is1T) return false;
  const tot = golsCasa + golsFora;
  if (tot === 0) return tempoNum <= FELIPE_MAX_MIN_0X0;
  if (tot === 1) return tempoNum <= FELIPE_MAX_MIN_1GOL;
  return false;
}

function ambasMarcamLiberada(jogo, golsCasa, golsFora, tempoNum, is1T) {
  if (!is1T) return false;
  if (golsCasa + golsFora !== 1) return false;
  if (tempoNum < AM_MIN_JANELA || tempoNum > AM_MAX_JANELA) return false;
  const ladoFalta = golsCasa === 1 ? 'fora' : 'casa';
  const n = (jogo.eventos || []).filter(e =>
    e.lado === ladoFalta &&
    AM_TIPOS_PRESSAO.includes(e.tipo_evento) &&
    e.minuto > tempoNum - AM_JANELA_EVENTOS && e.minuto <= tempoNum
  ).length;
  return n >= AM_EVENTOS_MIN;
}

function periodoValidoParaGols(stratKey, is1T, is2T, tempoNum) {
  if (stratKey === 'over05_ht')   return is1T;
  if (stratKey === 'gol_no_final') return is2T && tempoNum <= REGRAS_ENTRADA.gol_no_final.limiteMinuto;
  if (GOLS_STRATS_SO_2T.includes(stratKey)) return false;
  return true;
}

async function processarGolsMin45(jogo, estado, pendJogo, tempoNum, golsCasa, golsFora) {
  estado.padraoGols2T = estado.padraoGols2T || {};
  estado.min45Avaliado = estado.min45Avaliado || {};
  const favorito = getFavorito(jogo);

  for (const stratKey of GOLS_STRATS_SO_2T) {
    if (!pendJogo.some(p => p.strat === stratKey)) continue;
    if (estado.min45Avaliado[stratKey]) continue;

    if (!estado.padraoGols2T[stratKey] && tempoNum < 45) {
      const pgFav = checaPressaoGonza(jogo, estado, favorito, tempoNum);
      const ja = checaJogoAberto(jogo, tempoNum);
      let tipoIndicador = null, valor = null;
      if (pgFav && pgFav.tipo === 'completo') { tipoIndicador = 'gonza'; valor = pgFav.minutoChute; }
      else if (pgFav && pgFav.tipo === 'gonza2') { tipoIndicador = 'gonza2'; valor = pgFav.minutoChute; }
      else if (ja) { tipoIndicador = 'aberto'; valor = `${ja.minCasa}-${ja.minFora}`; }
      if (tipoIndicador) estado.padraoGols2T[stratKey] = { tipoIndicador, valor };
    }

    if (tempoNum >= 45) {
      estado.min45Avaliado[stratKey] = true;
      const padrao = estado.padraoGols2T[stratKey];
      const totalGols = golsCasa + golsFora;
      if (padrao && totalGols <= 1) {
        estado.stratsDisparadas = estado.stratsDisparadas || {};
        estado.stratsDisparadas[stratKey] = true;
        const entradaTexto = totalGols === 0 ? 'Over 0,5 (jogo todo)' : 'Over 1,5 (jogo todo)';
        await dispararAlertaIndicador(jogo, estado, stratKey, padrao.tipoIndicador, '1T', padrao.valor, {
          entradaReal: true, entradaEspecialTexto: entradaTexto,
        });
      }
    }
  }
}

function getLadoAlvoEstrategia(stratKey, jogo, hoje, pendJogo) {
  switch (stratKey) {
    case 'favorito_ht_gonza':
    case 'lay_away_manu':
    case 'lay_manu4':
    case 'back_gonza_xg':
    case 'lay_0x1_ia':
    case 'lay_gol_visit':
      return 'casa';
    case 'lay_1x0_ia':
    case 'lay_gol_mand':
      return 'fora';
    case 'lay_xg': {
      const p = (pendJogo || []).find(x => x.strat === 'lay_xg');
      return p?.lay_team === 'home' ? 'casa' : 'fora';
    }
    default:
      return null;
  }
}

function checarAvisoSaida(jogo, info, ladoAlvo, tempoNum) {
  if (!ladoAlvo || info.avisoSaida) return false;
  const ladoOp = ladoOposto(ladoAlvo);
  const reacaoOp = checaReacaoOponente(jogo, ladoOp, tempoNum);
  if (reacaoOp) {
    let descricao;
    if (reacaoOp.tipo === 'momentum_forte') descricao = `momentum ${reacaoOp.valor} + ${reacaoOp.chute === 'chute_no_gol' ? 'chute no gol' : 'chute pra fora'} (min ${reacaoOp.minuto})`;
    else if (reacaoOp.tipo === 'media_sustentada') descricao = `média ${reacaoOp.media} sustentada nos últ. 5min`;
    else descricao = `${reacaoOp.qtd} chutes nos últ. 5min`;
    info.avisoSaida = `⚠️ Oponente reagiu — ${descricao}\n⚠️ Considerar proteção/saída`;
    return true;
  }
  const vermelho = (jogo.eventos || []).find(e => e.tipo_evento === 'cartao_vermelho' && e.lado === ladoAlvo);
  if (vermelho) {
    info.avisoSaida = `🔴 Cartão vermelho nosso (min ${vermelho.minuto})\n⚠️ Saída recomendada`;
    return true;
  }
  return false;
}

function registrarPressaoGonza(info, pg, periodo, stratKey) {
  if (!pg) {
    info.semEfAtivoPeriodo = info.semEfAtivoPeriodo || {};
    info.semEfAtivoPeriodo[periodo] = false;
    return false;
  }
  let mudou = false;
  if (pg.tipo === 'completo' || pg.tipo === 'gonza2') {
    const chave = pg.tipo === 'completo' ? 'gonza' : 'gonza2';
    if (registrarIndicador(info, chave, periodo, pg.minutoChute)) {
      mudou = true;
      if (!info.entradaConfirmada) {
        info.entradaConfirmada = true;
        confirmarEntradaReal(info, stratKey, pg.tipo);
      }
    }
    info.semEfAtivoPeriodo = info.semEfAtivoPeriodo || {};
    info.semEfAtivoPeriodo[periodo] = false;
  } else if (pg.tipo === 'sem_eficiencia') {
    info.semEfAtivoPeriodo = info.semEfAtivoPeriodo || {};
    if (!info.semEfAtivoPeriodo[periodo]) {
      if (registrarIndicador(info, 'semEf', periodo, info.__tempoAtualParaSemEf)) mudou = true;
      info.semEfAtivoPeriodo[periodo] = true;
    }
  }
  return mudou;
}

function confirmarEntradaReal(info, stratKey, condicao) {
  const pendLive = registrarPendente({ ...info.__jogoParaRegistro }, `${stratKey}_live`, 'live');
  pendLive.condicao = condicao;
  pendLive.msgIds = info.ids;
  salvarArquivo(PEND_FILE, pendentes);
}

async function processarIndicadoresProprios(jogo, estado, jogoId, hoje) {
  if (jogo.tempo === 'Intervalo' || jogo.tempo === 'Encerrado') return;
  const tempoNum   = parseInt(jogo.tempo) || 0;
  const jaPassouHT = !!estado.passouHT;
  const is1T       = !jaPassouHT;
  const is2T       = jaPassouHT;
  const periodoAtual = is1T ? '1T' : '2T';
  const favorito   = getFavorito(jogo);
  const golsCasa   = parseInt(jogo.gols_casa) || 0;
  const golsFora   = parseInt(jogo.gols_fora) || 0;

  const pendJogo = pendentes.filter(p =>
    p.data === hoje && p.result === 'pendente' &&
    (p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`)
  );

  estado.stratsDisparadas = estado.stratsDisparadas || {};

  for (const stratKey of LADO_STRATS_PROPRIOS) {
    if (!pendJogo.some(p => p.strat === stratKey)) continue;
    const ladoAlvo = getLadoAlvoEstrategia(stratKey, jogo, hoje, pendJogo);
    if (!ladoAlvo) continue;

    const limitadaMin20 = LADO_STRATS_LIMITE_MIN20.includes(stratKey);
    const jaDisparou = estado.stratsDisparadas[stratKey];

    if (!jaDisparou) {
      if (STRATS_SEM_ALERTA_TG.includes(stratKey) || tempoNum > ALERTA_CORTE_MIN) continue; // 26/11 (v96): corte de 25' + estratégias fora do Telegram

      const pg = checaPressaoGonza(jogo, estado, ladoAlvo, tempoNum);
      const ja = checaJogoAberto(jogo, tempoNum);
      let entradaReal = false, tipoIndicador = null, valor = null;

      if (pg && pg.tipo === 'completo') { entradaReal = true; tipoIndicador = 'gonza'; valor = pg.minutoChute; }
      else if (pg && pg.tipo === 'gonza2') { entradaReal = true; tipoIndicador = 'gonza2'; valor = pg.minutoChute; }
      else if (ja) { entradaReal = true; tipoIndicador = 'aberto'; valor = `${ja.minCasa}-${ja.minFora}`; }
      else if (pg && pg.tipo === 'sem_eficiencia') { entradaReal = false; tipoIndicador = 'semEf'; valor = tempoNum; }

      if (tipoIndicador) {
        estado.stratsDisparadas[stratKey] = true;
        const placarAlerta = `${golsCasa}x${golsFora}`;
        const abriu = await dispararOuAtualizarConsolidado(jogo, estado, stratKey, tempoNum, placarAlerta, { entradaReal, tipoIndicador, valorIndicador: valor });
        if (!abriu) {
          await dispararAlertaIndicador(jogo, estado, stratKey, tipoIndicador, periodoAtual, valor, { ladoAlvo, entradaReal });
        }
      }
    } else if (estado.msgIds[stratKey]) {
      const info = estado.msgIds[stratKey];
      let mudou = false;
      const pg = checaPressaoGonza(jogo, estado, ladoAlvo, tempoNum);
      info.__tempoAtualParaSemEf = tempoNum;
      info.__jogoParaRegistro = jogo;
      if (registrarPressaoGonza(info, pg, periodoAtual, stratKey)) mudou = true;
      const ja = checaJogoAberto(jogo, tempoNum);
      if (ja) {
        const val = `${ja.minCasa}-${ja.minFora}`;
        if (registrarIndicador(info, 'aberto', periodoAtual, val)) {
          mudou = true;
          if (!info.entradaConfirmada) { info.entradaConfirmada = true; confirmarEntradaReal(info, stratKey, 'aberto'); }
        }
      }
      if (checarAvisoSaida(jogo, info, ladoAlvo, tempoNum)) mudou = true;
      if (mudou && !info.grupo1Status) await rerenderizarAlerta(jogo, estado, stratKey, info);
    } else if (estado.msgConsolidada && !estado.msgConsolidada.travado &&
               estado.msgConsolidada.estrategias.some(e => e.stratKey === stratKey)) {
      estado.msgConsolidada.__tempoAtualParaSemEf = tempoNum;
      estado.msgConsolidada.__jogoParaRegistro = jogo;
      const pg = checaPressaoGonza(jogo, estado, ladoAlvo, tempoNum);
      let mudou = registrarPressaoGonza(estado.msgConsolidada, pg, periodoAtual, stratKey);
      const ja = checaJogoAberto(jogo, tempoNum);
      if (ja) {
        const val = `${ja.minCasa}-${ja.minFora}`;
        if (registrarIndicador(estado.msgConsolidada, 'aberto', periodoAtual, val)) mudou = true;
      }
      if (checarAvisoSaida(jogo, estado.msgConsolidada, ladoAlvo, tempoNum)) mudou = true;
      if (mudou) await rerenderizarConsolidado(jogo, estado);
    }
  }

  await processarGolsMin45(jogo, estado, pendJogo, tempoNum, golsCasa, golsFora);

  for (const stratKey of GOLS_STRATS_PROPRIOS) {
    if (!pendJogo.some(p => p.strat === stratKey)) continue;
    if (STRATS_SEM_ALERTA_TG.includes(stratKey)) continue; // 26/11 (v96)
    if (stratKey !== 'gol_no_final' && !estado.stratsDisparadas[stratKey] && tempoNum > ALERTA_CORTE_MIN) continue; // 26/11 (v96): corte de 25'
    if (!periodoValidoParaGols(stratKey, is1T, is2T, tempoNum)) continue;
    if (!placarValidoParaGols(stratKey, golsCasa, golsFora)) continue;
    if (stratKey === 'felipe_over15' &&
        !estado.stratsDisparadas[stratKey] &&
        !felipeOver15Liberado(golsCasa, golsFora, tempoNum, is1T)) continue;
    if (AM_STRATS_FILTRADAS.includes(stratKey) &&
        !estado.stratsDisparadas[stratKey] &&
        !ambasMarcamLiberada(jogo, golsCasa, golsFora, tempoNum, is1T)) continue;

    const ladoZebraLocal = ladoOposto(favorito);
    const pgFav = checaPressaoGonza(jogo, estado, favorito, tempoNum);
    const pgZebra = (stratKey === 'gol_no_final') ? checaPressaoGonza(jogo, estado, ladoZebraLocal, tempoNum) : null;
    const ja = checaJogoAberto(jogo, tempoNum);
    const foraDoConsolidado = STRATS_FORA_DO_CONSOLIDADO.includes(stratKey);
    const jaDisparou = estado.stratsDisparadas[stratKey];

    if (!jaDisparou) {
      let pg = pgFav;
      if ((!pgFav || pgFav.tipo !== 'completo') && pgZebra?.tipo === 'completo') pg = pgZebra;
      else if (!pgFav && pgZebra) pg = pgZebra;

      let entradaReal = false, tipoIndicador = null, valor = null;
      if (pg && pg.tipo === 'completo') { entradaReal = true; tipoIndicador = 'gonza'; valor = pg.minutoChute; }
      else if (pg && pg.tipo === 'gonza2') { entradaReal = true; tipoIndicador = 'gonza2'; valor = pg.minutoChute; }
      else if (ja) { entradaReal = true; tipoIndicador = 'aberto'; valor = `${ja.minCasa}-${ja.minFora}`; }
      else if (pg && pg.tipo === 'sem_eficiencia') { entradaReal = false; tipoIndicador = 'semEf'; valor = tempoNum; }

      if (tipoIndicador) {
        estado.stratsDisparadas[stratKey] = true;
        if (foraDoConsolidado) {
          await dispararAlertaIndicador(jogo, estado, stratKey, tipoIndicador, periodoAtual, valor, { entradaReal });
        } else {
          const placarAlerta = `${golsCasa}x${golsFora}`;
          const abriu = await dispararOuAtualizarConsolidado(jogo, estado, stratKey, tempoNum, placarAlerta, { entradaReal, tipoIndicador, valorIndicador: valor });
          if (!abriu) {
            await dispararAlertaIndicador(jogo, estado, stratKey, tipoIndicador, periodoAtual, valor, { entradaReal });
          }
        }
      }
    } else if (estado.msgIds[stratKey]) {
      const info = estado.msgIds[stratKey];
      let mudou = false;
      info.__tempoAtualParaSemEf = tempoNum;
      info.__jogoParaRegistro = jogo;
      for (const pg of [pgFav, pgZebra]) {
        if (registrarPressaoGonza(info, pg, periodoAtual, stratKey)) mudou = true;
      }
      if (ja) {
        const val = `${ja.minCasa}-${ja.minFora}`;
        if (registrarIndicador(info, 'aberto', periodoAtual, val)) {
          mudou = true;
          if (!info.entradaConfirmada) { info.entradaConfirmada = true; confirmarEntradaReal(info, stratKey, 'aberto'); }
        }
      }
      if (mudou) await rerenderizarAlerta(jogo, estado, stratKey, info);
    } else if (!foraDoConsolidado && estado.msgConsolidada && !estado.msgConsolidada.travado &&
               estado.msgConsolidada.estrategias.some(e => e.stratKey === stratKey)) {
      estado.msgConsolidada.__tempoAtualParaSemEf = tempoNum;
      estado.msgConsolidada.__jogoParaRegistro = jogo;
      let mudou = false;
      for (const pg of [pgFav, pgZebra]) {
        if (registrarPressaoGonza(estado.msgConsolidada, pg, periodoAtual, stratKey)) mudou = true;
      }
      if (ja) {
        const val = `${ja.minCasa}-${ja.minFora}`;
        if (registrarIndicador(estado.msgConsolidada, 'aberto', periodoAtual, val)) mudou = true;
      }
      if (mudou) await rerenderizarConsolidado(jogo, estado);
    }
  }
}

const GRUPO1_STRATS = ['favorito_ht_gonza','lay_away_manu','lay_manu4','back_gonza_xg','lay_xg'];

async function processarEstadoGrupo1(jogo, estado, jogoId, hoje) {
  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const tempo     = jogo.tempo === 'Intervalo' ? (estado.ultimoMinuto || 45) : (parseInt(jogo.tempo) || 0);
  const isHT      = jogo.tempo === 'Intervalo';
  const links     = linksExchanges(jogo.urls_exchanges || {});

  function calcularTransicao(statusAtual, minutoGolContraAtual, alvoGols, contraGols, alvo) {
    if (!statusAtual) {
      if (alvoGols > contraGols) return { status: 'green' };
      if (contraGols > alvoGols) return { status: 'atencao', minutoGolContra: tempo };
      return null;
    }
    if (statusAtual === 'atencao') {
      if (alvoGols > contraGols) return { status: 'green' };
      if (tempo > 60 && !isHT) return { status: 'red' };
      const pgReacao = checaPressaoGonza(jogo, estado, alvo, tempo);
      const jaReacao = checaJogoAberto(jogo, tempo);
      const temReacao = (pgReacao && (pgReacao.tipo === 'completo' || pgReacao.tipo === 'gonza2')) || !!jaReacao;
      if (temReacao && tempo > (minutoGolContraAtual || 0)) return { status: 'reacao' };
      return null;
    }
    return null;
  }

  function alvoDaStrat(stratKey) {
    if (stratKey === 'lay_xg') {
      const pendLayXg = pendentes.find(p => p.condicao === 'lay_xg' && p.data === hoje &&
        (p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`));
      return pendLayXg?.lay_team === 'home' ? 'casa' : 'fora';
    }
    return 'casa';
  }

  const rotuloStatus = {
    atencao: '⚠️ time contra na frente — avaliar reação',
    reacao: '🔄 reação confirmada — considerar Lay contra o time da frente',
    red: '❌ sem reação confirmada',
    green: '✅ green',
  };

  for (const stratKey of GRUPO1_STRATS) {
    const info = estado.msgIds[stratKey];
    if (!info || !info.ids?.length) continue;
    if (info.grupo1Status === 'green') continue;

    const alvo = alvoDaStrat(stratKey);
    const alvoGols = alvo === 'casa' ? golsCasa : golsFora;
    const contraGols = alvo === 'casa' ? golsFora : golsCasa;
    const t = calcularTransicao(info.grupo1Status, info.minutoGolContra, alvoGols, contraGols, alvo);
    if (!t) continue;
    info.grupo1Status = t.status;
    if (t.minutoGolContra) info.minutoGolContra = t.minutoGolContra;

    const extras = montarLinhasIndicadores(info).join('\n');
    const extrasTxt = extras ? `\n${extras}` : '';
    const avisoTxt = info.avisoSaida ? `\n${info.avisoSaida}` : '';
    const confExtra = blocoConfiabilidadeMsg(estado) ? `\n${blocoConfiabilidadeMsg(estado)}` : '';
    const corpoExtra = `${extrasTxt}${avisoTxt}${confExtra}`;
    const display = STRAT_DISPLAY[stratKey] || stratKey;
    const fixo = `${display}\n⚽ <b>${jogo.mandante} x ${jogo.visitante}</b>\n⏱ ${info.tempoAlerta}' · 📊 ${info.placarAlerta}\n─────────────────`;
    await editTelegram(info.ids, `${fixo}\n${rotuloStatus[t.status]} · ${golsCasa}x${golsFora} (min ${tempo})${corpoExtra}${links}`);
  }

  if (estado.msgConsolidada?.ids?.length) {
    let mudouAlgo = false;
    for (const e of estado.msgConsolidada.estrategias) {
      if (!GRUPO1_STRATS.includes(e.stratKey)) continue;
      if (e.grupo1Status === 'green') continue;

      const alvo = alvoDaStrat(e.stratKey);
      const alvoGols = alvo === 'casa' ? golsCasa : golsFora;
      const contraGols = alvo === 'casa' ? golsFora : golsCasa;
      const t = calcularTransicao(e.grupo1Status, e.minutoGolContra, alvoGols, contraGols, alvo);
      if (!t) continue;
      e.grupo1Status = t.status;
      if (t.minutoGolContra) e.minutoGolContra = t.minutoGolContra;
      mudouAlgo = true;
    }
    if (mudouAlgo && !estado.msgConsolidada.travado) await rerenderizarConsolidado(jogo, estado);
  }
}

async function processarAlertasLive(jogo, estado, jogoId, hoje) {
  const tempoNum = parseInt(jogo.tempo) || 0;
  const isHT = jogo.tempo === 'Intervalo';
  const is1T = !isHT && !estado.passouHT;
  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const total = golsCasa + golsFora;

  const pendJogo = pendentes.filter(p =>
    p.data === hoje && p.result === 'pendente' &&
    (p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`)
  );

  if (pendJogo.some(p => p.strat === 'over05_ht') && !estado.msgIds['over15_ht']) {
    if (is1T && total === 1 && tempoNum <= 20) {
      const favorito = getFavorito(jogo);
      const pg = checaPressaoGonza(jogo, estado, favorito, tempoNum) || checaPressaoGonza(jogo, estado, ladoOposto(favorito), tempoNum);
      const ja = checaJogoAberto(jogo, tempoNum);
      if (pg && pg.tipo === 'completo') {
        await dispararAlertaIndicador(jogo, estado, 'over15_ht', 'gonza', '1T', pg.minutoChute, { entradaReal: true });
      } else if (pg && pg.tipo === 'gonza2') {
        await dispararAlertaIndicador(jogo, estado, 'over15_ht', 'gonza2', '1T', pg.minutoChute, { entradaReal: true });
      } else if (ja) {
        await dispararAlertaIndicador(jogo, estado, 'over15_ht', 'aberto', '1T', `${ja.minCasa}-${ja.minFora}`, { entradaReal: true });
      } else if (pg && pg.tipo === 'sem_eficiencia') {
        await dispararAlertaIndicador(jogo, estado, 'over15_ht', 'semEf', '1T', tempoNum, { entradaReal: false });
      }
    }
  }
}
// 26/11 (v96) — Over 2,5 (fechamento < 1,49): fecha no fim do jogo com GREEN (3+ gols) ou RED, editando as mensagens

// ── 26/11 (v98) — 🧪 VALIDAÇÃO: AZARÃO COM INDICADOR AOS 20' (só grupo de validação) ─────────
// Base: 13.727 jogos com favorito acima de 2 → 2.400 com indicador do azarão até o min 20 e NENHUM do favorito.
// Só alerta se aos 20' o jogo está 0x0 ou com o azarão na frente (favorito na frente = não manda).
// Odd real do empate-anula / dupla chance NÃO vem da API: o Luis anota na hora. Não mexe no observador.
const VAL_AZR_FAV_MIN = 2.0;
const VAL_AZR_STATS = {
  zero:  { rot: '0x0 aos 20\'',            n: 1509, az: 33.8, emp: 32.3, fav: 33.9, dc: 1.51, vit: 2.96, dnb: 2.00 },
  frente:{ rot: 'azarão na frente aos 20\'', n: 442,  az: 64.9, emp: 19.9, fav: 15.2, dc: 1.18, vit: 1.54, dnb: 1.23 },
};
const VAL_AZR_LABEL = { jan: '📊 Janela 6min/180', gonza: '🟣 Pressão Gonza', cant: '🌧️🚩 Chuva de Cantos', raio: '⚡ Raio + chute/escanteio' };
function indicadoresLado(jogo, lado, lim) {
  const opp = lado === 'casa' ? 'fora' : 'casa';
  const TS = ['chute_no_gol', 'chute_para_fora', 'chute_bloqueado', 'chute_na_trave'];
  const evs = (jogo.eventos || []).filter(e => e.minuto <= lim && (e.periodo || '1_tempo') === '1_tempo');
  const mo = {};
  (jogo.momentum || []).forEach(m => { if (m.minuto <= lim) mo[m.minuto] = m; });
  const val = (m, l) => { const x = mo[m]; return x ? ((l === 'casa' ? x.valor_casa : x.valor_fora) || 0) : 0; };
  const H = {};
  for (let fim = 6; fim <= lim; fim++) {
    let ok = true, soma = 0;
    for (let m = fim - 5; m <= fim; m++) { if (!mo[m]) { ok = false; break; } soma += Math.abs(val(m, lado)); }
    if (ok && soma / 6 >= 180) { H.jan = fim; break; }
  }
  for (let t = 5; t <= lim; t++) {
    const ms = []; for (let m = t - 4; m <= t; m++) ms.push(m);
    if (ms.some(m => val(m, opp) !== 0)) continue;
    const media = ms.reduce((a, m) => a + Math.abs(val(m, lado)), 0) / 5;
    const ch = evs.filter(e => e.lado === lado && ms.includes(e.minuto) && TS.includes(e.tipo_evento));
    if ((media >= 136 && ch.length) || media >= 180) { H.gonza = t; break; }
  }
  const c = evs.filter(e => e.tipo_evento === 'escanteio' && e.lado === lado).map(e => e.minuto).sort((a, b) => a - b);
  for (let i = 0; i + 2 < c.length; i++) { if (c[i + 2] - c[i] <= 9) { H.cant = c[i + 2]; break; } }
  const raios = evs.filter(e => e.tipo_evento === 'raio' && e.lado === lado).sort((a, b) => a.minuto - b.minuto);
  for (const r of raios) {
    if (evs.some(e => (e.tipo_evento === 'chute_no_gol' || e.tipo_evento === 'escanteio') && e.lado === lado && Math.abs(e.minuto - r.minuto) <= 3)) { H.raio = r.minuto; break; }
  }
  return H;
}
async function processarValidacaoAzarao(jogo, estado, jogoId) {
  if (estado.valAzarao) return;
  if (estado.passouHT || jogo.tempo === 'Intervalo' || jogo.tempo === 'Encerrado') return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (tempoNum < 20) return;
  if (tempoNum > 21) { estado.valAzarao = { descartado: true }; return; }   // só quem o server pegou aos 20'
  const oc = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa), of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora);
  if (!isFinite(oc) || !isFinite(of_) || Math.min(oc, of_) <= VAL_AZR_FAV_MIN) { estado.valAzarao = { descartado: true }; return; }
  const favLado = oc <= of_ ? 'casa' : 'fora', azrLado = favLado === 'casa' ? 'fora' : 'casa';
  const gols = (jogo.eventos || []).filter(e => e.tipo_evento === 'gol' && e.minuto <= 20);
  const sf = gols.filter(e => e.lado === favLado).length, sa = gols.filter(e => e.lado === azrLado).length;
  const st = (sf === 0 && sa === 0) ? 'zero' : (sa > sf ? 'frente' : null);
  if (!st) { estado.valAzarao = { descartado: true, motivo: 'favorito na frente/empate com gols' }; return; }
  const Ha = indicadoresLado(jogo, azrLado, 20), Hf = indicadoresLado(jogo, favLado, 20);
  if (!Object.keys(Ha).length || Object.keys(Hf).length) { estado.valAzarao = { descartado: true, motivo: 'indicadores' }; return; }
  const S = VAL_AZR_STATS[st];
  const f2 = (v) => Number(v).toFixed(2).replace('.', ',');
  const f1 = (v) => Number(v).toFixed(1).replace('.', ',');
  const dcJ = S.dc, dcM = S.dc * 1.05, vJ = S.vit, vM = S.vit * 1.05, dJ = S.dnb, dM = S.dnb * 1.05;
  const nomeAzr = azrLado === 'casa' ? jogo.mandante : jogo.visitante;
  const nomeFav = favLado === 'casa' ? jogo.mandante : jogo.visitante;
  const gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
  const lista = Object.entries(Ha).map(([k, m]) => `${VAL_AZR_LABEL[k] || k} (${m}')`).join(' · ');
  const textoBase = [
    "🧪 <b>VALIDAÇÃO — AZARÃO COM INDICADOR (20')</b>",
    `⚽ <b>${nomesComOdd(jogo)}</b>`,
    `⏱ ${tempoNum}' · 📊 ${gc}x${gf} · favorito: ${nomeFav} · azarão: ${nomeAzr}`,
    `🔎 Azarão: ${lista}`,
    '🔎 Favorito: sem indicador até o 20\'',
    '─────────────────',
    `📐 Base 33 mil — ${S.rot} (${S.n} jogos): azarão ganha ${f1(S.az)}% · empate ${f1(S.emp)}% · favorito ${f1(S.fav)}%`,
    `• Empate-anula no azarão: justa ${f2(dJ)} · mínima ${f2(dM)}`,
    `• Dupla chance do azarão: justa ${f2(dcJ)} · mínima ${f2(dcM)}`,
    `• Vitória do azarão: justa ${f2(vJ)} · mínima ${f2(vM)}`,
    '✍️ Anotar a odd real do empate-anula e da dupla chance',
  ].join('\n');
  const links = linksExchanges(jogo.urls_exchanges || {});
  estado.valAzarao = { azrLado, favLado, st, textoBase, links, msgIds: await sendTelegramPessoal(textoBase + links) };
  console.log(`[validação azarão] ${jogoId} → alerta aos ${tempoNum}' (${st})`);
}
async function fecharValidacaoAzarao(jogo, estado) {
  const v = estado && estado.valAzarao;
  if (!v || v.descartado || v.fechado || !v.msgIds) return;
  v.fechado = true;
  let gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
  if (estado.placarTempoNormal) {
    const [pc, pf] = estado.placarTempoNormal.split('x').map(Number);
    if (!isNaN(pc) && !isNaN(pf)) { gc = pc; gf = pf; }
  }
  const gAz = v.azrLado === 'casa' ? gc : gf, gFav = v.azrLado === 'casa' ? gf : gc;
  const dnb = gAz > gFav ? '✅ GREEN' : gAz === gFav ? '⚪ ANULADA' : '❌ RED';
  const dc  = gAz >= gFav ? '✅ GREEN' : '❌ RED';
  const vit = gAz > gFav ? '✅ GREEN' : '❌ RED';
  const fim = `\n─────────────────\n🏁 FT ${gc}x${gf}\n• Empate-anula: ${dnb}\n• Dupla chance: ${dc}\n• Vitória do azarão: ${vit}`;
  await editTelegram(v.msgIds, v.textoBase + fim + (v.links || '')).catch(() => {});
  console.log(`[validação azarão] ${jogo.mandante} x ${jogo.visitante} → ${gc}x${gf} (DNB ${dnb})`);
}

// ── 08/12 (v102) — 🧪 VALIDAÇÃO: GRUPOS DE CONFIABILIDADE + QUALQUER ALERTA ATÉ O MIN 20 (só grupo de validação) ─────
// Substitui a validação do azarão (v98). Jogo que está num dos grupos abaixo + alerta (os mesmos do Telegram, guardados em
// estado.alertasObs) até o min 20, com 0 ou 1 gol no momento do alerta → UM card por jogo no grupo de validação (primeiro gatilho;
// se um 2º alerta encaixar em outro grupo, o mesmo card é editado). Fecha com GREEN/RED no fim do jogo.
// Fav 🟡+Gols 🟡 / 🟡+🟢: só alerta do FAVORITO vale para DC/vitória; Tempestade e Trocação (isolados) são indicador de GOLS.
// Gols (Over 1,5 / 2,5) só quando o H2H tem média > 2,6 (mín. 3 confrontos) nos grupos de Fav/Gols; os grupos de Over 2,5 < 1,49
// e Over 2,5 + BTTS < 1,49 não precisam de H2H. Base: 01/11–07/12 (alerta até o min 20, 0 ou 1 gol). Mínima = justa × 1,05.
const VG_CORTE_MIN = 20;
const VG_H2H_MEDIA = 2.6;
const VG_FAV_V_MIN = 3;   // 09/12 (v104): vitórias do favorito no H2H para liberar DC / Favorito vence
const VG_BASE_LABEL = 'Base 01/11–07/12 · alerta até o min 20 · 0 ou 1 gol';
const VG_GRUPOS = {
  s3:  { rot: 'Fav 🟡 + Gols 🟡', ok: (x) => x.cf === 'media' && x.cg === 'media',
         fav:  [{ k: 'dc', j: 1.16 }, { k: 'vence', j: 1.50 }], favN: 99,
         gols: [{ k: 'o15', j: 1.18 }, { k: 'o25', j: 1.43 }], golsN: 67 },
  s3b: { rot: 'Fav 🟡 + Gols 🟢', ok: (x) => x.cf === 'media' && x.cg === 'alta',
         fav:  [{ k: 'dc', j: 1.19 }, { k: 'vence', j: 1.61 }], favN: 87,
         gols: [{ k: 'o15', j: 1.24 }, { k: 'o25', j: 1.68 }], golsN: 57 },
  s5:  { rot: 'Fav 🟢 + Gols 🟢', ok: (x) => x.cf === 'alta' && x.cg === 'alta',
         gols: [{ k: 'o15', j: 1.17 }, { k: 'o25', j: 1.40 }], golsN: 14, qualquer: true },
  s1:  { rot: 'Fav < 1,30 + Over 2,5 < 1,49', ok: (x) => x.fav != null && x.fav < 1.30 && x.o25 != null && x.o25 < 1.49,
         tudo: [{ k: 'vence', j: 1.04 }], tudoN: 75 },
  s2:  { rot: 'Over 2,5 < 1,49', ok: (x) => x.o25 != null && x.o25 < 1.49,
         tudo: [{ k: 'o25', j: 1.30 }], tudoN: 182 },
  s6:  { rot: 'Over 2,5 e BTTS < 1,49', ok: (x) => x.o25 != null && x.o25 < 1.49 && x.btts != null && x.btts < 1.49,
         tudo: [{ k: 'o25', j: 1.26 }], tudoN: 48 },
};
function vgNivel(v) {
  const t = String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return t.startsWith('alta') ? 'alta' : t.startsWith('media') ? 'media' : t.startsWith('baixa') ? 'baixa' : null;
}
function vgNum(v) { return v != null && v !== '' && isFinite(Number(v)) ? Number(v) : null; }
// alertas que valem: até o min 20 e com 0 ou 1 gol; 'gols' = Tempestade/Trocação isolados; o resto (inclui Combo) = 'fav'
// 08/12 (v103): além dos alertas oficiais (alertasObs), entram os indicadores de momentum do 1T registrados em estado.vgMom
function vgAlertas(estado) {
  const out = [];
  const lista = (estado.alertasObs || []).map(a => ({ key: a.key, tipo: a.tipo, minuto: a.minuto, placar: a.placar, combo: a.combo, gols: String(a.key || '').startsWith('ni_') && !a.combo }));
  const temOficialNi = (estado.alertasObs || []).some(a => String(a.key || '').startsWith('ni_'));
  for (const a of (estado.vgMom || [])) {
    if (a.gols && temOficialNi) continue;       // Trocação/Tempestade que já foi alerta oficial não repete
    lista.push({ key: a.key, tipo: a.tipo, minuto: a.minuto, placar: a.placar, combo: false, gols: !!a.gols });
  }
  for (const a of lista) {
    if (typeof a.minuto !== 'number' || a.minuto > VG_CORTE_MIN) continue;
    const m = String(a.placar || '').match(/(\d+)\s*x\s*(\d+)/);
    if (!m || (parseInt(m[1]) + parseInt(m[2])) > 1) continue;
    out.push({ tipo: a.gols ? 'gols' : 'fav', nome: String(a.tipo || a.key || ''), minuto: a.minuto, placar: a.placar });
  }
  return out.sort((x, y) => x.minuto - y.minuto);
}
// 08/12 (v103): lê os indicadores de momentum do 1T direto dos eventos (o observador só os grava quando a página abre)
function vgGolsAte(jogo, m) {
  let c = 0, f = 0;
  for (const e of (jogo.eventos || [])) if (e.tipo_evento === 'gol' && e.minuto <= m) { if (e.lado === 'casa') c++; else f++; }
  return [c, f];
}
function vgRegistrarMomentum(jogo, estado) {
  const t = parseInt(jogo.tempo) || 0;
  if (!t || estado.passouHT || jogo.tempo === 'Intervalo') return;
  const lim = Math.min(t, VG_CORTE_MIN);
  estado.vgMom = estado.vgMom || [];
  const add = (key, tipo, minuto, gols) => {
    if (minuto == null || minuto > VG_CORTE_MIN || minuto < 0) return;
    if (estado.vgMom.some(x => x.key === key)) return;
    const [c, f] = vgGolsAte(jogo, minuto);
    estado.vgMom.push({ key, tipo, minuto, placar: `${c}x${f}`, gols: !!gols });
  };
  const rodar = (fn) => { try { return fn(); } catch (e) { return null; } };
  const pg = rodar(() => (t >= 5 && t <= VG_CORTE_MIN) ? (checaPressaoGonza(jogo, estado, 'casa', t) || checaPressaoGonza(jogo, estado, 'fora', t)) : null);
  if (pg) add('mm_pressao_gonza', pg.tipo === 'gonza2' ? '🔵 Gonza 2' : '🟣 Pressão Gonza', pg.minutoChute || t);
  add('mm_chuva_cantos', '🌧️🚩 Chuva de Cantos', rodar(() => checaChuvaDeCantos(jogo, 1, lim)));
  add('mm_ta_relampegando', '⚡⚡⚡ Tá Relampegando', rodar(() => checaTaRelampegando(jogo, 1, lim)));
  add('mm_relampago_triangular', '⚡🔺 Relâmpago Triangular', rodar(() => checaRelampagoTriangular(jogo, 1, lim)));
  add('mm_trocacao', '🥊 Trocação Gonza', rodar(() => checaTrocacaoGonza(jogo, lim)), true);
  add('mm_tempestade', '⛈️ Tempestade Cruzada Gonza', rodar(() => checaTempestadeCruzadaGonza(jogo, lim)), true);
  add('mm_raio_gol', '⚡ Raio+Gol (5min)', rodar(() => checaRaioGol5min(jogo, 0, lim)));
  add('mm_janela6', '📊 Janela 6min média≥180', rodar(() => checaJanela6min180(jogo, lim)));
  const pm = estado.padraoMin10;
  if (pm && (pm.bloco1 || pm.bloco2)) add('mm_padrao_min10', '📐 Padrão Min10', 10);
}
function vgContexto(jogo, estado) {
  const oc = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa), of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora);
  if (!isFinite(oc) || !isFinite(of_)) return null;
  const favLado = oc <= of_ ? 'casa' : 'fora';
  const cn = estado.confNiveis || {}, om = estado.oddsMercado || {};
  const h = estado.h2hResumo;
  const h2hOk = !!(h && h.disponivel && h.n >= 3 && vgNum(h.mediaGols) != null && Number(h.mediaGols) > VG_H2H_MEDIA);
  return {
    favLado, fav: Math.min(oc, of_),
    cf: vgNivel(cn.favorito), cg: vgNivel(cn.gols),
    o25: vgNum(om.over25), btts: vgNum([om.btts, om.ambas, om.bttsSim].find(v => vgNum(v) != null)),
    h2hOk, h,
    // 09/12 (v104): DC/vitória só com o favorito com 3+ vitórias no H2H (H2H vem do ponto de vista do mandante: fav visitante = coluna D)
    favV: (h && h.disponivel) ? (favLado === 'casa' ? h.mandanteV : h.mandanteD) : null,
    favOk: !!(h && h.disponivel && Number(favLado === 'casa' ? h.mandanteV : h.mandanteD) >= VG_FAV_V_MIN),
  };
}
// devolve [{ g, rot, linhas:[{k,j,n}] }] com o que vale entrar, dado o contexto e os alertas
function vgAvaliar(x, alertas) {
  if (!x || !alertas.length) return [];
  const temFav = alertas.some(a => a.tipo === 'fav');
  const temGols = alertas.some(a => a.tipo === 'gols');
  const res = [];
  for (const [g, G] of Object.entries(VG_GRUPOS)) {
    if (!G.ok(x)) continue;
    const linhas = [];
    if (G.tudo) G.tudo.forEach(l => linhas.push({ ...l, n: G.tudoN }));
    // v104: DC/vence só com favorito 3+V no H2H; com menos de 3V o jogo vai para GOLS (qualquer alerta, H2H 3+ jogos e média > 2,6)
    if (G.fav && temFav && x.favOk) G.fav.forEach(l => linhas.push({ ...l, n: G.favN }));
    if (G.gols && x.h2hOk && (G.qualquer || !G.fav || !x.favOk || temGols)) G.gols.forEach(l => linhas.push({ ...l, n: G.golsN })); // favorito 3+V: gols só com alerta de gols (Tempestade/Trocação)
    if (linhas.length) res.push({ g, rot: G.rot, linhas });
  }
  return res;
}
const VG_NOME_LINHA = (k, nomeFav) => ({
  dc: `Dupla chance ${nomeFav}`, vence: `${nomeFav} vence`, o15: 'Over 1,5', o25: 'Over 2,5',
})[k] || k;
function vgTextoGrupos(avaliacao, nomeFav) {
  const f2 = (v) => Number(v).toFixed(2).replace('.', ',');
  const partes = [];
  for (const a of avaliacao) {
    partes.push(`<b>${a.rot}</b>`);
    for (const l of a.linhas) partes.push(`• ${VG_NOME_LINHA(l.k, nomeFav)}: justa ${f2(l.j)} · mínima ${f2(l.j * 1.05)} <i>(${l.n} jogos)</i>`);
  }
  return partes.join('\n');
}
async function processarValidacaoGrupos(jogo, estado, jogoId) {
  if (estado.passouHT || jogo.tempo === 'Intervalo' || jogo.tempo === 'Encerrado') return;
  const tempoNum = parseInt(jogo.tempo) || 0;
  if (tempoNum > 25) return;                     // card só sai com o alerta recente (não depois de reinício/atraso)
  vgRegistrarMomentum(jogo, estado);
  const alertas = vgAlertas(estado);
  if (!alertas.length) return;
  const x = vgContexto(jogo, estado);
  if (!x) return;
  const aval = vgAvaliar(x, alertas);
  if (!aval.length) return;
  const nomeFav = x.favLado === 'casa' ? jogo.mandante : jogo.visitante;
  const sig = aval.map(a => a.g + ':' + a.linhas.map(l => l.k).join('')).join('|') + '#' + alertas.map(a => a.nome + a.minuto).join(',');
  const v = estado.valGrupos;
  if (v && v.sig === sig) return;
  const cabecalho = v ? v.cabecalho : (() => {
    const gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
    return [
      '🧪 <b>VALIDAÇÃO — GRUPOS (alerta até o 20\')</b>',
      `⚽ <b>${nomesComOdd(jogo)}</b>`,
      `⏱ ${tempoNum}' · 📊 ${gc}x${gf} · favorito: ${nomeFav}`,
    ].join('\n');
  })();
  const f1 = (v2) => Number(v2).toFixed(1).replace('.', ',');
  const linhaAlertas = '🔔 Alertas: ' + alertas.map(a => `${obsEsc(a.nome)} (${a.minuto}')`).join(' · ');
  let linhaH2H = '';
  if (x.h && x.h.disponivel && x.h.n) {
    const favV = x.favLado === 'casa' ? x.h.mandanteV : x.h.mandanteD;
    const calc = estado.tendenciaGols && estado.tendenciaGols.mediaCalc != null ? ` · calc ${f1(estado.tendenciaGols.mediaCalc)}` : '';
    linhaH2H = `📚 H2H: ${nomeFav} ${favV}V em ${x.h.n} jogos · média ${f1(x.h.mediaGols)} gols${calc}${x.h2hOk ? ' ✅ média > 2,6' : ' (média ≤ 2,6: gols só nos grupos de Over 2,5 < 1,49)'}${!Object.values(VG_GRUPOS).some(G => G.fav && G.ok(x)) ? '' : x.favOk ? ` · ✅ fav ${VG_FAV_V_MIN}+V: DC/vence liberados` : ` · ⚠️ fav só ${favV}V (< ${VG_FAV_V_MIN}): sem DC/vence, vai para gols`}`;
  } else linhaH2H = '📚 H2H: sem dados';
  const texto = [
    cabecalho, linhaAlertas, linhaH2H,
    '─────────────────',
    vgTextoGrupos(aval, nomeFav),
    `📐 ${VG_BASE_LABEL}`,
    '✍️ Anotar a odd real da entrada',
  ].join('\n');
  const links = linksExchanges(jogo.urls_exchanges || {});
  if (!v) {
    estado.valGrupos = { favLado: x.favLado, cabecalho, sig, aval, texto, links, msgIds: await sendTelegramPessoal(texto + links) };
    console.log(`[validação grupos] ${jogoId} → alerta aos ${tempoNum}' (${aval.map(a => a.g).join(',')})`);
  } else {
    v.sig = sig; v.aval = aval; v.texto = texto;
    await editTelegram(v.msgIds, texto + (v.links || '')).catch(() => {});
    console.log(`[validação grupos] ${jogoId} → card editado (${aval.map(a => a.g).join(',')})`);
  }
}
async function fecharValidacaoGrupos(jogo, estado) {
  const v = estado && estado.valGrupos;
  if (!v || v.fechado || !v.msgIds || !v.msgIds.length) return;
  v.fechado = true;
  let gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
  if (estado.placarTempoNormal) {
    const [pc, pf] = estado.placarTempoNormal.split('x').map(Number);
    if (!isNaN(pc) && !isNaN(pf)) { gc = pc; gf = pf; }
  }
  const gFav = v.favLado === 'casa' ? gc : gf, gAdv = v.favLado === 'casa' ? gf : gc, tot = gc + gf;
  const nomeFav = v.favLado === 'casa' ? jogo.mandante : jogo.visitante;
  const verd = { dc: gFav >= gAdv, vence: gFav > gAdv, o15: tot >= 2, o25: tot >= 3 };
  const vistos = new Set(), linhas = [];
  for (const a of v.aval) for (const l of a.linhas) {
    if (vistos.has(l.k)) continue;
    vistos.add(l.k);
    linhas.push(`• ${VG_NOME_LINHA(l.k, nomeFav)}: ${verd[l.k] ? '✅ GREEN' : '❌ RED'}`);
  }
  const fim = `\n─────────────────\n🏁 FT ${gc}x${gf}\n${linhas.join('\n')}`;
  await editTelegram(v.msgIds, v.texto + fim + (v.links || '')).catch(() => {});
  console.log(`[validação grupos] ${jogo.mandante} x ${jogo.visitante} → ${gc}x${gf}`);
}

async function fecharOver25Fech(jogo, estado) {
  const of = estado && estado.over25Fech;
  if (!of || of.fechado) return;
  of.fechado = true;
  let gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
  if (estado.placarTempoNormal) {
    const [pc, pf] = estado.placarTempoNormal.split('x').map(Number);
    if (!isNaN(pc) && !isNaN(pf)) { gc = pc; gf = pf; }
  }
  const total = gc + gf;
  const emoji = total >= 3 ? '✅ GREEN' : '❌ RED';
  const htTxt = estado.htPlacar || '-';
  const linhaFim = `\n${emoji} · Over 2,5 · HT: ${htTxt} · FT: ${gc}x${gf}`;
  const links = linksExchanges(jogo.urls_exchanges || {});
  const semLinks = (t) => String(t || '').replace(links, '');
  if (of.msgIds && of.textoInicio) await editTelegram(of.msgIds, semLinks(of.textoInicio) + linhaFim + links).catch(() => {});
  for (const min of Object.keys(of.avisoIds || {})) {
    const t = of.avisoTextos && of.avisoTextos[min];
    if (t) await editTelegram(of.avisoIds[min], semLinks(t) + linhaFim + links).catch(() => {});
  }
  console.log(`[over 2,5 fechamento] ${jogo.mandante} x ${jogo.visitante} → ${emoji} (${gc}x${gf})`);
}

// ══════════════════════════════════════════════════════════════════════════════
// 01/12 (v100) — RESUMO DOS ALERTAS AO VIVO (sai à meia-noite, depois do resumo do card e do card do dia novo)
// Regra: vale o 1º alerta de cada jogo (Combo Forte, Favorito ht Gonza, Back Gonza xG, Lay Away Manu, Manu 4,
// 3 Indicadores, Over 0.5/1.5 HT do bot). Até o min 15 → Over HT (+ Over limite depois). Min 16–25 → +1 / +2 gols.
// 2º tempo: Gol no Final (+1 gol). Resultado sempre pelo placar do alerta: gols depois do alerta.
// ══════════════════════════════════════════════════════════════════════════════
const RA_TIPOS = ['favorito_ht_gonza', 'combo_forte', 'back_gonza_xg', 'lay_away_manu', 'lay_manu4', 'over05_ht', 'over15_ht'];
const RA_PRIO = { favorito_ht_gonza: 1, tres_ind: 2, combo_forte: 3, lay_away_manu: 4, lay_manu4: 4, back_gonza_xg: 5, over15_ht: 6, over05_ht: 6 };
const RA_ICONE = { favorito_ht_gonza: '🔵', tres_ind: '🔥', combo_forte: '⭐', lay_away_manu: '⚪', lay_manu4: '⚪', back_gonza_xg: '🔵', over15_ht: '🤖', over05_ht: '🤖' };
const raEsc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function raGols(pl) {
  const p = String(pl || '').split('x').map(Number);
  return (p.length === 2 && !isNaN(p[0]) && !isNaN(p[1])) ? p[0] + p[1] : null;
}
function raColetar(jogoId, estado, dataJogo) {
  const out = [];
  const cards = [...(estado.msgConsolidadasAnt || []), estado.msgConsolidada].filter(Boolean);
  for (const c of cards) {
    for (const e of (c.estrategias || [])) {
      const k = String(e.stratKey || '').replace(/_live$/, '');
      const m = parseInt(e.tempoNum);
      if (!RA_TIPOS.includes(k) || isNaN(m)) continue;
      out.push({ tipo: k, min: m, placar: e.placarAlerta || '0x0' });
    }
  }
  for (const [k, info] of Object.entries(estado.msgIds || {})) {
    const kb = k.replace(/_live$/, '');
    const m = parseInt(info && info.tempoAlerta);
    if (isNaN(m) || !info || !info.placarAlerta) continue;
    if (kb === 'over05_ht' || kb === 'over15_ht' || kb === 'gol_no_final') out.push({ tipo: kb, min: m, placar: info.placarAlerta });
  }
  for (const r of validacaoNovosIndicadores) {
    if (r.jogoId === jogoId && r.tipo === 'tres_indicadores' && (r.data === dataJogo || r.data === dataHoje())) {
      out.push({ tipo: 'tres_ind', min: r.minutoBatido, placar: r.placarNoMomento });
    }
  }
  // dedupe: mesmo tipo + mesmo minuto
  const vistos = new Set();
  return out.filter(a => { const k = a.tipo + '|' + a.min; if (vistos.has(k)) return false; vistos.add(k); return true; });
}
function raRegistro(jogoId, estado, hoje, pend) {
  const jogo = estado.jogo;
  if (!jogo) return null;
  const dj = jogo.data ? String(jogo.data).slice(0, 10) : hoje;
  const alertas = raColetar(jogoId, estado, dj);
  if (!alertas.length) return null;
  let gc = parseInt(jogo.gols_casa) || 0, gf = parseInt(jogo.gols_fora) || 0;
  if (estado.placarTempoNormal) {
    const [pc, pf] = estado.placarTempoNormal.split('x').map(Number);
    if (!isNaN(pc) && !isNaN(pf)) { gc = pc; gf = pf; }
  }
  return { data: dj, jogoId, jogo: `${jogo.mandante} x ${jogo.visitante}`, alertas, ht: estado.htPlacar || null, ft: `${gc}x${gf}`, pend: !!pend };
}
function registrarResumoAlertas(jogoId, estado, hoje) {
  try {
    const reg = raRegistro(jogoId, estado, hoje, false);
    if (!reg) return;
    const i = resumoAlertasDia.findIndex(r => r.jogoId === jogoId && r.data === reg.data);
    if (i >= 0) resumoAlertasDia[i] = reg; else resumoAlertasDia.push(reg);
    const corte = dataOffsetBRT(60);
    resumoAlertasDia = resumoAlertasDia.filter(r => r.data >= corte);
    salvarArquivo(RESUMO_ALERTAS_FILE, resumoAlertasDia);
  } catch (e) { console.error('[resumo alertas] erro ao registrar:', e.message); }
}
function raRegistrosDoDia(dataISO) {
  const regs = resumoAlertasDia.filter(r => r.data === dataISO);
  const ids = new Set(regs.map(r => r.jogoId));
  for (const [jogoId, estado] of Object.entries(estadoLive)) { // jogos ainda rolando = ⏳
    try {
      if (!estado || estado.encerrado || ids.has(jogoId) || !estado.jogo) continue;
      const dj = estado.jogo.data ? String(estado.jogo.data).slice(0, 10) : null;
      if (dj !== dataISO) continue;
      const reg = raRegistro(jogoId, estado, dataISO, true);
      if (reg) regs.push(reg);
    } catch (e) {}
  }
  return regs;
}
function raClassificar(regs) {
  const HT = [], P = [], G = [];
  for (const r of regs) {
    const ft = raGols(r.ft), ht = raGols(r.ht);
    const base = (r.alertas || [])
      .filter(a => a.tipo !== 'gol_no_final' && a.min <= 25 && raGols(a.placar) != null)
      .sort((a, b) => a.min - b.min || (RA_PRIO[a.tipo] || 9) - (RA_PRIO[b.tipo] || 9));
    if (base.length) {
      const a = base[0], g0 = raGols(a.placar);
      if (a.min <= 15) HT.push({ r, a, ht: (r.pend || ht == null) ? null : ht > g0, lim: r.pend ? null : ft > g0 });
      else P.push({ r, a, p1: r.pend ? null : ft > g0, p2: r.pend ? null : ft >= g0 + 2 });
    }
    const gnf = (r.alertas || []).filter(a => a.tipo === 'gol_no_final' && raGols(a.placar) != null).sort((a, b) => a.min - b.min)[0];
    if (gnf) G.push({ r, a: gnf, res: r.pend ? null : ft > raGols(gnf.placar) });
  }
  const porMin = (x, y) => x.a.min - y.a.min;
  HT.sort(porMin); P.sort(porMin); G.sort(porMin);
  return { HT, P, G };
}
function raMontarTexto(dataISO) {
  const [yyyy, mm, dd] = dataISO.split('-');
  const regs = raRegistrosDoDia(dataISO);
  const { HT, P, G } = raClassificar(regs);
  const cabecalho = `📊 <b>FUTATS LIVE — Resumo ${dd}/${mm}/${yyyy}</b>\n<i>(1º alerta de cada jogo · o minuto do alerta decide a entrada)</i>\n`;
  if (!HT.length && !P.length && !G.length) return { cabecalho, blocos: ['\nNenhum alerta ao vivo registrado neste dia.'], rodape: '' };
  const ic = (a) => RA_ICONE[a.tipo] || '•';
  const mk = (v, pend) => v === true ? '✅' : v === false ? '❌' : (pend ? '⏳' : '❔');
  const pl = (a) => { const p = String(a.placar || '0x0'); return p === '0x0' ? '' : ` (${p})`; };
  const conta = (vals) => ({ g: vals.filter(v => v === true).length, r: vals.filter(v => v === false).length });
  const fmt = (c) => {
    const n = c.g + c.r;
    if (!n) return '—';
    const pct = Math.round(100 * c.g / n);
    const justa = c.g ? (n / c.g).toFixed(2).replace('.', ',') : '—';
    return `${c.g} ✅ · ${c.r} ❌ · ${pct}% · justa ${justa}`;
  };
  let G_ = 0, R_ = 0;
  const soma = (c) => { G_ += c.g; R_ += c.r; };
  const blocos = [];

  // Seção 1 — Over HT (alerta até o min 15)
  if (HT.length) {
    let t = `\n⏱ <b>ALERTA ATÉ O MIN 15 → OVER HT</b>\n⭐ Combo · 🔥 3 Indicadores · 🔵 Fav ht Gonza/Back xG · ⚪ Manu · 🤖 bot\n`;
    for (const x of HT) {
      t += `${ic(x.a)} ${raEsc(x.r.jogo)} · ${x.a.min}'${pl(x.a)} · HT ${mk(x.ht, x.r.pend)} · Limite ${mk(x.lim, x.r.pend)}\n`;
    }
    const cHT = conta(HT.map(x => x.ht)), cLim = conta(HT.map(x => x.lim));
    soma(cHT); soma(cLim);
    t += `➜ Over HT: ${fmt(cHT)}\n➜ Over limite: ${fmt(cLim)}\n`;
    const porIcone = {};
    for (const x of HT) {
      if (x.ht == null) continue;
      const i = ic(x.a); porIcone[i] = porIcone[i] || { g: 0, n: 0 };
      porIcone[i].n++; if (x.ht) porIcone[i].g++;
    }
    const ordemIc = ['⭐', '🔥', '🔵', '⚪', '🤖'];
    const linhaIc = ordemIc.filter(i => porIcone[i]).map(i => `${i} ${porIcone[i].g}/${porIcone[i].n}`).join(' · ');
    if (linhaIc) t += `➜ Por alerta: ${linhaIc}\n`;
    blocos.push(t);
  }

  // Seção 2 — +1 / +2 gols (alerta do min 16 ao 25)
  if (P.length) {
    let t = `\n🔥 <b>ALERTA DO MIN 16 AO 25 → +1 GOL / +2 GOLS</b>\n`;
    for (const x of P) {
      t += `${ic(x.a)} ${raEsc(x.r.jogo)} · ${x.a.min}'${pl(x.a)} · +1 ${mk(x.p1, x.r.pend)} · +2 ${mk(x.p2, x.r.pend)}\n`;
    }
    const c1 = conta(P.map(x => x.p1)), c2 = conta(P.map(x => x.p2));
    soma(c1); soma(c2);
    t += `➜ +1 gol: ${fmt(c1)}\n➜ +2 gols: ${fmt(c2)}\n`;
    blocos.push(t);
  }

  // Seção 3 — 2º tempo (Gol no Final)
  if (G.length) {
    let t = `\n🕐 <b>2º TEMPO — +1 gol (Gol no Final)</b>\n`;
    for (const x of G) t += `${mk(x.res, x.r.pend)} ${raEsc(x.r.jogo)} · ${x.a.min}'\n`;
    const cg = conta(G.map(x => x.res));
    soma(cg);
    t += `➜ ${fmt(cg)}\n`;
    blocos.push(t);
  }

  const nTot = G_ + R_;
  const pctDia = nTot ? Math.round(100 * G_ / nTot) : 0;
  const justaDia = G_ ? (nTot / G_).toFixed(2).replace('.', ',') : '—';
  const pendN = regs.filter(r => r.pend).length;
  const rodape = `\n📈 <b>DIA: ${G_} ✅ · ${R_} ❌ · ${pctDia}% · justa ${justaDia}</b>` + (pendN ? `\n⏳ ${pendN} jogo(s) ainda rolando — o resultado deles não entrou na conta.` : '');
  return { cabecalho, blocos, rodape };
}
async function enviarResumoAlertasDia(dataAlvo = null) {
  const dia = dataAlvo || dataOffsetBRT(1);
  try {
    const { cabecalho, blocos, rodape } = raMontarTexto(dia);
    await enviarEmPartes(cabecalho, blocos, rodape);
    console.log(`[RESUMO ALERTAS] Resumo dos alertas de ${dia} enviado.`);
  } catch (e) {
    console.error('[RESUMO ALERTAS] erro:', e.message);
  }
}

async function processarFimDeJogo(jogoId, estado, hoje) {
  console.log(`[FIM] ${jogoId}`);
  const jogo = estado.jogo;
  if (!jogo) return;

  registrarResumoAlertas(jogoId, estado, hoje); // 01/12 (v100) — guarda os alertas do jogo pro resumo da meia-noite

  { // v101 — Tendência de escanteios: placar (tempo normal) + escanteios no fim do jogo
    let gcT = parseInt(jogo.gols_casa) || 0, gfT = parseInt(jogo.gols_fora) || 0;
    if (estado.placarTempoNormal) { const [pc, pf] = estado.placarTempoNormal.split('x').map(Number); if (!isNaN(pc) && !isNaN(pf)) { gcT = pc; gfT = pf; } }
    await atualizarTendenciaCantos(jogo, estado, 'ft', `${gcT}x${gfT}`).catch((e) => console.error(`[cantos fim] Erro em ${jogoId}:`, e.message));
  }

  // 29/09 — green/red dos 2 alertas novos (reforço de chutes + 3 indicadores).
  // Roda antes de qualquer early-return pra nunca ficarem pendentes.
  await confirmarNovosAlertasNoFim(jogo, estado).catch((e) =>
    console.error(`[novos alertas fim] Erro em ${jogoId}:`, e.message)
  );
  await confirmarClaudinhoNoFim(jogo, estado).catch((e) =>
    console.error(`[claudinho fim] Erro em ${jogoId}:`, e.message)
  );
  await fecharOver25Fech(jogo, estado).catch((e) =>
    console.error(`[over25 fim] Erro em ${jogoId}:`, e.message)
  ); // 26/11 (v96)
  await fecharValidacaoGrupos(jogo, estado).catch((e) =>
    console.error(`[validação grupos fim] Erro em ${jogoId}:`, e.message)
  ); // 08/12 (v102) — troca o fechamento da validação do azarão (v98)

  const jaResolvidoAntes = pendentes.some(p =>
    p.data === hoje &&
    (p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`) &&
    p.result !== 'pendente'
  );
  if (jaResolvidoAntes) {
    console.log(`[FIM] ${jogoId} já tinha sido resolvido anteriormente — pulando reenvio.`);
    return;
  }

  const golsCasaApi = parseInt(jogo.gols_casa) || 0;
  const golsForaApi = parseInt(jogo.gols_fora) || 0;
  const placarFTApi = `${golsCasaApi}x${golsForaApi}`;

  let golsCasa = golsCasaApi, golsFora = golsForaApi;
  let placarParaCalculo = placarFTApi;
  if (estado.placarTempoNormal) {
    const [pc, pf] = estado.placarTempoNormal.split('x').map(Number);
    if (!isNaN(pc) && !isNaN(pf)) {
      golsCasa = pc;
      golsFora = pf;
      placarParaCalculo = estado.placarTempoNormal;
      console.log(`[FIM] ${jogoId} → placar API: ${placarFTApi} (com pênaltis/prorrogação) · usando tempo normal: ${placarParaCalculo} para cálculo`);
    }
  }
  const placarFT = placarFTApi;

  let htH = 0, htA = 0;
  if (estado.htPlacar) {
    const [ph, pa] = estado.htPlacar.split('x').map(Number);
    if (!isNaN(ph) && !isNaN(pa)) { htH = ph; htA = pa; }
  }

  const links    = linksExchanges(jogo.urls_exchanges || {});

  const pendJogo = pendentes.filter(p =>
    p.data === hoje && p.result === 'pendente' &&
    (p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`)
  );

  for (const p of pendJogo) {
    p.final  = placarFT;
    p.ht     = estado.htPlacar || '';
    const res = calcularResultado(p.strat, golsCasa, golsFora, htH, htA);
    p.result  = res || 'resolvido';
  }
  salvarArquivo(PEND_FILE, pendentes);

  await confirmarValidacaoNoFim(estado, golsCasa, golsFora, placarFT).catch(() => {});

  for (const [stratKey, info] of Object.entries(estado.msgIds || {})) {
    if (!info?.ids?.length) continue;

    if (info.grupo1Status === 'green' || info.grupo1Status === 'red') continue;

    const stratBase = stratKey.replace(/_live$/, '');
    const pLive = pendJogo.find(p => {
      const ps = p.strat.replace(/_live$/, '');
      return ps === stratBase || ps === stratKey;
    });

    let res;
    if (!info.entradaConfirmada) {
      res = 'nao_entra';
    } else {
      res = pLive?.result || calcularResultado(stratBase, golsCasa, golsFora, htH, htA);
    }
    let emoji;
    if (res === 'green')        emoji = '✅ GREEN';
    else if (res === 'red')     emoji = '❌ RED';
    else if (res === 'nao_entra') emoji = '⚪ NÃO ENTROU (condição não bateu)';
    else                        emoji = '⏳ AVALIAR MANUALMENTE';
    const display = STRAT_DISPLAY[stratKey] || stratKey;

    const partes = [...montarLinhasIndicadores(info)];
    if (info.avisoSaida) partes.push(info.avisoSaida);
    { const cb = blocoConfiabilidadeMsg(estado); if (cb) partes.push(cb); } // 16/11
    const htTexto = estado.htPlacar || '-';
    partes.push(`${emoji} · HT: ${htTexto} · FT: ${placarFT}`);
    const corpo = partes.join('\n');

    const textoFinal = `${display}\n⚽ <b>${nomesComOdd(jogo)}</b>\n⏱ ${info.tempoAlerta}' · 📊 ${info.placarAlerta}\n─────────────────\n${corpo}${links}`;
    await editTelegram(info.ids, textoFinal);
  }

  const todosCards = [...(estado.msgConsolidadasAnt || []), estado.msgConsolidada].filter(c => c?.ids?.length);
  for (const msgCons of todosCards) { // 26/11 (v96): cada card do jogo fecha com o seu GREEN/RED

    const linhasEstrategias = linhasAlertasAtivos(msgCons, null, (e) => {
      if (e.stratKey === 'combo_forte' && e.entradaCombo) {
        const rc = resultadoEntradaCombo(e.entradaCombo, golsCasa, golsFora, htH, htA);
        return rc === 'green' ? '✅' : rc === 'red' ? '❌' : '⚪';
      }
      const stratBase = e.stratKey.replace(/_live$/, '');
      const pLive = pendJogo.find(p => {
        const ps = p.strat.replace(/_live$/, '');
        return ps === stratBase || ps === e.stratKey;
      });
      const res = pLive?.result || calcularResultado(stratBase, golsCasa, golsFora, htH, htA);
      return res === 'green' ? '✅' : res === 'red' ? '❌' : '⚪';
    });

    if (!msgCons.travado) {
      const gr = checarGreenConsolidado(jogo, estado, msgCons.entradaSugerida);
      msgCons.entradaGreen = gr.green || (msgCons.entradaSugerida ? true : false);
      msgCons.entradaMinutoGreen = gr.minutoGreen;
      if (!gr.green && msgCons.entradaSugerida) {
        msgCons.entradaGreen = false;
        msgCons.entradaRed = true;
      }
    }

    const partes = [...montarLinhasIndicadores(msgCons)];
    if (msgCons.avisoSaida) partes.push(msgCons.avisoSaida);
    if (msgCons.entradaSugerida) {
      let linhaEntrada = `➜ ENTRADA: ${msgCons.entradaSugerida.texto}`;
      if (msgCons.entradaGreen) {
        linhaEntrada += `\n✅ GREEN` + (msgCons.entradaMinutoGreen ? ` — gol aos ${msgCons.entradaMinutoGreen}'` : '');
      } else if (msgCons.entradaRed) {
        linhaEntrada += `\n❌ RED`;
      }
      partes.push(linhaEntrada);
    }
    if (msgCons.comboMinimaTxt) partes.push(msgCons.comboMinimaTxt);
    { const cb = blocoConfiabilidadeMsg(estado); if (cb) partes.push(cb); } // 16/11
    const htTexto = estado.htPlacar || '-';
    partes.push(`📊 HT: ${htTexto} · FT: ${placarFT}`);
    const corpo = partes.join('\n');

    const textoFinal = `⚽ <b>${nomesComOdd(jogo)}</b>\n⏱ Alertas ativos:\n${linhasEstrategias}\n─────────────────\n${corpo}${links}`;
    await editTelegram(msgCons.ids, textoFinal);
  }

  if (Object.keys(estado.msgIds || {}).length > 0 || estado.msgConsolidada?.ids?.length || (estado.msgConsolidadasAnt || []).some(c => c?.ids?.length)) {
    await sendTelegram(`🏁 <b>FIM DE JOGO</b>\n⚽ ${jogo.mandante} x ${jogo.visitante}\n📊 FT: ${placarFT}`); // formato mantido
  }
}

function agendarHoraBRT(hora, minuto, callback) {
  function proximaExecucao() {
    const agora  = agoraBRT();
    const alvo   = new Date(agora);
    alvo.setHours(hora, minuto, 0, 0);
    if (alvo <= agora) alvo.setDate(alvo.getDate() + 1);
    const diff = alvo - agora;
    setTimeout(async () => {
      await callback();
      setInterval(callback, 24 * 60 * 60 * 1000);
    }, diff);
    console.log(`[AGENDA] ${hora}:${String(minuto).padStart(2,'0')} BRT agendado em ${Math.round(diff/60000)} min`);
  }
  proximaExecucao();
}

function checaRaioGol5min(jogo, minIni, minFim) {
  const eventos = jogo.eventos || [];
  const gols = eventos.filter(e => e.tipo_evento === 'gol');
  const raios = eventos.filter(e => e.tipo_evento === 'raio');
  if (!raios.length) return null;
  for (const g of gols) {
    if (g.minuto < minIni || g.minuto > minFim) continue;
    for (const r of raios) {
      if (Math.abs(r.minuto - g.minuto) <= 5) return g.minuto;
    }
  }
  return null;
}

function checaChuvaDeCantos(jogo, minIni, minFim) {
  const eventos = jogo.eventos || [];
  const porMin = { casa: {}, fora: {} };
  for (const e of eventos) {
    if (e.tipo_evento !== 'escanteio') continue;
    if (e.minuto < minIni || e.minuto > minFim) continue;
    porMin[e.lado][e.minuto] = (porMin[e.lado][e.minuto] || 0) + 1;
  }
  let melhor = null;
  for (const lado of ['casa', 'fora']) {
    for (let fim = minIni; fim <= minFim; fim++) {
      let cnt = 0;
      for (let mi = Math.max(minIni, fim - 9); mi <= fim; mi++) cnt += porMin[lado][mi] || 0;
      if (cnt >= 3) { if (melhor == null || fim < melhor) melhor = fim; break; }
    }
  }
  return melhor;
}

function checaTaRelampegando(jogo, minIni, minFim) {
  const eventos = jogo.eventos || [];
  const raios = eventos.filter(e => e.tipo_evento === 'raio' && e.minuto >= minIni && e.minuto <= minFim);
  if (!raios.length) return null;
  const chutes = eventos.filter(e => e.tipo_evento === 'chute_no_gol' && e.minuto >= minIni - 3 && e.minuto <= minFim + 3);
  let melhor = null;
  for (const r of raios) {
    const bate = chutes.some(c => c.lado === r.lado && Math.abs(c.minuto - r.minuto) <= 3);
    if (bate && (melhor == null || r.minuto < melhor)) melhor = r.minuto;
  }
  return melhor;
}

function checaRelampagoTriangular(jogo, minIni, minFim) {
  const eventos = jogo.eventos || [];
  const raios = eventos.filter(e => e.tipo_evento === 'raio' && e.minuto >= minIni && e.minuto <= minFim);
  if (!raios.length) return null;
  const escanteios = eventos.filter(e => e.tipo_evento === 'escanteio' && e.minuto >= minIni - 3 && e.minuto <= minFim + 3);
  let melhor = null;
  for (const r of raios) {
    const bate = escanteios.some(c => c.lado === r.lado && Math.abs(c.minuto - r.minuto) <= 3);
    if (bate && (melhor == null || r.minuto < melhor)) melhor = r.minuto;
  }
  return melhor;
}

function checaJanela6min180(jogo, ateMin) {
  const momentum = jogo.momentum || [];
  const mByMin = {};
  for (const m of momentum) mByMin[m.minuto] = m;
  for (const [lado, campo] of [['casa', 'valor_casa'], ['fora', 'valor_fora']]) {
    for (let fim = 6; fim <= ateMin; fim++) {
      const vals = [];
      for (let mi = fim - 5; mi <= fim; mi++) {
        if (mByMin[mi] == null) { vals.length = 0; break; }
        vals.push(Math.abs(mByMin[mi][campo] || 0));
      }
      if (vals.length < 6) continue;
      const media = vals.reduce((a, b) => a + b, 0) / 6;
      if (media >= 180) return fim;
    }
  }
  return null;
}

function checaJanela6min180_2T(jogo, ateMin) {
  const momentum = jogo.momentum || [];
  const mByMin = {};
  for (const m of momentum) mByMin[m.minuto] = m;
  for (const [lado, campo] of [['casa', 'valor_casa'], ['fora', 'valor_fora']]) {
    for (let fim = 46; fim <= ateMin; fim++) {
      const vals = [];
      for (let mi = fim - 5; mi <= fim; mi++) {
        if (mByMin[mi] == null) { vals.length = 0; break; }
        vals.push(Math.abs(mByMin[mi][campo] || 0));
      }
      if (vals.length < 6) continue;
      const media = vals.reduce((a, b) => a + b, 0) / 6;
      if (media >= 180) return fim;
    }
  }
  return null;
}

// 01/12 — BASE por indicador × faixa de minuto × odd do favorito × placar (0 ou 1 gol) no alerta.
// 35.410 jogos (25/10/2025–30/11/2026), mesmas regras dos indicadores do server. [n, acertos Over HT, acertos +1 gol, acertos +2 gols]. Só n >= 30.
const IND_BASE_TAB = {"pressao|1|c|f3":[1022,253,864,573],"relampegando|1|c|f1":[128,37,105,84],"triangular|1|c|f1":[124,33,107,85],"pressao|1|c|f1":[139,45,124,98],"trocacao|0|a|f1":[76,60,73,59],"tempestade|0|c|f1":[114,30,102,75],"relampegando|0|b|f1":[251,158,240,192],"triangular|0|b|f1":[337,188,311,248],"pressao|0|b|f1":[319,193,306,252],"tempestade|0|a|f3":[3107,1979,2845,2256],"janela|0|c|f3":[560,119,466,303],"relampegando|0|c|f3":[1310,255,1040,639],"triangular|0|c|f3":[1437,300,1162,711],"pressao|0|c|f3":[1049,280,857,553],"tempestade|0|b|f2":[487,263,438,332],"chuva|0|a|f2":[463,326,440,358],"triangular|0|a|f2":[1348,911,1258,1021],"pressao|0|a|f2":[856,572,800,659],"tempestade|1|a|f3":[411,274,383,304],"janela|1|b|f3":[531,269,473,355],"chuva|1|b|f3":[733,352,658,470],"relampegando|1|b|f3":[1191,562,1055,763],"triangular|1|a|f3":[627,406,573,452],"chuva|0|a|f1":[233,158,232,197],"pressao|1|a|f1":[193,139,180,158],"pressao|0|b|f3":[1853,877,1633,1146],"janela|1|a|f1":[90,63,81,74],"triangular|1|a|f1":[114,79,110,93],"tempestade|0|a|f2":[700,494,661,552],"relampegando|1|b|f2":[344,183,317,242],"triangular|1|b|f2":[405,202,373,288],"pressao|1|b|f2":[396,217,367,281],"tempestade|0|c|f3":[1302,320,1047,645],"chuva|0|a|f3":[1605,985,1468,1138],"triangular|0|a|f3":[4791,2852,4300,3292],"tempestade|1|c|f3":[1106,270,939,663],"chuva|1|c|f3":[865,224,730,478],"triangular|0|b|f3":[2839,1263,2447,1697],"relampegando|0|a|f2":[874,596,823,675],"pressao|0|c|f2":[297,84,255,174],"relampegando|0|c|f2":[276,69,237,155],"chuva|0|b|f2":[399,211,367,278],"relampegando|0|b|f2":[630,316,569,444],"janela|1|c|f2":[199,54,179,120],"chuva|1|c|f2":[217,66,186,119],"pressao|0|b|f2":[649,360,601,461],"pressao|0|a|f3":[2134,1289,1928,1458],"tempestade|1|b|f3":[1035,530,932,702],"triangular|1|b|f3":[1528,703,1349,994],"pressao|1|a|f3":[631,388,574,454],"relampegando|1|a|f2":[119,85,115,93],"tempestade|1|c|f1":[118,41,107,89],"janela|0|a|f1":[183,134,181,153],"relampegando|0|a|f1":[478,331,461,399],"triangular|0|a|f1":[651,471,637,554],"pressao|0|a|f1":[583,421,564,482],"relampegando|1|a|f3":[402,259,370,293],"relampegando|0|a|f3":[3259,1990,2967,2273],"tempestade|1|b|f2":[280,143,256,191],"relampegando|1|c|f3":[1171,239,939,619],"triangular|1|c|f3":[1390,302,1151,749],"trocacao|0|c|f3":[434,98,358,210],"tempestade|0|b|f3":[2089,999,1840,1331],"janela|0|b|f3":[756,373,669,489],"trocacao|0|a|f3":[719,485,649,525],"relampegando|0|b|f3":[2316,1013,2006,1384],"pressao|1|b|f3":[1036,507,912,695],"janela|0|a|f3":[651,393,587,451],"tempestade|0|a|f1":[315,242,306,270],"janela|1|c|f1":[96,37,89,68],"chuva|0|b|f1":[196,105,184,145],"janela|1|c|f3":[575,150,494,332],"trocacao|0|b|f3":[555,284,493,352],"chuva|0|c|f3":[960,231,787,498],"chuva|0|b|f3":[1480,704,1308,959],"trocacao|1|c|f3":[374,88,328,223],"tempestade|0|c|f2":[274,79,243,173],"chuva|1|b|f2":[215,111,200,163],"relampegando|1|c|f2":[305,68,265,168],"pressao|1|c|f2":[306,81,269,190],"triangular|0|b|f2":[713,385,655,511],"chuva|1|b|f1":[132,81,126,103],"janela|0|b|f2":[288,157,264,209],"chuva|0|c|f2":[213,55,177,119],"chuva|1|a|f3":[322,212,295,242],"pressao|1|b|f1":[240,148,229,188],"trocacao|1|b|f1":[47,30,44,38],"trocacao|0|a|f2":[182,134,174,145],"janela|1|a|f3":[241,159,215,177],"trocacao|0|b|f2":[137,67,122,88],"janela|1|b|f2":[174,94,157,123],"tempestade|1|c|f2":[291,76,251,164],"trocacao|1|b|f3":[284,146,253,197],"janela|0|c|f1":[95,35,89,69],"tempestade|0|b|f1":[199,121,194,159],"janela|0|a|f2":[256,175,246,204],"tempestade|1|a|f2":[137,92,129,111],"triangular|1|a|f2":[190,129,180,155],"pressao|1|a|f2":[257,178,245,198],"triangular|1|c|f2":[334,65,281,183],"janela|0|c|f2":[183,50,164,119],"triangular|0|c|f2":[343,88,291,187],"tempestade|1|b|f1":[135,79,128,108],"chuva|1|c|f1":[107,40,98,76],"triangular|1|b|f1":[212,119,199,163],"trocacao|1|b|f2":[60,36,57,42],"relampegando|1|a|f1":[82,58,79,68],"trocacao|0|c|f1":[32,9,26,18],"janela|1|b|f1":[144,91,136,115],"janela|0|b|f1":[168,101,161,131],"trocacao|1|a|f3":[106,63,99,81],"janela|1|a|f2":[95,66,89,79],"chuva|1|a|f2":[87,62,82,68],"trocacao|1|c|f2":[93,27,80,54],"trocacao|0|c|f2":[106,31,89,66],"relampegando|1|b|f1":[168,93,160,129],"pressao|0|c|f1":[113,34,98,64],"tempestade|1|a|f1":[50,34,46,39],"relampegando|0|c|f1":[112,30,105,78],"trocacao|1|c|f1":[39,12,38,33],"chuva|0|c|f1":[114,41,106,80],"trocacao|0|b|f1":[53,38,50,44],"triangular|0|c|f1":[119,36,108,75],"chuva|1|a|f1":[44,31,42,38]};
const IND_BASE_KEY = { pressao_gonza:'pressao', trocacao_gonza:'trocacao', tempestade_gonza:'tempestade', janela6min180:'janela', chuva_de_cantos:'chuva', ta_relampegando:'relampegando', relampago_triangular:'triangular' };
function indBaseHTML(indicadorKey, minutoTrigger, jogo) {
  try {
    const ik = IND_BASE_KEY[indicadorKey];
    if (!ik || !(minutoTrigger >= 1 && minutoTrigger <= 45)) return '';
    const oddFav = oddFavoritoDoJogo(jogo);
    if (oddFav == null) return '';
    const gols = (jogo.eventos || []).filter(e => e.tipo_evento === 'gol' && e.minuto <= minutoTrigger).length;
    if (gols > 1) return '';
    const fx = minutoTrigger <= 15 ? 'a' : minutoTrigger <= 30 ? 'b' : 'c';
    const ff = oddFav <= 1.3 ? 'f1' : oddFav <= 1.6 ? 'f2' : 'f3';
    const t = IND_BASE_TAB[`${ik}|${gols}|${fx}|${ff}`];
    const fxTxt = { a: 'até 15\'', b: '16–30\'', c: '31–45\'' }[fx];
    const ffTxt = { f1: 'fav até 1,30', f2: 'fav 1,31–1,60', f3: 'fav acima de 1,60' }[ff];
    const cab = `📐 Base (${fxTxt} · ${ffTxt} · ${gols === 0 ? '0x0' : '1 gol'})`;
    if (!t) return `<div style="font-size:11px;color:#6e7681;margin-top:4px;">${cab}: poucos jogos na base</div>`;
    const [n, h1, h2, h3] = t;
    const tempoB = String(jogo.tempo || '');
    const htJaPassou = /interv/i.test(tempoB) || (parseInt(tempoB) || 0) > 45;
    const m = (h) => h > 0 ? `${fmtMin(n / h)} (mín ${fmtMin(1.05 * n / h)})` : '—';
    const pct = (h) => Math.round(100 * h / n);
    return `<div style="font-size:12px;color:#9ecbff;margin-top:4px;">${cab} · ${n} jogos: ${htJaPassou ? '' : (gols === 0 ? 'Over HT' : 'gol até o HT') + ` <b>${m(h1)}</b> ${pct(h1)}% · `}+1 gol <b>${m(h2)}</b> ${pct(h2)}% · +2 gols <b>${m(h3)}</b> ${pct(h3)}%</div>`;
  } catch (e) { return ''; }
}

const ODDS_REFERENCIA_OBSERVADOR = {
  pressao_gonza:      { htAte20: 1.20, limite: 1.11 },
  trocacao_gonza:      { ht: 1.41, limite: 1.11 },
  tempestade_gonza:    { ht: 1.41, limite: 1.11 },
  raio_gol_5min:       { htAte20: 1.59, limiteJanela4660: 1.28 },
  janela6min180:        { limite1T: 1.11 },
  chuva_de_cantos:     { htAte20: 1.55, limite: 1.05 },
  ta_relampegando:     { htAte15: 1.40, limite: 1.07 },
  relampago_triangular:{ htAte15: 1.41, limite: 1.11 },
};

// ════════════════════════════════════════════════════════════════
// ── 23/09 — TABELA "MANDANTE FAVORITO ≤1,7" (feature 2, indicação ──
// ── de valor). Odds justas por indicador, cortes min10/min20, JÁ  ──
// ── cruzadas com estratégia/Seleção IA (estudo do dia 23/09, base ──
// ── de 29.522 jogos). Over 3,5 ainda não temos pra esse recorte   ──
// ── especifico — fica de fora por enquanto, sem inventar número.  ──
// ════════════════════════════════════════════════════════════════
const ODDS_FAVORITO_CASA_17 = {
  trocacao_gonza:       { min10:{ n:88,  overHT:1.31, over05:1.02, over15:1.28, over25:1.66 }, min20:{ n:168, overHT:1.40, over05:1.04, over15:1.31, over25:1.79 } },
  tempestade_gonza:     { min10:{ n:324, overHT:1.36, over05:1.05, over15:1.22, over25:1.60 }, min20:{ n:617, overHT:1.48, over05:1.07, over15:1.29, over25:1.73 } },
  pressao_gonza:        { min10:{ n:606, overHT:1.40, over05:1.05, over15:1.26, over25:1.65 }, min20:{ n:1221,overHT:1.50, over05:1.07, over15:1.32, over25:1.81 } },
  janela6min180:        { min10:{ n:95,  overHT:1.32, over05:1.01, over15:1.25, over25:1.56 }, min20:{ n:305, overHT:1.45, over05:1.04, over15:1.31, over25:1.69 } },
  chuva_de_cantos:      { min10:{ n:189, overHT:1.47, over05:1.04, over15:1.26, over25:1.59 }, min20:{ n:464, overHT:1.54, over05:1.05, over15:1.30, over25:1.73 } },
  ta_relampegando:      { min10:{ n:457, overHT:1.38, over05:1.06, over15:1.26, over25:1.67 }, min20:{ n:881, overHT:1.50, over05:1.07, over15:1.33, over25:1.84 } },
  relampago_triangular: { min10:{ n:687, overHT:1.42, over05:1.06, over15:1.27, over25:1.70 }, min20:{ n:1242,overHT:1.49, over05:1.07, over15:1.31, over25:1.83 } },
};
const LABEL_INDICADOR_VALOR = {
  trocacao_gonza: '🥊 Trocação Gonza', tempestade_gonza: '⛈️ Tempestade Cruzada',
  pressao_gonza: '🟣 Pressão Gonza', janela6min180: '📊 Janela 6min/180',
  chuva_de_cantos: '🌧️🚩 Chuva de Cantos', ta_relampegando: '⚡⚡⚡ Tá Relampegando',
  relampago_triangular: '⚡🔺 Relâmpago Triangular',
};

// Devolve o bloco HTML de "indicação de valor" pra um indicador que bateu
// num jogo com mandante favorito<=1,7 e placar ainda 0x0 no momento do
// disparo — compara a odd justa do ESTUDO (base historica, com estrategia)
// contra a odd do jogo especifico (calculadora, estado.overs). Só mostra
// quando as duas existem.
// 29/09 — REGRA CORRIGIDA (Luis, 26/09): "valor" = odd do indicador >=
// odd da calculadora. A calculadora é a tendência média do próprio jogo;
// o indicador só serve pra capturar essa tendência — tem valor quando NÃO
// promete mais do que o jogo sustenta (ex.: calc 1,50 x ind 1,26 = sem
// valor; calc 1,50 x ind 1,65 = valor).
function indicacaoDeValorHTML(indicadorKey, minutoTrigger, jogo, estado) {
  const tabela = ODDS_FAVORITO_CASA_17[indicadorKey];
  if (!tabela) return '';
  const oc = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa);
  const of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora);
  if (!isFinite(oc) || !isFinite(of_) || oc > of_ || oc > 1.7) return '';
  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  if (golsCasa !== 0 || golsFora !== 0) return ''; // só faz sentido com 0x0 no momento do disparo
  if (!estado.overs) return '';

  let bucket;
  if (minutoTrigger <= 10) bucket = tabela.min10;
  else if (minutoTrigger <= 20) bucket = tabela.min20;
  else return '';
  if (!bucket) return '';

  const linhas = [];
  const pares = [
    ['Over 1,5', bucket.over15, estado.overs.over15],
    ['Over 2,5', bucket.over25, estado.overs.over25],
  ];
  for (const [label, oddIndicador, pctCalculadora] of pares) {
    if (oddIndicador == null || pctCalculadora == null) continue;
    const oddCalculadora = pctParaOdd(pctCalculadora);
    if (oddCalculadora == null) continue;
    const temValor = oddIndicador >= oddCalculadora - 0.001; // 29/09 — era <=
    const corVal = '#8b949e'; // 17/11 — sem verde: valor pré-jogo não filtra
    const marca = '—';
    linhas.push(`<tr><td style="padding:3px 8px;">${label}</td><td style="padding:3px 8px;">${oddCalculadora.toFixed(2)}</td><td style="padding:3px 8px;">${oddIndicador.toFixed(2)}</td><td style="padding:3px 8px;color:${corVal};font-weight:600;">${marca}</td></tr>`);
  }
  if (!linhas.length) return '';
  return `<table style="width:100%;font-size:11px;border-collapse:collapse;margin-top:4px;color:#c9d1d9;">
    <tr style="color:#8b949e;text-align:left;"><th style="padding:3px 8px;">Mercado</th><th style="padding:3px 8px;">Calculadora</th><th style="padding:3px 8px;">Indicador</th><th style="padding:3px 8px;">Valor?</th></tr>
    ${linhas.join('')}
  </table>`;
}

function registrarObservacao(jogoId, jogo, indicadorKey, minuto, mercado, oddRef, estado) {
  estado.observadorRegistrado = estado.observadorRegistrado || {};
  const chave = `${indicadorKey}_${minuto}_${mercado}`;
  if (estado.observadorRegistrado[chave]) return;
  estado.observadorRegistrado[chave] = true;

  observadorLog.push({
    jogoId,
    jogo: `${jogo.mandante} x ${jogo.visitante}`,
    data: dataHoje(),
    hora: horaBRT(),
    indicador: indicadorKey,
    minuto,
    mercado,
    oddRef,
    placarNoMomento: `${parseInt(jogo.gols_casa)||0}x${parseInt(jogo.gols_fora)||0}`,
  });
  salvarArquivo(OBSERVADOR_FILE, observadorLog);
}

// ════════════════════════════════════════════════════════════════
// ── 23/09 — FEATURE 3: combos estrategia×indicador fortes pra     ──
// ── Over 2,5 (estudo do dia 18/09, matriz completa, filtrado a    ──
// ── odd<=1,60 e n>=25 — exclui Padrao Gonza HT, que nao temos     ──
// ── checagem live implementada). Quando a estrategia do jogo E o  ──
// ── indicador que bateu formam um par dessa lista, mostra a odd   ──
// ── justa de Over 2,5 como sugestao extra no observador.          ──
// ════════════════════════════════════════════════════════════════
const OVER25_COMBOS_FORTES = [
  { strat:'over05_ht', ind:'janela6min180', odd:1.17 },
  { strat:'lay_0x1_ia', ind:'chuva_de_cantos', odd:1.29 },
  { strat:'lay_0x1_ia', ind:'janela6min180', odd:1.30 },
  { strat:'over05_ht', ind:'chuva_de_cantos', odd:1.35 },
  { strat:'over05_ht', ind:'pressao_gonza', odd:1.36 },
  { strat:'lay_0x1_ia', ind:'tempestade_gonza', odd:1.39 },
  { strat:'favorito_ht_gonza', ind:'janela6min180', odd:1.42 },
  { strat:'lay_manu4', ind:'tempestade_gonza', odd:1.43 },
  { strat:'back_gonza_xg', ind:'janela6min180', odd:1.46 },
  { strat:'over15_ia', ind:'tempestade_gonza', odd:1.46 },
  { strat:'lay_0x1_ia', ind:'pressao_gonza', odd:1.46 },
  { strat:'ambas_marcam', ind:'tempestade_gonza', odd:1.47 },
  { strat:'ambas_marcam', ind:'pressao_gonza', odd:1.51 },
  { strat:'back_gonza_xg', ind:'chuva_de_cantos', odd:1.52 },
  { strat:'over05_ht', ind:'tempestade_gonza', odd:1.54 },
  { strat:'ambas_marcam', ind:'ta_relampegando', odd:1.54 },
  { strat:'over15_ia', ind:'pressao_gonza', odd:1.54 },
  { strat:'favorito_ht_gonza', ind:'trocacao_gonza', odd:1.55 },
  { strat:'lay_0x1_ia', ind:'trocacao_gonza', odd:1.55 },
  { strat:'back_gonza_xg', ind:'pressao_gonza', odd:1.55 },
  { strat:'over15_ia', ind:'chuva_de_cantos', odd:1.56 },
  { strat:'lay_0x1_ia', ind:'ta_relampegando', odd:1.56 },
  { strat:'over05_ht', ind:'ta_relampegando', odd:1.57 },
  { strat:'over15_ia', ind:'ta_relampegando', odd:1.58 },
  { strat:'over05_ht', ind:'relampago_triangular', odd:1.58 },
  { strat:'favorito_ht_gonza', ind:'pressao_gonza', odd:1.59 },
];
function buscaOver25ComboForte(stratKeys, indicadorKey) {
  for (const combo of OVER25_COMBOS_FORTES) {
    if (combo.ind === indicadorKey && stratKeys.includes(combo.strat)) return combo;
  }
  return null;
}

// 30/10 — junto da odd justa do jogo (calculadora), mostra a odd REAL de
// mercado pré-jogo ("→ 1,62"). Verde com ✓ quando a odd real é IGUAL ou MAIOR
// que a justa (tem valor). Só existem odds de mercado pra Over HT (0,5),
// Over 1,5, 2,5 e 3,5 — os outros itens ficam como estavam.
function htmlOddMercado(real, oddJusta) {
  if (real == null || !isFinite(real)) return '';
  const valor = oddJusta != null && real >= oddJusta - 0.001;
  return valor
    ? ` <span style="color:#8b949e;">&rarr; ${real.toFixed(2)}</span>`
    : ` <span style="color:#8b949e;">&rarr; ${real.toFixed(2)}</span>`;
}

function calculadoraCompleta(estado) {
  if (!estado.overs) return null;
  const o = estado.overs;
  const om = estado.oddsMercado || null;
  // 01/12 — depois do intervalo os mercados de HT não servem; com gol no jogo o Over 0,5 também sai
  const jgc = estado.jogo || {};
  const passouIntervalo = !!estado.passouHT || /interv/i.test(String(jgc.tempo || ''));
  const temGol = ((parseInt(jgc.gols_casa) || 0) + (parseInt(jgc.gols_fora) || 0)) > 0;
  const item = (label, pct, chaveMercado) => {
    if (pct == null) return null;
    const odd = pctParaOdd(pct);
    if (odd == null) return null;
    const real = om && chaveMercado ? om[chaveMercado] : null;
    return `${label} <b>${odd.toFixed(2)}</b>${htmlOddMercado(real, odd)}`;
  };
  const partes = [
    passouIntervalo ? null : item('Over HT', o.overHT, 'overHT'),
    passouIntervalo ? null : item('Over 1,5 HT', o.over15HT, null),
    temGol ? null : item('Over 0,5', o.over05, null),
    item('Over 1,5', o.over15, 'over15'),
    item('Over 2,5', o.over25, 'over25'),
    item('Over 3,5', o.over35, 'over35'),
  ].filter(Boolean);
  if (!partes.length) return null;
  const legenda = om
    ? ` <small style="color:#6e7681;">(justa &rarr; mercado pré-jogo${om.hora ? ' ' + om.hora : ''})</small>`
    : '';
  return `🧮 ${partes.join(' &middot; ')}${legenda}`;
}

function mediaProximoGolHTML(jogo, estado) {
  if (!estado.overs) return null;
  const golsCasa = parseInt(jogo.gols_casa) || 0;
  const golsFora = parseInt(jogo.gols_fora) || 0;
  const bucket = getBucketDinamico(golsCasa, golsFora);
  const label = { '05': 'Over 0,5', '15': 'Over 1,5', '25': 'Over 2,5', '35': 'Over 3,5' }[bucket];
  const taxa = estado.overs[`over${bucket}`];
  if (taxa == null) return null;
  const odd = pctParaOdd(taxa);
  const chaveMercado = { '15': 'over15', '25': 'over25', '35': 'over35' }[bucket];
  const real = estado.oddsMercado && chaveMercado ? estado.oddsMercado[chaveMercado] : null;
  return odd != null ? `🧮 Média próximo gol: <b>${odd.toFixed(2)}</b> (${label})${htmlOddMercado(real, odd)}` : null;
}

function nomesComOdd(jogo) {
  const oc  = parseFloat(jogo.odd_inicial_casa || jogo.odd_casa);
  const of_ = parseFloat(jogo.odd_inicial_fora || jogo.odd_fora);
  const ocTxt = isFinite(oc) ? ` (${oc.toFixed(2)})` : '';
  const ofTxt = isFinite(of_) ? ` (${of_.toFixed(2)})` : '';
  return `${jogo.mandante}${ocTxt} x ${jogo.visitante}${ofTxt}`;
}

function obsBlocoIndicadores(jogo, estado, hoje) {
  const tempoNum = parseInt(jogo.tempo) || 0;
  const passouHT = !!estado.passouHT;
  const jogoId = `${jogo.mandante}_${jogo.visitante}`;
  const golsCasaAgora = parseInt(jogo.gols_casa) || 0;
  const golsForaAgora = parseInt(jogo.gols_fora) || 0;
  const stratKeysJogo = getEstrategiasKeys(jogo, hoje);

  function linhaOddJogo(tempoRef) {
    const bucket = getBucketDinamico(golsCasaAgora, golsForaAgora);
    const labelFT = { '05':'Over 0,5', '15':'Over 1,5', '25':'Over 2,5', '35':'Over 3,5' }[bucket];
    const mercadoFT = `over${bucket}`;
    const taxaFT = estado.overs ? estado.overs[mercadoFT] : null;
    const partes = [];

    if (tempoRef <= 20) {
      const mercadoHT = bucket === '05' ? 'over05HT' : 'over15HT';
      const labelHT = bucket === '05' ? 'Over 0,5 HT' : 'Over 1,5 HT';
      const taxaHT = estado.overs ? estado.overs[mercadoHT] : null;
      if (taxaHT != null) {
        const oddHT = pctParaOdd(taxaHT);
        if (oddHT != null) partes.push(`${labelHT} ${oddHT.toFixed(2)} (${taxaHT.toFixed(0)}%)`);
      }
    }
    if (taxaFT != null) {
      const oddFT = pctParaOdd(taxaFT);
      if (oddFT != null) partes.push(`${labelFT} Limite ${oddFT.toFixed(2)} (${taxaFT.toFixed(0)}%)`);
    }
    return partes.length ? ` · 🧮 odd do jogo: ${partes.join(' / ')}` : '';
  }

  estado.observadorEventos = estado.observadorEventos || [];
  estado.observadorRegistrado = estado.observadorRegistrado || {};

  function addEvento(chave, minuto, texto, indicadorKey, mercado, oddRef, extraHTML, segundoTempo) {
    if (estado.observadorRegistrado[chave]) return;
    estado.observadorRegistrado[chave] = true;
    estado.observadorEventos.push({ minuto, texto: texto + (extraHTML || ''), p2: !!segundoTempo || /_2t_/.test(chave) });
    registrarObservacao(jogoId, jogo, indicadorKey, minuto, mercado, oddRef, estado);
  }

  // 23/09 — monta o extra (indicação de valor + sugestão Over 2,5 combo)
  // pra um indicador que acabou de bater — reaproveitado nos vários
  // indicadores do 1T abaixo.
  function extrasIndicador(indicadorKey, minutoTrigger) {
    let html = '';
    const valorHTML = indicacaoDeValorHTML(indicadorKey, minutoTrigger, jogo, estado);
    if (valorHTML) html += `<div style="margin-top:4px;">${valorHTML}</div>`;
    html += indBaseHTML(indicadorKey, minutoTrigger, jogo); // 01/12 — base por faixa de minuto × odd do favorito
    const combo = buscaOver25ComboForte(stratKeysJogo, indicadorKey);
    if (combo) {
      html += `<div style="font-size:11px;color:#d4a017;margin-top:4px;">⭐ Combo forte pra Over 2,5 (${STRAT_DISPLAY[combo.strat]||combo.strat} + este indicador) — odd justa <b>${combo.odd.toFixed(2)}</b></div>`;
    }
    return html;
  }

  for (const ev of (jogo.eventos || [])) {
    if (ev.tipo_evento !== 'gol') continue;
    const chave = `gol_${ev.minuto}_${ev.lado}`;
    if (estado.observadorRegistrado[chave]) continue;
    const golsCasaAteAqui = (jogo.eventos || []).filter(e => e.tipo_evento === 'gol' && e.lado === 'casa' && e.minuto <= ev.minuto).length;
    const golsForaAteAqui = (jogo.eventos || []).filter(e => e.tipo_evento === 'gol' && e.lado === 'fora' && e.minuto <= ev.minuto).length;
    const ladoTxt = ev.lado === 'casa' ? jogo.mandante : jogo.visitante;
    addEvento(chave, ev.minuto, `⚽ Gol aos ${ev.minuto}' — ${ladoTxt} (${golsCasaAteAqui}x${golsForaAteAqui})`, 'gol', '-', null, null, ev.periodo === '2_tempo');
  }

  if (!passouHT && tempoNum > 0) {
    const pg = checaPressaoGonza(jogo, estado, 'casa', tempoNum) || checaPressaoGonza(jogo, estado, 'fora', tempoNum);
    if (pg) {
      const minuto = pg.minutoChute || tempoNum;
      const janelaTxt = `${Math.max(1, tempoNum - 4)}-${tempoNum}'`;
      const emoji = pg.tipo === 'gonza2' ? '🔵 Gonza 2' : '🟣 Pressão Gonza';
      addEvento(`pressao_gonza_${minuto}_HT/Limite`, minuto,
        `${emoji} — bateu (janela ${janelaTxt})${linhaOddJogo(tempoNum)}`,
        'pressao_gonza', 'HT/Limite', ODDS_REFERENCIA_OBSERVADOR.pressao_gonza.htAte20,
        extrasIndicador('pressao_gonza', minuto));
    }

    const cc = checaChuvaDeCantos(jogo, 1, tempoNum);
    if (cc != null) {
      addEvento(`chuva_de_cantos_${cc}_HT/Limite`, cc,
        `🌧️🚩 Chuva de Cantos — bateu ${cc}'${linhaOddJogo(cc)}`,
        'chuva_de_cantos', 'HT/Limite', ODDS_REFERENCIA_OBSERVADOR.chuva_de_cantos.htAte20,
        extrasIndicador('chuva_de_cantos', cc));
    }

    const trel = checaTaRelampegando(jogo, 1, tempoNum);
    if (trel != null) {
      addEvento(`ta_relampegando_${trel}_HT/Limite`, trel,
        `⚡⚡⚡ Tá Relampegando — bateu ${trel}'${linhaOddJogo(trel)}`,
        'ta_relampegando', 'HT/Limite', ODDS_REFERENCIA_OBSERVADOR.ta_relampegando.htAte15,
        extrasIndicador('ta_relampegando', trel));
    }

    const rtri = checaRelampagoTriangular(jogo, 1, tempoNum);
    if (rtri != null) {
      addEvento(`relampago_triangular_${rtri}_HT/Limite`, rtri,
        `⚡🔺 Relâmpago Triangular — bateu ${rtri}'${linhaOddJogo(rtri)}`,
        'relampago_triangular', 'HT/Limite', ODDS_REFERENCIA_OBSERVADOR.relampago_triangular.htAte15,
        extrasIndicador('relampago_triangular', rtri));
    }

    const tr = checaTrocacaoGonza(jogo, tempoNum);
    if (tr != null) {
      addEvento(`trocacao_gonza_${tr}_HT/Limite`, tr,
        `🥊 Trocação Gonza — bateu no min ${tr}${linhaOddJogo(tr)}`,
        'trocacao_gonza', 'HT/Limite', ODDS_REFERENCIA_OBSERVADOR.trocacao_gonza.ht,
        extrasIndicador('trocacao_gonza', tr));
    }

    const te = checaTempestadeCruzadaGonza(jogo, tempoNum);
    if (te != null) {
      addEvento(`tempestade_gonza_${te}_HT/Limite`, te,
        `⛈️ Tempestade Cruzada Gonza — bateu no min ${te}${linhaOddJogo(te)}`,
        'tempestade_gonza', 'HT/Limite', ODDS_REFERENCIA_OBSERVADOR.tempestade_gonza.ht,
        extrasIndicador('tempestade_gonza', te));
    }

    const rg = checaRaioGol5min(jogo, 0, Math.min(tempoNum, 25));
    if (rg != null) {
      addEvento(`raio_gol_5min_${rg}_HT`, rg,
        `⚡ Raio+Gol (5min) — gol no min ${rg} com raio próximo${linhaOddJogo(rg)}`,
        'raio_gol_5min', 'HT', ODDS_REFERENCIA_OBSERVADOR.raio_gol_5min.htAte20);
    }

    const j6 = checaJanela6min180(jogo, Math.min(tempoNum, 45));
    if (j6 != null) {
      addEvento(`janela6min180_${j6}_Limite`, j6,
        `📊 Janela 6min média≥180 — bateu no min ${j6}${linhaOddJogo(j6)}`,
        'janela6min180', 'Limite', ODDS_REFERENCIA_OBSERVADOR.janela6min180.limite1T,
        extrasIndicador('janela6min180', j6));
    }
  }

  if (passouHT && tempoNum >= 46 && tempoNum <= 70) {
    const pg2 = checaPressaoGonza(jogo, estado, 'casa', tempoNum) || checaPressaoGonza(jogo, estado, 'fora', tempoNum);
    if (pg2) {
      const minuto2 = pg2.minutoChute || tempoNum;
      const janelaTxt2 = `${Math.max(46, tempoNum - 4)}-${tempoNum}'`;
      const emoji2 = pg2.tipo === 'gonza2' ? '🔵 Gonza 2, 2T' : '🟣 Pressão Gonza, 2T';
      addEvento(`pressao_gonza_2t_${minuto2}_HT/Limite`, minuto2,
        `${emoji2} — bateu (janela ${janelaTxt2})${linhaOddJogo(999)}`,
        'pressao_gonza_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.pressao_gonza.limite);
    }

    const cc2 = checaChuvaDeCantos(jogo, 46, Math.min(tempoNum, 70));
    if (cc2 != null) {
      addEvento(`chuva_de_cantos_2t_${cc2}_Limite`, cc2,
        `🌧️🚩 Chuva de Cantos, 2T — bateu ${cc2}'${linhaOddJogo(999)}`,
        'chuva_de_cantos_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.chuva_de_cantos.limite);
    }

    const trel2 = checaTaRelampegando(jogo, 46, Math.min(tempoNum, 70));
    if (trel2 != null) {
      addEvento(`ta_relampegando_2t_${trel2}_Limite`, trel2,
        `⚡⚡⚡ Tá Relampegando, 2T — bateu ${trel2}'${linhaOddJogo(999)}`,
        'ta_relampegando_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.ta_relampegando.limite);
    }

    const rtri2 = checaRelampagoTriangular(jogo, 46, Math.min(tempoNum, 70));
    if (rtri2 != null) {
      addEvento(`relampago_triangular_2t_${rtri2}_Limite`, rtri2,
        `⚡🔺 Relâmpago Triangular, 2T — bateu ${rtri2}'${linhaOddJogo(999)}`,
        'relampago_triangular_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.relampago_triangular.limite);
    }

    const tr2 = checaTrocacaoGonza2T(jogo, Math.min(tempoNum, 70));
    if (tr2 != null) {
      addEvento(`trocacao_gonza_2t_${tr2}_Limite`, tr2,
        `🥊 Trocação Gonza, 2T — bateu no min ${tr2}${linhaOddJogo(999)}`,
        'trocacao_gonza_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.trocacao_gonza.limite);
    }

    const te2 = checaTempestadeCruzadaGonza2T(jogo, Math.min(tempoNum, 70));
    if (te2 != null) {
      addEvento(`tempestade_gonza_2t_${te2}_Limite`, te2,
        `⛈️ Tempestade Cruzada Gonza, 2T — bateu no min ${te2}${linhaOddJogo(999)}`,
        'tempestade_gonza_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.tempestade_gonza.limite);
    }

    const rg2 = checaRaioGol5min(jogo, 46, Math.min(tempoNum, 60));
    if (rg2 != null) {
      addEvento(`raio_gol_5min_2t_${rg2}_Limite`, rg2,
        `⚡ Raio+Gol (5min), 2T — gol no min ${rg2} com raio próximo${linhaOddJogo(999)}`,
        'raio_gol_5min_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.raio_gol_5min.limiteJanela4660);
    }

    const j6_2t = checaJanela6min180_2T(jogo, Math.min(tempoNum, 70));
    if (j6_2t != null) {
      addEvento(`janela6min180_2t_${j6_2t}_Limite`, j6_2t,
        `📊 Janela 6min média≥180, 2T — bateu no min ${j6_2t}${linhaOddJogo(999)}`,
        'janela6min180_2t', 'Limite', ODDS_REFERENCIA_OBSERVADOR.janela6min180.limite1T);
    }
  }

  if (!estado.observadorEventos.length) return '<p class="ms-muted ms-small">Nenhum indicador bateu ainda nesse jogo.</p>';
  const ordenados = [...estado.observadorEventos].sort((a, b) => a.minuto - b.minuto);
  const eh2T = (e) => (e.p2 !== undefined ? e.p2 : (/, 2T/.test(e.texto) || e.minuto > 45));
  const linhasP = (arr) => arr.map(e => `<p class="obs-linha">${e.texto}</p>`).join('');
  const p1 = ordenados.filter(e => !eh2T(e)), p2 = ordenados.filter(eh2T);
  return (p1.length ? `<p class="ms-periodo">1º tempo</p>${linhasP(p1)}` : '') + (p2.length ? `<p class="ms-periodo">2º tempo</p>${linhasP(p2)}` : '');
}

function getEstrategiasKeys(jogo, hoje) {
  const pendJogo = pendentes.filter(p =>
    p.data === hoje && p.tipo === 'pre' &&
    (p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`)
  );
  return [...new Set(pendJogo.map(p => p.strat))];
}

function getEstrategiasBadgeHTML(strats) {
  if (!strats.length) return '';
  const nomes = strats.map(k => STRAT_DISPLAY[k] || k).join(' · ');
  return `<p class="obs-linha" style="opacity:0.85;font-size:12px;">${nomes}</p>`;
}

// ════════════════════════════════════════════════════════════════
// ── 20/11 — OBSERVADOR NOVO (server_94) ──────────────────────────
// ── • Alertas ativos (os mesmos do Telegram) ficam fixos no topo, ──
// ──   o mais recente em cima, com o minuto e a RÉGUA do minuto    ──
// ──   em que o alerta saiu. Tendência de escanteios NÃO sobe.     ──
// ── • Filtros "pelo menos um" embaixo; só aparecem os jogos dos   ──
// ──   filtros marcados. Atualiza a cada 30s por fetch (sem reload) ──
// ──   e guarda filtros / cartões abertos no navegador.             ──
// ── • Estatísticas (chutes, escanteios, pressão) escondidas até   ──
// ──   clicar; abas Total / 1º tempo / Últ. 10m.                    ──
// ════════════════════════════════════════════════════════════════
const OBS_TIPOS_CHUTE = ['chute_no_gol', 'chute_para_fora', 'chute_bloqueado', 'chute_na_trave'];
const obsEsc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// régua (📐 mínimas) calculada para o minuto e o placar em que o alerta saiu
function reguaNoAlerta(estado, minuto, placar) {
  try {
    const jogo = estado && estado.jogo;
    if (!jogo) return null;
    const m = String(placar || '0x0').match(/^(\d+)x(\d+)$/);
    if (!m) return null;
    const ht = minuto === 'HT';
    const num = ht ? 45 : (parseInt(minuto) || 0);
    const pseudo = {
      jogo: { ...jogo, gols_casa: m[1], gols_fora: m[2], tempo: ht ? 'Intervalo' : String(num) },
      passouHT: ht || num > 45,
      tendenciaGols: estado.tendenciaGols,
    };
    return minimasLinhas(pseudo);
  } catch (e) { return null; }
}

function addAlertaObs(estado, a) {
  estado.alertasObs = estado.alertasObs || [];
  const ex = estado.alertasObs.find(x => x.key === a.key);
  if (ex) {
    if (a.dinamico) { ex.entradas = a.entradas; ex.detalhe = a.detalhe; ex.status = a.status || null; }
    return;
  }
  a.ts = Date.now();
  estado.alertasObs.push(a);
}

// Roda a cada ciclo do monitorarLive. Só registra o que JÁ foi mandado pro Telegram.
function atualizarAlertasObs(jogo, estado) {
  const reg = (i) => (i != null ? validacaoNovosIndicadores[i] : null);
  const tempoNum = parseInt(jogo.tempo) || estado.ultimoMinuto || 0;

  // Combo Forte / Combo HT / Trocação / Tempestade
  const ni = estado.novoIndicador;
  if (ni && ni.jaAlertado && ni.mercadoTexto && ((estado.validacaoMsgIds && estado.validacaoMsgIds.length) || estado.comboNoCard)) {
    const casoB = ni.caso === 'B_janela_41_45';
    addAlertaObs(estado, {
      key: 'ni_' + ni.tipo,
      combo: !!ni.comboTag,
      tipo: `${ni.comboTag ? ni.comboTag + ' · ' : ''}${ni.label}`,
      minuto: casoB ? (ni.minutoConfirmacao || ni.minutoBatido) : ni.minutoBatido,
      placar: ni.placarNoMomento,
      detalhe: [ni.estrategiasTexto, casoB ? `Indicador bateu no ${ni.minutoBatido}' e o placar seguiu igual até o ${ni.minutoConfirmacao}'` : `Indicador bateu no ${ni.minutoBatido}'`].filter(Boolean),
      entradas: [`ENTRAR: ${ni.mercadoTexto}`],
    });
  }

  // Reforço Caso B + filtro de chutes (sai no intervalo)
  const rf = estado.reforcoChutes;
  if (rf && rf.msgIds && rf.msgIds.length) {
    const r0 = reg(rf.index);
    addAlertaObs(estado, {
      key: 'reforco', tipo: '💪 REFORÇO — Caso B + filtro de chutes',
      minuto: 'HT', placar: estado.htPlacar || (r0 && r0.placarNoMomento) || '0x0',
      detalhe: [`1T: ${rf.totais} chutes / ${rf.noGol} no gol`, r0 ? `Indicador bateu no ${r0.minutoBatido}' (${r0.placarNoMomento}) e o placar seguiu igual até o HT` : null].filter(Boolean),
      entradas: [`ENTRAR: ${r0 ? r0.mercado : ''}`],
    });
  }

  // 3 Indicadores (favorito até 1,60) e 3 Indicadores + estratégia (favorito acima de 1,60)
  const ti = estado.tresInd;
  if (ti && ti.alerta && ti.msgIds && ti.msgIds.length) {
    const r0 = reg(ti.index);
    addAlertaObs(estado, {
      key: 'tres_ind', tipo: '🔥 3 INDICADORES (favorito até 1,60)',
      minuto: ti.terceiroMin, placar: (r0 && r0.placarNoMomento) || '0x0',
      detalhe: [ti.resumo],
      entradas: [`ENTRAR 1: ${ti.mercadoLimite}`, ti.mais2 ? `ENTRAR 2: ${ti.mercadoMais2} (+2 gols)` : null].filter(Boolean),
    });
  }
  if (ti && ti.faEstr && ti.faMsgIds && ti.faMsgIds.length) {
    const r1 = reg(ti.indexFA1), r2 = reg(ti.indexFA2);
    addAlertaObs(estado, {
      key: 'tres_ind_fa', tipo: '🔥 3 INDICADORES + ESTRATÉGIA (favorito acima de 1,60 · em validação)',
      minuto: ti.terceiroMin, placar: ((r1 || r2 || {}).placarNoMomento) || '0x0',
      detalhe: [ti.resumo, ti.faEstr.map(k => STRAT_DISPLAY[k] || k).join(' · ')],
      entradas: [r1 ? `ENTRAR: ${r1.mercado}` : null, r2 ? `ENTRAR: ${r2.mercado}` : null].filter(Boolean),
    });
  }

  // 👾 Back Favorito Claudinho
  const cl = estado.claudinho;
  if (cl && cl.msgIds && cl.msgIds.length) {
    const r0 = validacaoClaudinho[cl.index];
    addAlertaObs(estado, {
      key: 'claudinho', tipo: '👾 BACK FAVORITO CLAUDINHO',
      minuto: r0 ? r0.minuto : 20, placar: '0x0',
      detalhe: r0 ? [`Favorito ${r0.nomeFav} (${fmtO(r0.oddFav)}) · chutes até o 20': ${r0.chutesFav} x ${r0.chutesOpo} · faixa ${r0.faixa}`] : [],
      entradas: ['ENTRAR: Favorito vence · Dupla chance · Over 0,5 / 1,5 / 2,5 — mínimas no alerta do Telegram'],
    });
  }

  // ⭐ Time forte
  const tf = estado.timeForteInfo;
  if (tf && estado.timeForteMsgIds && estado.timeForteMsgIds.length) {
    addAlertaObs(estado, {
      key: 'time_forte', tipo: `⭐ TIME FORTE — ${tf.nome}`,
      minuto: tf.minuto, placar: '0x0',
      detalhe: [tf.resumo],
      entradas: (tf.entradas || []).map(l => `ENTRAR: ${l.replace(/^Over HT: /, 'Over HT — ')}`),
    });
  }

  // Estratégias dos bots (as do "Alertas ativos" do Telegram)
  const ROT_G1 = { atencao: '⚠️ time contra na frente', reacao: '🔄 reação confirmada', red: '❌ sem reação' };
  const cons = estado.msgConsolidada;
  const vistos = new Set();
  if (cons && cons.ids && cons.ids.length) {
    const linhasInd = montarLinhasIndicadores(cons);
    cons.estrategias.filter(e => e.stratKey !== 'combo_forte').forEach((e, i) => { // v97: o combo já entra pelo bloco ni_ acima
      vistos.add(e.stratKey);
      const st = [];
      if (cons.entradaGreen) st.push('✅ GREEN confirmado' + (cons.entradaMinutoGreen ? ` — gol aos ${cons.entradaMinutoGreen}'` : ''));
      else if (cons.entradaRed) st.push('❌ RED');
      if (ROT_G1[e.grupo1Status]) st.push(ROT_G1[e.grupo1Status]);
      if (!cons.entradaConfirmada) st.push('⏳ entrada ainda não confirmada pelo indicador');
      addAlertaObs(estado, {
        key: 'bot_' + e.stratKey, tipo: STRAT_DISPLAY[e.stratKey] || e.stratKey,
        minuto: e.tempoNum, placar: e.placarAlerta, dinamico: true,
        detalhe: i === 0 ? linhasInd : [],
        entradas: cons.entradaSugerida ? [`ENTRAR: ${cons.entradaSugerida.texto}`] : [],
        status: st.join(' · ') || null,
      });
    });
  }
  for (const [k, info] of Object.entries(estado.msgIds || {})) {
    if (!info || !info.ids || !info.ids.length || vistos.has(k)) continue;
    const mAl = parseInt(info.tempoAlerta);
    const st = [];
    if (ROT_G1[info.grupo1Status]) st.push(ROT_G1[info.grupo1Status]);
    if (!info.entradaConfirmada) st.push('⏳ entrada ainda não confirmada pelo indicador');
    if (info.avisoSaida) st.push(String(info.avisoSaida).replace(/\n/g, ' · '));
    addAlertaObs(estado, {
      key: 'bot_' + k, tipo: STRAT_DISPLAY[k] || k,
      minuto: info.tempoAlerta === 'HT' ? 'HT' : (isNaN(mAl) ? tempoNum : mAl),
      placar: info.placarAlerta || '0x0', dinamico: true,
      detalhe: montarLinhasIndicadores(info),
      entradas: info.entradaConfirmada ? ['Entrada confirmada pelo indicador (ver Telegram)'] : [],
      status: st.join(' · ') || null,
    });
  }
}

// odds pré-jogo do mercado x justa da calculadora (Over 2,5 e BTTS) + regras do Luis
function preJogoInfo(estado) {
  const om = estado.oddsMercado || {}, ov = estado.overs || {};
  const num = (v) => (v != null && isFinite(Number(v)) ? Number(v) : null);
  const o25m = num(om.over25);
  const o25c = num(ov.over25) != null ? pctParaOdd(Number(ov.over25)) : null;
  // BTTS: o prelive ainda precisa mandar (oddsMercado.btts = odd; overs.btts = % da calculadora). Sem isso fica vazio.
  const bm = [om.btts, om.ambas, om.bttsSim].map(num).find(v => v != null) ?? null;
  const bcRaw = [ov.btts, ov.ambas, ov.bttsSim, estado.bttsCalc].map(num).find(v => v != null) ?? null;
  const bc = bcRaw == null ? null : (bcRaw >= 10 ? pctParaOdd(bcRaw) : bcRaw);
  let btts = null;
  if (bm != null && bc != null) {
    if (bm >= 2.00 && bc >= 2.10) btts = 'C2';
    else if (bm >= 1.90 && bc >= 1.90) btts = 'C1';
  }
  return {
    o25m, o25c, bm, bc, btts,
    o25Filtro: o25m != null && o25m < 1.49,
    regraA: o25m != null && o25m < 1.49 && o25c != null && o25c >= 1.49,
  };
}

function preJogoHTML(estado) {
  const p = preJogoInfo(estado);
  const b = (txt, fundo) => `<span style="display:inline-block;font-size:11px;padding:2px 8px;border-radius:6px;margin:0 6px 4px 0;background:${fundo || '#202023'};color:#c9d1d9;">${txt}</span>`;
  const out = [];
  if (p.o25m != null || p.o25c != null) {
    out.push(b(`Over 2,5 pré ${p.o25m != null ? fmtO(p.o25m) : '–'}${p.o25c != null ? ` (calc ${fmtO(p.o25c)})` : ''}`, p.o25Filtro ? '#10281a' : null));
  }
  if (p.bm != null || p.bc != null) {
    out.push(b(`BTTS pré ${p.bm != null ? fmtO(p.bm) : '–'}${p.bc != null ? ` (calc ${fmtO(p.bc)})` : ''}${p.btts ? ' · ' + p.btts : ''}`, p.btts ? '#10202a' : null));
  }
  if (p.regraA) out.push(b('Regra A', '#0f3a22'));
  return out.length ? `<div style="margin-bottom:8px;">${out.join('')}</div>` : '';
}

function reguaAlertaHTML(r, minTxt) {
  const caixa = 'margin:6px 0 10px;background:#0f1d14;border:1px solid #2ea043;border-radius:8px;padding:8px 12px;font-size:13px;line-height:1.7;color:#c9d1d9;';
  if (!r) return `<div style="${caixa}">📐 <b style="color:#3fb950;">Régua do alerta (${minTxt})</b> — sem tabela para esse placar/minuto (2+ gols ou depois do min 75)</div>`;
  return `<div style="${caixa}">📐 <b style="color:#3fb950;">Régua do alerta (${minTxt}) — entrar só se a odd "Mais" for ≥</b> <span style="color:#8b949e;font-size:12px;">(${r.cab})</span>` +
    (r.calcTxt ? ` <span style="color:#e3b341;font-size:12px;">· ${r.calcTxt}</span>` : '') +
    `<br>+1 gol: ${r.mais1}<br>+2 gols: ${r.mais2}` + (r.htTxt ? `<br>HT (até o min 15): ${r.htTxt}` : '') + `</div>`;
}

function alertaBlocoHTML(a, curMin) {
  const ht = a.minuto === 'HT';
  const minTxt = ht ? 'HT' : `${a.minuto}'`;
  const ha = (!ht && typeof a.minuto === 'number' && curMin >= a.minuto) ? `há ${curMin - a.minuto} min` : '';
  const linha = (txt, estilo) => `<div style="${estilo}">${obsEsc(txt)}</div>`;
  return `<div style="margin:8px 0 6px;background:#2a2410;border:1px solid #f0b429;border-radius:8px;padding:8px 12px;">` +
    `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px;color:#f0b429;"><b>🔔 Alertou aos ${minTxt} · placar ${obsEsc(a.placar)}</b><span>${ha} · mesmo alerta do Telegram</span></div>` +
    `<div style="font-size:14px;font-weight:700;color:#f0b429;margin-top:2px;">${obsEsc(a.tipo)}</div>` +
    (a.detalhe || []).filter(Boolean).map(l => linha(l, 'font-size:12px;color:#c9d1d9;')).join('') +
    (a.entradas || []).filter(Boolean).map(l => linha('➜ ' + l, 'font-size:13px;font-weight:600;color:#f0b429;margin-top:2px;')).join('') +
    (a.status ? linha(a.status, 'font-size:12px;color:#e3b341;margin-top:2px;') : '') +
    `</div>`;
}

// estatísticas do jogo (chutes e escanteios vêm dos eventos com minuto; pressão vem do resumo_pressao da API)
function barraObs(label, a, b, suf) {
  const t = (a + b) || 1;
  return `<div style="margin-bottom:8px;"><div style="text-align:center;font-size:11px;color:#9a9a96;margin-bottom:2px;">${label}</div>` +
    `<div style="display:flex;align-items:center;gap:10px;"><span style="width:44px;font-size:14px;font-weight:600;">${a}${suf || ''}</span>` +
    `<div style="flex:1;height:6px;border-radius:3px;background:#2c2c30;display:flex;overflow:hidden;"><i style="display:block;height:100%;width:${a / t * 100}%;background:#378add;"></i><i style="display:block;height:100%;width:${b / t * 100}%;background:#7f77dd;"></i></div>` +
    `<span style="width:44px;text-align:right;font-size:14px;font-weight:600;">${b}${suf || ''}</span></div></div>`;
}

function estatsHTML(jogo) {
  const cur = jogo.tempo === 'Intervalo' ? 45 : (parseInt(jogo.tempo) || 0);
  const ev = jogo.eventos || [];
  const conta = (pred) => {
    const r = {};
    for (const l of ['casa', 'fora']) {
      const x = ev.filter(e => e.lado === l && pred(e));
      const ch = x.filter(e => OBS_TIPOS_CHUTE.includes(e.tipo_evento));
      r[l] = {
        chutes: ch.length,
        noGol: ch.filter(e => e.tipo_evento === 'chute_no_gol').length,
        fora: ch.filter(e => e.tipo_evento === 'chute_para_fora').length,
        bloq: ch.filter(e => e.tipo_evento === 'chute_bloqueado').length,
        trave: ch.filter(e => e.tipo_evento === 'chute_na_trave').length,
        cantos: x.filter(e => e.tipo_evento === 'escanteio').length,
      };
    }
    return r;
  };
  const pr = (per) => {
    const rp = jogo.resumo_pressao && jogo.resumo_pressao[per];
    const p = rp && rp.porcentagem_pressao;
    return p ? [Math.round(p.casa || 0), Math.round(p.fora || 0)] : null;
  };
  const abas = [
    ['t', 'Total', () => true, pr('total')],
    ['p', '1º tempo', (e) => e.periodo === '1_tempo', pr('1_tempo')],
    ['u', 'Últ. 10m', (e) => e.minuto >= cur - 9 && e.minuto <= cur, pr('ult_10min')],
  ];
  const tabs = abas.map(([k, nome]) => `<button class="obs-tab" data-act="tab" data-t="${k}">${nome}</button>`).join('');
  const panes = abas.map(([k, , pred, pres]) => {
    const r = conta(pred);
    const linhas = [];
    if (pres) linhas.push(barraObs('Pressão', pres[0], pres[1], '%'));
    linhas.push(barraObs('Total de chutes', r.casa.chutes, r.fora.chutes));
    linhas.push(barraObs('Chutes no gol', r.casa.noGol, r.fora.noGol));
    linhas.push(barraObs('Chutes para fora', r.casa.fora, r.fora.fora));
    linhas.push(barraObs('Chutes bloqueados', r.casa.bloq, r.fora.bloq));
    linhas.push(barraObs('Chutes na trave', r.casa.trave, r.fora.trave));
    linhas.push(barraObs('Escanteios', r.casa.cantos, r.fora.cantos));
    return `<div class="obs-pane" data-t="${k}" style="display:none;">${linhas.join('')}</div>`;
  }).join('');
  return `<div style="display:flex;justify-content:space-between;font-size:12px;color:#9a9a96;margin:8px 0 6px;"><span>${obsEsc(jogo.mandante)}</span><span>${obsEsc(jogo.visitante)}</span></div>` +
    `<div style="margin-bottom:10px;">${tabs}</div>${panes}`;
}

// ════════════════════════════════════════════════════════════════
// ── 22/11 — OBSERVADOR (server_95) — só página, nada muda nos alertas ──
// ── • Filtros do topo (pelo menos um dos marcados): 3 indicadores com ──
// ──   estratégia · 3 ind. fav < 1,60 · 3 ind. fav > 1,60 · Combo forte ──
// ──   · Back favorito Claudinho · Estratégias do Bot · Estratégias com ──
// ──   nome. Sem filtro marcado: só jogos com alerta do Telegram.      ──
// ── • Listas pré-jogo (botões amarelos, NÃO filtram os jogos ao vivo): ──
// ──   Favoritos · Over 2,5 < 1,49 · BTTS · Múltiplas. Vêm do prelive.  ──
// ── • Cartão: estratégias com o minuto do alerta, indicadores e, no   ──
// ──   rodapé, odds de mercado x justa da calculadora (sem régua).     ──
// ════════════════════════════════════════════════════════════════
const OBS_FILTROS_NOVOS = ['ficha', 'tres_fa', 'tres_menor', 'tres_maior', 'combo', 'clau', 'bot', 'nome'];
const OBS_PRE_LISTAS = ['fav', 'o25', 's1', 's3', 's4', 's5', 's6', 'na', 'nb', 'mult'];
const OBS_STRAT_BOT = ['gol_no_final', 'over05_ht', 'over15_ht', 'over15_ia', 'ambas_marcam', 'lay_0x1_ia', 'lay_1x0_ia', 'lay_gol_visit', 'lay_gol_mand'];

function tagsObs(jogo, estado, hoje) {
  const t = [];
  const al = estado.alertasObs || [];
  const tem = (k) => al.some(a => a.key === k);
  if (fichaDoJogo(jogo).length) t.push('ficha'); // 30/11 — passou na ficha do prelive
  if (tem('tres_ind_fa')) t.push('tres_fa');
  if (tem('tres_ind')) t.push('tres_menor');
  const ti = estado.tresInd;
  if (ti && ti.terceiroMin != null && ti.oddFav != null && !ti.favoritoOk) t.push('tres_maior');
  if (al.some(a => a.combo || a.key === 'reforco')) t.push('combo');
  if (tem('claudinho')) t.push('clau');
  const keys = new Set([...getEstrategiasKeys(jogo, hoje), ...al.filter(a => String(a.key).startsWith('bot_')).map(a => String(a.key).slice(4))]);
  const ks = [...keys];
  if (ks.some(k => OBS_STRAT_BOT.includes(k))) t.push('bot');
  if (ks.some(k => !OBS_STRAT_BOT.includes(k))) t.push('nome');
  return t;
}

// estratégias do jogo: nome + minuto em que alertou (ou "pré-jogo" se só está marcada no pré-live)
function estrategiasChipsHTML(jogo, estado, hoje) {
  const al = estado.alertasObs || [];
  const minPorStrat = {};
  al.filter(a => String(a.key).startsWith('bot_')).forEach(a => { minPorStrat[String(a.key).slice(4)] = a.minuto === 'HT' ? 'HT' : (a.minuto != null ? a.minuto + "'" : ''); });
  const keys = [...new Set([...Object.keys(minPorStrat), ...getEstrategiasKeys(jogo, hoje)])];
  if (!keys.length) return '';
  const chip = (k) => {
    const bot = OBS_STRAT_BOT.includes(k);
    const nome = String(STRAT_DISPLAY[k] || k).replace(/^[^A-Za-z0-9À-ÿ]+/, '').trim();
    const m = minPorStrat[k];
    return `<span style="display:inline-block;font-size:12px;padding:3px 9px;border-radius:6px;margin:0 6px 6px 0;background:${bot ? '#0d2f27' : '#172a47'};color:${bot ? '#7ee2b8' : '#8fb8ff'};">${obsEsc(nome)} · ${m ? 'alertou ' + obsEsc(m) : 'pré-jogo'}</span>`;
  };
  return `<div style="margin:6px 0 4px;">${keys.map(chip).join('')}</div>`;
}

// rodapé do jogo: odds de mercado x justa da calculadora (pré-jogo)
function preJogoRodapeHTML(estado) {
  const p = preJogoInfo(estado);
  const partes = [];
  if (p.o25m != null || p.o25c != null) partes.push(`O2,5 ${p.o25m != null ? fmtO(p.o25m) : '–'}${p.o25c != null ? ` (justa ${fmtO(p.o25c)})` : ''}`);
  if (p.bm != null || p.bc != null) partes.push(`BTTS ${p.bm != null ? fmtO(p.bm) : '–'}${p.bc != null ? ` (justa ${fmtO(p.bc)})` : ''}`);
  if (!partes.length) return '';
  const marcas = [p.regraA ? 'Regra A' : '', p.btts || ''].filter(Boolean);
  return `<div style="margin-top:8px;background:#101012;border-radius:8px;padding:6px 10px;font-size:12px;color:#c9d1d9;">Pré-jogo · mercado e calculadora: ${partes.join(' · ')}${marcas.length ? ` · <b style="color:#7ee2b8;">${marcas.join(' · ')}</b>` : ''}</div>`;
}

// ── 30/11 — FICHA: entradas do prelive que passaram (odd salva >= mínima). Vêm de /interno/jogos-do-dia (campo "ficha") ──
const FICHA_NOMES = { vence: 'Favorito vence', dc: 'Dupla chance', dnb: 'Empate-anula', o15: 'Over 1,5', o25: 'Over 2,5', bt: 'Ambas marcam' };
const FICHA_FONTES = { perfil: 'meu perfil', semfaixa: 'perfil faixas vizinhas', base: 'base geral' };
function obsBate(a, b) { return a.length >= 3 && b.length >= 3 && (a === b || a.includes(b) || b.includes(a)); }
function fichaDoJogo(jogo) {
  const d = PRE_DIA.data;
  if (!d || !Array.isArray(d.ficha) || !d.ficha.length || !jogo) return [];
  const h = obsNorm(jogo.mandante), v = obsNorm(jogo.visitante);
  return d.ficha.filter(f => obsBate(h, obsNorm(f.mandante)) && obsBate(v, obsNorm(f.visitante)));
}
// favorito do jogo: usa o 1X2 de fechamento (quando o servidor viu o jogo começar), senão o do prelive, senão o de abertura da API
function favDoJogo(estado) {
  const jg = estado.jogo || {};
  const num = (x) => { const v = parseFloat(x); return isFinite(v) ? v : null; };
  let c = null, f = null, fonte = null;
  if (estado.oddsFech) { c = estado.oddsFech.c; f = estado.oddsFech.f; fonte = 'fech'; }
  if (c == null || f == null) {
    const d = PRE_DIA.data;
    if (d && Array.isArray(d.jogos)) {
      const h = obsNorm(jg.mandante), v = obsNorm(jg.visitante);
      const j = d.jogos.find(x => obsNorm(x.mandante) === h && obsNorm(x.visitante) === v);
      if (j && j.odd_casa != null && j.odd_fora != null) { c = j.odd_casa; f = j.odd_fora; fonte = 'pre'; }
    }
  }
  if (c == null || f == null) { c = num(jg.odd_inicial_casa); f = num(jg.odd_inicial_fora); fonte = 'api'; }
  if (c == null || f == null) return { lado: null, odd: null, fonte: null };
  return c <= f ? { lado: 'casa', odd: c, fonte } : { lado: 'fora', odd: f, fonte };
}
function fichaStatusVivo(merc, jogo, favLado, final) {
  const c = Number(jogo.gols_casa), f = Number(jogo.gols_fora);
  const VERDE = '#7ee2b8', VERM = '#f08a85', AMAR = '#f0b429', CINZA = '#a8a8b0';
  if (isNaN(c) || isNaN(f)) return { txt: 'sem placar', cor: CINZA };
  const tot = c + f, plac = `${c}x${f}`;
  const fg = favLado === 'fora' ? f : c, ug = favLado === 'fora' ? c : f;
  const semFav = (merc === 'vence' || merc === 'dc' || merc === 'dnb') && !favLado;
  if (semFav) return { txt: 'favorito não identificado', cor: CINZA };
  let ok = null, anula = false, rotulo = '';
  if (merc === 'vence') { ok = fg > ug; rotulo = fg > ug ? 'favorito ganhando' : (fg === ug ? 'favorito empatando' : 'favorito perdendo'); }
  else if (merc === 'dc') { ok = fg >= ug; rotulo = fg >= ug ? 'favorito não perde' : 'favorito perdendo'; }
  else if (merc === 'dnb') { if (fg === ug) anula = true; else ok = fg > ug; rotulo = fg > ug ? 'favorito ganhando' : (fg === ug ? 'empatado (anula)' : 'favorito perdendo'); }
  else if (merc === 'o15') { ok = tot >= 2; rotulo = tot >= 2 ? 'Over 1,5 já bateu' : `faltam ${2 - tot} gol(s)`; }
  else if (merc === 'o25') { ok = tot >= 3; rotulo = tot >= 3 ? 'Over 2,5 já bateu' : `faltam ${3 - tot} gol(s)`; }
  else if (merc === 'bt') { ok = c >= 1 && f >= 1; rotulo = ok ? 'ambas já marcaram' : (c === 0 && f === 0 ? 'nenhum marcou' : `falta o ${c === 0 ? 'mandante' : 'visitante'} marcar`); }
  else return { txt: plac, cor: CINZA };
  if (final) {
    if (anula) return { txt: `ANULADA (FT ${plac})`, cor: CINZA };
    return ok ? { txt: `✅ GREEN (FT ${plac})`, cor: VERDE } : { txt: `❌ RED (FT ${plac})`, cor: VERM };
  }
  if (anula) return { txt: `🟡 ${rotulo} · ${plac}`, cor: AMAR };
  if (ok) return { txt: `🟢 ${rotulo} · ${plac}`, cor: VERDE };
  const gol = (merc === 'o15' || merc === 'o25' || merc === 'bt');
  if (merc === 'vence' && fg === ug) return { txt: `🟡 ${rotulo} · ${plac}`, cor: AMAR };
  return { txt: `${gol ? '⏳' : '🔴'} ${rotulo} · ${plac}`, cor: gol ? AMAR : VERM };
}
function fichaBlocoHTML(estado) {
  const jg = estado.jogo || {};
  const fs = fichaDoJogo(jg);
  if (!fs.length) return '';
  const fav = favDoJogo(estado);
  const final = !!estado.encerrado || jg.tempo === 'Encerrado';
  const linhas = fs.map(f => {
    const s = fichaStatusVivo(f.mercado, jg, fav.lado, final);
    const fonte = FICHA_FONTES[f.fonte] ? ` · ${FICHA_FONTES[f.fonte]}${f.n ? ' (' + f.n + ' jogos)' : ''}` : '';
    return `<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:13px;padding:3px 0;"><span><b>${obsEsc(FICHA_NOMES[f.mercado] || f.mercado)}</b> · odd salva ${fmtO(f.odd)} · mínima ${fmtO(f.minima)}<span class="ms-muted ms-small">${obsEsc(fonte)}</span></span><span style="color:${s.cor};font-weight:600;">${obsEsc(s.txt)}</span></div>`;
  }).join('');
  const extras = [];
  // odd do favorito mudou desde a ficha? (só dá pra dizer quando o servidor viu o jogo começar)
  if (estado.oddsFech && fav.odd != null) {
    const base = fs.map(f => f.odd_fav).find(x => x != null);
    if (base != null && Math.abs(fav.odd - base) / base > 0.10) {
      extras.push(`<span style="color:#f0b429;">⚠ odd do favorito mudou: ficha ${fmtO(base)} → começo do jogo ${fmtO(fav.odd)} (o valor da ficha pode não valer mais)</span>`);
    }
  }
  const vm = jg.stats_live && jg.stats_live.total && jg.stats_live.total.cartoes_vermelhos;
  if (vm) {
    const vc = parseInt(vm.casa) || 0, vf = parseInt(vm.fora) || 0;
    if (vc || vf) extras.push(`<span style="color:#f08a85;">🟥 expulsão: ${vc ? 'mandante ' + vc : ''}${vc && vf ? ' · ' : ''}${vf ? 'visitante ' + vf : ''}</span>`);
  }
  return `<div style="margin:8px 0;background:#0e1f19;border:1px solid #1f5c46;border-radius:8px;padding:8px 10px;"><div style="font-size:12px;font-weight:700;color:#7ee2b8;margin-bottom:4px;">📋 Passou na ficha de manhã</div>${linhas}${extras.length ? `<div style="font-size:12px;margin-top:4px;">${extras.join('<br>')}</div>` : ''}</div>`;
}

// 30/11 — regra do Under (vem do prelive no campo "under" de /interno/jogos-do-dia): jogo de Under = gols não valem
function underAvisoHTML(estado) {
  const d = PRE_DIA.data, jg = estado.jogo || {};
  if (!d || !Array.isArray(d.jogos)) return '';
  const h = obsNorm(jg.mandante), v = obsNorm(jg.visitante);
  const j = d.jogos.find(x => x.under && x.under.ativa && obsBate(h, obsNorm(x.mandante)) && obsBate(v, obsNorm(x.visitante)));
  if (!j) return '';
  const u = j.under;
  return `<div style="margin:8px 0;background:#3a1b1b;border:1px solid #8a2c2c;border-radius:8px;padding:6px 10px;font-size:12px;color:#ffd7d4;">🚫 <b>Jogo de Under</b> (favorito ${fmtO(u.fav)} · Over 2,5 ${fmtO(u.o25)} · H2H ${String(u.h2h).replace('.', ',')} gols) — gols não valem, mesmo com odd alta</div>`;
}


// ── 01/12 — FICHA LIVE: mínima por mercado × odd do jogo × valor + "Decisão agora" ──────────
// Mínimas = régua 📐 (minimasLinhas) no minuto/placar de AGORA. Odd do jogo: Over 1,5 / 2,5 = odd pré-jogo
// capturada (piso, quando 0x0); Over 0,5 HT = pré + ~1,5 tick por minuto (estimativa do Luis, 30/11).
// Mercados com gol no jogo mostram a odd pré só como referência (sem veredito).
function oddMaisTicks(odd, ticks) {
  let o = Number(odd);
  if (!isFinite(o)) return null;
  const passo = (x) => x < 2 ? 0.01 : x < 3 ? 0.02 : x < 4 ? 0.05 : x < 6 ? 0.1 : 0.2;
  for (let i = 0; i < Math.round(ticks); i++) o += passo(o);
  return Math.round(o * 100) / 100;
}
function fichaLiveLinhas(jogo, estado) {
  const r = minimasLinhas(estado);
  if (!r || !r.nums) return null;
  const { g, L, valores, htMin, minuto } = r.nums;
  const om = estado.oddsMercado || {};
  // 01/12 (v102) — a odd pré-jogo só serve de piso no começo do jogo (0x0 até ~20'); no intervalo/2T a odd ao vivo é bem maior
  const tempoTxtF = String(jogo.tempo || '');
  const preValeComoPiso = !estado.passouHT && !/interv/i.test(tempoTxtF) && minuto >= 1 && minuto <= 20;
  const linhas = [];
  if (htMin != null) {
    const pre = om.overHT != null ? Number(om.overHT) : null;
    const est = pre != null ? oddMaisTicks(pre, 1.5 * minuto) : null;
    linhas.push({ mercado: 'Over 0,5 HT', min: htMin, odd: est, tipoOdd: pre != null ? `≈${fmtMin(est)} (pré ${fmtMin(pre)} + 1,5 tick/min)` : '—', veredito: est != null ? (est >= htMin ? 'valor' : 'esperar') : null });
  }
  const preDe = { '1.5': om.over15, '2.5': om.over25 };
  [0, 1, 2, 3].forEach(i => {
    const linha = L[i];
    const pre = preDe[String(linha)] != null ? Number(preDe[String(linha)]) : null;
    const rotulo = `Over ${fmtLinha(linha)} (${i < 2 ? '+1' : '+2'} gol${i < 2 ? '' : 's'})`;
    let veredito = null, txt = '—';
    if (pre != null && preValeComoPiso) {
      txt = `${fmtMin(pre)} pré`;
      if (g === 0) veredito = pre >= valores[i] ? 'valor' : 'esperar';
    } else if (pre != null) {
      txt = 'ao vivo: ver na corretora';
    }
    linhas.push({ mercado: rotulo, min: valores[i], odd: pre, tipoOdd: txt, veredito });
  });
  return { r, linhas };
}
function fichaLiveHTML(jogo, estado) {
  try {
    if (!jogo || jogo.tempo === 'Encerrado' || estado.encerrado) return '';
    const f = fichaLiveLinhas(jogo, estado);
    const under = underAvisoHTML(estado);
    if (!f) return under ? `<div style="margin:8px 0;background:#1b1b1f;border:1px solid #3a3a40;border-radius:8px;padding:8px 12px;font-size:13px;color:#ffd7d4;">🎯 <b>Decisão agora:</b> jogo de Under — gols não valem.</div>` : '';
    const ok = f.linhas.filter(x => x.veredito === 'valor');
    let dec;
    if (under) dec = `<span style="color:#ffd7d4;">🚫 Jogo de Under — gols não valem, mesmo com odd alta.</span>`;
    else if (ok.length) dec = `<span style="color:#3fb950;">✅ Com valor pela odd pré/estimada: ${ok.map(x => obsEsc(x.mercado)).join(' · ')}</span> <span style="color:#8b949e;font-size:12px;">(confira a odd real na corretora)</span>`;
    else if (f.linhas.some(x => x.veredito === 'esperar')) dec = `<span style="color:#e3b341;">⏳ Sem valor confirmado ainda — entrar só com a odd igual ou maior que a mínima da linha.</span>`;
    else dec = `<span style="color:#e3b341;">📐 Sem odd ao vivo no sistema — compare a odd da corretora com a mínima de cada linha.</span>`;
    const cel = 'padding:2px 8px;border-top:1px solid #26262b;';
    const corpo = f.linhas.map(x => {
      const v = x.veredito === 'valor' ? '<span style="color:#3fb950;">✓ valor</span>' : x.veredito === 'esperar' ? '<span style="color:#e3b341;">esperar</span>' : '<span style="color:#6e7681;">—</span>';
      return `<tr><td style="${cel}">${obsEsc(x.mercado)}</td><td style="${cel}"><b>${fmtMin(x.min)}</b></td><td style="${cel}color:#9a9a96;">${obsEsc(x.tipoOdd)}</td><td style="${cel}">${v}</td></tr>`;
    }).join('');
    return `<div style="margin:8px 0;background:#101519;border:1px solid #2a4a63;border-radius:8px;padding:8px 12px;font-size:13px;line-height:1.6;color:#c9d1d9;">` +
      `<div>🎯 <b>Decisão agora:</b> ${dec}</div>` +
      `<div style="font-size:12px;color:#8b949e;margin:4px 0 2px;">📐 Mínimas por mercado — ${obsEsc(f.r.cab)}${f.r.calcTxt ? ' · ' + obsEsc(f.r.calcTxt) : ''}</div>` +
      `<table style="border-collapse:collapse;font-size:12px;width:100%;"><thead><tr style="color:#8b949e;text-align:left;"><th style="padding:2px 8px;">Mercado</th><th style="padding:2px 8px;">Mínima</th><th style="padding:2px 8px;">Odd do jogo</th><th style="padding:2px 8px;">Valor?</th></tr></thead><tbody>${corpo}</tbody></table>` +
      `<div style="font-size:11px;color:#6e7681;margin-top:2px;">Odd pré-jogo é piso só com 0x0; com gol no jogo fica só de referência. Over 0,5 HT usa estimativa de ~1,5 tick por minuto.</div></div>`;
  } catch (e) { return ''; }
}

function validacaoGruposHTML(jogo, estado) {
  const v = estado && estado.valGrupos;
  if (!v || !v.aval || !v.aval.length) return '';
  const nomeFav = v.favLado === 'casa' ? jogo.mandante : jogo.visitante;
  const f2 = (x) => Number(x).toFixed(2).replace('.', ',');
  const linhas = v.aval.map(a => `<div style="margin-top:3px;"><b>${obsEsc(a.rot)}</b></div>` + a.linhas.map(l =>
    `<div style="font-size:12px;">• ${obsEsc(VG_NOME_LINHA(l.k, nomeFav))}: justa <b>${f2(l.j)}</b> · mínima <b>${f2(l.j * 1.05)}</b> <span style="color:#8b949e;">(${l.n} jogos)</span></div>`).join('')).join('');
  const al = (estado.alertasObs || []).length || (estado.vgMom || []).length
    ? '<div style="font-size:12px;color:#9a9a96;margin-top:2px;">🔔 ' + vgAlertas(estado).map(a => `${obsEsc(a.nome)} (${a.minuto}')`).join(' · ') + '</div>' : '';
  return `<div style="margin:8px 0;background:#0f1a1f;border:1px solid #2a5a6a;border-radius:8px;padding:8px 12px;font-size:13px;line-height:1.5;color:#c9d1d9;"><div style="font-size:12px;font-weight:700;color:#7ec8e3;">🧪 Validação — grupos (alerta até o 20')</div>${al}${linhas}<div style="font-size:11px;color:#6e7681;margin-top:3px;">${obsEsc(VG_BASE_LABEL)}</div></div>`;
}

function montaCardObs(item, hoje) {
  const { jogoId, jogo, estado } = item;
  const eventosHTML = item.eventosHTML != null ? item.eventosHTML : obsBlocoIndicadores(jogo, estado, hoje);
  const tempoTxt = jogo.tempo === 'Intervalo' ? 'Intervalo' : jogo.tempo === 'Encerrado' ? 'Encerrado' : `${jogo.tempo}'`;
  const curMin = parseInt(jogo.tempo) || estado.ultimoMinuto || 0;
  const alertas = (estado.alertasObs || []).slice().sort((a, b) => b.ts - a.ts);
  const strats = getEstrategiasKeys(jogo, hoje);
  const ni = estado.novoIndicador, ti = estado.tresInd;

  let estilo = (strats.length || alertas.length) ? 'border:1px solid #2c2c30;' : 'border:1px solid #202023;opacity:0.9;';
  if (alertas.length) estilo = 'border:1.5px solid #f0b429;';
  else if (ni && ni.semDestaqueHoraCheia) estilo = 'opacity:0.6;';

  // 3 Indicadores com favorito acima de 1,6 que NÃO mandou alerta: só informação
  let tagHTML = '';
  if (ti && ti.terceiroMin != null && !ti.alerta && !ti.faEstr && !ti.foraDoCorte) {
    const grey = (txt) => `<p class="obs-linha" style="font-size:12px;color:#9a9a96;">${txt}</p>`;
    if (ti.sobe) {
      const a = ti.oddsAlto || {}, m = ti.mercadosAlto || {};
      let odds;
      if (ti.sobeMotivo === 'intervalo') {
        const partes = [];
        if (a.lim != null) partes.push('Over limite (+1 gol)');
        if (a.m2 != null) partes.push('+2 gols');
        odds = ' · intervalo sem gol' + (partes.length ? ' · ' + partes.join(' · ') : '');
      } else {
        const partes = [];
        if (a.ht != null) partes.push(`${m.ht}`);
        if (a.lim != null) partes.push(`${m.lim}`);
        if (a.m2 != null) partes.push(`+2 gols ${m.m2}`);
        odds = ' · até o min 15' + (partes.length ? ' · ' + partes.join(' · ') : '');
      }
      tagHTML += grey(`🔥 3 Indicadores (favorito acima de 1,6) — ${ti.resumo}${odds}`);
    } else if (ti.naoSobe) {
      tagHTML += grey(`3 Indicadores — ${ti.resumo} (favorito acima de 1,6 · depois do min 15) — ${ti.naoSobe}`);
    } else if (ti.terceiroMin > TRES_IND_CORTE_SOBE) {
      tagHTML += grey(`3 Indicadores — ${ti.resumo} (favorito acima de 1,6 · depois do min 15) — ⏳ vale no intervalo se não sair gol`);
    } else {
      tagHTML += grey(`3 Indicadores — ${ti.resumo} (${ti.motivoSemAlerta || 'fora da regra'})`);
    }
  }

  const calcHTML = (strats.length || alertas.length) ? calculadoraCompleta(estado) : mediaProximoGolHTML(jogo, estado);
  const calcBloco = calcHTML
    ? `<p class="obs-linha" style="margin-top:8px;background:#101012;border-radius:8px;padding:6px 10px;font-size:12px;color:#9a9a96;">${calcHTML}</p>`
    : '';

  return `<div class="ms-jogo obs-card" data-id="${obsEsc(jogoId)}" style="${estilo}">
      <div class="ms-jogo-header">
        <p class="ms-jogo-nome">${nomesComOdd(jogo)}${chipTendenciaHTML(estado)}${chipCalculadoHTML(estado)}</p>
        <p class="ms-muted ms-small">${tempoTxt} &middot; placar ${jogo.gols_casa}x${jogo.gols_fora}</p>
      </div>
      ${underAvisoHTML(estado)}${fichaBlocoHTML(estado)}${(() => { try { return validacaoGruposHTML(jogo, estado); } catch (e) { return ''; } })()}
      ${alertas.map(a => alertaBlocoHTML(a, curMin)).join('')}
      ${estrategiasChipsHTML(jogo, estado, hoje)}${tagHTML}
      ${eventosHTML}
      ${fichaLiveHTML(jogo, estado)}${calcBloco}${tendenciaCantosHTML(estado)}${padraoMin10HTML(estado)}
      <button class="obs-sbtn" data-act="stats">Mostrar estatísticas</button>
      <div class="obs-stats" style="display:none;">${estatsHTML(jogo)}</div>
      ${preJogoRodapeHTML(estado)}
    </div>`;
}

// ── listas pré-jogo (dados do prelive: /interno/jogos-do-dia) ──────────
const PRE_DIA = { ts: 0, data: null, erro: null };
async function atualizarPreDia() {
  if (!INTERNAL_TOKEN) { PRE_DIA.erro = 'INTERNAL_TOKEN ausente'; return; }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const r = await fetch(`${FUTATS_PRELIVE_INTERNAL_URL}/interno/jogos-do-dia`, { headers: { 'x-internal-token': INTERNAL_TOKEN }, signal: controller.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (d && Array.isArray(d.jogos)) { PRE_DIA.data = d; PRE_DIA.ts = Date.now(); PRE_DIA.erro = null; }
  } catch (e) {
    PRE_DIA.erro = e.message;
    console.error('[observador] jogos-do-dia (prelive):', e.message);
  } finally { clearTimeout(timeoutId); }
}
setInterval(atualizarPreDia, 60 * 1000);
setTimeout(atualizarPreDia, 8000);

const MULT_FILE = path.join(DATA_DIR, 'multiplas_dia.json');
function lerMultiplasDia() {
  try {
    const d = JSON.parse(fs.readFileSync(MULT_FILE, 'utf8'));
    if (d && d.data === dataHoje()) return d;
  } catch (e) { /* sem arquivo ainda */ }
  return { data: dataHoje(), texto: '' };
}
// formato: blocos separados por linha em branco; 1ª linha "Nome | tipo" (tipo: over25, fav ou btts); depois um jogo por linha ("Ajax x ADO")
function parseMultiplas(texto) {
  return String(texto || '').split(/\n\s*\n/)
    .map(b => b.split('\n').map(l => l.trim()).filter(Boolean))
    .filter(b => b.length)
    .map(b => {
      const [cab, ...pernas] = b;
      const [nome, tipoRaw] = cab.split('|').map(x => x.trim());
      const tr = tipoRaw || '';
      const tipo = /fav/i.test(tr) ? 'fav' : /btts|ambas/i.test(tr) ? 'btts' : 'over25';
      return { nome: nome || 'Múltipla', tipo, pernas };
    });
}

const obsNorm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function obsLinhasPre() {
  const d = PRE_DIA.data;
  if (!d) return null;
  const vivos = {}, vivosId = {};
  for (const [idV, e] of Object.entries(estadoLive)) if (e && e.jogo) { const kv = obsNorm(e.jogo.mandante) + '|' + obsNorm(e.jogo.visitante); vivos[kv] = e; vivosId[kv] = idV; }
  return d.jogos.map(j => {
    let fav = (j.odd_casa != null && j.odd_fora != null) ? Math.min(j.odd_casa, j.odd_fora) : null;
    let favLado = (j.odd_casa != null && j.odd_fora != null) ? (j.odd_casa <= j.odd_fora ? 'casa' : 'fora') : null;
    const chaveV = obsNorm(j.mandante) + '|' + obsNorm(j.visitante);
    const vivo = vivos[chaveV] || null;
    // 30/11 — se o live viu o jogo começar, o 1X2 de fechamento manda (e avisa se mudou mais de 10%)
    let mudou = null;
    if (vivo && vivo.oddsFech && vivo.oddsFech.c != null && vivo.oddsFech.f != null) {
      const fc = Math.min(vivo.oddsFech.c, vivo.oddsFech.f);
      if (fav != null && Math.abs(fc - fav) / fav > 0.10) mudou = { de: fav, para: fc };
      fav = fc;
      favLado = vivo.oddsFech.c <= vivo.oddsFech.f ? 'casa' : 'fora';
    }
    let c = null, f = null, final = false, ao = null;
    if (j.ft) { c = j.ft.c; f = j.ft.f; final = true; }
    else if (vivo && vivo.jogo) {
      const jg = vivo.jogo;
      c = Number(jg.gols_casa); f = Number(jg.gols_fora);
      if (isNaN(c) || isNaN(f)) { c = null; f = null; }
      if (jg.tempo === 'Encerrado' || vivo.encerrado) final = true;
      else ao = jg.tempo === 'Intervalo' ? 'Intervalo' : (jg.tempo ? jg.tempo + "'" : '');
    }
    const nv = (x) => { const t = obsNorm(x); return t.startsWith('alta') ? 'alta' : t.startsWith('media') ? 'media' : t.startsWith('baixa') ? 'baixa' : null; };
    return { j, fav, favLado, mudou, vivoId: vivo ? vivosId[chaveV] : null, c, f, final, ao,
      cf: nv(j.conf && j.conf.favorito), cg: nv(j.conf && j.conf.gols),
      o25: j.odds && j.odds.o25 ? j.odds.o25 : null, btts: j.odds && j.odds.btts ? j.odds.btts : null };
  });
}

function obsResultadoPre(tipo, r) {
  const ok = (txt) => `<span style="color:#7ee2b8;font-weight:600;">${txt}</span>`;
  const ruim = (txt) => `<span style="color:#f08a85;font-weight:600;">${txt}</span>`;
  const mut = (txt) => `<span style="color:#a8a8b0;">${txt}</span>`;
  if (r.c == null || r.f == null) return { html: mut('pendente'), st: 'p' };
  const tot = r.c + r.f;
  const plac = `${r.c}x${r.f}`;
  const sufixo = r.final ? ` (FT ${plac})` : ` (${r.ao || 'ao vivo'} ${plac})`;
  if (tipo === 'over25') {
    if (tot >= 3) return { html: ok('✅ green' + sufixo), st: 'g' };
    if (r.final) return { html: ruim('❌ red' + sufixo), st: 'r' };
    return { html: mut('ao vivo ' + (r.ao || '') + ' ' + plac), st: 'v' };
  }
  if (tipo === 'btts') {
    if (r.c >= 1 && r.f >= 1) return { html: ok('✅ green' + sufixo), st: 'g' };
    if (r.final) return { html: ruim('❌ red' + sufixo), st: 'r' };
    return { html: mut('ao vivo ' + (r.ao || '') + ' ' + plac), st: 'v' };
  }
  const favGanhando = r.favLado === 'casa' ? r.c > r.f : r.f > r.c;
  const favNaoPerde = r.favLado === 'casa' ? r.c >= r.f : r.f >= r.c;
  // 29/11 — grupos dos estudos
  if (tipo === 'venceO15') {
    if (r.final) return (favGanhando && tot >= 2) ? { html: ok('✅ green' + sufixo), st: 'g' } : { html: ruim('❌ red' + sufixo), st: 'r' };
    return { html: mut('ao vivo ' + (r.ao || '') + ' ' + plac + (favGanhando && tot >= 2 ? ' · no caminho' : '')), st: 'v' };
  }
  if (tipo === 'dc') {
    if (r.final) return favNaoPerde ? { html: ok('✅ green' + sufixo), st: 'g' } : { html: ruim('❌ red' + sufixo), st: 'r' };
    return { html: mut('ao vivo ' + (r.ao || '') + ' ' + plac + (favNaoPerde ? ' · no caminho' : '')), st: 'v' };
  }
  if (tipo === 'venceBtts') {
    const ambas = r.c >= 1 && r.f >= 1;
    if (r.final) return (favGanhando && ambas) ? { html: ok('✅ green' + sufixo), st: 'g' } : { html: ruim('❌ red' + sufixo), st: 'r' };
    return { html: mut('ao vivo ' + (r.ao || '') + ' ' + plac + (favGanhando && ambas ? ' · no caminho' : '')), st: 'v' };
  }
  // fav: favorito vence e Over 2,5
  if (r.final) return (favGanhando && tot >= 3) ? { html: ok('✅ green' + sufixo), st: 'g' } : { html: ruim('❌ red' + sufixo), st: 'r' };
  return { html: mut('ao vivo ' + (r.ao || '') + ' ' + plac + (favGanhando && tot >= 3 ? ' · no caminho' : '')), st: 'v' };
}

// 29/11 — grupos dos estudos (mínima = odd justa x 1,05). tipo = como o resultado é conferido.
const OBS_GRUPOS = {
  s1: { titulo: 'Fav < 1,30 + Over 2,5 < 1,49', mercado: 'Favorito vence + Over 1,5', tipo: 'venceO15', nome: 'S1',
        ok: (r) => r.fav != null && r.fav < 1.30 && r.o25 && r.o25.m != null && r.o25.m < 1.49,
        min: () => '1,35' },
  s3: { titulo: 'Favorito Média + Gols Média', mercado: 'Dupla chance do favorito', tipo: 'dc', nome: 'S3',
        ok: (r) => r.fav != null && r.cf === 'media' && r.cg === 'media',
        min: (r) => (r.fav <= 1.60 ? '1,19' : (r.fav <= 2.00 ? '1,44' : '1,53')) },
  s4: { titulo: 'Favorito Alta', mercado: 'Favorito vence + Over 1,5', tipo: 'venceO15', nome: 'S4',
        ok: (r) => r.fav != null && r.cf === 'alta',
        min: () => '≈ 1,74' },
  s5: { titulo: 'Favorito Alta + Gols Alta', mercado: 'Favorito vence + Over 2,5', tipo: 'fav', nome: 'S5',
        ok: (r) => r.fav != null && r.cf === 'alta' && r.cg === 'alta',
        min: () => '≈ 2,10' },
  s6: { titulo: 'Over 2,5 e BTTS < 1,49', mercado: 'Over 2,5', tipo: 'over25', nome: 'S6',
        ok: (r) => r.o25 && r.o25.m != null && r.o25.m < 1.49 && r.btts && r.btts.m != null && r.btts.m < 1.49,
        min: () => '1,43' },
  na: { titulo: 'Recorte (Fav Média/Alta + Gols Alta + Over 2,5 < 1,49) · favorito até 1,39', mercado: 'Favorito vence + Over 2,5 (preferência em casa)', tipo: 'fav', nome: 'Novo A',
        ok: (r) => r.fav != null && r.fav <= 1.39 && obsRecorte(r),
        min: (r) => (r.fav <= 1.22 ? '≈ 1,52' : (r.fav <= 1.30 ? '≈ 1,72' : '≈ 1,98')) },
  nb: { titulo: 'Recorte (Fav Média/Alta + Gols Alta + Over 2,5 < 1,49) · favorito 1,40 a 1,80', mercado: 'Favorito vence + ambas marcam (casa ou fora)', tipo: 'venceBtts', nome: 'Novo B',
        ok: (r) => r.fav != null && r.fav >= 1.40 && r.fav <= 1.80 && obsRecorte(r),
        min: () => '2,59' },
};
function obsRecorte(r) {
  return (r.cf === 'media' || r.cf === 'alta') && r.cg === 'alta' && r.o25 && r.o25.m != null && r.o25.m < 1.49;
}

function obsListasPre() {
  const linhas = obsLinhasPre();
  if (!linhas) return null;
  const o25 = linhas.filter(r => r.o25 && r.o25.m != null && r.o25.m < 1.49);
  const fav = o25.filter(r => r.fav != null && r.fav <= 1.50);
  const btts = linhas.filter(r => r.btts && r.btts.m != null && r.btts.j != null).map(r => {
    const m = r.btts.m, ju = r.btts.j;
    const regra = (m >= 2.00 && ju >= 2.10) ? 'C2' : ((m >= 1.90 && ju >= 1.90) ? 'C1' : null);
    return regra ? Object.assign({}, r, { regra }) : null;
  }).filter(Boolean);
  const grupos = {};
  for (const k of Object.keys(OBS_GRUPOS)) grupos[k] = linhas.filter(OBS_GRUPOS[k].ok);
  return { linhas, o25, fav, btts, grupos };
}

function obsTabelaPre(titulo, sub, cab, linhasHTML, resumo) {
  return `<div class="obs-prebox"><div class="obs-pretit">${titulo} <span class="ms-muted ms-small">· ${sub}</span></div>` +
    (resumo ? `<div class="ms-muted ms-small" style="margin:4px 0 8px;">${resumo}</div>` : '') +
    `<div style="overflow-x:auto;"><table class="obs-tbl"><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr>${linhasHTML}</table></div></div>`;
}

// 04/12 (v101) — 📋 ao lado do jogo quando passou na ficha do prelive (odd salva >= mínima); tooltip com os mercados
function obsFichaTag(j) {
  let fs = [];
  try { fs = fichaDoJogo(j); } catch (e) { fs = []; }
  if (!fs.length) return '';
  const f2 = (v) => (v == null || !isFinite(Number(v)) ? '–' : Number(v).toFixed(2).replace('.', ','));
  const tip = fs.map(f => `${FICHA_NOMES[f.mercado] || f.mercado}: odd ${f2(f.odd)} (mín ${f2(f.minima)})`).join(' | ');
  return ` <span class="obs-ficha" title="${obsEsc('Passou na ficha — ' + tip)}" onclick="alert(this.title)" style="cursor:pointer;">\u{1F4CB}</span>`;
}

function obsMudouTag(r) {
  return r && r.mudou ? ` <span style="color:#f0b429;font-size:11px;" title="1X2 do começo do jogo diferente do prelive">⚠ era ${fmtO(r.mudou.de)}</span>` : '';
}

// 30/11 — jogos dessa lista que estão ao vivo agora: cartões completos embaixo da tabela
function obsCardsVivos(rows) {
  const hoje = dataHoje();
  const vis = (rows || []).filter(r => r.vivoId && estadoLive[r.vivoId] && estadoLive[r.vivoId].jogo && !r.final && r.ao != null);
  if (!vis.length) return '';
  return `<p class="obs-sec" style="margin:2px 0 8px;">⏱ Ao vivo agora nessa lista — ${vis.length} jogo(s)</p>` +
    vis.map(r => montaCardObs({ jogoId: r.vivoId, jogo: estadoLive[r.vivoId].jogo, estado: estadoLive[r.vivoId] }, hoje)).join('');
}

function obsResumoStatus(sts) {
  const n = (k) => sts.filter(s => s === k).length;
  return `${n('g')} green · ${n('r')} red · ${n('v') + n('p')} pendente(s)`;
}

function obsMontaPre(pre) {
  if (!pre.length) return '';
  const L = obsListasPre();
  if (!L) return `<div class="obs-prebox"><span class="ms-muted ms-small">Lista pré-jogo ainda não chegou do prelive${PRE_DIA.erro ? ' (' + obsEsc(PRE_DIA.erro) + ')' : ''}.</span></div>`;
  const out = [];
  const fmt = (v) => (v == null ? '–' : fmtO(v));
  const aTag = (r) => (r.o25.j != null && r.o25.j >= 1.49 ? '<b style="color:#7ee2b8;">sim</b>' : 'não');
  if (pre.includes('fav')) {
    const sts = [];
    const rows = L.fav.map(r => { const res = obsResultadoPre('fav', r); sts.push(res.st); return `<tr><td>${obsEsc(r.j.hora)}</td><td>${obsEsc(r.j.mandante)} x ${obsEsc(r.j.visitante)}${obsFichaTag(r.j)}</td><td>${fmt(r.fav)}${obsMudouTag(r)}</td><td>${fmt(r.o25.m)} <span class="ms-muted">(justa ${fmt(r.o25.j)})</span></td><td>${aTag(r)}</td><td>${res.html}</td></tr>`; }).join('');
    out.push(obsTabelaPre('Favorito até 1,50 com Over 2,5 abaixo de 1,49', `${L.fav.length} jogo(s)`, ['Hora', 'Jogo', 'Favorito', 'O2,5 mercado', 'Regra A', 'Resultado'], rows, obsResumoStatus(sts)));
    out.push(obsCardsVivos(L.fav));
  }
  if (pre.includes('o25')) {
    const sts = [];
    const rows = L.o25.map(r => { const res = obsResultadoPre('over25', r); sts.push(res.st); return `<tr><td>${obsEsc(r.j.hora)}</td><td>${obsEsc(r.j.mandante)} x ${obsEsc(r.j.visitante)}${obsFichaTag(r.j)}</td><td>${fmt(r.o25.m)}</td><td>${fmt(r.o25.j)}</td><td>${aTag(r)}</td><td>${fmt(r.fav)}</td><td>${res.html}</td></tr>`; }).join('');
    out.push(obsTabelaPre('Over 2,5 de mercado abaixo de 1,49', `${L.o25.length} jogo(s) · Regra A = justa ≥ 1,49`, ['Hora', 'Jogo', 'O2,5 mercado', 'Justa', 'Regra A', 'Favorito', 'Resultado'], rows, obsResumoStatus(sts)));
    out.push(obsCardsVivos(L.o25));
  }
  if (pre.includes('btts')) {
    const sts = [];
    const rows = L.btts.map(r => { const res = obsResultadoPre('btts', r); sts.push(res.st); return `<tr><td>${obsEsc(r.j.hora)}</td><td>${obsEsc(r.j.mandante)} x ${obsEsc(r.j.visitante)}${obsFichaTag(r.j)}</td><td>${fmt(r.btts.m)}</td><td>${fmt(r.btts.j)}</td><td>${r.regra === 'C2' ? '<b style="color:#7ee2b8;">C1 e C2</b>' : 'C1'}</td><td>${fmt(r.fav)}</td><td>${res.html}</td></tr>`; }).join('');
    out.push(obsTabelaPre('BTTS pré-jogo', `${L.btts.length} jogo(s) · C1: mercado ≥ 1,90 e justa ≥ 1,90 · C2: mercado ≥ 2,00 e justa ≥ 2,10`, ['Hora', 'Jogo', 'BTTS mercado', 'Justa', 'Regra', 'Favorito', 'Resultado'], rows, obsResumoStatus(sts)));
    out.push(obsCardsVivos(L.btts));
  }
  const dots = (r) => {
    const c = (n) => n === 'alta' ? '#7ee2b8' : n === 'media' ? '#f0b429' : n === 'baixa' ? '#f08a85' : '#5a5a62';
    return `<span class="ms-muted ms-small">Fav</span> <span style="color:${c(r.cf)};">●</span> <span class="ms-muted ms-small">Gols</span> <span style="color:${c(r.cg)};">●</span>`;
  };
  for (const k of Object.keys(OBS_GRUPOS)) {
    if (!pre.includes(k)) continue;
    const G = OBS_GRUPOS[k];
    const lista = L.grupos[k];
    const comBtts = (k === 's6' || k === 'nb');
    const sts = [];
    const rows = lista.map(r => {
      const res = obsResultadoPre(G.tipo, r); sts.push(res.st);
      return `<tr><td>${obsEsc(r.j.hora)}</td><td>${obsEsc(r.j.mandante)} x ${obsEsc(r.j.visitante)}${obsFichaTag(r.j)}</td><td>${fmt(r.fav)} <span class="ms-muted ms-small">${r.favLado === 'casa' ? '(casa)' : r.favLado === 'fora' ? '(fora)' : ''}</span>${obsMudouTag(r)}</td><td>${dots(r)}</td><td>${fmt(r.o25 ? r.o25.m : null)}</td>${comBtts ? `<td>${fmt(r.btts ? r.btts.m : null)}</td>` : ''}<td><b>${G.min(r)}</b></td><td>${res.html}</td></tr>`;
    }).join('');
    const cab = ['Hora', 'Jogo', 'Favorito', 'Conf.', 'O2,5 mercado'].concat(comBtts ? ['BTTS mercado'] : []).concat(['Mínima', 'Resultado']);
    out.push(obsTabelaPre(`${G.nome} — ${G.titulo}`, `${lista.length} jogo(s) · ${G.mercado}`, cab, rows, obsResumoStatus(sts)));
    out.push(obsCardsVivos(lista));
  }
  if (pre.includes('mult')) out.push(obsMontaMultiplas(L));
  return out.join('');
}

function obsAcharJogoPre(L, perna) {
  const partes = String(perna).split(/\s+x\s+/i).map(obsNorm).filter(Boolean);
  if (!partes.length) return null;
  const bate = (a, b) => a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));
  return L.linhas.find(r => {
    const h = obsNorm(r.j.mandante), v = obsNorm(r.j.visitante);
    if (partes.length >= 2) return bate(h, partes[0]) && bate(v, partes[1]);
    return bate(h, partes[0]) || bate(v, partes[0]);
  }) || null;
}

function obsMontaMultiplas(L) {
  const salvo = lerMultiplasDia();
  const lista = parseMultiplas(salvo.texto);
  const cards = lista.map(m => {
    let oddTot = 1, todasComOdd = true, sts = [];
    const pernas = m.pernas.map(p => {
      const r = obsAcharJogoPre(L, p);
      if (!r) { todasComOdd = false; sts.push('p'); return `<div class="obs-perna"><span>${obsEsc(p)}</span><span class="ms-muted">não achei no pré-jogo de hoje</span></div>`; }
      const tipoRes = m.tipo === 'btts' ? 'btts' : (m.tipo === 'fav' ? 'fav' : 'over25');
      const res = obsResultadoPre(tipoRes, r);
      sts.push(res.st);
      const odd = m.tipo === 'btts' ? (r.btts && r.btts.m) : (m.tipo === 'fav' ? null : (r.o25 && r.o25.m));
      if (m.tipo !== 'fav') { if (odd != null) oddTot *= odd; else todasComOdd = false; }
      const rotOdd = m.tipo === 'fav' ? `fav ${r.fav != null ? fmtO(r.fav) : '–'}` : (odd != null ? fmtO(odd) : 'sem odd');
      return `<div class="obs-perna"><span>${obsEsc(r.j.hora)} · ${obsEsc(r.j.mandante)} x ${obsEsc(r.j.visitante)} <span class="ms-muted">· ${rotOdd}</span></span><span>${res.html}</span></div>`;
    }).join('');
    const nG = sts.filter(s => s === 'g').length, nR = sts.filter(s => s === 'r').length;
    const status = nR ? '<b style="color:#f08a85;">❌ perdida (uma perna red)</b>' : (nG === m.pernas.length && m.pernas.length ? '<b style="color:#7ee2b8;">✅ GREEN</b>' : `⏳ ${nG} de ${m.pernas.length} verdes`);
    const rot = m.tipo === 'btts' ? 'BTTS' : (m.tipo === 'fav' ? 'Favorito + Over 2,5' : 'Over 2,5');
    const oddTxt = m.tipo === 'fav' ? '' : (todasComOdd && m.pernas.length ? ` · odd total ≈ ${oddTot.toFixed(2).replace('.', ',')}` : '');
    return `<div class="obs-prebox" style="margin-bottom:10px;"><div class="obs-pretit">${obsEsc(m.nome)} <span class="ms-muted ms-small">· ${rot} · ${m.pernas.length} jogo(s)${oddTxt}</span></div><div style="margin:6px 0;">${pernas}</div><div style="font-size:13px;">${status}</div></div>`;
  }).join('');
  const editor = `<details class="obs-prebox" style="margin-top:8px;"><summary style="cursor:pointer;font-size:13px;color:#c9d1d9;">Editar as múltiplas de hoje</summary>` +
    `<p class="ms-muted ms-small" style="margin:8px 0;">Um bloco por múltipla, separados por linha em branco. 1ª linha: Nome | tipo (over25, fav ou btts). Depois, um jogo por linha (ex.: Ajax x ADO).</p>` +
    `<textarea id="obs-mtxt" rows="9" style="width:100%;box-sizing:border-box;background:#101012;color:#e4e4e7;border:1px solid #3a3a40;border-radius:8px;padding:8px;font-size:13px;">${obsEsc(salvo.texto)}</textarea>` +
    `<button class="obs-sbtn" data-act="msave">Salvar múltiplas</button> <span id="obs-msg" class="ms-muted ms-small"></span></details>`;
  return `<div style="margin-bottom:6px;"><div class="obs-pretit" style="margin-bottom:8px;">Múltiplas do dia</div>${cards || '<p class="ms-muted ms-small">Nenhuma múltipla salva hoje. Abra "Editar" e cole os jogos.</p>'}${editor}</div>`;
}

function montarObservador(sel, pre) {
  const hoje = dataHoje();
  const ativos = Object.entries(estadoLive).filter(([, e]) => !e.encerrado && e.jogo);
  const todos = ativos.map(([jogoId, estado]) => ({ jogoId, jogo: estado.jogo, estado, tags: tagsObs(estado.jogo, estado, hoje) }));
  const temAlerta = (it) => (it.estado.alertasObs || []).length > 0;
  const ultimoTs = (it) => Math.max(0, ...(it.estado.alertasObs || []).map(a => a.ts || 0));

  const counts = {};
  for (const f of OBS_FILTROS_NOVOS) counts[f] = todos.filter(it => it.tags.includes(f)).length;

  let lista, tituloLista;
  if (!sel.length) {
    lista = todos.filter(temAlerta).sort((a, b) => ultimoTs(b) - ultimoTs(a));
    tituloLista = `Jogos ao vivo com alerta do Telegram — ${lista.length} jogo(s) · o mais recente em cima`;
  } else {
    lista = todos.filter(it => sel.some(f => it.tags.includes(f)))
      .sort((a, b) => (temAlerta(b) ? 1 : 0) - (temAlerta(a) ? 1 : 0) || ultimoTs(b) - ultimoTs(a) || (parseInt(b.jogo.tempo) || 0) - (parseInt(a.jogo.tempo) || 0));
    tituloLista = `Jogos ao vivo dos filtros marcados — ${lista.length} jogo(s)`;
  }
  const jogos = `<p class="obs-sec" style="margin-top:6px;">${tituloLista}</p>` +
    (lista.length ? lista.map(it => montaCardObs(it, hoje)).join('') : '<p class="ms-muted" style="margin:16px 0;">Nenhum jogo nesses filtros agora.</p>');

  const L = obsListasPre();
  const preCounts = { fav: L ? L.fav.length : null, o25: L ? L.o25.length : null, mult: parseMultiplas(lerMultiplasDia().texto).length };
  for (const k of Object.keys(OBS_GRUPOS)) preCounts[k] = L ? L.grupos[k].length : null;
  const aoVivo = (rows) => (rows || []).filter(r => r.vivoId && !r.final && r.ao != null).length;
  const preLive = {};
  if (L) {
    preLive.fav = aoVivo(L.fav); preLive.o25 = aoVivo(L.o25);
    for (const k of Object.keys(OBS_GRUPOS)) preLive[k] = aoVivo(L.grupos[k]);
  }
  return {
    counts, preCounts, preLive, pre: obsMontaPre(pre), jogos, hora: horaBRT(),
    titulo: `🔍 Observador — ${ativos.length} jogo(s) ao vivo · não manda nada, só pra acompanhar`,
  };
}

const OBS_CSS = `
    .obs-sec { font-size:12px; font-weight:600; color:#9a9a96; margin:18px 0 8px; text-transform:uppercase; letter-spacing:.04em; }
    .obs-chip { font-size:13px; padding:6px 12px; border-radius:8px; border:1px solid #5a5a62; background:transparent; color:#e4e4e7; cursor:pointer; margin:0 8px 8px 0; }
    .obs-chip.zero { border-style:dashed; border-color:#34343a; color:#84848c; }
    .obs-chip.on { background:#0f6e56; border-color:#0f6e56; color:#fff; font-weight:600; }
    .obs-chip.pre.on { background:#3a2f0a; border-color:#f0b429; color:#ffe08a; }
    .obs-n { display:inline-block; min-width:18px; text-align:center; font-size:12px; font-weight:700; background:#2b2b31; color:#fff; border-radius:9px; padding:1px 6px; margin-left:4px; }
    .obs-chip.zero .obs-n { background:#1d1d21; color:#84848c; font-weight:400; }
    .obs-top { background:#151518; border:1px solid #2c2c30; border-radius:12px; padding:14px 16px; margin-bottom:14px; }
    .obs-top h4 { margin:0 0 8px; font-size:13px; font-weight:600; }
    .obs-ctl { font-size:13px; padding:6px 12px; border-radius:8px; border:1px solid #3a3a40; background:transparent; color:#c9d1d9; cursor:pointer; margin-left:8px; }
    .obs-ctl.on { border-color:#4fd1c5; color:#4fd1c5; background:#0f2e2b; font-weight:600; }
    .obs-prebox { background:#151518; border:1px solid #4a3d12; border-radius:12px; padding:14px 16px; margin-bottom:12px; }
    .obs-pretit { font-size:15px; font-weight:600; }
    .obs-tbl { border-collapse:collapse; width:100%; }
    .obs-tbl th { font-size:11px; font-weight:600; color:#a8a8b0; text-align:left; padding:6px 8px; border-bottom:1px solid #2c2c30; text-transform:uppercase; letter-spacing:.04em; }
    .obs-tbl td { font-size:13px; color:#e4e4e7; padding:7px 8px; border-bottom:1px solid #1f1f23; }
    .obs-perna { display:flex; justify-content:space-between; gap:10px; font-size:13px; padding:5px 0; border-bottom:1px solid #1f1f23; flex-wrap:wrap; }
    .obs-sbtn { font-size:12px; margin-top:10px; padding:5px 10px; border-radius:8px; border:1px solid #3a3a40; background:transparent; color:#c9d1d9; cursor:pointer; }
    .obs-stats { margin-top:10px; border-top:1px solid #2c2c30; padding-top:10px; }
    .obs-tab { font-size:12px; padding:4px 10px; border-radius:8px; border:1px solid #3a3a40; background:transparent; color:#9a9a96; cursor:pointer; margin-right:6px; }
    .obs-tab.on { background:#1f3a5f; border-color:#1f3a5f; color:#fff; font-weight:600; }
    .obs-linha { margin:4px 0; font-size:13px; }
`;

const OBS_JS = `<script>
(function(){
  var KF='futats_obs_filtros2', KS='futats_obs_estado', KP='futats_obs_pre', KA='futats_obs_ativos';
  var CH=[['ficha','\u{1F4CB} Passaram na ficha'],['tres_fa','3 indicadores com estratégia'],['tres_menor','3 indicadores fav < 1,60'],['tres_maior','3 indicadores fav > 1,60'],['combo','Combo forte'],['clau','Back favorito Claudinho'],['bot','Estratégias do Bot'],['nome','Estratégias com nome']];
  var PR=[['fav','Favoritos'],['o25','Over 2,5 < 1,49'],['s1','Fav < 1,30 + Over 2,5 < 1,49'],['s3','Fav \u{1F7E1} + Gols \u{1F7E1}'],['s4','Fav \u{1F7E2}'],['s5','Fav \u{1F7E2} + Gols \u{1F7E2}'],['s6','Over 2,5 e BTTS < 1,49'],['na','Recorte: fav + Over 2,5'],['nb','Recorte: fav + ambas marcam'],['mult','Múltiplas']];
  function ld(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
  function sv(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
  var F=ld(KF,{}), ST=ld(KS,{}), P=ld(KP,{}), SA=ld(KA,false), counts={}, pc={}, pl={};
  function chips(){
    var h='';
    for(var i=0;i<CH.length;i++){
      var k=CH[i][0], on=F[k]?1:0, n=counts[k]||0;
      if(SA && !n && !on) continue;
      h+='<button class="obs-chip'+(on?' on':(n?'':' zero'))+'" data-act="f" data-f="'+k+'">'+CH[i][1]+'<span class="obs-n">'+n+'</span></button>';
    }
    document.getElementById('obs-chips').innerHTML=h;
    var b=document.getElementById('obs-sa'); if(b){ b.className='obs-ctl'+(SA?' on':''); b.textContent=SA?'Mostrando só os ativos':'Mostrar só os ativos'; }
  }
  function pres(){
    var h='';
    for(var i=0;i<PR.length;i++){
      var k=PR[i][0], on=P[k]?1:0, n=pc[k];
      var lv=pl[k]||0;
      h+='<button class="obs-chip pre'+(on?' on':'')+'" data-act="p" data-p="'+k+'">'+PR[i][1]+'<span class="obs-n">'+(n==null?'–':n)+'</span>'+(lv?'<span class="obs-n" style="background:#0f6e56;" title="jogos ao vivo agora">\u23F1 '+lv+'</span>':'')+'</button>';
    }
    document.getElementById('obs-pres').innerHTML=h;
  }
  function aplica(){
    var cs=document.querySelectorAll('.obs-card');
    for(var i=0;i<cs.length;i++){
      var c=cs[i], id=c.getAttribute('data-id'), s=ST[id]||{}, t=s.t||'t';
      var box=c.querySelector('.obs-stats'); if(box) box.style.display=s.s?'block':'none';
      var b=c.querySelector('.obs-sbtn'); if(b) b.textContent=s.s?'Ocultar estatísticas':'Mostrar estatísticas';
      var tabs=c.querySelectorAll('.obs-tab');
      for(var j=0;j<tabs.length;j++){ tabs[j].classList.toggle('on', tabs[j].getAttribute('data-t')===t); }
      var ps=c.querySelectorAll('.obs-pane');
      for(var j=0;j<ps.length;j++){ ps[j].style.display=(ps[j].getAttribute('data-t')===t)?'block':'none'; }
    }
  }
  function carrega(){
    var f=Object.keys(F).join(','), p=Object.keys(P).join(',');
    fetch('/observador/fragmento?f='+encodeURIComponent(f)+'&p='+encodeURIComponent(p),{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
      var ae=document.activeElement, editando=ae && ae.closest && ae.closest('#obs-pre');
      if(!editando) document.getElementById('obs-pre').innerHTML=d.pre||'';
      document.getElementById('obs-jogos').innerHTML=d.jogos;
      document.getElementById('obs-cnt').textContent=d.titulo;
      counts=d.counts||{}; pc=d.preCounts||{}; pl=d.preLive||{}; chips(); pres(); aplica();
      document.getElementById('obs-upd').textContent='Atualizado às '+d.hora+' · próxima atualização em 30s';
    }).catch(function(){ document.getElementById('obs-upd').textContent='Falha ao atualizar — tentando de novo em 30s'; });
  }
  document.addEventListener('click',function(e){
    var el=e.target.closest('[data-act]'); if(!el) return;
    var a=el.getAttribute('data-act');
    if(a==='f'){ var k=el.getAttribute('data-f'); if(F[k]) delete F[k]; else F[k]=1; sv(KF,F); chips(); carrega(); return; }
    if(a==='p'){ var q=el.getAttribute('data-p'); if(P[q]) delete P[q]; else P[q]=1; sv(KP,P); pres(); carrega(); return; }
    if(a==='sa'){ SA=!SA; sv(KA,SA); chips(); return; }
    if(a==='limpa'){ F={}; sv(KF,F); chips(); carrega(); return; }
    if(a==='msave'){
      var tx=document.getElementById('obs-mtxt'), ms=document.getElementById('obs-msg');
      fetch('/observador/multiplas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({texto:tx.value})}).then(function(r){return r.json()}).then(function(d){
        if(ms) ms.textContent=d.ok?'salvo':'não salvou'; if(d.ok){ tx.blur(); carrega(); }
      }).catch(function(){ if(ms) ms.textContent='erro de rede'; });
      return;
    }
    var c=el.closest('.obs-card'); if(!c) return;
    var id=c.getAttribute('data-id'); var s=ST[id]||(ST[id]={});
    if(a==='stats'){ s.s=!s.s; } else if(a==='tab'){ s.t=el.getAttribute('data-t'); s.s=true; }
    sv(KS,ST); aplica();
  });
  chips(); pres(); carrega(); setInterval(carrega,30000);
})();
</script>`;

app.get('/observador/fragmento', (req, res) => {
  try {
    const sel = String(req.query.f || '').split(',').filter(f => OBS_FILTROS_NOVOS.includes(f));
    const pre = String(req.query.p || '').split(',').filter(p => OBS_PRE_LISTAS.includes(p));
    res.set('Cache-Control', 'no-store');
    res.json(montarObservador(sel, pre));
  } catch (e) {
    console.error('[observador] fragmento:', e.message);
    res.status(500).json({ erro: e.message });
  }
});

app.post('/observador/multiplas', (req, res) => {
  try {
    const texto = String((req.body && req.body.texto) || '').slice(0, 20000);
    fs.writeFileSync(MULT_FILE, JSON.stringify({ data: dataHoje(), texto }), 'utf8');
    res.json({ ok: true });
  } catch (e) {
    console.error('[observador] salvar múltiplas:', e.message);
    res.status(500).json({ ok: false });
  }
});

app.get('/observador', (req, res) => {
  const shell =
    `<p class="ms-muted" id="obs-cnt" style="margin-bottom:12px;">🔍 Observador — carregando…</p>` +
    `<p style="margin-bottom:16px;"><a href="/observador/historico" style="color:#4fd1c5;">📜 Ver histórico de hoje</a> &middot; <a href="/combo-possiveis" style="color:#4fd1c5;">⭐ Combos possíveis do dia</a></p>` +
    `<div class="obs-top">` +
      `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;"><h4 style="color:#7ee2b8;">Alertas ao vivo <span class="ms-muted" style="font-weight:400;">· marcando, filtra os jogos abaixo (pelo menos um dos marcados)</span></h4>` +
      `<div><button class="obs-ctl" id="obs-sa" data-act="sa">Mostrar só os ativos</button><button class="obs-ctl" data-act="limpa">Limpar</button></div></div>` +
      `<div id="obs-chips"></div>` +
      `<h4 style="color:#f0b429;margin-top:12px;">Listas pré-jogo <span class="ms-muted" style="font-weight:400;">· abrem a lista do dia e não filtram os jogos ao vivo</span></h4>` +
      `<div id="obs-pres"></div>` +
    `</div>` +
    `<div id="obs-pre"></div>` +
    `<p id="obs-upd" class="ms-muted ms-small"></p>` +
    `<div id="obs-jogos"></div>`;
  res.send(msPaginaHTML(shell, { semRefresh: true, css: OBS_CSS, script: OBS_JS }));
});


// ════════════════════════════════════════════════════════════════
// ── 23/09 — FEATURE 1: "Combos possíveis do dia" — mostra, ANTES  ──
// ── de qualquer indicador disparar, quais jogos de hoje já têm    ──
// ── uma das estratégias do Combo HT e/ou Combo Gol batida pré-live.──
// ── Pura leitura de `pendentes`, nao depende de jogo estar ao vivo.──
// ════════════════════════════════════════════════════════════════
app.get('/combo-possiveis', (req, res) => {
  const hoje = dataHoje();
  const pendHoje = pendentes.filter(p => p.data === hoje && p.tipo === 'pre');

  const porJogo = {};
  for (const p of pendHoje) {
    const k = p.hora + '|' + p.jogo;
    if (!porJogo[k]) porJogo[k] = { hora: p.hora, jogo: p.jogo, strats: new Set() };
    porJogo[k].strats.add(p.strat);
  }

  const candidatos = [];
  for (const info of Object.values(porJogo)) {
    const stratsArr = [...info.strats];
    const combosHT = stratsArr.filter(s => ESTRATEGIAS_COMBO_HT.includes(s));
    const combosGol = stratsArr.filter(s => ESTRATEGIAS_COMBO_GOL.includes(s));
    if (!combosHT.length && !combosGol.length) continue;
    candidatos.push({ ...info, combosHT, combosGol });
  }
  candidatos.sort((a, b) => a.hora.localeCompare(b.hora));

  if (!candidatos.length) {
    return res.send(msPaginaHTML('<p><a href="/observador" style="color:#4fd1c5;">← Voltar pro observador</a></p><p class="ms-empty">Nenhum jogo de hoje com estratégia do Combo HT/Gol batida pré-live ainda.</p>'));
  }

  const corpo = candidatos.map(c => {
    const badges = [];
    if (c.combosHT.length) badges.push(`<span style="background:#f0b42920;color:#f0b429;font-size:11px;padding:3px 8px;border-radius:6px;margin-right:6px;">Combo HT: ${c.combosHT.map(s => STRAT_DISPLAY[s]||s).join(' · ')}</span>`);
    if (c.combosGol.length) badges.push(`<span style="background:#4fd1c520;color:#4fd1c5;font-size:11px;padding:3px 8px;border-radius:6px;">Combo Gol: ${c.combosGol.map(s => STRAT_DISPLAY[s]||s).join(' · ')}</span>`);
    return `<div class="ms-jogo">
      <div class="ms-jogo-header">
        <p class="ms-jogo-nome">${c.jogo}</p>
        <p class="ms-muted ms-small">${c.hora}</p>
      </div>
      <div>${badges.join(' ')}</div>
    </div>`;
  }).join('');

  res.send(msPaginaHTML(`<p><a href="/observador" style="color:#4fd1c5;">← Voltar pro observador</a></p><p class="ms-muted" style="margin:12px 0;">⭐ Combos possíveis hoje — jogos que já têm estratégia do Combo HT/Gol batida pré-live, mesmo antes de qualquer indicador ao vivo confirmar (${candidatos.length} jogo(s))</p>${corpo}`));
});

app.get('/observador/historico', (req, res) => {
  const dataFiltro = (req.query.data || dataHoje()).trim();
  const registros = observadorLog
    .filter(r => r.data === dataFiltro)
    .sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora));

  if (!registros.length) {
    return res.send(msPaginaHTML(`<p><a href="/observador">← Voltar pro observador</a></p><p class="ms-empty">Nenhuma observação registrada em ${dataFiltro} ainda.</p>`));
  }

  const LABEL_INDICADOR = {
    pressao_gonza: '🟣 Pressão Gonza',
    trocacao_gonza: '🥊 Trocação Gonza',
    tempestade_gonza: '⛈️ Tempestade Cruzada Gonza',
    raio_gol_5min: '⚡ Raio+Gol (5min)',
    raio_gol_5min_2t: '⚡ Raio+Gol (5min), 2T',
    janela6min180: '📊 Janela 6min média≥180',
    chuva_de_cantos: '🌧️🚩 Chuva de Cantos',
    chuva_de_cantos_2t: '🌧️🚩 Chuva de Cantos, 2T',
    ta_relampegando: '⚡⚡⚡ Tá Relampegando',
    ta_relampegando_2t: '⚡⚡⚡ Tá Relampegando, 2T',
    relampago_triangular: '⚡🔺 Relâmpago Triangular',
    relampago_triangular_2t: '⚡🔺 Relâmpago Triangular, 2T',
    padrao_min10_gol: '📐 Padrão Min10 — bloco ≥1 gol',
    padrao_min10_mais2: '📐 Padrão Min10 — bloco ≥2 gols',
    padrao_min10_entrada20: '📐 Padrão Min10 — segue 0x0 no min 20',
  };

  const corpo = registros.map(r => `
    <div class="ms-jogo">
      <div class="ms-jogo-header">
        <p class="ms-jogo-nome">${r.jogo}</p>
        <p class="ms-muted ms-small">${r.hora} &middot; min ${r.minuto} &middot; placar ${r.placarNoMomento}</p>
      </div>
      <p class="obs-linha">${LABEL_INDICADOR[r.indicador] || r.indicador} · mercado ${r.mercado} · odd ref. ${r.oddRef}</p>
    </div>`).join('');

  res.send(msPaginaHTML(`<p><a href="/observador">← Voltar pro observador</a></p><p class="ms-muted" style="margin:12px 0;">📜 Histórico — ${dataFiltro} (${registros.length} observação(ões))</p>${corpo}`));
});

app.get('/', (req, res) => res.json({
  status: 'ok', version: 'server_99',
  pendentes: pendentes.filter(p => p.result === 'pendente').length,
  jogos_live: Object.keys(estadoLive).filter(k => !estadoLive[k].encerrado).length,
  uptime: Math.floor(process.uptime()) + 's'
}));

app.get('/pendentes',  (req, res) => res.json(pendentes));
app.post('/pendentes', (req, res) => {
  const novos = req.body;
  if (!Array.isArray(novos)) return res.status(400).json({ error: 'Array esperado' });
  if (novos.length === 0)    return res.json({ ok: true, total: pendentes.length, aviso: 'vazia ignorada' });
  const idsNovos = new Set(novos.map(p => String(p.id)));
  const mantidos = pendentes.filter(p => !idsNovos.has(String(p.id)) && p.result === 'pendente');
  pendentes = [...novos, ...mantidos];
  salvarArquivo(PEND_FILE, pendentes);
  res.json({ ok: true, total: pendentes.length });
});

app.get('/validacao-novos-indicadores', (req, res) => {
  const greens = validacaoNovosIndicadores.filter(v => v.status === 'green').length;
  const reds = validacaoNovosIndicadores.filter(v => v.status === 'red').length;
  const pendentesV = validacaoNovosIndicadores.filter(v => v.status === 'pendente').length;
  res.json({
    total: validacaoNovosIndicadores.length,
    greens, reds, pendentes: pendentesV,
    taxa: (greens + reds) > 0 ? (greens / (greens + reds)) : null,
    registros: validacaoNovosIndicadores,
  });
});

const TIPO_EVENTO_LABEL_MS = {
  chute_no_gol: 'chute no gol', chute_para_fora: 'chute pra fora',
  chute_bloqueado: 'bloqueado', chute_na_trave: 'na trave',
  raio: 'raio', escanteio: 'escanteio', gol: 'GOL',
  cartao_amarelo: 'cartão amarelo', cartao_vermelho: 'cartão vermelho',
};

function msEventosDaJanela(jogo, lado, minutos) {
  const evs = (jogo.eventos || []).filter(e => e.lado === lado && minutos.includes(e.minuto));
  if (!evs.length) return '—';
  return evs.map(e => `${e.minuto}' ${TIPO_EVENTO_LABEL_MS[e.tipo_evento] || e.tipo_evento}`).join(', ');
}

function msJanelasDestaque5min(jogo, lado, minutos) {
  if (minutos.length < 5) return [];
  const campo  = lado === 'casa' ? 'valor_casa' : 'valor_fora';
  const oposto = lado === 'casa' ? 'valor_fora' : 'valor_casa';
  function valor(min, campoAlvo) {
    const m = (jogo.momentum || []).find(x => x.minuto === min);
    return m ? (m[campoAlvo] || 0) : 0;
  }
  const min0 = minutos[0], minN = minutos[minutos.length - 1];
  const destaques = [];
  for (let i = min0; i <= minN - 4; i++) {
    let limpa = true;
    const vals = [];
    for (let k = i; k <= i + 4; k++) {
      if (valor(k, oposto) !== 0) limpa = false;
      vals.push(valor(k, campo));
    }
    if (!limpa) continue;
    const media = vals.reduce((s, v) => s + Math.abs(v), 0) / 5;
    if (media >= 136) destaques.push({ faixa: `${i}-${i + 4}`, media: Math.round(media * 100) / 100 });
  }
  return destaques;
}

function msSequenciasMomentum(jogo, lado, periodo) {
  const campo  = lado === 'casa' ? 'valor_casa' : 'valor_fora';
  const oposto = lado === 'casa' ? 'valor_fora' : 'valor_casa';
  const m = (jogo.momentum || [])
    .filter(x => periodo === '1T' ? x.minuto <= 45.5 : x.minuto > 45.5)
    .sort((a, b) => a.minuto - b.minuto);

  const seqs = []; let atual = null;
  m.forEach(x => {
    if (x[oposto] === 0 && x[campo] !== 0) { if (!atual) atual = []; atual.push({ minuto: x.minuto, valor: x[campo] }); }
    else if (x[oposto] !== 0) { if (atual && atual.length) seqs.push(atual); atual = null; }
  });
  if (atual && atual.length) seqs.push(atual);

  return seqs.map(s => {
    const minutos = s.map(x => x.minuto);
    const media = s.reduce((sum, x) => sum + Math.abs(x.valor), 0) / s.length;
    return {
      faixa: minutos.length > 1 ? `${minutos[0]}-${minutos[minutos.length - 1]}` : `${minutos[0]}`,
      valores: s.map(x => Math.round(x.valor * 100) / 100),
      media: Math.round(media * 100) / 100,
      eventos: msEventosDaJanela(jogo, lado, minutos),
      janelasDestaque: msJanelasDestaque5min(jogo, lado, minutos),
    };
  });
}

function msContarChutes(jogo, lado, periodo) {
  const periodoApi = periodo === '1T' ? '1_tempo' : '2_tempo';
  const evs = (jogo.eventos || []).filter(e =>
    e.lado === lado && e.periodo === periodoApi && e.tipo_evento.startsWith('chute')
  );
  return {
    no_gol:    evs.filter(e => e.tipo_evento === 'chute_no_gol').length,
    pra_fora:  evs.filter(e => e.tipo_evento === 'chute_para_fora').length,
    bloqueado: evs.filter(e => e.tipo_evento === 'chute_bloqueado').length,
    na_trave:  evs.filter(e => e.tipo_evento === 'chute_na_trave').length,
  };
}

function msBlocoTime(jogo, lado, periodo, nomeTime) {
  const seqs   = msSequenciasMomentum(jogo, lado, periodo);
  const chutes = msContarChutes(jogo, lado, periodo);
  const ladoTxt = lado === 'casa' ? 'casa' : 'fora';

  let html = `<div class="ms-card"><p class="ms-team">${nomeTime} <span class="ms-muted">(${ladoTxt})</span></p>`;
  if (!seqs.length) {
    html += `<p class="ms-muted ms-small">sem sequências nesse período</p>`;
  } else {
    seqs.forEach(s => {
      const destaque = Math.abs(s.media) >= 136 ? ' ms-good' : '';
      html += `<div class="ms-seq">
        <div class="ms-muted ms-small">min ${s.faixa} &middot; ${s.valores.join(',')}</div>
        <div class="ms-seq-row"><span class="ms-media${destaque}">média ${s.media}</span><span class="ms-muted ms-small">${s.eventos}</span></div>`;
      if (s.janelasDestaque && s.janelasDestaque.length) {
        s.janelasDestaque.forEach(j => {
          html += `<div class="ms-janela-destaque">🟣 janela ${j.faixa} → ${j.media} (BATE)</div>`;
        });
      }
      html += `</div>`;
    });
  }
  html += `<div class="ms-chutes">
    <div><div class="ms-num">${chutes.no_gol}</div><div class="ms-muted ms-small">no gol</div></div>
    <div><div class="ms-num">${chutes.pra_fora}</div><div class="ms-muted ms-small">pra fora</div></div>
    <div><div class="ms-num">${chutes.bloqueado}</div><div class="ms-muted ms-small">bloqueado</div></div>
    <div><div class="ms-num">${chutes.na_trave}</div><div class="ms-muted ms-small">na trave</div></div>
  </div></div>`;
  return html;
}

function msHTMLJogo(jogo) {
  const tempoTxt = jogo.tempo === 'Intervalo' ? 'Intervalo' : jogo.tempo === 'Encerrado' ? 'Encerrado' : `${jogo.tempo}'`;
  let html = `<div class="ms-jogo">
    <div class="ms-jogo-header">
      <p class="ms-jogo-nome">${jogo.mandante} x ${jogo.visitante}</p>
      <p class="ms-muted ms-small">${tempoTxt} &middot; placar ${jogo.gols_casa}x${jogo.gols_fora}</p>
    </div>
    <p class="ms-periodo">1º tempo</p>
    <div class="ms-grid">${msBlocoTime(jogo, 'casa', '1T', jogo.mandante)}${msBlocoTime(jogo, 'fora', '1T', jogo.visitante)}</div>`;

  const temDados2T = (jogo.momentum || []).some(m => m.minuto > 45.5 && (m.valor_casa !== 0 || m.valor_fora !== 0));
  if (temDados2T) {
    html += `<p class="ms-periodo">2º tempo</p>
    <div class="ms-grid">${msBlocoTime(jogo, 'casa', '2T', jogo.mandante)}${msBlocoTime(jogo, 'fora', '2T', jogo.visitante)}</div>`;
  }
  html += `</div>`;
  return html;
}

function msPaginaHTML(corpo, opts = {}) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${opts.semRefresh ? '' : '<meta http-equiv="refresh" content="30">'}
  <title>FUTATS — Momentum Status</title>
  <style>
    body { background:#0e0e10; color:#e8e8e6; font-family:-apple-system,Segoe UI,Roboto,sans-serif; margin:0; padding:16px; }
    h1 { font-size:16px; font-weight:600; margin:0 0 16px; }
    .ms-jogo { background:#18181b; border-radius:12px; padding:14px 16px; margin-bottom:16px; }
    .ms-jogo-header { display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:6px; margin-bottom:10px; }
    .ms-jogo-nome { font-size:15px; font-weight:600; margin:0; }
    .ms-periodo { font-size:12px; font-weight:600; color:#9a9a96; margin:14px 0 6px; text-transform:uppercase; letter-spacing:.04em; }
    .ms-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(240px,1fr)); gap:10px; }
    .ms-card { background:#212124; border-radius:10px; padding:10px 12px; }
    .ms-team { font-size:13px; font-weight:600; margin:0 0 8px; }
    .ms-seq { font-size:13px; margin-bottom:7px; padding-bottom:7px; border-bottom:1px solid #2c2c30; }
    .ms-seq:last-of-type { border-bottom:none; }
    .ms-seq-row { display:flex; justify-content:space-between; align-items:baseline; gap:8px; margin-top:2px; flex-wrap:wrap; }
    .ms-media { font-weight:600; }
    .ms-good { color:#5dcaa5; }
    .ms-janela-destaque { font-size:11px; color:#c08bf0; margin-top:3px; font-weight:600; }
    .ms-muted { color:#9a9a96; }
    .ms-small { font-size:11px; }
    .ms-chutes { margin-top:8px; background:#18181b; border-radius:8px; padding:8px; display:grid; grid-template-columns:repeat(4,1fr); gap:4px; text-align:center; }
    .ms-num { font-size:14px; font-weight:600; }
    .ms-empty { color:#9a9a96; font-size:14px; }${opts.css || ''}
  </style></head><body>
  <h1>FUTATS — Momentum Status <span style="color:#9a9a96;font-weight:400;">(atualiza a cada 30s)</span></h1>
  ${corpo}
  ${opts.script || ''}
  </body></html>`;
}

app.get('/momentum-status', async (req, res) => {
  try {
    const hoje = dataHoje();
    const filtroTodos = req.query.todos === '1';
    const filtroJogo  = (req.query.jogo || '').trim().toLowerCase();

    let jogosLive = [];
    try {
      const rLive = await futatsGet('api-games-live');
      jogosLive = rLive[0]?.eventos || [];
    } catch (e) {
      return res.send(msPaginaHTML('<p class="ms-empty">Não consegui consultar a API live agora.</p>'));
    }

    let jogosRelevantes;
    if (filtroJogo) {
      jogosRelevantes = jogosLive.filter(jogo =>
        jogo.mandante.toLowerCase().includes(filtroJogo) || jogo.visitante.toLowerCase().includes(filtroJogo)
      );
      if (!jogosRelevantes.length) {
        return res.send(msPaginaHTML(`<p class="ms-empty">Nenhum jogo na live agora com "${req.query.jogo}" no nome.</p>`));
      }
    } else if (filtroTodos) {
      jogosRelevantes = jogosLive;
      if (!jogosRelevantes.length) {
        return res.send(msPaginaHTML('<p class="ms-empty">Nenhum jogo na live agora.</p>'));
      }
    } else {
      const stratsRelevantes = new Set([...LADO_STRATS_PROPRIOS, ...GOLS_STRATS_PROPRIOS]);
      const pendRelevantes = pendentes.filter(p =>
        p.data === hoje && p.result === 'pendente' && stratsRelevantes.has(p.strat)
      );
      if (!pendRelevantes.length) {
        return res.send(msPaginaHTML('<p class="ms-empty">Nenhuma estratégia nossa pendente hoje. Use ?todos=1 pra ver todos os jogos da live, ou ?jogo=nome pra buscar um específico.</p>'));
      }
      jogosRelevantes = jogosLive.filter(jogo =>
        pendRelevantes.some(p => p.home === jogo.mandante || p.jogo === `${jogo.mandante} x ${jogo.visitante}`)
      );
      if (!jogosRelevantes.length) {
        return res.send(msPaginaHTML('<p class="ms-empty">Nenhum jogo com estratégia nossa pendente está na live agora. Use ?todos=1 pra ver todos os jogos da live, ou ?jogo=nome pra buscar um específico.</p>'));
      }
    }

    const corpo = jogosRelevantes.map(msHTMLJogo).join('');
    res.send(msPaginaHTML(`<p><a href="/momentum-status/historico">📜 Ver histórico de jogos encerrados</a></p>${corpo}`));
  } catch (e) {
    res.status(500).send('Erro ao gerar status: ' + e.message);
  }
});

app.get('/interno/exportar-momentum', (req, res) => {
  if (!INTERNAL_TOKEN || req.query.token !== INTERNAL_TOKEN) {
    return res.status(403).send('Token inválido.');
  }
  if (!fs.existsSync(MOMENTUM_HISTORICO_FILE)) {
    return res.status(404).send('Arquivo momentum_historico.json não encontrado.');
  }

  const desde = (req.query.desde || '').trim();
  if (!desde) {
    return res.download(MOMENTUM_HISTORICO_FILE, 'momentum_historico.json');
  }

  const filtrado = {};
  for (const [confronto, lista] of Object.entries(momentumHistorico)) {
    const mantidos = lista.filter(reg => {
      const dataJogo = (reg.jogo?.data || '').slice(0, 10);
      return dataJogo >= desde;
    });
    if (mantidos.length) filtrado[confronto] = mantidos;
  }

  res.setHeader('Content-Disposition', `attachment; filename="momentum_desde_${desde}.json"`);
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(filtrado));
});

app.get('/interno/exportar-historico-futats', (req, res) => {
  if (!INTERNAL_TOKEN || req.query.token !== INTERNAL_TOKEN) {
    return res.status(403).send('Token inválido.');
  }

  const pastaHistorico = process.env.FUTATS_HIST_DIR || '/app/data/futats-historico';
  if (!fs.existsSync(pastaHistorico)) {
    return res.status(404).send('Pasta de histórico não encontrada — o download ainda não rodou.');
  }

  const desde = (req.query.desde || '').trim();
  const ate = (req.query.ate || '').trim();

  const arquivos = fs.readdirSync(pastaHistorico)
    .filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .filter(f => {
      const dataStr = f.replace('.json', '');
      if (desde && dataStr < desde) return false;
      if (ate && dataStr > ate) return false;
      return true;
    })
    .sort();

  if (arquivos.length === 0) {
    return res.status(404).send('Nenhum arquivo encontrado nesse intervalo.');
  }

  const todosOsJogos = [];
  for (const nomeArquivo of arquivos) {
    try {
      const conteudo = JSON.parse(fs.readFileSync(path.join(pastaHistorico, nomeArquivo), 'utf8'));
      const jogosDoDia = conteudo?.[0]?.eventos || conteudo;
      if (Array.isArray(jogosDoDia)) {
        todosOsJogos.push(...jogosDoDia);
      }
    } catch (err) {
      console.error(`Erro lendo ${nomeArquivo}: ${err.message}`);
    }
  }

  const nomeDownload = desde || ate
    ? `historico_futats_${desde || 'inicio'}_a_${ate || 'fim'}.json`
    : 'historico_futats_completo.json';

  res.setHeader('Content-Disposition', `attachment; filename="${nomeDownload}"`);
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(todosOsJogos));
});

app.get('/interno/status-historico-futats', (req, res) => {
  if (!INTERNAL_TOKEN || req.query.token !== INTERNAL_TOKEN) {
    return res.status(403).send('Token inválido.');
  }

  const pastaHistorico = process.env.FUTATS_HIST_DIR || '/app/data/futats-historico';
  if (!fs.existsSync(pastaHistorico)) {
    return res.status(404).json({ erro: 'Pasta de histórico não encontrada.' });
  }

  const arquivos = fs.readdirSync(pastaHistorico)
    .filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();

  let totalJogos = 0;
  for (const nomeArquivo of arquivos) {
    try {
      const conteudo = JSON.parse(fs.readFileSync(path.join(pastaHistorico, nomeArquivo), 'utf8'));
      const jogosDoDia = conteudo?.[0]?.eventos || conteudo;
      if (Array.isArray(jogosDoDia)) totalJogos += jogosDoDia.length;
    } catch (err) {}
  }

  res.json({
    total_dias: arquivos.length,
    total_jogos: totalJogos,
    primeiro_dia: arquivos[0]?.replace('.json',''),
    ultimo_dia: arquivos[arquivos.length-1]?.replace('.json',''),
  });
});

app.get('/momentum-status/historico', (req, res) => {
  const filtroData = (req.query.data || '').trim();
  const filtroJogo  = (req.query.jogo || '').trim().toLowerCase();

  const linhas = [];
  for (const [jogoId, registros] of Object.entries(momentumHistorico)) {
    registros.forEach((reg, idx) => {
      const jogo = reg.jogo || {};
      const dataJogo = (jogo.data || '').slice(0, 10);
      if (filtroData && dataJogo !== filtroData) return;
      if (filtroJogo &&
          !(jogo.mandante || '').toLowerCase().includes(filtroJogo) &&
          !(jogo.visitante || '').toLowerCase().includes(filtroJogo)) return;
      linhas.push({ jogoId, idx, dataJogo, jogo, reg });
    });
  }
  linhas.sort((a, b) => (b.reg.encerradoEm || 0) - (a.reg.encerradoEm || 0));

  if (!linhas.length) {
    return res.send(msPaginaHTML('<p class="ms-empty">Nenhum jogo arquivado ainda (ou nenhum bate com o filtro). Jogos só são arquivados 1h depois de encerrados.</p>'));
  }

  const corpoLinhas = linhas.map(({ jogoId, idx, dataJogo, jogo, reg }) => `
    <div class="ms-jogo">
      <div class="ms-jogo-header">
        <p class="ms-jogo-nome">${jogo.mandante} x ${jogo.visitante}</p>
        <p class="ms-muted ms-small">${dataJogo} &middot; placar final ${reg.ultimoPlacar || '-'} (HT: ${reg.htPlacar || '-'})</p>
      </div>
      <a href="/momentum-status/historico/${encodeURIComponent(jogoId)}?idx=${idx}">Ver gráfico completo</a>
    </div>`).join('');

  res.send(msPaginaHTML(`<p class="ms-muted" style="margin-bottom:12px;">${linhas.length} jogo(s) arquivado(s)</p>${corpoLinhas}`));
});

app.get('/momentum-status/historico/:jogoId', (req, res) => {
  const jogoId = req.params.jogoId;
  const idx = parseInt(req.query.idx) || 0;
  const registros = momentumHistorico[jogoId];
  if (!registros || !registros[idx]) {
    return res.status(404).send(msPaginaHTML('<p class="ms-empty">Jogo não encontrado no histórico.</p>'));
  }
  const reg = registros[idx];
  const jogoParaDesenho = {
    ...reg.jogo,
    momentum: reg.momentum,
    eventos: reg.eventos,
    tempo: 'Encerrado',
  };
  const corpo = `<p><a href="/momentum-status/historico">← Voltar pro histórico</a></p>${msHTMLJogo(jogoParaDesenho)}`;
  res.send(msPaginaHTML(corpo));
});

app.get('/dados',  (req, res) => res.json(dadosHist));
app.post('/dados', (req, res) => {
  const novos = req.body;
  if (!Array.isArray(novos)) return res.status(400).json({ error: 'Array esperado' });
  dadosHist = novos;
  salvarArquivo(DATA_FILE, dadosHist);
  res.json({ ok: true, total: dadosHist.length });
});

app.get('/estado-live', (req, res) => {
  const resumo = {};
  for (const [k, v] of Object.entries(estadoLive)) {
    resumo[k] = {
      minuto: v.ultimoMinuto, encerrado: v.encerrado,
      ultimoPlacar: v.ultimoPlacar,
      placarTempoNormal: v.placarTempoNormal || null,
      alertas: Object.keys(v.msgIds || {})
    };
  }
  res.json(resumo);
});

app.post('/testar-telegram', async (req, res) => {
  await sendTelegram('✅ FUTATS Server v45c funcionando! 🎯');
  res.json({ ok: true });
});

app.post('/resumo-agora', async (req, res) => {
  await enviarResumoDia();
  res.json({ ok: true });
});

app.post('/card-agora', async (req, res) => {
  await enviarCardMatinal();
  res.json({ ok: true });
});

app.get('/buscar-agora', async (req, res) => {
  try {
    const hoje = dataHoje();
    const antes = pendentes.filter(p => p.tipo === 'pre' && p.data === hoje).length;
    await buscarPreJogo();
    const depois = pendentes.filter(p => p.tipo === 'pre' && p.data === hoje).length;
    const novos = Math.max(0, depois - antes);
    res.send(`<!DOCTYPE html><html><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>FUTATS — Buscar Agora</title>
    <style>
      body { background:#0e0e10; color:#e8e8e6; font-family:-apple-system,Segoe UI,Roboto,sans-serif; margin:0; padding:20px; }
      h2 { font-size:18px; margin:0 0 12px; }
      p { font-size:14px; color:#cfcfcc; }
      a { color:#8ab4f8; text-decoration:none; }
      .num { color:#5dcaa5; font-weight:600; }
    </style></head><body>
      <h2>✅ Busca concluída</h2>
      <p><span class="num">${novos}</span> nova(s) estratégia(s) registrada(s) agora.</p>
      <p>Total de pendentes pré-jogo hoje: <span class="num">${depois}</span></p>
      <p><a href="/pendentes">Ver todos os pendentes</a> · <a href="/momentum-status">Ver Momentum Status</a></p>
    </body></html>`);
  } catch (e) {
    res.status(500).send('Erro ao buscar: ' + e.message);
  }
});

// 01/12 (v100) — prévia do resumo dos alertas (não envia nada): /resumo-alertas-dia?data=AAAA-MM-DD  (sem data = ontem)
app.get('/resumo-alertas-dia', (req, res) => {
  try {
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.data || '')) ? String(req.query.data) : dataOffsetBRT(1);
    const { cabecalho, blocos, rodape } = raMontarTexto(dia);
    const txt = (cabecalho + blocos.join('') + rodape).replace(/<[^>]+>/g, '');
    res.type('text/plain; charset=utf-8').send(txt);
  } catch (e) { res.status(500).send('Erro: ' + e.message); }
});

app.listen(PORT, async () => {
  console.log(`FUTATS Server v104 na porta ${PORT}`);

  await buscarPreJogo();

  agendarHoraBRT(8,  0, buscarPreJogo);
  agendarHoraBRT(12, 30, buscarPreJogo);
  agendarHoraBRT(19, 0, buscarPreJogo);

  setInterval(monitorarLive, 60 * 1000);

  agendarHoraBRT(8,  0, enviarCardMatinal);
  // 01/12 (v100): resumo das 18h removido (fica só o das 00h)
  agendarHoraBRT(0,  0, enviarResumoECard);

  await sendTelegram(
    '🚀 <b>FUTATS Server v104 iniciado!</b>\n' +
    '🧪 v104: validação dos grupos — DC e Favorito vence só se o favorito tem 3+ vitórias no H2H (fav visitante = coluna D); com menos de 3V o jogo vai para os gols (qualquer alerta, H2H de 3+ jogos e média > 2,6); sem H2H = sem card nos grupos Fav/Gols. Alertas oficiais e observador não mudam.\n' +
    '🧪 v102: a validação do azarão saiu; entra a VALIDAÇÃO DOS GRUPOS (Fav 🟡+Gols 🟡, Fav 🟡+Gols 🟢, Fav 🟢+Gols 🟢, Fav < 1,30 + Over 2,5 < 1,49, Over 2,5 < 1,49, Over 2,5 e BTTS < 1,49) — qualquer alerta até o min 20 com 0 ou 1 gol manda UM card no grupo de validação com justa/mínima; Tempestade e Trocação isolados contam como gols, o resto como favorito (DC/vitória); gols só com H2H de média > 2,6 nos grupos Fav/Gols. Alertas oficiais e observador não mudam.\n' +
    '🧪 v103: a validação dos grupos passa a ler também os indicadores de momentum do 1T (Tá Relampegando, Relâmpago Triangular, Pressão Gonza, Chuva de Cantos, Raio+Gol, Janela 6min, Padrão Min10; Trocação/Tempestade isolados = gols) até o min 20 com 0 ou 1 gol, direto no monitor; o card da validação também aparece no observador.\n' +
    '🔧 v101: 🚩 Tendência de escanteios agora é editada no intervalo e no fim do jogo com placar e total de escanteios (também no observador, ao vivo) · 📋 nas listas pré-jogo do observador quando o jogo passou na ficha.\n' +
    '📊 v100: novo resumo dos alertas ao vivo à meia-noite (depois do resumo do card e do card do dia): Over HT até o min 15 (+ Over limite), +1/+2 gols do min 16 ao 25, 2º tempo · resumo das 18h removido.\n' +
    '🚫 v99: aviso "Jogo de Under" no card (favorito > 2,00 + Over 2,5 > 2,01 + H2H < 2,4).\n' +
    '📋 v99: observador — filtro "Passaram na ficha" + etiqueta no jogo, ⏱ nos botões das listas com os jogos ao vivo embaixo, 1X2 de fechamento (aviso se o favorito mudou mais de 10%). Alertas do Telegram não mudam.\n' +
    '🧪 v98: alerta de VALIDAÇÃO aos 20\' (azarão com indicador, favorito sem, odd do favorito > 2, só 0x0 ou azarão na frente) — só no grupo de validação.\n' +
    '🔧 v97: corrige o observador (o filtro Combo forte voltou a pegar os combos que entram no card). Resto igual à v96.\n' +
    '🆕 ✂️ Menos alertas: toda estratégia (bot e com nome) só alerta até o min 25 · saem do Telegram: Ambas Marcam, Ambas Marcam xG, Felipe Over 1.5, Lay Goleada Mandante/Visitante, Over 1.5 do bot, Reforço Caso B e 3 Indicadores + estratégia (fav acima de 1,6)\n' +
    '🆕 ⭐ Combo Forte do 41\': só com favorito até 1,60, com a odd mínima na mensagem · Combo HT (até o min 10) igual · 3 Indicadores só se o 3º disparo for até o min 25\n' +
    '🆕 🤖 Gol no Final: alerta só do min 46 ao 60, com a mínima 1,36 na mensagem\n' +
    '🗑 v101: alertas do Over 2,5 de fechamento (início, 10\' e 20\') removidos\n' +
    '🆕 🧩 Card único por jogo: Combo Forte vira a 1ª linha de "Alertas ativos" (editado até o fim, com GREEN/RED) · odd pré-jogo dos times ao lado do nome · placar mudou = card novo · Over 2,5 fecha com GREEN/RED\n' +
    '(observador, Claudinho, Time Forte, Tendência de escanteios e demais regras mantidos do server_95)'
  );

  await enviarCardMatinal();
});

const { main: baixarHistoricoFutats } = require('./baixar_historico.js');

setInterval(() => {
  baixarHistoricoFutats().catch(err => {
    console.error('[baixar_historico] erro:', err.message);
  });
}, 15 * 60 * 1000);

console.log('[baixar_historico] agendador ativo — roda automaticamente entre 01h-04h BRT');
