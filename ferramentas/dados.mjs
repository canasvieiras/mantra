/* Lê e atualiza mantra.json fora do navegador, com as mesmas regras do app.js.
   Uso: MANTRA_CHAVE=<código depois de #m= no link do brechó> node dados.mjs mantra.json ver
        MANTRA_CHAVE=... node dados.mjs mantra.json aplicar ops.json
   Nunca grave a chave no repositório. */
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const [arq, cmd, opsArq] = process.argv.slice(2), K = process.env.MANTRA_CHAVE;
if (!arq || !cmd || !K) throw new Error('Faltam o arquivo, o comando ou MANTRA_CHAVE.');
process.env.TZ = 'America/Sao_Paulo';
const el = () => ({ innerHTML: '', classList: { toggle() {}, add() {}, remove() {} }, contains: () => false, querySelector: () => null });
const doc = { ...el(), querySelector: el, addEventListener() {}, body: el(), activeElement: null, hidden: true };
const ctx = vm.createContext({ document: doc, location: { hash: '', origin: 'https://canasvieiras.github.io', pathname: '/mantra/' }, addEventListener() {}, setInterval() {}, setTimeout, clearTimeout, console, crypto, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Blob, Response, URLSearchParams, URL, btoa, atob });
vm.runInContext(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app.js'), 'utf8'), ctx);
ctx.__a = { arq: JSON.parse(fs.readFileSync(arq, 'utf8')), K, ops: opsArq ? JSON.parse(fs.readFileSync(opsArq, 'utf8')) : [] };
const saida = await vm.runInContext(`(async () => {
  let { arq, K, ops } = __a; if (K.length === 10) K = (await abre(arq.k.m, await deCodigo(K))).k; S = await abre(arq.m, K); kM = K; modo = 'm';
  const erro = m => { throw new Error(m); };
  const ped = n => S.pedidos.find(p => p.num === n) || erro('Pedido ' + n + ' não existe.');
  const livre = p => { if (doPedido(p)) erro('Pedido ' + p.num + ' já está no recibo ' + doPedido(p).num + '.'); return p; };
  const rec = n => S.fechamentos.find(f => f.num === n) || erro('Recibo ' + n + ' não existe.');
  const O = {
    /* {op:'novo', num, cliente, fone, emissao, entrega, itens:[{q,d,v(centavos)}], obs, pago, rev} */
    novo(o) { if (S.pedidos.some(p => p.num === o.num)) erro('Já existe o pedido ' + o.num + '.');
      if (!o.num || !o.cliente || !/^\\d{4}-\\d\\d-\\d\\d$/.test(o.emissao || '') || !o.itens?.length || o.itens.some(i => !i.d || !(i.q > 0) || !Number.isInteger(i.v) || i.v <= 0)) erro('Pedido incompleto: ' + JSON.stringify(o));
      const { op, ...c } = o; S.pedidos.push({ id: uid(), fone: '', entrega: '', obs: '', pago: false, rev: '', pct: S.config.pct, et: 0, cancel: false, ...c, up: agora() }); },
    /* {op:'mudar', num, campos:{...}}; valores só mudam antes do recibo */
    mudar(o) { const p = ped(o.num); if (Object.keys(o.campos).some(k => !['et', 'obs', 'fone', 'entrega', 'pago', 'rev'].includes(k))) livre(p); if (o.campos.num && o.campos.num !== p.num && S.pedidos.some(x => x.num === o.campos.num)) erro('Número já usado.'); Object.assign(p, o.campos, { up: agora() }); },
    /* {op:'etapa', nums:[...], et:0 fila | 1 costura | 2 pronto | 3 entregue} */
    etapa(o) { if (![0, 1, 2, 3].includes(o.et)) erro('Etapa inválida.'); o.nums.forEach(n => Object.assign(ped(n), { et: o.et, up: agora() })); },
    cancelar(o) { Object.assign(livre(ped(o.num)), { cancel: true, up: agora() }); },
    /* {op:'fechar', data, forma, ref, fora:[nums], ajuste(centavos, com sinal), motivo}: só depois do pagamento feito */
    fechar(o) { const sx = sextaAtual(), l = abertos().filter(p => semanaDe(p) <= sx && !(o.fora || []).includes(p.num)).sort((a, b) => a.num - b.num);
      if (!l.length) erro('Nada a fechar.'); if (!o.data || o.data > hoje() || !o.forma) erro('Informe a forma e uma data de pagamento que não seja futura.'); if (o.ajuste && !o.motivo) erro('Ajuste sem motivo.');
      const r = criaRecibo({ sx, l, aj: o.ajuste || 0, motivo: o.motivo, data: o.data, forma: o.forma, ref: o.ref }); if (r.total <= 0) erro('Total inválido.'); S.fechamentos.push(r); },
    async confirmar(o) { const f = rec(o.recibo), c = String(o.cod).toUpperCase(); if (c !== await codigo(f, S.config.kB)) erro('Código não confere.'); Object.assign(f, { conf: { em: hoje(), cod: c }, up: agora() }); },
    cancelarRecibo(o) { if (!o.motivo) erro('Informe o motivo.'); Object.assign(rec(o.recibo), { cancel: { em: hoje(), motivo: o.motivo }, up: agora() }); },
    /* cria ou troca os links curtos; não muda as chaves longas */
    async links() { const cB = novoCodigo(8), cM = novoCodigo(10); Object.assign(S.config, { cB, cM, k: { b: await atalho(S.config.kB, cB), m: await atalho(K, cM) }, up: agora() }); },
    config(o) { Object.assign(S.config, o.campos, { up: agora() }); }
  };
  for (const o of ops) { if (!O[o.op]) erro('Operação desconhecida: ' + o.op); await O[o.op](o); }
  const novo = ops.length ? { v: 1, em: new Date().toISOString(), k: S.config.k, m: await fecha(S, K), b: await fecha(visaoB(), S.config.kB) } : null;
  const sx = sextaAtual(), l = abertos().filter(p => semanaDe(p) <= sx);
  return { novo, resumo: { pagamento: diaPago(sx), captado: din(l.reduce((s, p) => s + total(p), 0)), comissao: din(l.reduce((s, p) => s + com(p), 0)),
    pedidos: [...S.pedidos].sort((a, b) => a.num - b.num).map(p => [num4(p.num), p.cliente, resumo(p), dm(p.emissao), 'entrega ' + dm(p.entrega), din(total(p)), din(com(p)), p.cancel ? 'Cancelado' : ETAPAS[p.et], doPedido(p) ? 'recibo ' + doPedido(p).num : 'a pagar', p.rev ? 'CONFERIR: ' + p.rev : ''].filter(Boolean).join(' | ')),
    recibos: S.fechamentos.map(f => [f.num, din(f.total), f.data, f.cancel ? 'cancelado' : f.conf ? 'confirmado' : 'falta confirmar', linkB(f.num)].join(' | ')), linkBendita: linkB(), linkBrecho: linkM() } };
})()`, ctx);
if (cmd === 'aplicar' && saida.novo) fs.writeFileSync(arq, JSON.stringify(saida.novo));
console.log(JSON.stringify(saida.resumo, null, 1));
