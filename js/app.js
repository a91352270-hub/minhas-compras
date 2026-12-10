/* ==========================================================
   Minhas Compras — app.js
   Organização:
   1. Configurações
   2. Elementos da tela
   3. Utilidades (valores, moeda)
   4. Armazenamento (localStorage)
   5. Estado do aplicativo
   6. Indicador de orçamento (topo)
   7. Lista de produtos (desenho, edição, ações)
   8. Formulários (orçamento e novo produto)
   9. Compartilhar e limpar a lista
   10. Instalação PWA e Service Worker
   11. Início
   ========================================================== */
"use strict";

/* ---------- 1. CONFIGURAÇÕES ---------- */

// Chaves do localStorage. NÃO altere: são elas que guardam os dados já salvos.
const CHAVE_ITENS = "minhas-compras-v1";
const CHAVE_ORCAMENTO = "minhas-compras-limite-v1";

const PERCENTUAL_ALERTA = 80;     // a partir de 80% do orçamento o topo fica laranja
const MAX_VALOR = 9999999.99;     // maior preço/orçamento aceito
const MAX_QTD = 9999;             // maior quantidade aceita

const COR_VERDE = "#16a34a";
const COR_LARANJA = "#d97706";
const COR_VERMELHO = "#dc2626";

/* ---------- 2. ELEMENTOS DA TELA ---------- */

const $ = (id) => document.getElementById(id);

const el = {
  cabecalho: $("cabecalho"),
  total: $("total"),
  orcamentoInfo: $("orcamentoInfo"),
  barra: $("barra"),
  barraPreench: $("barraPreench"),
  percentual: $("percentual"),
  metaTema: $("metaTema"),
  btnInstalar: $("btnInstalar"),

  formOrcamento: $("formOrcamento"),
  campoOrcamento: $("orcamento"),

  formProduto: $("formProduto"),
  campoNome: $("nome"),
  campoPreco: $("preco"),
  campoQtd: $("qtd"),

  resumo: $("resumo"),
  lista: $("lista"),
  vazio: $("vazio"),
  acoesLista: $("acoesLista"),
  btnCompartilhar: $("btnCompartilhar"),
  btnRemoverComprados: $("btnRemoverComprados"),
  btnLimpar: $("btnLimpar")
};

/* ---------- 3. UTILIDADES ---------- */

// Formata um número como moeda brasileira: 5.9 -> "R$ 5,90"
function reais(valor) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Trabalhamos em centavos nas contas para evitar erros de arredondamento
function emCentavos(valor) {
  return Math.round(valor * 100);
}

// Número para o campo de texto: 5.9 -> "5,90"
function paraCampo(valor) {
  return valor.toFixed(2).replace(".", ",");
}

// Lê um valor digitado. Aceita "5,90", "5.90", "1.250,50" e "R$ 5,90".
// Retorna o número ou null se for inválido.
function lerValor(texto) {
  let t = String(texto).trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (t === "") return null;

  if (t.includes(",")) {
    // Vírgula é o separador decimal; pontos são separadores de milhar
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    // "1.250" é mil duzentos e cinquenta
    t = t.replace(/\./g, "");
  }
  // Caso contrário "5.90" já está em formato decimal

  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const numero = parseFloat(t);
  return Number.isFinite(numero) && numero <= MAX_VALOR ? numero : null;
}

// Lê uma quantidade (número inteiro de 1 até MAX_QTD) ou retorna null
function lerQuantidade(texto) {
  const numero = Number(texto);
  return Number.isInteger(numero) && numero >= 1 && numero <= MAX_QTD ? numero : null;
}

