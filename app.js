'use strict';
/* Mantra Ateliê: pedidos de costura, comissão da Bendita Costura e recibos.
   Os dados ficam em mantra.json, no ramo mantra-dados, sempre criptografados (AES-GCM).
   As chaves de leitura vão só no link de cada pessoa, depois do #, e nunca no repositório. */
const REPO = 'canasvieiras/mantra', RAMO = 'mantra-dados', ARQ = 'mantra.json';
const API = `https://api.github.com/repos/${REPO}/contents/${ARQ}`;
const RAW = `https://raw.githubusercontent.com/${REPO}/${RAMO}/${ARQ}`;
const ETAPAS = ['Na fila', 'Em costura', 'Pronto', 'Entregue'];
const $ = s => document.querySelector(s);
const app = $('#app'), dlg = $('#dlg');

/* ---------- utilidades ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const din = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const reais = c => din(c).replace(/^R\$\s?/, '');
const num4 = n => String(n).padStart(4, '0');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const cent = t => {
  let s = String(t ?? '').replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Math.round(parseFloat(s) * 100);
  return Number.isFinite(n) ? n : 0;
};
const txt = c => (c / 100).toFixed(2).replace('.', ',');
const iso = d => d.toISOString().slice(0, 10);
const D = s => new Date(s + 'T12:00:00Z');
const mais = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const hoje = () => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12))); };
const dt = s => s ? s.split('-').reverse().join('/') : '';
const dm = s => s ? s.slice(8) + '/' + s.slice(5, 7) : '';
const fmt = (s, o) => D(s).toLocaleDateString('pt-BR', { timeZone: 'UTC', ...o });
const extensoData = s => fmt(s, { day: 'numeric', month: 'long', year: 'numeric' });
/* sexta que fecha a semana daquela data; sábado e domingo caem na semana seguinte */
const sexta = s => mais(s, (5 - D(s).getUTCDay() + 7) % 7);
/* sextas de feriado com pagamento antecipado: a semana é a mesma, muda só o dia de pagar */
const ANTECIPA = { '2027-01-01': '2026-12-31' };
const diaPago = s => ANTECIPA[s] || s;
const nomeDia = s => ANTECIPA[s] ? 'quinta' : 'sexta';
const guarda = { ler(k) { try { return localStorage.getItem('mantra.' + k); } catch { return null; } }, por(k, v) { try { v == null ? localStorage.removeItem('mantra.' + k) : localStorage.setItem('mantra.' + k, v); return true; } catch { return false; } } };
let tAviso;
const avisa = t => { const a = $('#aviso'); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), 4200); };

function extenso(c) {
  const U = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const Z = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const ate999 = n => {
    if (n === 100) return 'cem';
    const p = [];
    if (n >= 100) { p.push(C[Math.floor(n / 100)]); n %= 100; }
    if (n >= 20) { p.push(Z[Math.floor(n / 10)]); n %= 10; }
    if (n) p.push(U[n]);
    return p.join(' e ');
  };
  const inteiro = n => {
    const m = Math.floor(n / 1000), r = n % 1000;
    if (!m) return ate999(r);
    const a = m === 1 ? 'mil' : ate999(m) + ' mil';
    return r ? a + (r < 100 || r % 100 === 0 ? ' e ' : ' ') + ate999(r) : a;
  };
  const r = Math.floor(c / 100), k = c % 100, p = [];
  if (r) p.push(inteiro(r) + (r === 1 ? ' real' : ' reais'));
  if (k) p.push(ate999(k) + (k === 1 ? ' centavo' : ' centavos'));
  return p.join(' e ') || 'zero real';
}

/* ---------- criptografia ---------- */
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const de64 = s => Uint8Array.from(atob(s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const url64 = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const novaChave = () => url64(crypto.getRandomValues(new Uint8Array(32)));
const chave = k => crypto.subtle.importKey('raw', de64(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
const passa = async (u, t) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());
async function fecha(obj, k) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const z = await passa(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('gzip'));
  return { iv: b64(iv), ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chave(k), z))) };
}
async function abre(p, k) {
  const z = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de64(p.iv) }, await chave(k), de64(p.ct)));
  return JSON.parse(new TextDecoder().decode(await passa(z, new DecompressionStream('gzip'))));
}
/* link curto: 8 letras para a Bendita, 10 para o brechó. O código curto abre, com derivação lenta, a chave guardada em doc.k */
const novoCodigo = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
async function deCodigo(c) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(c), 'PBKDF2', false, ['deriveBits']);
  return url64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('mantra-atelie-v1'), iterations: 1000000 }, k, 256)));
}
const atalho = async (chaveLonga, c) => fecha({ k: chaveLonga }, await deCodigo(c));
/* código que a Bendita vê no recibo e envia para confirmar o recebimento */
async function codigo(f, kB) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([kB, f.id, f.total].join('|'))));
  return [...h.slice(0, 6)].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
}

/* ---------- estado ---------- */
let modo = null, kM = null, kB = null, S = null, V = null;
let tela = 'semana', reciboId = null, filtro = { q: '', et: 'abertos' };
let estado = { sujo: false, msg: '', em: null };
const vazio = () => ({ v: 1, config: { up: 1, pct: 50, prestador: 'Bendita Costura', doc: '', foneB: '', kB: novaChave() }, pedidos: [], fechamentos: [] });
const token = () => guarda.ler('token');
/* sem chave neste aparelho, o brechó só consulta; as atualizações são feitas pelo repositório */
const edita = () => modo === 'm' && !!token();
const agora = () => Date.now();

const total = p => p.itens.reduce((s, i) => s + i.q * i.v, 0);
const com = p => Math.round(total(p) * p.pct / 100);
const fechAtivos = () => S.fechamentos.filter(f => !f.cancel);
const doPedido = p => fechAtivos().find(f => f.itens.some(i => i.id === p.id));
/* semana de pagamento: se aquela sexta já foi fechada, o pedido passa para a próxima */
function semanaDe(p) {
  const s = sexta(p.emissao), ult = fechAtivos().reduce((m, f) => f.ate > m ? f.ate : m, '');
  return ult && s <= ult ? mais(ult, 7) : s;
}
const abertos = () => S.pedidos.filter(p => !p.cancel && !doPedido(p));
/* sexta em foco: a mais antiga com pedidos em aberto; sem nenhum, a desta semana */
function sextaAtual() {
  const l = abertos().map(semanaDe).sort(), h = sexta(hoje());
  if (l.length && l[0] < h) return l[0];
  const ult = fechAtivos().reduce((m, f) => f.ate > m ? f.ate : m, '');
  return ult >= h ? mais(ult, 7) : h;
}
const curto = n => { const p = String(n).trim().split(/\s+/); return p[0] + (p[1] ? ' ' + p[p.length - 1][0].toUpperCase() + '.' : ''); };
const resumo = p => p.itens.map(i => (i.q > 1 ? i.q + '× ' : '') + i.d).join('; ');

