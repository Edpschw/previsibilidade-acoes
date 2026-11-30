// Grupos de setores (setores.js): estrutura e cobertura da base, sem navegador: node tests/setores_grupos.js
global.window = {};
const path = require("path"), fs = require("fs"), assert = require("assert");
const raiz = path.join(__dirname, "..");
require(path.join(raiz, "setores.js"));
const S = window.RealTermsSetores;

// estrutura: ids únicos, nome e nome curto nas duas línguas, nenhum segmento em dois grupos
const ids = new Set(), dono = {};
S.GRUPOS.forEach(function (g) {
  assert(!ids.has(g.id), "id repetido: " + g.id);
  ids.add(g.id);
  [g.nome, g.curto].forEach(function (par) {
    assert(par.length === 2 && par.every(function (x) { return typeof x === "string" && x.length; }), "nome incompleto: " + g.id);
  });
  g.segs.forEach(function (sg) {
    const k = S.normaliza(sg);
    assert(!dono[k] || dono[k] === g.id, "segmento " + sg + " em " + dono[k] + " e " + g.id);
    dono[k] = g.id;
  });
});
assert(S.POR_ID.outros, "falta o grupo outros, para onde vai o segmento desconhecido");
// a grafia com ou sem acento e pontuação é a mesma
assert.strictEqual(S.grupoDe({ ticker: "X3", setor_b3: { pt: "Serv. Méd. Hospit., Análises e Diagnósticos" } }).id, "saude");
assert.strictEqual(S.grupoDe({ ticker: "X3", setor_b3: { pt: "Serv.Méd.Hospit..Análises e Diagnósticos" } }).id, "saude");
// holding com negócio principal claro vai pelo ticker; sem segmento da B3, vale o setor da CVM
assert.strictEqual(S.grupoDe({ ticker: "ITSA4", setor_b3: { pt: "Holdings Diversificadas" } }).id, "financeiro");
assert.strictEqual(S.grupoDe({ ticker: "Y3", setor_b3: null, setor: "Emp. Adm. Part. - Energia Elétrica" }).id, "utilities");
assert.strictEqual(S.grupoDe({ ticker: "Z3", setor_b3: { pt: "Segmento Que Não Existe" } }).id, "outros");

// base gerada: toda empresa tem grupo; quem cai em "outros" por segmento novo vira aviso, sem travar a publicação
const arq = path.join(raiz, "data", "empresas.js");
if (fs.existsSync(arq)) {
  require(arq);
  const emp = window.DADOS.empresas, cont = {};
  emp.forEach(function (e) {
    const g = S.grupoDe(e);
    assert(g && S.POR_ID[g.id], "sem grupo: " + e.ticker);
    cont[g.id] = (cont[g.id] || 0) + 1;
  });
  assert.strictEqual(Object.values(cont).reduce(function (a, b) { return a + b; }, 0), emp.length);
  const outros = emp.filter(function (e) { return S.grupoDe(e).id === "outros"; });
  if (outros.length) {
    console.log("aviso: em Holdings e outros: " + outros.map(function (e) { return e.ticker + " (" + S.segmentoDe(e) + ")"; }).join(", ") +
      ". Segmento novo? Acrescente-o ao grupo certo em setores.js.");
  }
  console.log("setores: ok (" + Object.keys(cont).length + " grupos com empresas, " + emp.length + " empresas)");
} else {
  console.log("setores: ok (sem data/empresas.js)");
}