// Cria um elemento HTML com classe e texto (o texto nunca é interpretado como HTML)
function criar(tag, classe, texto) {
  const elemento = document.createElement(tag);
  if (classe) elemento.className = classe;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

/* ---------- 4. ARMAZENAMENTO ---------- */

let avisouErroGravacao = false;

function lerStorage(chave) {
  try {
    return localStorage.getItem(chave);
  } catch (e) {
    return null;
  }
}

function gravarStorage(chave, valor) {
  try {
    if (valor === null) {
      localStorage.removeItem(chave);
    } else {
      localStorage.setItem(chave, valor);
    }
  } catch (e) {
    if (!avisouErroGravacao) {
      avisouErroGravacao = true;
      alert("Não foi possível salvar os dados neste aparelho.");
    }
  }
}

// Carrega os produtos salvos e corrige dados incompletos, sem perder nada
function carregarItens() {
  try {
    const dados = JSON.parse(lerStorage(CHAVE_ITENS));
    if (!Array.isArray(dados)) return [];

    const idsUsados = new Set();
    return dados
      .filter((i) => i && typeof i === "object")
      .map((i) => {
        let id = Number(i.id);
        if (!Number.isFinite(id) || idsUsados.has(id)) {
          id = Date.now();
          while (idsUsados.has(id)) id++;
        }
        idsUsados.add(id);

        const preco = Number(i.preco);
        const qtd = parseInt(i.qtd, 10);
        return {
          id: id,
          nome: String(i.nome === undefined || i.nome === null ? "Produto" : i.nome),
          preco: Number.isFinite(preco) && preco >= 0 ? preco : 0,
          qtd: qtd >= 1 ? qtd : 1,
          comprado: i.comprado === true
        };
      });
  } catch (e) {
    return [];
  }
}

function salvarItens() {
  gravarStorage(CHAVE_ITENS, JSON.stringify(itens));
}

function carregarOrcamento() {
  const valor = parseFloat(lerStorage(CHAVE_ORCAMENTO));
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

function salvarOrcamento() {
  gravarStorage(CHAVE_ORCAMENTO, orcamento === null ? null : String(orcamento));
}

/* ---------- 5. ESTADO DO APLICATIVO ---------- */

let itens = carregarItens();            // lista de produtos
let orcamento = carregarOrcamento();    // número ou null (sem orçamento)
let editandoId = null;                  // id do produto em edição (ou null)

// Soma de todos os produtos, em centavos
function totalEmCentavos() {
  return itens.reduce((soma, i) => soma + emCentavos(i.preco) * i.qtd, 0);
}

/* ---------- 6. INDICADOR DE ORÇAMENTO (TOPO) ---------- */

// Atualiza total, cor do topo, mensagem, barra e percentual
function atualizarTopo() {
  const t = totalEmCentavos();
  el.total.textContent = reais(t / 100);

  el.cabecalho.classList.remove("estado-alerta", "estado-estourou");
  let cor = COR_VERDE;

  if (orcamento === null) {
    // Sem orçamento: orienta o usuário a cadastrar um
    el.orcamentoInfo.textContent = "Defina seu orçamento abaixo para acompanhar seus gastos.";
    el.barra.hidden = true;
    el.percentual.hidden = true;
  } else {
    const o = emCentavos(orcamento);
    const diferenca = Math.abs(o - t) / 100;
    const usado = (t / o) * 100;

    el.barra.hidden = false;
    el.percentual.hidden = false;
    el.barraPreench.style.width = Math.min(100, usado) + "%";
    el.barra.setAttribute("aria-valuenow", String(Math.min(100, Math.floor(usado))));
    el.percentual.textContent = Math.floor(usado) + "% do orçamento utilizado";

    if (t > o) {
      // VERMELHO: acima de 100%
      el.cabecalho.classList.add("estado-estourou");
      cor = COR_VERMELHO;
      el.orcamentoInfo.textContent = "Orçamento ultrapassado em " + reais(diferenca);
    } else if (t * 100 >= o * PERCENTUAL_ALERTA) {
      // LARANJA: de 80% até 100%
      el.cabecalho.classList.add("estado-alerta");
      cor = COR_LARANJA;
      el.orcamentoInfo.textContent =
        "Atenção: restam " + reais(diferenca) + " do orçamento de " + reais(orcamento);
    } else {
      // VERDE: abaixo de 80%
      el.orcamentoInfo.textContent =
        "Restam " + reais(diferenca) + " do orçamento de " + reais(orcamento);
    }
  }

  // Cor da barra de status do Android
  el.metaTema.setAttribute("content", cor);
}

/* ---------- 7. LISTA DE PRODUTOS ---------- */

// Redesenha toda a tela. Chamada sempre que algo muda.
function renderizar() {
  el.lista.textContent = "";
  itens.forEach((item) => {
    el.lista.appendChild(item.id === editandoId ? criarCartaoEdicao(item) : criarCartaoItem(item));
  });

  const temItens = itens.length > 0;
  const comprados = itens.filter((i) => i.comprado).length;

  el.vazio.hidden = temItens;
  el.acoesLista.hidden = !temItens;
  el.resumo.hidden = !temItens;
  el.resumo.textContent =
    comprados + " de " + itens.length + (itens.length === 1 ? " item comprado" : " itens comprados");

  atualizarTopo();
}

// Cartão normal de um produto
function criarCartaoItem(item) {
  const li = criar("li", "item" + (item.comprado ? " comprado" : ""));

  const btnCheck = criar("button", "btn-check", item.comprado ? "✓" : "");
  btnCheck.type = "button";
  btnCheck.setAttribute("aria-label", item.comprado ? "Desmarcar como comprado" : "Marcar como comprado");
  btnCheck.addEventListener("click", () => alternarComprado(item.id));

  const info = criar("div", "info");
  info.append(
    criar("div", "nome", item.nome),
    criar("div", "detalhe", item.qtd + " × " + reais(item.preco)),
    criar("div", "subtotal", reais((emCentavos(item.preco) * item.qtd) / 100))
  );

  const btnEdit = criar("button", "btn-edit", "✏️");
  btnEdit.type = "button";
  btnEdit.setAttribute("aria-label", "Editar preço e quantidade");
  btnEdit.addEventListener("click", () => iniciarEdicao(item.id));

  const btnDel = criar("button", "btn-del", "🗑");
  btnDel.type = "button";
  btnDel.setAttribute("aria-label", "Excluir produto");
  btnDel.addEventListener("click", () => excluirItem(item.id));

  const acoes = criar("div", "acoes");
  acoes.append(btnEdit, btnDel);

  li.append(btnCheck, info, acoes);
  return li;
}

// Cartão de edição (preço e quantidade)
function criarCartaoEdicao(item) {
  const li = criar("li", "item editando");
  const form = criar("form", "editar");
  form.setAttribute("autocomplete", "off");

  const titulo = criar("div", "nome", "Editar: " + item.nome);

  const campoPreco = criar("input");
  campoPreco.id = "edPreco";
  campoPreco.type = "text";
  campoPreco.setAttribute("inputmode", "decimal");
  campoPreco.value = paraCampo(item.preco);
  const rotuloPreco = criar("label", "", "Preço (R$)");
  rotuloPreco.htmlFor = "edPreco";
  const blocoPreco = criar("div");
  blocoPreco.append(rotuloPreco, campoPreco);

  const campoQtd = criar("input");
  campoQtd.id = "edQtd";
  campoQtd.type = "number";
  campoQtd.setAttribute("inputmode", "numeric");
  campoQtd.min = "1";
  campoQtd.max = String(MAX_QTD);
  campoQtd.step = "1";
  campoQtd.value = String(item.qtd);
  const rotuloQtd = criar("label", "", "Quantidade");
  rotuloQtd.htmlFor = "edQtd";
  const blocoQtd = criar("div");
  blocoQtd.append(rotuloQtd, campoQtd);

  const campos = criar("div", "linha");
  campos.append(blocoPreco, blocoQtd);

  const btnCancelar = criar("button", "btn btn-sec", "Cancelar");
  btnCancelar.type = "button";
  btnCancelar.addEventListener("click", cancelarEdicao);
  const btnSalvar = criar("button", "btn btn-primario", "Salvar");
  btnSalvar.type = "submit";
  const botoes = criar("div", "linha");
  botoes.append(btnCancelar, btnSalvar);

  form.append(titulo, campos, botoes);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    salvarEdicao(item.id, campoPreco.value, campoQtd.value);
  });

  li.appendChild(form);
  return li;
}