/* o que a Bendita recebe: sem telefone e sem nome completo da cliente */
function visaoB() {
  const paga = sextaAtual();
  return {
    em: new Date().toISOString(), prestador: S.config.prestador, doc: S.config.doc, sexta: paga,
    pedidos: S.pedidos.filter(p => !p.cancel).map(p => ({ id: p.id, num: p.num, cliente: curto(p.cliente), itens: p.itens, emissao: p.emissao, entrega: p.entrega, et: p.et, obs: p.obs, pct: p.pct, rec: doPedido(p)?.num || null, sem: doPedido(p) ? null : semanaDe(p) })),
    fechamentos: S.fechamentos.map(f => { const { up, ...r } = f; return r; })
  };
}

const junta = (a, b) => { const m = new Map(); for (const x of [...a, ...b]) { const y = m.get(x.id); if (!y || x.up > y.up) m.set(x.id, x); } return [...m.values()]; };
const mescla = (a, b) => ({ v: 1, config: (a.config.up >= b.config.up ? a : b).config, pedidos: junta(a.pedidos, b.pedidos), fechamentos: junta(a.fechamentos, b.fechamentos) });

/* ---------- GitHub ---------- */
class Falha extends Error {}
async function baixa(precisaSha) {
  const t = modo === 'm' && token();
  let r;
  try { r = await fetch(`${API}?ref=${RAMO}&t=${agora()}`, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } }); } catch { r = null; }
  if (r?.ok) { const j = await r.json(); if (j.content) return { sha: j.sha, doc: JSON.parse(new TextDecoder().decode(de64(j.content))) }; }
  if (r?.status === 401) throw new Falha('A chave do GitHub venceu ou foi apagada. Conecte de novo em Ajustes.');
  if (precisaSha) throw new Falha(r ? 'O GitHub recusou o acesso (código ' + r.status + ').' : 'Sem internet. O que você lançou está guardado neste aparelho.');
  let q; try { q = await fetch(`${RAW}?t=${agora()}`, { cache: 'no-store' }); } catch { q = null; }
  if (!q?.ok) throw new Falha('Não foi possível buscar os dados. Verifique a internet.');
  return { sha: null, doc: await q.json() };
}
let fila = Promise.resolve(), versao = 0;
const sincroniza = () => (fila = fila.then(_sinc, _sinc));
async function _sinc() {
  if (modo === 'b') {
    try { V = await abre((await baixa()).doc.b, kB); guarda.por('cacheB', JSON.stringify(V)); estado.msg = ''; }
    catch (e) { estado.msg = e instanceof Falha ? e.message : 'Este link não vale mais. Peça o novo link ao Mantra.'; }
    desenha(); return !estado.msg;
  }
  try {
    for (let i = 0; i < 4; i++) {
      const { sha, doc } = await baixa(estado.sujo && !!token());
      let rem; try { rem = await abre(doc.m, kM); } catch { throw new Falha('Este link do brechó não vale mais. Use o link mais recente.'); }
      const v = versao;
      if (!token()) estado.sujo = false;
      S = S && token() ? mescla(S, rem) : rem;
      grava();
      if (!estado.sujo || !token()) break;
      const corpo = JSON.stringify({ v: 1, em: new Date().toISOString(), k: S.config.k, m: await fecha(S, kM), b: await fecha(visaoB(), S.config.kB) });
      const r = await fetch(API, { method: 'PUT', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Atualiza dados do ateliê', branch: RAMO, sha, content: b64(new TextEncoder().encode(corpo)) }) });
      if (r.ok) { if (versao === v) { estado.sujo = false; guarda.por('sujo', null); break; } continue; }
      if (r.status === 409 || r.status === 422) { await new Promise(z => setTimeout(z, 400 * (i + 1))); continue; }
      throw new Falha(r.status === 401 ? 'A chave do GitHub venceu ou foi apagada. Conecte de novo em Ajustes.' : r.status === 403 || r.status === 404 ? 'A chave do GitHub não tem permissão para gravar. Confira o passo "Contents: Read and write".' : 'O GitHub não aceitou a gravação (código ' + r.status + ').');
    }
    estado.msg = estado.sujo && token() ? 'A gravação não terminou. Tente de novo.' : ''; estado.em = new Date();
  } catch (e) { estado.msg = e instanceof Falha ? e.message : 'A gravação falhou. Verifique a internet e tente de novo.'; }
  desenha(); return !estado.msg;
}
const grava = () => guarda.por('dados', JSON.stringify(S));
function mudou(msg) { versao++; estado.sujo = true; guarda.por('sujo', '1'); if (!grava()) msg = 'Este navegador não está guardando dados. Saia do modo anônimo.'; desenha(); if (msg) avisa(msg); return sincroniza(); }

/* ---------- peças da tela ---------- */
const logo = c => `<img class="logo ${c || ''}" src="logo.png" width="560" height="516" alt="Mantra Outlet, Brechó e Ateliê">`;
const manchete = (a, b) => `<h1 class="manchete">${a} <span>${b}</span></h1>`;
const check = '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#e3c785"/><path d="M7 12.500l3.500 3.500L17.500 8.500" fill="none" stroke="#1f3d0c" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function prazo(p) {
  if (!p.entrega) return 'Sem data de entrega';
  if (p.et < 2 && p.entrega < hoje()) return `<b class="atraso">Atrasado desde ${dm(p.entrega)}</b>`;
  return 'Entrega ' + dm(p.entrega);
}
const porPrazo = (a, b) => (a.entrega || '9').localeCompare(b.entrega || '9') || a.num - b.num;

function cabecalho(sx, valor, rotulo, resto, botoes) {
  return `<section class="destaque"><h1>${rotulo}</h1><strong class="pagar">${din(valor)}</strong><p class="data">Pagamento na ${nomeDia(sx)}, ${dm(diaPago(sx))}</p>${resto ? `<p class="resto">${resto}</p>` : ''}${botoes}</section>`;
}
function linhaM(p) {
  const f = doPedido(p), ed = edita(), abre = f ? `data-a="recibo" data-id="${f.id}"` : `data-a="editar" data-id="${p.id}"`;
  return `<li class="${p.cancel ? 'cancelado' : ''}"><span class="num">${num4(p.num)}</span>
  <div class="corpo">${f || ed ? `<button class="linkli" ${abre} aria-label="${f ? 'Ver recibo do' : 'Editar'} pedido ${num4(p.num)}, ${esc(p.cliente)}">${esc(p.cliente)}</button>` : `<h3>${esc(p.cliente)}</h3>`}<p>${esc(resumo(p))}</p><p class="peq">${p.cancel ? 'Cancelado' : prazo(p)}${f ? `, pago no recibo ${num4(f.num)}` : ''}</p>${p.rev ? `<p class="conferir">Conferir${ed ? ' dados' : ': ' + esc(p.rev)}</p>` : ''}</div>
  <div class="valor"><b>${din(com(p))}</b>${p.cancel ? '' : !ed ? `<span class="peq">${ETAPAS[p.et]}</span>` : `<select class="et" data-et="${p.id}" aria-label="Etapa do pedido ${num4(p.num)}">${ETAPAS.map((e, i) => `<option value="${i}" ${i === p.et ? 'selected' : ''}>${e}</option>`).join('')}</select>`}</div></li>`;
}
function linhaB(p) {
  return `<li><span class="num">${num4(p.num)}</span><div class="corpo"><h3>${esc(resumo(p))}</h3><p>${esc(p.cliente)}</p>${p.obs ? `<p class="peq">${esc(p.obs)}</p>` : ''}<p class="peq">${prazo(p)}</p></div>
  <div class="valor"><b>${din(com(p))}</b><span class="peq">${ETAPAS[p.et]}</span></div></li>`;
}
const zap = (n, t) => `https://wa.me/${n || ''}?text=${encodeURIComponent(t)}`;
const base = () => `${location.origin}${location.pathname}#`;
const linkB = n => base() + (S.config.cB ? S.config.cB + (n ? '/' + n : '') : 'b=' + S.config.kB);
const linkM = () => base() + (S.config.cM || 'm=' + kM);

/* ---------- telas do brechó ---------- */
const TM = {
  semana() {
    const sx = sextaAtual(), l = abertos().filter(p => semanaDe(p) <= sx).sort((a, b) => a.num - b.num);
    const cap = l.reduce((s, p) => s + total(p), 0), c = l.reduce((s, p) => s + com(p), 0), atras = sx < hoje();
    const prox = abertos().filter(p => semanaDe(p) > sx);
    return cabecalho(sx, c, (atras ? 'Em atraso para a ' : 'A pagar para a ') + esc(S.config.prestador), `${String(S.config.pct).replace('.', ',')}% de ${din(cap)} captados`, !edita() ? '' : `<button class="bt cheio" data-a="fechar" ${l.length ? '' : 'disabled'}>Fechar a semana e pagar</button>`) +
      `<div class="titulo"><h2>Pedidos da semana</h2><span class="peq">${dm(mais(sx, -6))} a ${dm(sx)}</span></div>` +
      (l.length ? `<ul class="lista">${l.map(linhaM).join('')}</ul>` : `<div class="vazio"><p>Nenhum pedido nesta semana.</p></div>`) +
      (prox.length ? `<p class="peq titulo">${prox.length === 1 ? '1 pedido entra' : prox.length + ' pedidos entram'} no pagamento seguinte. Veja em Pedidos.</p>` : '');
  },
  pedidos() {
    return `<h1 class="tela">Pedidos</h1>    <div class="filtros"><input id="q" type="search" placeholder="Buscar por número, cliente ou serviço" aria-label="Buscar pedidos" value="${esc(filtro.q)}">
    <select id="fet" class="et" aria-label="Filtrar por etapa"><option value="abertos">Em produção</option>${ETAPAS.map((e, i) => `<option value="${i}">${e}</option>`).join('')}<option value="cancel">Cancelados</option><option value="todos">Todo o histórico</option></select><button class="bt" data-a="csv">Baixar planilha</button></div><div id="res"></div>`;
  },
  recibos() {
    const fs = [...S.fechamentos].sort((a, b) => b.num - a.num), m = {};
    for (const p of S.pedidos) if (!p.cancel) { const k = p.emissao.slice(0, 7); (m[k] ??= [0, 0, 0]); m[k][0]++; m[k][1] += total(p); m[k][2] += com(p); }
    return '<h1 class="tela">Recibos</h1>' + listaRecibos(fs, 'Os recibos aparecem aqui quando você fechar a primeira semana.') +
      (Object.keys(m).length ? `<div class="titulo"><h2>Ateliê por mês</h2><span class="peq">Valores em reais</span></div><div class="tabela"><table class="meses"><thead><tr><th scope="col">Mês</th><th scope="col">Captado</th><th scope="col">Bendita</th><th scope="col">Mantra</th></tr></thead><tbody>${Object.keys(m).sort().reverse().map(k => `<tr><td>${fmt(k + '-01', { month: 'short', year: 'numeric' }).replace('. de', '').replace(' de', '')}</td><td>${reais(m[k][1])}</td><td>${reais(m[k][2])}</td><td>${reais(m[k][1] - m[k][2])}</td></tr>`).join('')}</tbody></table></div>` : '');
  },
  ajustes() {
    const c = S.config, on = !!token();
    return `<h1 class="tela">${on ? 'Ajustes' : 'Links'}</h1><section class="caixa"><h2>Bendita Costura</h2><p>Vê os pedidos, as comissões e os recibos. Não vê telefones.</p><div class="grupo"><button class="bt cheio" data-a="linkb">Enviar por WhatsApp</button><button class="bt" data-a="copiab">Copiar link</button></div>
    ${on ? '<button class="bt leve perigo" data-a="trocab">Trocar o link da Bendita</button>' : ''}</section>
    <section class="caixa"><h2>Brechó</h2><p>Mostra tudo. Envie só para quem trabalha no Mantra.</p><div><button class="bt" data-a="copiam">Copiar link</button></div></section>
    ${on ? `<form class="caixa" data-f="config"><h2>Comissão e dados do recibo</h2><div class="duas"><label>Comissão (%)<input name="pct" inputmode="decimal" value="${esc(String(c.pct).replace('.', ','))}" required></label><label>WhatsApp da Bendita<input name="foneB" inputmode="tel" value="${esc(c.foneB)}" placeholder="(48) 90000-0000"></label></div>
    <label>Nome no recibo<input name="prestador" value="${esc(c.prestador)}" required></label><label>CNPJ ou CPF da Bendita<input name="doc" value="${esc(c.doc)}"></label>
    <p class="peq">Mudar a comissão vale só para os próximos pedidos.</p><div><button class="bt cheio">Salvar ajustes</button></div></form>` : ''}
    ${on ? '' : '<details><summary>Lançar direto por este aparelho</summary>'}<section class="caixa"><h2>${on ? 'Aparelho conectado' : 'Conectar este aparelho'}</h2>
    ${on ? `<p>Tudo o que você lança aqui é gravado e aparece para a Bendita.${estado.em ? ' Última atualização às ' + estado.em.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '.' : ''}</p><div class="grupo"><button class="bt" data-a="sinc">Atualizar agora</button><button class="bt leve" data-a="descon">Desconectar</button></div>`
      : `<p>Uma vez por aparelho. A chave autoriza a gravação e fica guardada só aqui.</p>
    <ol><li>Abra <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Nova chave no GitHub</a>, com a conta canasvieiras.</li>
    <li>Em “Token name”, escreva Mantra. Em “Expiration”, escolha o prazo mais longo.</li>
    <li>Em “Repository access”, marque “Only select repositories” e escolha mantra.</li>
    <li>Em “Permissions”, adicione “Contents” e mude para “Read and write”.</li>
    <li>Gere a chave, copie e cole aqui.</li></ol>
    <form data-f="token"><label>Chave do GitHub<input name="t" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…" required></label><p class="erro" id="etok"></p><button class="bt cheio">Conectar</button></form>`}</section>${on ? '' : '</details>'}`;
  }
};
function listaRecibos(fs, vaz) {
  return fs.length ? `<ul class="lista">${fs.map(f => `<li class="${f.cancel ? 'cancelado' : ''}"><span class="num">${num4(f.num)}</span><div class="corpo"><button class="linkli" data-a="recibo" data-id="${f.id}">Semana de ${dm(f.de)} a ${dm(f.ate)}</button><p class="peq">Pago em ${dt(f.data)}, ${esc(f.forma)}</p><p class="estado ${f.conf && !f.cancel ? 'ok' : ''}">${f.conf && !f.cancel ? check : ''}${f.cancel ? 'Cancelado' : f.conf ? 'Confirmado' : 'Falta confirmar'}</p></div><div class="valor"><b>${din(f.total)}</b><span class="peq">${f.itens.length} ${f.itens.length === 1 ? 'pedido' : 'pedidos'}</span></div></li>`).join('')}</ul>` : `<div class="vazio"><p>${vaz}</p></div>`;
}
function resultados() {
  const q = filtro.q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), n = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let l = S.pedidos.filter(p => { const e = filtro.et; return e === 'todos' || (e === 'cancel' ? p.cancel : !p.cancel && (e === 'abertos' ? p.et < 3 : p.et === +e)); });
  if (q) l = l.filter(p => n([num4(p.num), p.cliente, p.fone, resumo(p)].join(' ')).includes(q));
  l.sort(filtro.et === 'todos' || filtro.et === '3' || filtro.et === 'cancel' ? (a, b) => b.num - a.num : porPrazo);
  const r = $('#res'); if (r) r.innerHTML = l.length ? `<ul class="lista">${l.map(linhaM).join('')}</ul>` : '<div class="vazio"><p>Nenhum pedido com esse filtro.</p></div>';
}

