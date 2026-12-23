// ============================================================
//  CONFIGURAÇÃO — edita só este ficheiro para ajustar o site
// ============================================================

window.CONFIG = {
  // Título mostrado no topo do site
  titulo: "Campeonatos Nacionais — Séries 2026/27",

  // Site só-leitura (público). A edição dos dados é feita no repositório
  // (alterar os ficheiros em data/ e fazer push) — não há edição no browser.

  // Competições = Divisão × Escalão. Cada uma tem o seu ficheiro de dados e o seu formato.
  //
  //  formato.tipo:
  //    "geografico" -> ordena por latitude (Norte→Sul) e divide em numSeries × tamanhoSerie
  //                    II Divisão: 48 -> 4 séries de 12 | I Divisão: 20 -> 2 séries de 10
  //    "indefinido" -> mostra só a lista ordenada (sem dividir em séries)
  //  formato.nomesSeries (opcional) -> nomes das séries (ex.: ["Norte","Sul"]).
  //                                    Por omissão usa A, B, C, D...
  //  formato.regraB (opcional) -> reajuste das equipas B (FORMATO FPF 2026/27):
  //    omisso        -> geográfico puro (ficam onde a latitude as coloca).
  //                     1ª Divisão (todos) e 2ª Div Sub-19 não têm regra de B.
  //    { min, max }  -> reajuste para garantir mín./máx. equipas B por série.
  //                     2ª Div Sub-15 e Sub-17 -> { min: 1, max: 3 }.
  //
  competicoes: [
    // ---- 1ª Divisão (20 clubes -> 2 séries Norte/Sul de 10; sem equipas B) ----
    { id: "1a-sub15", divisao: "1ª Divisão", escalao: "Sub-15", ficheiro: "data/1a-sub15.json",
      formato: { tipo: "geografico", numSeries: 2, tamanhoSerie: 10, nomesSeries: ["Norte", "Sul"] },
      fases: { playoff: false, manutencao: { tipo: "unica" } } },
    { id: "1a-sub17", divisao: "1ª Divisão", escalao: "Sub-17", ficheiro: "data/1a-sub17.json",
      formato: { tipo: "geografico", numSeries: 2, tamanhoSerie: 10, nomesSeries: ["Norte", "Sul"] },
      fases: { playoff: false, calendario: true, manutencao: { tipo: "unica" } } },
    { id: "1a-sub19", divisao: "1ª Divisão", escalao: "Sub-19", ficheiro: "data/1a-sub19.json",
      formato: { tipo: "geografico", numSeries: 2, tamanhoSerie: 10, nomesSeries: ["Norte", "Sul"] },
      fases: { playoff: false, manutencao: { tipo: "geografico", numSeries: 2, tamanhoSerie: 6, nomesSeries: ["Norte", "Sul"] } } },

    // ---- 2ª Divisão (4 séries de 12) ----
    // Sub-15 e Sub-17: equipas B com mín. 1 / máx. 3 por série (ponto 7 do formato).
    { id: "2a-sub15", divisao: "2ª Divisão", escalao: "Sub-15", ficheiro: "data/2a-sub15.json",
      formato: { tipo: "geografico", numSeries: 4, tamanhoSerie: 12, regraB: { min: 1, max: 3 } },
      // Fases seguintes (formato 26/27): play-off (4 clubes), Apuramento de Campeão (10)
      // e Manutenção e Descida (38-40 clubes -> 5 séries de 8, geográfico puro;
      // a série mais a sul fica com 7 ou 6). Quem foi apurado está em data/2a-sub15.json -> fases.
      fases: { playoff: true, calendario: true, manutencao: { tipo: "geografico", numSeries: 5, tamanhoSerie: 8, nomesSeries: ["1", "2", "3", "4", "5"] } } },
    { id: "2a-sub17", divisao: "2ª Divisão", escalao: "Sub-17", ficheiro: "data/2a-sub17.json",
      formato: { tipo: "geografico", numSeries: 4, tamanhoSerie: 12, regraB: { min: 1, max: 3 } },
      // Sem play-off: Madeira e Açores entram diretamente no Apuramento (formato 26/27, pontos 9 e 18).
      fases: { playoff: false, calendario: true, manutencao: { tipo: "geografico", numSeries: 5, tamanhoSerie: 8, nomesSeries: ["1", "2", "3", "4", "5"] } } },
    // Sub-19: o formato não tem cláusula de equipas B -> geográfico puro.
    { id: "2a-sub19", divisao: "2ª Divisão", escalao: "Sub-19", ficheiro: "data/2a-sub19.json",
      formato: { tipo: "geografico", numSeries: 4, tamanhoSerie: 12 },
      fases: { playoff: false, calendario: true, manutencao: { tipo: "geografico", numSeries: 5, tamanhoSerie: 8 } } }
  ],

  // Tema visual único: Editorial (definido no <link> do index.html: temas/editorial.css).
  temaPorOmissao: "editorial"
};
