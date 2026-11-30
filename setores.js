/* Real Terms — grupos de setores: os 15 perfis setoriais do Ranking (14 com empresas hoje; "Holdings e outros"
 * recebe o segmento que não está em nenhuma lista), montados a partir do segmento da B3 (setor_b3).
 *
 * Um só agrupamento no site inteiro: o filtro de setor sob o cabeçalho (app.js) mostra estes grupos, e o Ranking
 * (ranking.js) compara cada empresa com as do mesmo grupo, com pesos próprios de cada um. O segmento detalhado da
 * B3 continua na página da empresa e na coluna Setor. tests/setores_grupos.js avisa quando uma empresa da base
 * cai em "Holdings e outros" por um segmento novo: aí é acrescentá-lo à lista do grupo certo.
 * Carregado antes de app.js. */
(function () {
  "use strict";

  // segs: grafias que a B3 e a CVM usam para cada segmento (comparadas sem acento nem pontuação)
  var GRUPOS = [
    { id: "financeiro", nome: ["Bancos e serviços financeiros", "Banks and financial services"], curto: ["Bancos e financeiras", "Banks & financials"],
      segs: ["Bancos", "Serviços Financeiros Diversos", "Intermediários Financeiros", "Gestão de Recursos e Investimentos", "Securitizadoras de Recebíveis", "Sociedades de Crédito e Financiamento", "Soc. Crédito e Financiamento", "Intermediação Financeira"] },
    { id: "seguros", nome: ["Seguros e previdência", "Insurance"], curto: ["Seguros", "Insurance"],
      segs: ["Seguradoras", "Resseguradoras", "Corretoras de Seguros e Resseguros", "Corretoras de Seguros", "Previdência e Seguros"] },
    { id: "utilities", nome: ["Energia, saneamento e gás", "Power, water and gas utilities"], curto: ["Energia e saneamento", "Utilities"],
      segs: ["Energia Elétrica", "Água e Saneamento", "Gás", "Saneamento, Serv. Água e Gás"] },
    { id: "commodities", nome: ["Commodities: petróleo, mineração, siderurgia, papel e química", "Commodities: oil, mining, steel, pulp and chemicals"], curto: ["Commodities", "Commodities"],
      segs: ["Exploração, Refino e Distribuição", "Equipamentos e Serviços", "Distribuição de Combustíveis", "Minerais Metálicos", "Minerais Não Metálicos", "Siderurgia", "Artefatos de Cobre", "Artefatos de Ferro e Aço", "Papel e Celulose", "Embalagens", "Petroquímicos", "Químicos Diversos", "Fertilizantes e Defensivos", "Petróleo e Gás", "Extração Mineral", "Metalurgia e Siderurgia", "Petroquímicos e Borracha"] },
    { id: "agro", nome: ["Agronegócio e alimentos", "Agribusiness and food"], curto: ["Agro e alimentos", "Agri & food"],
      segs: ["Agricultura", "Carnes e Derivados", "Açúcar e Álcool", "Alimentos Diversos", "Grãos e Derivados", "Laticínios", "Agricultura (Açúcar, Álcool e Cana)"] },
    { id: "varejo", nome: ["Varejo e consumo", "Retail and consumer"], curto: ["Varejo e consumo", "Retail & consumer"],
      segs: ["Produtos Diversos", "Tecidos, Vestuário e Calçados", "Eletrodomésticos", "Calçados", "Alimentos", "Cervejas e Refrigerantes", "Produtos de Uso Pessoal", "Produtos de Limpeza", "Vestuário", "Acessórios", "Atividades Esportivas", "Viagens e Turismo", "Hotelaria", "Restaurantes e Similares", "Utensílios Domésticos", "Bicicletas", "Brinquedos e Jogos", "Produção de Eventos e Shows", "Bebidas", "Comércio (Atacado e Varejo)", "Têxtil e Vestuário"] },
    { id: "incorporacao", nome: ["Incorporação e construção", "Homebuilders and construction"], curto: ["Construção", "Homebuilders"],
      segs: ["Incorporações", "Construção Pesada", "Engenharia Consultiva", "Construção Civil, Mat. Constr. e Decoração"] },
    { id: "renda", nome: ["Shoppings e renda imobiliária", "Malls and property income"], curto: ["Shoppings e renda", "Malls & property"],
      segs: ["Exploração de Imóveis", "Intermediação Imobiliária"] },
    { id: "industria", nome: ["Indústria e bens de capital", "Industrials and capital goods"], curto: ["Indústria", "Industrials"],
      segs: ["Material Rodoviário", "Máq. e Equip. Industriais", "Máquinas e Equipamentos Industriais", "Máq. e Equip. Construção e Agrícolas", "Motores, Compressores e Outros", "Automóveis e Motocicletas", "Material Aeronáutico e de Defesa", "Material Ferroviário", "Armas e Munições", "Serviços Diversos", "Madeira", "Produtos para Construção", "Equipamentos Elétricos", "Máquinas, Equipamentos, Veículos e Peças", "Máqs., Equip., Veíc. e Peças"] },
    { id: "transporte", nome: ["Transporte, logística e concessões", "Transport, logistics and concessions"], curto: ["Transporte", "Transport"],
      segs: ["Exploração de Rodovias", "Aluguel de carros", "Transporte Rodoviário", "Transporte Aéreo", "Transporte Ferroviário", "Transporte Hidroviário", "Serviços de Apoio e Armazenagem", "Serviços Transporte e Logística"] },
    { id: "saude", nome: ["Saúde", "Healthcare"], curto: ["Saúde", "Healthcare"],
      segs: ["Serv.Méd.Hospit..Análises e Diagnósticos", "Serv. Méd. Hospit., Análises e Diagnósticos", "Medicamentos e Outros Produtos", "Equipamentos", "Serviços médicos", "Farmacêutico e Higiene"] },
    { id: "educacao", nome: ["Educação", "Education"], curto: ["Educação", "Education"],
      segs: ["Serviços Educacionais", "Educação"] },
    { id: "tecnologia", nome: ["Tecnologia", "Technology"], curto: ["Tecnologia", "Technology"],
      segs: ["Programas e Serviços", "Computadores e Equipamentos", "Comunicação e Informática"] },
    { id: "telecom", nome: ["Telecomunicações", "Telecommunications"], curto: ["Telecom", "Telecom"],
      segs: ["Telecomunicações"] },
    { id: "outros", nome: ["Holdings e outros", "Holdings and others"], curto: ["Outros", "Other"],
      segs: ["Holdings Diversificadas"] }
  ];
  // holdings cujo negócio principal tem grupo claro, pela raiz do ticker
  var POR_RAIZ = { ITSA: "financeiro", SIMH: "transporte" };

  function normaliza(s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  var POR_ID = {}, POR_SEGMENTO = {};
  GRUPOS.forEach(function (g) {
    POR_ID[g.id] = g;
    g.segs.forEach(function (s) { POR_SEGMENTO[normaliza(s)] = g; });
  });

  /** segmento da B3 da empresa; sem ele, o setor da CVM */
  function segmentoDe(e) { return e.setor_b3 ? e.setor_b3.pt : e.setor.replace(/^Emp\. Adm\. Part\. ?- ?/, ""); }
  /** grupo da empresa: { id, nome: [pt, en], curto: [pt, en], segs } */
  function grupoDe(e) {
    var raiz = POR_RAIZ[(e.ticker || "").slice(0, 4)];
    if (raiz) return POR_ID[raiz];
    return POR_SEGMENTO[normaliza(segmentoDe(e))] || POR_ID.outros;
  }

  window.RealTermsSetores = { GRUPOS: GRUPOS, POR_ID: POR_ID, grupoDe: grupoDe, segmentoDe: segmentoDe, normaliza: normaliza };
})();