function alternarComprado(id) {
  const item = itens.find((i) => i.id === id);
  if (!item) return;
  item.comprado = !item.comprado;
  salvarItens();
  renderizar();
}

function excluirItem(id) {
  const item = itens.find((i) => i.id === id);
  if (!item) return;
  if (!confirm('Excluir "' + item.nome + '"?')) return;
  if (editandoId === id) editandoId = null;
  itens = itens.filter((i) => i.id !== id);
  salvarItens();
  renderizar();
}

function iniciarEdicao(id) {
  editandoId = id;
  renderizar();
  const campo = $("edPreco");
  if (campo) {
    campo.focus();
    campo.select();
    campo.scrollIntoView({ block: "center" });
  }
}

function cancelarEdicao() {
  editandoId = null;
  renderizar();
}

function salvarEdicao(id, textoPreco, textoQtd) {
  const item = itens.find((i) => i.id === id);
  if (!item) return;

  const preco = lerValor(textoPreco);
  const qtd = lerQuantidade(textoQtd);
  if (preco === null) { alert("Digite um preço válido. Ex.: 5,90"); return; }
  if (qtd === null) { alert("A quantidade deve ser um número inteiro de 1 a " + MAX_QTD + "."); return; }

  item.preco = preco;
  item.qtd = qtd;
  editandoId = null;
  salvarItens();
  renderizar();   // atualiza subtotal, total, cor, valores e barra
}

/* ---------- 8. FORMULÁRIOS ---------- */