/* ---------- telas da Bendita ---------- */
function sextaB() { const l = V.pedidos.filter(p => p.sem).map(p => p.sem).sort(), h = sexta(hoje()); return l.length && l[0] < h ? l[0] : V.sexta > h ? V.sexta : h; }
const TB = {
  semana() {
    const sx = sextaB(), l = V.pedidos.filter(p => p.sem && p.sem <= sx).sort(porPrazo), c = l.reduce((s, p) => s + com(p), 0), out = V.pedidos.filter(p => p.et < 3 && !l.includes(p)).sort(porPrazo);
    return cabecalho(sx, c, esc(V.prestador) + ', a receber', '', '') +
      `<div class="titulo"><h2>Pedidos da semana</h2><span class="peq">${dm(mais(sx, -6))} a ${dm(sx)}</span></div>` + (l.length ? `<ul class="lista">${l.map(linhaB).join('')}</ul>` : '<div class="vazio"><p>Nenhum pedido nesta semana.</p></div>') +
      (out.length ? `<div class="titulo"><h2>Também em produção</h2><span class="peq">Já pagos ou da próxima semana</span></div><ul class="lista">${out.map(linhaB).join('')}</ul>` : '') +
      `<p class="peq rodape">Atualizado em ${new Date(V.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>`;
  },
  recibos() { return '<h1 class="tela">Recibos</h1>' + listaRecibos([...V.fechamentos].sort((a, b) => b.num - a.num), 'Os recibos aparecem aqui depois do primeiro pagamento.'); }
};

