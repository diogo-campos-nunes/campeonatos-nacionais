(function () {
  "use strict";

  const C = window.CONFIG;
  const $ = (sel, el = document) => el.querySelector(sel);
  const SERIES = ["A", "B", "C", "D", "E", "F", "G", "H"];
  // Modo embutido noutro site (?tema=jovenspromessas): cores e letras desse site, sem o nosso topo,
  // e a altura comunicada à página de fora para a caixa (iframe) crescer com o conteúdo.
  const TEMA = new URLSearchParams(location.search).get("tema") === "jovenspromessas" ? "jovenspromessas" : null;
  const EMBUTIDO = !!TEMA && window.parent !== window;
  if (TEMA) {
    document.documentElement.classList.add("tema-" + TEMA);
    const f = document.getElementById("folhaTema");
    if (f) f.href = f.href.replace("editorial.css", TEMA + ".css");
  }
  if (EMBUTIDO) document.documentElement.classList.add("embutido");
  // Paleta terrosa a condizer com o tema Editorial (terracota, ardósia, azeitona, ferrugem…); no Jovens Promessas, verdes e vermelho
  const PALETA = TEMA ? ["#1d932b", "#2b2b2b", "#dd3333", "#13691e", "#5a5a5a", "#3f8f4a", "#b02626", "#4a4a4a"]
    : ["#b4532a", "#4d6470", "#8a7a35", "#9c5236", "#5e5566", "#46685e", "#a0692c", "#5a5040"];
  function avisarFora(msg) { if (EMBUTIDO) try { window.parent.postMessage(Object.assign({ campeonatosnacionais: true }, msg), "*"); } catch (e) {} }
  if (EMBUTIDO) {
    const enviar = () => avisarFora({ altura: Math.ceil(document.documentElement.getBoundingClientRect().height) });
    window.addEventListener("load", enviar);
    if (window.ResizeObserver) new ResizeObserver(enviar).observe(document.documentElement); else setInterval(enviar, 1000);
  }
  const subir = () => (EMBUTIDO ? avisarFora({ topo: true }) : window.scrollTo({ top: 0 }));

  const state = {
    compId: C.competicoes[0].id,
    dados: {},        // compId -> { escalao, epoca, equipas: [], fases? }
    fase: "regular",  // regular | playoff | manutencao | apuramento
    vencedores: null, // play-off: os 2 clubes que passam (escolhidos no site)
  };

  const FASES = [
    { id: "regular", nome: "Fase regular" },
    { id: "playoff", nome: "Play-off" },
    { id: "manutencao", nome: "Manutenção" },
    { id: "apuramento", nome: "Apuramento" },
  ];

  const comp = (id = state.compId) => C.competicoes.find((c) => c.id === id);
  const unico = (arr) => arr.filter((v, i) => arr.indexOf(v) === i);

  // ---------------------------------------------------------
  // Carregamento de dados (ficheiro JSON)
  // ---------------------------------------------------------
  async function carregar(id) {
    const resp = await fetch(comp(id).ficheiro + "?v=" + new Date().getTime());
    if (!resp.ok) throw new Error("Não foi possível ler " + comp(id).ficheiro);
    const json = await resp.json();
    state.dados[id] = json;
    return json;
  }

  // ---------------------------------------------------------
  // Cálculo das séries (regra geográfica: Norte → Sul, N séries de T)
  // ---------------------------------------------------------
  function ordenar(equipas) {
    return [...equipas].sort((a, b) => b.latitude - a.latitude);
  }

  // Move uma equipa B da série `de` para a série `para` (adjacente), trocando-a
  // por uma equipa não-B. Escolhe sempre a B mais próxima da fronteira entre as
  // duas séries, para que o ajuste seja geograficamente mínimo. Devolve true se
  // a troca foi feita.
  function moverB(bandas, de, para, reord) {
    let bi, ni;
    if (para > de) {
      // empurrar para Sul: a B mais a sul de `de` <-> a não-B mais a norte de `para`
      bi = -1; for (let k = bandas[de].length - 1; k >= 0; k--) if (bandas[de][k].equipaB) { bi = k; break; }
      ni = bandas[para].findIndex((e) => !e.equipaB);
    } else {
      // puxar para Norte: a B mais a norte de `de` <-> a não-B mais a sul de `para`
      bi = bandas[de].findIndex((e) => e.equipaB);
      ni = -1; for (let k = bandas[para].length - 1; k >= 0; k--) if (!bandas[para][k].equipaB) { ni = k; break; }
    }
    if (bi < 0 || ni < 0) return false;
    const tmp = bandas[de][bi]; bandas[de][bi] = bandas[para][ni]; bandas[para][ni] = tmp;
    reord(bandas[de]); reord(bandas[para]);
    return true;
  }

  function calcularSeries(equipas, formato) {
    const ordenadas = ordenar(equipas);
    const nS = formato.numSeries, t = formato.tamanhoSerie;
    const nomes = formato.nomesSeries || SERIES.slice(0, nS);

    // Corte geográfico puro (latitude N->S). É o comportamento base de todas as
    // competições: as equipas B ficam onde a geografia as coloca.
    const bandas = nomes.map((_, i) => ordenadas.slice(i * t, (i + 1) * t).slice());
    const extra = ordenadas.slice(nS * t);

    const reord = (b) => b.sort((a, c) => c.latitude - a.latitude);
    const cnt = () => bandas.map((b) => b.filter((e) => e.equipaB).length);

    // Reajuste das equipas B (só nas competições com regra, ex.: 2ª Div Sub-15 e
    // Sub-17 -> { min: 1, max: 3 }). O regulamento manda distribuí-las pela
    // ordem norte-sul e reajustar para garantir um mínimo e um máximo por série.
    if (formato.regraB && (formato.regraB.min != null || formato.regraB.max != null)) {
      const minB = formato.regraB.min != null ? formato.regraB.min : 0;
      const maxB = formato.regraB.max != null ? formato.regraB.max : Infinity;
      let guard = 0;
      while (guard++ < 1000) {
        let changed = false;
        // 1) Excessos: série acima do máximo empurra a B excedente para o
        //    vizinho com menos B (desempate para Sul).
        cnt().forEach((v, i) => {
          if (v <= maxB) return;
          const dest = [i + 1, i - 1]
            .filter((j) => j >= 0 && j < nS && cnt()[j] < maxB)
            .sort((a, b) => cnt()[a] - cnt()[b] || a - b)[0];
          if (dest != null && moverB(bandas, i, dest, reord)) changed = true;
        });
        // 2) Défices: série abaixo do mínimo puxa uma B do vizinho com mais B
        //    (best-effort — pode ser impossível se não houver B suficientes).
        cnt().forEach((v, i) => {
          if (v >= minB) return;
          const orig = [i + 1, i - 1]
            .filter((j) => j >= 0 && j < nS && cnt()[j] > minB)
            .sort((a, b) => cnt()[b] - cnt()[a] || a - b)[0];
          if (orig != null && moverB(bandas, orig, i, reord)) changed = true;
        });
        if (!changed) break;
      }
    }

    const out = {};
    nomes.forEach((n, i) => { out[n] = reord(bandas[i]); });
    return { out, extra, nomes };
  }

  function cabecalhoSerie(nome, idx) {
    const titulo = nome.length <= 2 ? `SÉRIE ${nome}` : nome;
    return `<h2 style="background:${PALETA[idx % PALETA.length]}">${titulo}</h2>`;
  }

  // ---------------------------------------------------------
  // Render — vista pública
  // ---------------------------------------------------------
  // Visitas (GoatCounter, sem cookies): uma por prova/fase/calendário de clube, ex. /2a-sub15/apuramento/calendario/boavista
  function contar(tentativa = 0) {
    const c = comp(); if (!c) return;
    const fase = c.fases && state.fase !== "regular" ? state.fase : "regular";
    const cal = temCalendario();
    const caminho = (TEMA ? "/" + TEMA : "") + `/${c.id}/${fase}` + (cal ? "/calendario" + (state.clube ? "/" + slug(state.clube) : "") : "");
    if (caminho === state.ultimaVisita) return;
    const gc = window.goatcounter;
    if (!gc || !gc.count) { if (tentativa < 20) setTimeout(() => contar(tentativa + 1), 500); return; }
    state.ultimaVisita = caminho;
    const nomeF = (FASES.find((f) => f.id === fase) || {}).nome || fase;
    gc.count({ path: caminho, title: `${TEMA ? "[Jovens Promessas] " : ""}${c.escalao} ${c.divisao} · ${nomeF}${cal ? " · Calendário" + (state.clube ? " · " + state.clube : "") : ""}` });
  }

  // há calendário a mostrar? (prova com calendário, no Apuramento ou na Manutenção, com o botão ligado)
  function temCalendario() {
    const c = comp(), d = state.dados[state.compId];
    return !!(state.verCal && c && c.fases && c.fases.calendario && d && d.fases && d.fases.calendario && (state.fase === "apuramento" || state.fase === "manutencao"));
  }
  // o endereço acompanha sempre o que se está a ver (para recarregar ou partilhar)
  function atualizarUrl() {
    const c = comp(); if (!c) return;
    const q = new URLSearchParams(); if (TEMA) q.set("tema", TEMA); q.set("comp", c.id);
    if (c.fases && state.fase !== "regular") q.set("fase", state.fase);
    if (temCalendario()) { q.set("ver", "calendario"); if (state.clube) q.set("clube", state.clube); }
    const novo = "?" + q.toString();
    if (location.search !== novo) history.replaceState(null, "", novo);
  }

  function renderVista() {
    setTimeout(() => { atualizarUrl(); contar(); }, 0);
    const c = comp();
    const d = state.dados[state.compId];
    const vista = $("#vista");
    const avisos = $("#avisos");
    avisos.innerHTML = "";
    vista.innerHTML = "";
    $("#campoPlayoff").hidden = true;
    $("#faixaProvisorio").innerHTML = "";

    if (c.fases && d.fases && state.fase !== "regular") { renderFase(c, d); posFase(d); return; }

    const exp = $("#explicacao");
    if (c.formato.tipo === "geografico") {
      const f = c.formato;
      exp.innerHTML = `As equipas são ordenadas de <strong>Norte para Sul</strong> pela latitude e divididas em
        <strong>${f.numSeries} séries de ${f.tamanhoSerie}</strong>. A latitude de cada equipa é mostrada para qualquer pessoa poder verificar a ordenação.`;
    } else {
      exp.innerHTML = `Lista de equipas ordenada de <strong>Norte para Sul</strong> pela latitude.`;
    }

    if (d.equipas.length === 0) {
      avisos.innerHTML = `<div class="aviso info">Ainda não há equipas para <strong>${c.divisao} · ${c.escalao}</strong>.</div>`;
      return;
    }

    if (c.formato.tipo !== "geografico") {
      avisos.innerHTML = `<div class="aviso alerta">Formato da <strong>${c.divisao}</strong> ainda por definir. Mostro a lista ordenada de Norte → Sul.</div>`;
      const sec = document.createElement("section");
      sec.className = "serie";
      sec.innerHTML = `<h2 style="background:${PALETA[0]}">${c.divisao} · ${c.escalao} — ${d.equipas.length} equipas</h2>` +
        ordenar(d.equipas).map((e) => linhaHTML(e)).join("");
      vista.appendChild(sec);
      return;
    }

    const esperado = c.formato.numSeries * c.formato.tamanhoSerie;
    if (d.equipas.length !== esperado) {
      avisos.innerHTML = `<div class="aviso alerta">Atenção: ${d.equipas.length} equipas, mas o formato é <strong>${esperado}</strong> (${c.formato.numSeries}×${c.formato.tamanhoSerie}). As séries podem ficar desequilibradas.</div>`;
    }

    const { out, extra, nomes } = calcularSeries(d.equipas, c.formato);

    nomes.forEach((n, idx) => {
      const equipas = out[n];
      if (!equipas || !equipas.length) return;
      const sec = document.createElement("section");
      sec.className = "serie";
      sec.innerHTML = cabecalhoSerie(n, idx) +
        equipas.map((e) => linhaHTML(e)).join("");
      vista.appendChild(sec);
    });

    if (extra.length) {
      const sec = document.createElement("section");
      sec.className = "serie";
      sec.innerHTML = `<h2 style="background:#616161">Fora de série (excedente)</h2>` +
        extra.map((e) => linhaHTML(e)).join("");
      vista.appendChild(sec);
    }
  }

  // ---------------------------------------------------------
  // Fases seguintes (play-off, manutenção, apuramento) — só onde há dados
  // ---------------------------------------------------------
  function renderFase(c, d) {
    const F = d.fases;
    const vista = $("#vista"), exp = $("#explicacao"), avisos = $("#avisos");
    const porNome = {};
    d.equipas.forEach((e) => { porNome[e.nome] = e; });
    // clubes das ilhas só existem nas fases (não na 1.ª fase): também têm emblema no calendário
    ["ilhasDiretas", "playoffIlhas", "playoffContinente"].forEach((k) => (F[k] || []).forEach((x) => { if (x && x.nome && !porNome[x.nome]) porNome[x.nome] = x; }));
    const juntar = (x) => Object.assign({}, porNome[x.nome] || {}, x);

    if (state.verCal && F.calendario && (state.fase === "apuramento" || state.fase === "manutencao")) { renderCalendario(F.calendario, juntar); return; }
    const temPlayoff = !!(c.fases.playoff && F.playoffContinente);
    const todos = temPlayoff ? F.playoffContinente.concat(F.playoffIlhas) : [];
    if (temPlayoff && state.passaUrl) {
      const v = todos.map((x) => x.nome).filter((n) => state.passaUrl.includes(n));
      if (v.length === 2) state.vencedores = v;
      state.passaUrl = null;
    }
    if (temPlayoff && !(state.vencedores && state.vencedores.every((n) => todos.some((x) => x.nome === n))))
      state.vencedores = F.playoffContinente.map((x) => x.nome).slice(0, 2);
    // play-off já em curso: clubes que já passaram (fixos) e que já não podem passar
    const PE = temPlayoff ? F.playoffEstado : null;
    const fixos = PE ? PE.passa : [];
    const candidatos = PE ? todos.map((x) => x.nome).filter((n) => !PE.fora.includes(n) && !fixos.includes(n)) : [];
    if (PE) {
      const escolhido = state.vencedores.find((n) => candidatos.includes(n)) || candidatos[0];
      state.vencedores = fixos.concat([escolhido]).slice(0, 2);
    }
    const ganha = (x) => temPlayoff && state.vencedores.includes(x.nome);
    const passam = temPlayoff ? F.playoffContinente.filter(ganha) : [];   // do continente, vão ao apuramento
    // ilhas: pelo play-off (Sub-15) ou diretamente para o apuramento (Sub-17/19)
    const ilhasPassam = temPlayoff ? F.playoffIlhas.filter(ganha) : (F.ilhasDiretas || []);

    // seletor "quem passa no play-off": na barra de cima, só na manutenção e no apuramento
    const poFinal = !!(PE && PE.final);   // play-off acabado: sem seletor nem aviso
    if (temPlayoff && !poFinal && state.fase !== "playoff") { desenharSeletorPlayoff(todos.map(juntar), fixos, PE ? candidatos : null); $("#campoPlayoff").hidden = false; }

    const secao = (titulo, idx, linhas) => {
      const sec = document.createElement("section");
      sec.className = "serie";
      sec.innerHTML = `<h2 style="background:${PALETA[idx % PALETA.length]}">${titulo}</h2>` + linhas;
      vista.appendChild(sec);
    };
    if (state.fase === "playoff") {
      exp.innerHTML = `Os <strong>2 melhores 3.º classificados</strong> jogam com os representantes da <strong>Madeira</strong> e dos
        <strong>Açores</strong>, numa só volta, em fase concentrada no continente. <strong>Passam 2</strong> ao Apuramento de Campeão.
        Os do continente que não passam vão à manutenção; as ilhas que não passam descem aos regionais.`;
      if (PE) {
        exp.innerHTML += poFinal
          ? `<br><br><strong>Acabou a ${escapar(PE.data)}:</strong> ${escapar(PE.explica)}<br>Resultados: ${escapar(PE.resultados)}.`
          : `<br><br><strong>Ponto de situação a ${escapar(PE.data)}:</strong> ${escapar(PE.explica)}
          <br>Jogos feitos: ${escapar(PE.resultados)}. Falta: ${escapar(PE.falta)}`;
        const ordem = Object.keys(PE.tabela);
        const selo = (n) => PE.passa.includes(n) ? `<small class="selo selo-passou">✓ Passou</small>`
          : PE.fora.includes(n) ? `<small class="selo selo-fora">✕ Eliminado</small>` : `<small class="selo selo-joga">Joga dia 20</small>`;
        const linhas = ordem.map((n) => { const x = todos.find((t) => t.nome === n);
          const h = linhaHTML(juntar(x), PE.tabela[n], selo(n));
          return PE.passa.includes(n) ? h.replace('class="linha', 'class="linha po-passou') : PE.fora.includes(n) ? h.replace('class="linha', 'class="linha po-fora') : h; }).join("");
        secao(poFinal ? "PLAY-OFF · classificação final" : "PLAY-OFF · classificação", 0, linhas);
        return;
      }
      const linhas = F.playoffContinente.map((x) => linhaHTML(juntar(x), x.origem)).join("") +
        F.playoffIlhas.map((x) => linhaHTML(x, x.origem)).join("");
      secao("PLAY-OFF · 4 clubes, passam 2", 0, linhas);
      return;
    }

    // aviso grande quando as fases são uma projeção ("se acabasse hoje")
    // Sub-15 II: o play-off ainda não se jogou, por isso Apuramento e Manutenção dependem dele
    if (temPlayoff && !poFinal && state.fase !== "playoff") {
      $("#faixaProvisorio").innerHTML = PE
        ? `<div class="provisorio menor"><strong>Falta 1 jornada do play-off</strong>
        <span>O Salgueiros já passou. A 2.ª vaga é do Casa Pia ou do Santa Clara (${escapar(PE.falta.replace(/\.$/, ""))}). Escolhe em cima; as séries ajustam-se.</span></div>`
        : `<div class="provisorio menor"><strong>Depende do play-off</strong>
        <span>Escolhe em cima quem passa; as séries ajustam-se.</span></div>`;
    }
    if (F.provisorio) {
      $("#faixaProvisorio").innerHTML = `<div class="provisorio"><strong>Provisório</strong>
        <span>Se a 1.ª fase acabasse hoje. Classificação de ${escapar(F.provisorio)}. Muda a cada jornada.</span>
        <span class="legenda-certo">${state.fase === "apuramento"
          ? `«Já apurados»: já não saem, aconteça o que acontecer. «Ainda em jogo»: estão lá hoje, mas ainda podem perder o lugar.`
          : `<i class="sinal sinal-luta"></i> ainda na luta pelo apuramento${Object.values(F.classificacao || {}).some((k) => k && k.podeMudarSerie) ? ` &nbsp;·&nbsp; <i class="sinal sinal-serie">⇄</i> pode mudar de série` : ""}. Os outros já estão certos aqui.`}</span></div>`;
    }
    const cl = F.classificacao || {};
    // selo "✓ Certo" / "Em aberto" nas fases provisórias
    // Manutenção (provisória): sinais discretos, sem mexer na ordem Norte -> Sul
    const seloManut = (k) => k && k.desistiu ? `<small class="selinho sel-desistiu">vaga vazia</small>`
      : !F.provisorio || !k ? ""
      : !k.certo ? `<i class="sinal sinal-luta" title="Ainda na luta pelo apuramento" aria-label="ainda na luta pelo apuramento"></i>` +
        `<span class="motivo">${escapar(k.motivoLuta || "Ainda se pode apurar.")}</span>`
      : k.podeMudarSerie ? `<i class="sinal sinal-serie" title="Pode mudar de série" aria-label="pode mudar de série">⇄</i>` +
        (k.motivoSerie ? `<span class="motivo">${escapar(k.motivoSerie)}</span>` : "") : "";
    (F.notas || []).forEach((n) => { avisos.innerHTML += `<div class="aviso info">${escapar(n)}</div>`; });

    if (state.fase === "apuramento") {
      exp.innerHTML = F.textoApuramento || (temPlayoff
        ? `<strong>10 clubes</strong> numa só série, a duas voltas: os 8 apurados da fase regular e os 2 que passam
        no play-off. <strong>Os 3 primeiros sobem à I Divisão</strong> (as equipas B não podem subir).`
        : `<strong>10 clubes</strong> numa só série, a duas voltas: os 8 apurados da fase regular e os representantes da
        <strong>Madeira</strong> e dos <strong>Açores</strong>. <strong>Os ${F.sobem || 3} primeiros sobem à I Divisão</strong> (as equipas B não podem subir).`);
      // Apuramento provisório: dois grupos, «Já apurados» e «Ainda em jogo»
      const sub = (t, cls) => `<div class="subgrupo ${cls || ""}">${t}</div>`;
      let linhas;
      if (F.provisorio) {
        const certos = F.apurados.filter((x) => x.certo), jogo = F.apurados.filter((x) => !x.certo);
        linhas = (certos.length ? sub(`Já apurados · ${certos.length}`, "sg-ok") + certos.map((x) => linhaHTML(juntar(x), x.origem)).join("") : "") +
          (jogo.length ? sub(`Ainda em jogo · ${jogo.length} ${jogo.length === 1 ? "lugar" : "lugares"}`, "sg-jogo") +
            jogo.map((x) => linhaHTML(juntar(x), x.origem).replace('class="meta"', 'class="meta meta-jogo"')).join("") : "") +
          (ilhasPassam.length && !temPlayoff ? sub("Madeira e Açores", "") : "");
      } else {
        linhas = F.apurados.map((x) => linhaHTML(juntar(x), x.origem)).join("");
      }
      linhas += passam.map((x) => linhaHTML(juntar(x), "pelo play-off · " + x.origem)).join("");
      linhas += ilhasPassam.map((x) => linhaHTML(x, (temPlayoff ? "pelo play-off · " : "") + x.origem)).join("");
      const total = F.apurados.length + passam.length + ilhasPassam.length;
      secao(`APURAMENTO DE CAMPEÃO · ${total} clubes`, 1, linhas);
      if (F.foraDoApuramento && F.foraDoApuramento.length) {
        avisos.innerHTML += `<div class="aviso info">` + F.foraDoApuramento.map((x) =>
          `<strong>${escapar(x.nome)}</strong> (${escapar(x.origem)}) vai à manutenção.`).join("<br>") + `</div>`;
      }
      return;
    }

    // Manutenção e Descida
    const fora = new Set(F.apurados.map((x) => x.nome).concat(passam.map((x) => x.nome))
      .concat((F.excluidos || []).map((x) => x.nome)));
    const pool = d.equipas.filter((e) => !fora.has(e.nome));
    const f = c.fases.manutencao;
    const metaManut = (e) => {
      const k = cl[e.nome];
      if (!k) return null;
      let t = k.texto;
      if (F.meiosPontos) t += ` · entra com ${Math.ceil(k.pts / 2)} pts`;
      if (f.tipo !== "unica") t += ` · ${Number(e.latitude).toFixed(4)}`;
      return t;
    };

    if (f.tipo === "unica") {           // série única (I Divisão Sub-15 e Sub-17): pela classificação
      const ord = (e) => (cl[e.nome] ? cl[e.nome].ordem : [9, 99]);
      pool.sort((a, b) => ord(a)[0] - ord(b)[0] || ord(a)[1] - ord(b)[1]);
      exp.innerHTML = F.textoManutencao || "";
      secao(`MANUTENÇÃO E DESCIDA · ${pool.length} clubes`, 3, pool.map((e) => linhaHTML(e, metaManut(e), seloManut(cl[e.nome]))).join(""));
      return;
    }

    const { out, nomes } = calcularSeries(pool, f);
    const desist = pool.filter((e) => cl[e.nome] && cl[e.nome].desistiu).map((e) => e.nome);
    const tamanhos = nomes.map((n) => out[n].filter((e) => !desist.includes(e.nome)).length).join(" + ");
    exp.innerHTML = F.textoManutencao || `Os <strong>${pool.length - desist.length} clubes</strong> que não foram ao apuramento${desist.length ? `, mais a vaga do <strong>${escapar(desist.join(", "))}</strong> (desistiu),` : ""} são ordenados de <strong>Norte para Sul</strong>
      pela latitude e divididos em <strong>${f.numSeries} séries</strong> (${tamanhos}).${!desist.length && new Set(nomes.map((n) => out[n].length)).size > 1 ? " A série mais pequena é a mais a sul." : ""}
      ${temPlayoff && !poFinal ? "Os do continente que não passam no play-off também vêm para aqui; as ilhas que não passam descem aos regionais." : ""}
      Jogam a duas voltas. <strong>Descem 18 clubes:</strong> os 3 últimos de cada série e os 3 piores 5.º classificados.`;
    if (!F.textoManutencao) {
      avisos.innerHTML += `<div class="aviso info">Por cada clube das ilhas que suba à I Divisão no Apuramento, desce mais um
      (o pior 5.º classificado seguinte).</div>`;
    }
    nomes.forEach((n, idx) => {
      if (!out[n].length) return;
      const titulo = n.length <= 2 ? `SÉRIE ${n}` : n.toUpperCase();
      const vagas = out[n].filter((e) => cl[e.nome] && cl[e.nome].desistiu).length;
      secao(`${titulo} · ${out[n].length - vagas} clubes${vagas ? " + vaga do desistente" : ""}`, idx, out[n].map((e) => linhaHTML(e, metaManut(e), seloManut(cl[e.nome]))).join(""));
    });
  }

  // Seletor dos 2 que passam no play-off: duas vagas, cada uma com uma lista dos 4 clubes
  // (sem o que já está na outra vaga).
  function desenharSeletorPlayoff(clubes, fixos, candidatos) {
    fixos = fixos || [];
    const grupo = $("#tabsPlayoff");
    grupo.innerHTML = "";
    grupo.className = "grupo-tabs seletor-po";
    [0, 1].forEach((k) => {
      if (k === 1) { const m = document.createElement("span"); m.className = "po-mais"; m.textContent = "+"; grupo.appendChild(m); }
      const atual = clubes.find((x) => x.nome === state.vencedores[k]);
      const outro = state.vencedores[1 - k];
      const v = document.createElement("label");
      v.className = "po-vaga";
      if (fixos.includes(atual.nome)) {         // vaga já decidida: sem lista
        v.classList.add("po-fixa");
        v.innerHTML = `<span class="po-titulo">${k + 1}.ª vaga · <b class="po-ok">✓ já passou</b></span><span class="po-linha">${crestHTML(atual)}` +
          `<span class="po-nome">${escapar(atual.nome)}</span></span>`;
        grupo.appendChild(v);
        return;
      }
      const opcoes = clubes.filter((x) => x.nome !== outro && (!candidatos || candidatos.includes(x.nome)));
      v.innerHTML = `<span class="po-titulo">${k + 1}.ª vaga do play-off</span><span class="po-linha">${crestHTML(atual)}` +
        `<select aria-label="${k + 1}.ª vaga do play-off">${opcoes.map((x) =>
          `<option${x.nome === atual.nome ? " selected" : ""}>${escapar(x.nome)}</option>`).join("")}</select></span>`;
      v.querySelector("select").addEventListener("change", (ev) => {
        const nv = state.vencedores.slice(); nv[k] = ev.target.value;
        state.vencedores = nv; renderVista(); atualizarContador();
      });
      grupo.appendChild(v);
    });
  }

  // ---------------------------------------------------------
  // Calendário (Sub-15 II · Apuramento): todos os jogos ou só os de um clube, com exportação .ics
  // ---------------------------------------------------------
  // Depois de desenhar Apuramento/Manutenção: botão «Equipas | Calendário» e clubes que abrem o seu calendário
  function posFase(d) {
    const F = d.fases;
    if (!F.calendario || !(state.fase === "apuramento" || state.fase === "manutencao")) return;
    const vista = $("#vista");
    const barra = document.createElement("div");
    barra.className = "sub-vista";
    barra.innerHTML = `<div class="seg"><button type="button" data-v="0"${state.verCal ? "" : ' class="ativo"'}>Equipas</button>` +
      `<button type="button" data-v="1"${state.verCal ? ' class="ativo"' : ""}>📅 Calendário</button></div>` +
      (state.verCal ? "" : `<span class="sub-dica">Toca num clube para ver os jogos dele.</span>`);
    vista.prepend(barra);
    barra.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      state.verCal = b.dataset.v === "1"; state.clube = null;
      renderVista();
    }));
    if (!state.verCal) vista.querySelectorAll(".linha[data-nome]").forEach((l) => {
      l.classList.add("clicavel");
      l.addEventListener("click", () => { state.verCal = true; state.clube = l.dataset.nome; renderVista(); subir(); });
    });
  }

  function renderCalendario(CAL, juntar) {
    const vista = $("#vista"), exp = $("#explicacao");
    const clubesDe = (g) => unico(g.jornadas.slice(0, 2).flatMap((j) => j.jogos.flatMap((x) => [x[0], x[1]]))).sort((a, b) => a.localeCompare(b, "pt"));
    if (state.clube) {   // clube de outra fase (ex.: link antigo): muda para a fase certa
      const g = CAL.grupos.find((x) => clubesDe(x).includes(state.clube));
      if (!g) state.clube = null;
      else { const f = g.id === "apuramento" ? "apuramento" : "manutencao"; state.calGrupo = g.id;
        if (f !== state.fase) { state.fase = f; if (state.redesenhar) state.redesenhar(); } }
    }
    const G = CAL.grupos.filter((g) => (g.id === "apuramento") === (state.fase === "apuramento"));
    const grupo = G.find((x) => x.id === state.calGrupo) || G[0];
    state.calGrupo = grupo.id;
    const J = grupo.jornadas, clubes = clubesDe(grupo);
    if (state.clube && !clubes.includes(state.clube)) state.clube = null;
    const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
    const dataTxt = (iso) => { const [a, m, d] = iso.split("-").map(Number); return `${DIAS[new Date(a, m - 1, d).getDay()]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`; };
    const mini = (n) => crestHTML(juntar({ nome: n }));
    const curto = (n) => escapar(n.replace(/ B$/, " B"));
    const tituloG = grupo.id === "apuramento" ? "Apuramento de Campeão" : "Manutenção e Descida" + (grupo.id === "manutencao" ? "" : " · " + grupo.nome);
    exp.innerHTML = `<strong>Calendário da fase final · ${tituloG}</strong>: ${J.length} jornadas, de ${dataTxt(J[0].data)}/2027 a ${dataTxt(J[J.length - 1].data)}/2027.
      São só os jogos que começam em janeiro (a 1.ª fase já acabou). ${CAL.comHoras ? "Datas e horas do zerozero: podem mudar até ao dia do jogo." : /zerozero/.test(CAL.fonte) ? "Datas do zerozero; a hora e o campo saem mais perto do jogo." : "A FPF marca a data de cada jornada; a hora e o campo saem mais perto do jogo."}`;
    const abas = G.length < 2 ? "" : `<div class="cal-grupos">` + G.map((g) => `<button type="button" class="cal-g${g.id === grupo.id ? " ativo" : ""}" data-g="${g.id}">${escapar(g.id === "apuramento" ? "Apuramento" : g.nome)}</button>`).join("") + `</div>`;
    const chips = abas + `<div class="cal-clubes"><button type="button" class="cal-chip${state.clube ? "" : " ativo"}" data-c="">Todos</button>` +
      clubes.map((n) => `<button type="button" class="cal-chip${state.clube === n ? " ativo" : ""}" data-c="${escapar(n)}">${mini(n)}<span>${escapar(n)}</span></button>`).join("") + `</div>`;
    let corpo;
    if (!state.clube) {
      corpo = `<div class="cal-grelha">` + J.map((j) => `<div class="cal-jornada"><div class="cal-cab"><b>${j.j}.ª jornada</b><span>${dataTxt(j.data)}</span></div>` +
        j.jogos.map(([a, b, dt, h]) => `<div class="cal-jogo"><span class="cal-eq cal-casa">${curto(a)}${mini(a)}</span><span class="cal-x${h ? " cal-hora" : ""}">${h ? escapar(h) : "–"}</span><span class="cal-eq">${mini(b)}${curto(b)}</span>` +
          (dt ? `<span class="cal-outro-dia">joga ${dataTxt(dt)}</span>` : "") + `</div>`).join("") +
        `</div>`).join("") + `</div>`;
    } else {
      const n = state.clube;
      const meus = J.map((j) => { const g = j.jogos.find((x) => x[0] === n || x[1] === n); return g ? { j: j.j, data: g[2] || j.data, hora: g[3] || "", casa: g[0] === n, adv: g[0] === n ? g[1] : g[0] } : null; }).filter(Boolean);
      corpo = `<section class="serie cal-meu"><h2 style="background:${PALETA[0]}">${escapar(n)} · ${meus.filter(Boolean).length} jogos</h2>` +
        meus.map((m, i) => {
          const sem = Math.round((new Date(m.data) - new Date(meus[i - 1 < 0 ? 0 : i - 1].data)) / (7 * 864e5)) - 1;
          const pausa = i > 0 && sem > 0 ? `<div class="cal-pausa">${sem === 1 ? "1 semana" : sem + " semanas"} sem jogo</div>` : "";
          return pausa + `<div class="cal-linha"><span class="cal-j">J${m.j}</span><span class="cal-data">${dataTxt(m.data)}${m.hora ? `<small>${escapar(m.hora)}</small>` : ""}</span>
            <span class="cal-lado ${m.casa ? "casa" : "fora"}">${m.casa ? "casa" : "fora"}</span>${mini(m.adv)}<span class="cal-adv">${escapar(m.adv)}</span></div>`;
        }).join("") + `</section>
        <div class="cal-acoes"><a class="cal-botao"${EMBUTIDO ? ' target="_blank" rel="noopener"' : ""} href="calendario/${CAL.prefixo || "sub15-ii"}-${slug(n)}.ics">📅 Pôr os ${meus.length} jogos no meu calendário</a>
        <span class="cal-ajuda">Funciona no iPhone, Android e computador. ${CAL.comHoras ? "Ficam com o dia e a hora de hoje; se mudarem, carrega outra vez aqui." : "Ficam como jogos de dia inteiro; a hora acrescenta-se quando sair."}</span></div>`;
    }
    vista.innerHTML = `<div class="cal-wrap">${chips}${corpo}<p class="cal-fonte">Fonte: ${escapar(CAL.fonte)}.</p></div>`;
    vista.querySelectorAll(".cal-chip").forEach((b) => b.addEventListener("click", () => { state.clube = b.dataset.c || null; renderVista(); }));
    const bot = vista.querySelector(".cal-botao");
    if (bot) bot.addEventListener("click", () => { const gc = window.goatcounter;
      if (gc && gc.count) gc.count({ path: `${TEMA ? TEMA + "/" : ""}exportar-calendario/${state.compId}/${slug(state.clube || "")}`, title: `Exportou calendário: ${state.clube} (${state.compId})`, event: true }); });
    vista.querySelectorAll(".cal-g").forEach((b) => b.addEventListener("click", () => { state.calGrupo = b.dataset.g; state.clube = null; renderVista(); }));
  }

  function linhaHTML(e, metaTexto, extra) {
    const cls = e.equipaB ? "linha eqB" : e.ilhas ? "linha eqIlha" : "linha";
    const nomeMostrar = e.equipaB ? e.nome.replace(/\s+B$/, "") : e.nome;
    const tag = e.equipaB ? `<small class="tag">B</small>` : e.ilhas ? `<small class="tag">•</small>` : "";
    return `<div class="${cls}" data-nome="${escapar(e.nome)}">
      ${crestHTML(e)}
      <span class="nome-wrap"><span class="nome">${escapar(nomeMostrar)}</span>${tag}${extra || ""}</span>
      <span class="meta">${metaTexto != null ? escapar(metaTexto)
        : `${escapar(e.localizacao)} &nbsp;·&nbsp; <span class="lat">${Number(e.latitude).toFixed(4)}</span>`}</span>
    </div>`;
  }

  function escapar(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  // slug do nome do clube -> nome de ficheiro do logótipo (logos/<slug>.png)
  function slug(s) {
    return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  // iniciais para o monograma (fallback quando não há logótipo)
  function iniciais(nome) {
    const palavras = String(nome).split(/[\s-]+/).filter((w) => /[A-Za-zÀ-ÿ0-9]/.test(w));
    if (palavras.length >= 2) return (palavras[0][0] + palavras[1][0]).toUpperCase();
    return String(nome).replace(/[^A-Za-zÀ-ÿ0-9]/g, "").slice(0, 3).toUpperCase();
  }

  function crestHTML(e) {
    if (!e.logo && /^Representante /.test(e.nome)) return `<span class="crest"><span class="crest-mono">${escapar(iniciais(e.nome))}</span></span>`;
    const src = e.logo || ("logos/" + slug(e.nome) + ".png");
    return `<span class="crest"><span class="crest-mono">${escapar(iniciais(e.nome))}</span>` +
      `<img src="${escapar(src)}" alt="" loading="lazy" onerror="this.remove()"></span>`;
  }

  function atualizarContador() {
    const c = comp();
    const d = state.dados[state.compId];
    const nomeFase = c.fases && d.fases && state.fase !== "regular" ? " · " + FASES.find((f) => f.id === state.fase).nome : "";
    $("#contador").textContent = `${c.divisao} · ${c.escalao} ${d.epoca || ""}${nomeFase} · ${d.equipas.length} equipas na fase regular`;
  }

  // ---------------------------------------------------------
  // Navegação por tabs — Escalão / Divisão (dimensões independentes)
  // ---------------------------------------------------------
  function montarTabs(container, valores, ativo, aoEscolher) {
    container.innerHTML = "";
    valores.forEach((v) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tab";
      b.textContent = v;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", v === ativo ? "true" : "false");
      b.addEventListener("click", () => aoEscolher(v));
      container.appendChild(b);
    });
  }

  // ---------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------
  async function mudar() {
    try {
      await carregar(state.compId);
    } catch (err) {
      $("#avisos").innerHTML = `<div class="aviso alerta">Erro ao carregar os dados.<br>
        Se abriste o ficheiro com duplo-clique, usa antes um servidor local:
        <code>python3 -m http.server</code> dentro da pasta <code>site/</code> e abre <code>http://localhost:8000</code>.</div>`;
      $("#vista").innerHTML = "";
      return;
    }
    renderVista();
    atualizarContador();
  }

  function init() {
    $("#titulo").textContent = C.titulo;

    // Links diretos: ?comp=2a-sub15&fase=manutencao&passa=Casa Pia,Nacional (os 2 que passam no play-off)
    const q = new URLSearchParams(location.search);
    if (q.get("comp") && C.competicoes.some((c) => c.id === q.get("comp"))) state.compId = q.get("comp");
    if (FASES.some((f) => f.id === q.get("fase"))) state.fase = q.get("fase");
    if (q.get("fase") === "calendario") { state.fase = "apuramento"; state.verCal = true; }   // links antigos
    if (q.get("ver") === "calendario") state.verCal = true;
    if (q.get("clube")) state.clube = q.get("clube");
    if (q.has("passa")) {
      const lista = q.get("passa").split(",").map((x) => x.trim()).filter(Boolean);
      state.passaUrl = lista;
    }

    const inicial = comp();
    state.escalao = inicial.escalao;
    state.divisao = inicial.divisao;
    const escaloes = unico(C.competicoes.map((c) => c.escalao));
    const divisoes = unico(C.competicoes.map((c) => c.divisao));

    function aplicar() {
      const achada = C.competicoes.find((c) => c.escalao === state.escalao && c.divisao === state.divisao);
      if (achada) state.compId = achada.id;
      state.clube = null;
      desenharTabs();
      mudar();
    }
    function desenharTabs() {
      montarTabs($("#tabsEscalao"), escaloes, state.escalao, (v) => { state.escalao = v; aplicar(); });
      montarTabs($("#tabsDivisao"), divisoes, state.divisao, (v) => { state.divisao = v; aplicar(); });
      const temFases = !!comp().fases;
      const fasesComp = temFases ? FASES.filter((f) => f.id !== "playoff" || comp().fases.playoff) : [];
      $("#campoFase").hidden = !temFases;
      if (!fasesComp.some((f) => f.id === state.fase)) state.fase = "regular";
      const faseAtiva = FASES.find((f) => f.id === state.fase).nome;
      montarTabs($("#tabsFase"), fasesComp.map((f) => f.nome), faseAtiva, (v) => {
        state.fase = FASES.find((f) => f.nome === v).id; state.clube = null; desenharTabs(); renderVista(); atualizarContador();
      });
    }

    state.redesenhar = desenharTabs;
    desenharTabs();
    mudar();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