// Definir ou remover o orçamento
el.formOrcamento.addEventListener("submit", (e) => {
  e.preventDefault();
  const texto = el.campoOrcamento.value.trim();

  if (texto === "") {
    orcamento = null;                       // campo vazio remove o orçamento
  } else {
    const valor = lerValor(texto);
    if (valor === null || valor <= 0) {
      alert("Digite um orçamento válido. Ex.: 300,00");
      return;
    }
    orcamento = valor;
    el.campoOrcamento.value = paraCampo(valor);
  }

  salvarOrcamento();
  atualizarTopo();
  el.campoOrcamento.blur();
});

// Adicionar produto
el.formProduto.addEventListener("submit", (e) => {
  e.preventDefault();
  const nome = el.campoNome.value.trim();
  const preco = lerValor(el.campoPreco.value);
  const qtd = lerQuantidade(el.campoQtd.value);

  if (!nome) { alert("Digite o nome do produto."); return; }
  if (preco === null) { alert("Digite um preço válido. Ex.: 5,90"); return; }
  if (qtd === null) { alert("A quantidade deve ser um número inteiro de 1 a " + MAX_QTD + "."); return; }

  let id = Date.now();
  while (itens.some((i) => i.id === id)) id++;

  itens.push({ id: id, nome: nome, preco: preco, qtd: qtd, comprado: false });
  salvarItens();
  renderizar();

  el.formProduto.reset();
  el.campoQtd.value = 1;
  el.campoNome.focus();
});

/* ---------- 9. COMPARTILHAR E LIMPAR ---------- */

// Monta a lista em texto simples para enviar por WhatsApp e outros apps
function montarTextoLista() {
  const linhas = ["🛒 Minhas Compras", ""];
  itens.forEach((i) => {
    const subtotal = (emCentavos(i.preco) * i.qtd) / 100;
    linhas.push(
      (i.comprado ? "✅ " : "⬜ ") + i.nome + " — " + i.qtd + " × " + reais(i.preco) + " = " + reais(subtotal)
    );
  });
  linhas.push("", "Total: " + reais(totalEmCentavos() / 100));
  if (orcamento !== null) linhas.push("Orçamento: " + reais(orcamento));
  return linhas.join("\n");
}

async function compartilharLista() {
  if (itens.length === 0) return;
  const texto = montarTextoLista();

  // Menu de compartilhar do Android, quando disponível
  if (navigator.share) {
    try {
      await navigator.share({ title: "Minhas Compras", text: texto });
      return;
    } catch (erro) {
      if (erro && erro.name === "AbortError") return;   // o usuário cancelou
    }
  }
  // Alternativa: abre o WhatsApp com o texto pronto
  window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
}

function removerComprados() {
  const quantidade = itens.filter((i) => i.comprado).length;
  if (quantidade === 0) {
    alert("Nenhum produto foi marcado como comprado.");
    return;
  }
  const texto = quantidade === 1 ? "1 produto comprado" : quantidade + " produtos comprados";
  if (!confirm("Remover " + texto + " da lista?")) return;

  itens = itens.filter((i) => !i.comprado);
  if (!itens.some((i) => i.id === editandoId)) editandoId = null;
  salvarItens();
  renderizar();
}

function limparLista() {
  if (!confirm("Apagar TODOS os produtos da lista? O orçamento será mantido.")) return;
  itens = [];
  editandoId = null;
  salvarItens();
  renderizar();
}

el.btnCompartilhar.addEventListener("click", compartilharLista);
el.btnRemoverComprados.addEventListener("click", removerComprados);
el.btnLimpar.addEventListener("click", limparLista);

/* ---------- 10. INSTALAÇÃO PWA E SERVICE WORKER ---------- */

// O Chrome avisa quando o app pode ser instalado; mostramos o botão "Instalar"
let eventoInstalacao = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  eventoInstalacao = e;
  el.btnInstalar.hidden = false;
});

el.btnInstalar.addEventListener("click", async () => {
  if (!eventoInstalacao) return;
  eventoInstalacao.prompt();
  await eventoInstalacao.userChoice;
  eventoInstalacao = null;
  el.btnInstalar.hidden = true;
});

window.addEventListener("appinstalled", () => {
  eventoInstalacao = null;
  el.btnInstalar.hidden = true;
});

// Service Worker: permite abrir o app mesmo sem internet
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((erro) => {
      console.log("Service Worker não registrado:", erro);
    });
  });
}

/* ---------- 11. INÍCIO ---------- */

if (orcamento !== null) el.campoOrcamento.value = paraCampo(orcamento);
renderizar();