/* ---------- recibo ---------- */
function telaRecibo() {
  const X = modo === 'm' ? S : V, f = X.fechamentos.find(x => x.id === reciboId || String(x.num) === reciboId);
  if (!f) return `<div class="vazio"><p>Este recibo ainda não chegou neste aparelho.</p><button class="bt" data-a="sinc">Atualizar</button></div>`;
  const bruto = f.itens.reduce((s, i) => s + i.valor, 0);
  return `<div class="grupo semimp"><button class="bt leve" data-a="tela" data-t="recibos">Voltar aos recibos</button></div>
  <article class="recibo">${logo('menor')}${manchete('Recibo de', 'comissão')}
  <div class="total"><div><p>Recibo nº ${num4(f.num)}</p><p>${dt(f.de)} a ${dt(f.ate)}</p></div><strong class="pagar-v">${din(f.total)}</strong></div>
  <p class="texto"><b>${esc(f.prestador)}</b>${f.doc ? ', CNPJ/CPF ' + esc(f.doc) + ',' : ''} recebeu de <b>Mantra Outlet, Brechó e Ateliê</b>, <span class="nq">CNPJ 64.171.571/0001-71</span>, a quantia de <b>${din(f.total)}</b> (${extenso(f.total)}), referente à comissão pelos serviços de costura listados abaixo.</p>
  <table><thead><tr><th>Pedido</th><th>Serviço</th><th class="v bruto">Valor</th><th class="v">Comissão</th></tr></thead><tbody>${f.itens.map(i => `<tr><td class="num">${num4(i.num)}</td><td>${esc(i.desc)}<br><span class="peq">${esc(i.cliente)}, ${dm(i.emissao)}</span></td><td class="v bruto">${din(i.valor)}</td><td class="v">${din(i.com)}</td></tr>`).join('')}
  ${f.ajuste ? `<tr><td></td><td>Ajuste: ${esc(f.motivo)}</td><td class="v bruto"></td><td class="v">${din(f.ajuste)}</td></tr>` : ''}</tbody><tfoot><tr><td colspan="2">Total</td><td class="v bruto">${din(bruto)}</td><td class="v">${din(f.total)}</td></tr></tfoot></table>
  <div class="fim"><div>${f.cancel ? `<h3>Recibo cancelado</h3><p>${esc(f.cancel.motivo)}</p>` : `<h3>${check}Pago</h3>`}<p>${extensoData(f.data)}, ${esc(f.forma)}</p>${f.ref ? `<p class="peq">Comprovante: ${esc(f.ref)}</p>` : ''}</div>
  <div><h3>${f.conf && !f.cancel ? check : ''}Confirmação</h3>${f.conf ? `<p><b>Recebimento confirmado</b> em ${extensoData(f.conf.em)}</p><p class="peq">Código ${esc(f.conf.cod)}</p>` : `<p>Aguardando a ${esc(f.prestador)} confirmar.</p>`}</div></div><p class="contato">Rua Elesbão Pinto da Luz, 254 · Jardim Atlântico · Florianópolis/SC<br>WhatsApp <span class="nq">(48) 98862-2944</span></p></article>
  <div class="grupo semimp">${f.cancel ? '' : modo === 'm' ? `<a class="bt cheio" target="_blank" rel="noopener" href="${zap(foneZap(S.config.foneB), `Oi, ${S.config.prestador}! Tudo bem? 💚\nO pagamento da semana de ${dm(f.de)} a ${dm(f.ate)} foi feito: ${din(f.total)}.\nAqui está o recibo ${num4(f.num)}. É só abrir e confirmar que recebeu:\n${linkB(f.num)}\n\nCom carinho, Ravena`)}">Enviar recibo por WhatsApp</a>${f.conf || !edita() ? '' : '<button class="bt" data-a="confirmar">Registrar confirmação</button>'}` : f.conf ? '' : '<a class="bt cheio" id="confB" target="_blank" rel="noopener">Confirmar que recebi</a>'}
  <button class="bt" data-a="imprimir">Imprimir ou salvar PDF</button>${edita() && !f.cancel ? '<button class="bt leve perigo" data-a="cancelarec">Cancelar recibo</button>' : ''}</div>
  ${modo === 'b' && !f.conf && !f.cancel ? '<p class="peq titulo semimp">A confirmação abre o WhatsApp com uma mensagem pronta para o Mantra. É só enviar.</p>' : ''}`;
}
const foneZap = t => { const n = String(t || '').replace(/\D/g, ''); return n.length < 10 ? '' : n.length <= 11 ? '55' + n : n; };

/* ---------- desenhar ---------- */
function desenha() {
  document.body.classList.toggle('bendita', modo === 'b');
    const pronto = modo === 'm' ? S : V;
  if (!pronto) {
    $('#nav').innerHTML = ''; $('#barra').innerHTML = '';
    app.innerHTML = `<div class="porta">${logo()}${!modo ? '<h1 class="tela">Entre pelo seu link</h1>' + '<p>O acesso é pelo link completo que você recebeu do Mantra. Se ele não abrir, peça um novo.</p>' : estado.msg ? `<h1 class="tela">Não abriu</h1><p>${esc(estado.msg)}</p><button class="bt cheio" data-a="sinc">Tentar de novo</button>` : '<p>Abrindo…</p>'}</div>`;
    return;
  }
  $('#barra').innerHTML = estado.msg ? `<div class="faixa"><span>${esc(estado.msg)}</span><button class="bt" data-a="sinc">Tentar de novo</button></div>`
    : '';
  const abas = modo === 'm' ? [['semana', 'Semana'], ['pedidos', 'Pedidos'], ...(edita() ? [['+', 'Novo']] : []), ['recibos', 'Recibos'], ['ajustes', edita() ? 'Ajustes' : 'Links']] : [['semana', 'Pedidos'], ['recibos', 'Recibos']];
  $('#nav').innerHTML = abas.map(([k, r]) => k === '+' ? `<button class="novo" data-a="novo" aria-label="Novo pedido">${r}</button>` : `<button data-a="tela" data-t="${k}" ${tela === k || (tela === 'recibo' && k === 'recibos') ? 'aria-current="page"' : ''}>${r}</button>`).join('');
  /* não apaga o que a pessoa está digitando quando chega uma atualização */
  const at = document.activeElement;
  if (at && app.contains(at) && /INPUT|TEXTAREA/.test(at.tagName)) { if (at.id === 'q') resultados(); return; }
  app.innerHTML = tela === 'recibo' ? telaRecibo() : logo('menor') + (modo === 'm' ? TM : TB)[tela]();
  if (tela === 'pedidos') { $('#fet').value = filtro.et; resultados(); }
  if (modo === 'b' && tela === 'recibo') {
    const a = $('#confB'), f = V.fechamentos.find(x => x.id === reciboId || String(x.num) === reciboId);
    if (a) codigo(f, kB).then(c => { a.href = zap('5548988622944', `Confirmo que recebi ${din(f.total)} do Mantra, recibo ${num4(f.num)}, semana de ${dm(f.de)} a ${dm(f.ate)}. Código de confirmação: ${c}`); });
  }
}
function vai(t, id) { document.activeElement?.blur(); tela = t; reciboId = id || null; desenha(); scrollTo(0, 0); }

/* ---------- formulários ---------- */
const abreDlg = h => { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
const linhaItem = (i = { q: 1, d: '', v: 0 }) => `<div class="item"><label>Qtd.<input name="q" inputmode="numeric" value="${i.q}"></label><label>Serviço<input name="d" list="serv" value="${esc(i.d)}" aria-label="Serviço" autocomplete="off"></label><label>Valor un.<input name="v" inputmode="decimal" value="${i.v ? txt(i.v) : ''}" placeholder="0,00" aria-label="Valor unitário"></label><button type="button" data-a="tiraitem" aria-label="Remover serviço">×</button></div>`;
function formPedido(p) {
  const novo = !p, n = Math.max(0, ...S.pedidos.map(x => x.num)) + 1;
  p ??= { num: n, cliente: '', fone: '', emissao: hoje(), entrega: '', itens: [{ q: 1, d: '', v: 0 }], obs: '', pago: false, pct: S.config.pct, et: 0 };
  const serv = [...new Set(['Barra', 'Reduzir cós', 'Redução lateral', 'Costura de busto', 'Ajuste de alça', 'Troca de zíper', ...S.pedidos.flatMap(x => x.itens.map(i => i.d))])];
  abreDlg(`<form data-f="pedido" data-id="${p.id || ''}" data-pct="${p.pct}" novalidate><h2>${novo ? 'Novo pedido' : 'Pedido ' + num4(p.num)}</h2>
  ${p.rev ? `<p class="nota">Conferir: ${esc(p.rev)}</p>` : ''}
  <div class="duas"><label>Número do talão<input name="num" inputmode="numeric" value="${num4(p.num)}"></label><label>Telefone<input name="fone" inputmode="tel" value="${esc(p.fone)}"></label></div>
  <label>Cliente<input name="cliente" value="${esc(p.cliente)}" autocomplete="off"></label>
  <div class="duas"><label>Data do pedido<input name="emissao" type="date" value="${p.emissao}"></label><label>Entrega<input name="entrega" type="date" value="${p.entrega || ''}"></label></div>
  <div id="itens">${p.itens.map(linhaItem).join('')}</div><datalist id="serv">${serv.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
  <div><button type="button" class="bt" data-a="maisitem">Adicionar serviço</button></div>
  <p class="peq">Lance só costura. Peças vendidas no brechó não geram comissão.</p>
  <label>Observação para a costura<textarea name="obs" rows="2">${esc(p.obs)}</textarea></label>
  <label class="marca-ok"><input type="checkbox" name="pago" ${p.pago ? 'checked' : ''}>Cliente já pagou</label>
  <div class="soma"><span>Total<b id="stot"></b></span><span class="dir">Comissão da Bendita, ${String(p.pct).replace('.', ',')}%<b id="scom"></b></span></div>
  <p class="erro" id="eped" role="alert"></p>
  <div class="rod">${novo ? '' : `<button type="button" class="bt leve perigo" data-a="cancelaped" data-id="${p.id}">${p.cancel ? 'Reativar pedido' : 'Cancelar pedido'}</button>`}<button type="button" class="bt" data-a="fechadlg">Voltar</button><button class="bt cheio">Salvar pedido</button></div></form>`);
  soma(); if (novo) dlg.querySelector('[name=cliente]').focus();
}
const lerItens = () => [...dlg.querySelectorAll('.item')].map(r => ({ q: Math.max(1, parseInt(r.querySelector('[name=q]').value) || 1), d: r.querySelector('[name=d]').value.trim(), v: cent(r.querySelector('[name=v]').value) }));
function soma() {
  const f = dlg.querySelector('form'); if (f?.dataset.f !== 'pedido') return;
  const t = lerItens().reduce((s, i) => s + i.q * i.v, 0); $('#stot').textContent = din(t); $('#scom').textContent = din(Math.round(t * f.dataset.pct / 100));
}
function salvaPedido(f) {
  const e = m => { $('#eped').textContent = m; $('#eped').scrollIntoView({ block: 'center' }); }, v = Object.fromEntries(new FormData(f)), itens = lerItens().filter(i => i.d || i.v);
  const num = parseInt(v.num), id = f.dataset.id, ant = S.pedidos.find(p => p.id === id);
  if (ant && doPedido(ant)) return e('Este pedido entrou em um recibo enquanto você editava. Volte e confira.');
  if (!num) return e('Informe o número do talão.');
  if (S.pedidos.some(p => p.num === num && p.id !== id)) return e(`Já existe um pedido ${num4(num)}. Confira o número do talão.`);
  if (!v.cliente.trim()) return e('Informe o nome da cliente.');
  if (!v.emissao) return e('Informe a data do pedido.');
  if (v.entrega && v.entrega < v.emissao) return e('A entrega está antes da data do pedido.');
  if (!itens.length) return e('Adicione pelo menos um serviço.');
  if (itens.some(i => !i.d || i.v <= 0)) return e('Todo serviço precisa de descrição e valor.');
  const p = { ...(ant || { id: uid(), et: 0, pct: S.config.pct, cancel: false }), num, cliente: v.cliente.trim(), fone: v.fone.trim(), emissao: v.emissao, entrega: v.entrega, itens, obs: v.obs.trim(), pago: !!v.pago, rev: '', up: agora() };
  S.pedidos = S.pedidos.filter(x => x.id !== p.id).concat(p); dlg.close();
  mudou(`Pedido ${num4(num)} salvo. Pagamento na ${nomeDia(semanaDe(p))}, ${dm(diaPago(semanaDe(p)))}.`);
}
async function formFechar() {
  if (token() && !await sincroniza()) return avisa('Atualize os dados antes de fechar a semana.');
  const sx = sextaAtual(), l = abertos().filter(p => semanaDe(p) <= sx).sort((a, b) => a.num - b.num);
  if (!l.length) return avisa('Não há pedidos em aberto nesta semana.');
  const rev = l.filter(p => p.rev).length;
  abreDlg(`<form data-f="fechar" data-sx="${sx}" novalidate><h2>Fechar a semana de ${dm(mais(sx, -6))} a ${dm(sx)}</h2>
  ${rev ? `<p class="nota">${rev === 1 ? '1 pedido ainda tem' : rev + ' pedidos ainda têm'} algo a conferir. Confira antes de pagar.</p>` : ''}
  <div class="escolhas">${l.map(p => `<label class="escolha"><input type="checkbox" name="p" value="${p.id}" checked><span><span class="num">${num4(p.num)}</span> ${esc(p.cliente)}</span><b>${din(com(p))}</b></label>`).join('')}</div>
  <p class="peq">Desmarque um pedido para deixá-lo para a próxima sexta.</p>
  <details><summary>Ajuste ou observação</summary><div class="duas"><label>Ajuste<select name="aj"><option value="0">Sem ajuste</option><option value="1">Somar</option><option value="-1">Descontar</option></select></label><label class="oculto" data-aj>Valor do ajuste<input name="ajv" inputmode="decimal" placeholder="0,00"></label></div>
  <label class="oculto" data-aj>Motivo do ajuste<input name="motivo"></label><label>Código da transação ou observação<input name="ref" autocomplete="off"></label></details>
  <div class="duas"><label>Data do pagamento<input name="data" type="date" value="${hoje()}"></label><label>Forma<select name="forma"><option>Pix</option><option>Dinheiro</option><option>Transferência</option></select></label></div>
  <div class="soma"><span>Total para a ${esc(S.config.prestador)}<b id="sfec"></b></span></div>
  <p class="peq">Faça o pagamento no seu banco e só depois registre aqui.</p>
  <p class="erro" id="efec" role="alert"></p>
  <div class="rod"><button type="button" class="bt" data-a="fechadlg">Voltar</button><button class="bt cheio">Já paguei, emitir recibo</button></div></form>`); somaFech();
}
const lerFech = () => { const d = new FormData(dlg.querySelector('form')), ids = d.getAll('p'), l = S.pedidos.filter(p => ids.includes(p.id)).sort((a, b) => a.num - b.num), aj = +d.get('aj') * Math.abs(cent(d.get('ajv'))); return { d, l, aj, tot: l.reduce((s, p) => s + com(p), 0) + aj }; };
function somaFech() { const f = dlg.querySelector('form'); if (f?.dataset.f !== 'fechar') return; const { d, tot } = lerFech(); dlg.querySelectorAll('[data-aj]').forEach(x => x.classList.toggle('oculto', d.get('aj') === '0')); $('#sfec').textContent = din(tot); }
function criaRecibo({ sx, l, aj = 0, motivo = '', data, forma, ref = '' }) {
  return { id: uid(), num: Math.max(0, ...S.fechamentos.map(x => x.num)) + 1, de: mais(sx, -6), ate: sx, prestador: S.config.prestador, doc: S.config.doc,
    itens: l.map(p => ({ id: p.id, num: p.num, cliente: curto(p.cliente), desc: resumo(p), emissao: p.emissao, valor: total(p), com: com(p) })), ajuste: aj, motivo: aj ? motivo : '', total: l.reduce((t, p) => t + com(p), 0) + aj, data, forma, ref, conf: null, cancel: null, up: agora() };
}
function salvaFech(f) {
  const { d, l, aj, tot } = lerFech(), e = m => { $('#efec').textContent = m; };
  if (!l.length) return e('Marque pelo menos um pedido.');
  if (l.some(p => doPedido(p))) return e('Um destes pedidos já foi pago em outro aparelho. Volte e abra de novo.');
  if (d.get('aj') !== '0' && (!aj || !d.get('motivo').trim())) return e('Informe o valor e o motivo do ajuste.');
  if (tot <= 0) return e('O total precisa ser maior que zero.');
  if (!d.get('data')) return e('Informe a data do pagamento.');
  if (d.get('data') > hoje()) return e('A data do pagamento está no futuro. Registre quando o pagamento for feito.');
  const r = criaRecibo({ sx: f.dataset.sx, l, aj, motivo: d.get('motivo').trim(), data: d.get('data'), forma: d.get('forma'), ref: d.get('ref').trim() });
  S.fechamentos.push(r); dlg.close(); tela = 'recibo'; reciboId = r.id; scrollTo(0, 0); mudou(`Recibo ${num4(r.num)} emitido.`);
}
const pergunta = (t, p, bt, f, campo = '') => abreDlg(`<form data-f="${f}"><h2>${t}</h2><p>${p}</p>${campo}<p class="erro" id="eper" role="alert"></p><div class="rod"><button type="button" class="bt" data-a="fechadlg">Voltar</button><button class="bt cheio">${bt}</button></div></form>`);
const copia = async (t, m) => { try { await navigator.clipboard.writeText(t); avisa(m); } catch { prompt('Copie o link:', t); } };
function csv() {
  const seg = s => { s = String(s ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const L = [['Pedido', 'Data', 'Cliente', 'Telefone', 'Serviços', 'Entrega', 'Etapa', 'Valor', 'Comissão', 'Mantra', 'Cliente pagou', 'Recibo', 'Pago à Bendita em']];
  [...S.pedidos].sort((a, b) => a.num - b.num).forEach(p => { const f = doPedido(p); L.push([num4(p.num), dt(p.emissao), p.cliente, p.fone, resumo(p), dt(p.entrega), p.cancel ? 'Cancelado' : ETAPAS[p.et], txt(total(p)), txt(com(p)), txt(total(p) - com(p)), p.pago ? 'Sim' : 'Não', f ? num4(f.num) : '', f ? dt(f.data) : '']); });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + L.map(r => r.map(seg).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = `mantra-atelie-${hoje()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- eventos ---------- */
const A = {
  tela: b => vai(b.dataset.t), recibo: b => vai('recibo', b.dataset.id), novo: () => formPedido(), editar: b => formPedido(S.pedidos.find(p => p.id === b.dataset.id)),
  fechadlg: () => dlg.close(), maisitem: () => { $('#itens').insertAdjacentHTML('beforeend', linhaItem()); $('#itens').lastElementChild.querySelector('[name=d]').focus(); }, tiraitem: b => { if (dlg.querySelectorAll('.item').length > 1) b.closest('.item').remove(); soma(); },
  fechar: async b => { b.disabled = true; await formFechar(); b.disabled = false; }, imprimir: () => print(), csv,
  sinc: async () => { estado.msg = ''; if (await sincroniza()) avisa('Tudo atualizado.'); },
  linkb: () => open(zap(foneZap(S.config.foneB), `Oi, ${S.config.prestador}! Tudo bem? 💚\nNeste link você acompanha os pedidos em produção, as suas comissões e os recibos:\n${linkB()}\n\nCom carinho, Ravena`), '_blank', 'noopener'),
  copiab: () => copia(linkB(), 'Link da Bendita copiado.'), copiam: () => copia(linkM(), 'Link do brechó copiado.'),
  descon: () => { if (estado.sujo) return avisa('Há mudanças ainda não gravadas. Atualize antes de desconectar.'); guarda.por('token', null); desenha(); avisa('Aparelho desconectado.'); },
  trocab: () => pergunta('Trocar o link da Bendita?', 'O link atual para de receber atualizações. Você vai precisar enviar o novo.', 'Trocar link', 'trocab'),
  confirmar: () => pergunta('Registrar confirmação', 'Digite o código de 6 letras e números que a Bendita enviou pelo WhatsApp.', 'Registrar', 'confirmar', '<label>Código<input name="cod" autocomplete="off" autocapitalize="characters" maxlength="8" required></label>'),
  cancelarec: () => pergunta('Cancelar este recibo?', 'Os pedidos voltam para a lista a pagar. O recibo cancelado continua no histórico, com o motivo.', 'Cancelar recibo', 'cancelarec', '<label>Motivo<input name="motivo" required></label>'),
  cancelaped: b => { const p = S.pedidos.find(x => x.id === b.dataset.id); if (doPedido(p)) return; p.cancel = !p.cancel; p.up = agora(); dlg.close(); mudou(`Pedido ${num4(p.num)} ${p.cancel ? 'cancelado, sem comissão.' : 'reativado.'}`); }
};
const F = {
  pedido: salvaPedido, fechar: salvaFech,
  async token(f) {
    const t = f.t.value.trim(), er = $('#etok'); er.textContent = 'Verificando…';
    let r; try { r = await fetch(`https://api.github.com/repos/${REPO}`, { cache: 'no-store', headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json' } }); } catch { er.textContent = 'Sem internet. Tente de novo.'; return; }
    if (!r.ok) { er.textContent = 'O GitHub não reconheceu esta chave. Copie de novo, inteira.'; return; }
    guarda.por('token', t); document.activeElement?.blur(); versao++; estado.sujo = true; estado.msg = '';
    if (await sincroniza()) avisa('Aparelho conectado.');
  },
  config(f) {
    const pct = parseFloat(f.pct.value.replace(',', '.')); if (!(pct >= 0 && pct <= 100)) return avisa('A comissão precisa ficar entre 0 e 100%.');
    S.config = { ...S.config, pct, foneB: f.foneB.value.trim(), prestador: f.prestador.value.trim() || 'Bendita Costura', doc: f.doc.value.trim(), up: agora() }; document.activeElement?.blur(); mudou('Ajustes salvos.');
  },
  async trocab() { const nova = novaChave(), cB = novoCodigo(8); S.config = { ...S.config, kB: nova, cB, k: { ...S.config.k, b: await atalho(nova, cB) }, up: agora() }; dlg.close(); mudou('Link trocado. Envie o novo para a Bendita.'); },
  async confirmar(f) {
    const r = S.fechamentos.find(x => x.id === reciboId || String(x.num) === reciboId), c = f.cod.value.trim().toUpperCase();
    if (c !== await codigo(r, S.config.kB)) { $('#eper').textContent = 'Este código não é o deste recibo. Confira a mensagem da Bendita.'; return; }
    r.conf = { em: hoje(), cod: c }; r.up = agora(); dlg.close(); mudou('Recebimento confirmado.');
  },
  cancelarec(f) { const r = S.fechamentos.find(x => x.id === reciboId || String(x.num) === reciboId); r.cancel = { em: hoje(), motivo: f.motivo.value.trim() }; r.up = agora(); dlg.close(); mudou('Recibo cancelado. Os pedidos voltaram para a lista a pagar.'); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a](b); });
document.addEventListener('submit', e => { e.preventDefault(); F[e.target.dataset.f]?.(e.target); });
document.addEventListener('input', e => { if (e.target.id === 'q') { filtro.q = e.target.value; resultados(); } else if (dlg.contains(e.target)) { soma(); somaFech(); } });
document.addEventListener('change', e => {
  if (e.target.id === 'fet') { filtro.et = e.target.value; resultados(); }
  else if (e.target.dataset.et) { const p = S.pedidos.find(x => x.id === e.target.dataset.et); p.et = +e.target.value; p.up = agora(); mudou(`Pedido ${num4(p.num)}: ${ETAPAS[p.et].toLowerCase()}.`); }
});
addEventListener('hashchange', () => location.reload());
addEventListener('online', () => (kM || kB) && modo && sincroniza());
document.addEventListener('visibilitychange', () => { if (!document.hidden && (kM || kB) && modo) sincroniza(); });
setInterval(() => { if (!document.hidden && (kM || kB) && modo && !dlg.open) sincroniza(); }, 150000);

/* ---------- início ---------- */
(async function inicia() {
  const bruto = location.hash.slice(1), h = new URLSearchParams(bruto), [cod, rec] = bruto.split('/');
  let m = h.get('m'), b = h.get('b');
  if (/^([a-z2-9]{8}|[a-z2-9]{10})$/.test(cod)) {
    const qual = cod.length === 8 ? 'b' : 'm'; let k = guarda.ler('cod.' + cod);
    if (!k) {
      modo = qual; desenha();
      try { const { doc } = await baixa(); k = (await abre(doc.k[qual], await deCodigo(cod))).k; guarda.por('cod.' + cod, k); }
      catch (e) { estado.msg = e instanceof Falha ? e.message : 'Este link não vale mais. Peça o novo link ao Mantra.'; A.sinc = () => location.reload(); desenha(); return; }
    }
    qual === 'b' ? b = k : m = k;
  }
  if (m) { if (guarda.ler('m') !== m) { guarda.por('dados', null); guarda.por('sujo', null); } guarda.por('m', m); guarda.por('modo', 'm'); }
  else if (b) { if (guarda.ler('b') !== b) guarda.por('cacheB', null); guarda.por('b', b); guarda.por('modo', 'b'); }
  modo = m ? 'm' : b ? 'b' : guarda.ler('modo');
  kM = m || guarda.ler('m'); kB = b || guarda.ler('b');
  if (h.get('r') || rec) { tela = 'recibo'; reciboId = h.get('r') || rec; }
  try { S = JSON.parse(guarda.ler('dados') || 'null'); V = JSON.parse(guarda.ler('cacheB') || 'null'); } catch { S = V = null; }
  estado.sujo = !!guarda.ler('sujo');
  desenha(); if (modo) sincroniza();
})();
