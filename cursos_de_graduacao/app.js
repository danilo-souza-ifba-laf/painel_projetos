const source = "https://prosel.ifba.edu.br/cursos/?nivel_formacao=GRADUACAO";
const rows = [
  ["Análise e Desenvolvimento de Sistemas", "Seabra", "Tecnológico", "Noturno"],
  ["Arquitetura e Urbanismo", "Barreiras", "Bacharelado", "Integral"],
  ["Ciência da Computação", "Paulo Afonso", "Bacharelado", "Noturno"],
  ["Computação", "Santo Amaro", "Licenciatura", "Noturno"],
  ["Engenharia Ambiental", "Vitória da Conquista", "Bacharelado", "Integral"],
  ["Engenharia de Alimentos", "Barreiras", "Bacharelado", "Integral"],
  ["Engenharia Mecânica", "Jequié", "Bacharelado", "Integral"],
  ["Física", "Salvador", "Licenciatura", "Noturno"],
  ["Jogos Digitais", "Lauro de Freitas", "Tecnológico", "Matutino"],
  ["Logística", "Juazeiro", "Tecnológico", "Noturno"],
  ["Matemática", "Valença", "Licenciatura", "Noturno"],
  ["Química", "Porto Seguro", "Licenciatura", "Noturno"],
];
const courses = rows.map((r, id) => ({
  id,
  name: r[0],
  campus: r[1],
  degree: r[2],
  shift: r[3],
  annualAuthorizedSeats: null,
  annualAuthorizedSeatsSource: null,
}));
const seatsLabel = (c) =>
  Number.isInteger(c.annualAuthorizedSeats)
    ? c.annualAuthorizedSeats.toLocaleString("pt-BR")
    : "A confirmar";
const $ = (id) => document.getElementById(id);
let favorites = [];
try {
  favorites = JSON.parse(localStorage.getItem("ifba-favorites") || "[]");
  if (!Array.isArray(favorites)) favorites = [];
} catch {}
let selected = [];
const norm = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
[...new Set(courses.map((c) => c.campus))]
  .sort((a, b) => a.localeCompare(b, "pt-BR"))
  .forEach((c) => $("campus").add(new Option(c, c)));
function render() {
  let data = courses.filter(
    (c) =>
      norm(c.name + " " + c.campus).includes(norm($("search").value)) &&
      (!$("campus").value || c.campus === $("campus").value) &&
      (!$("degree").value || c.degree === $("degree").value) &&
      (!$("shift").value || c.shift === $("shift").value) &&
      (!$("favorites").checked || favorites.includes(c.id)),
  );
  data.sort((a, b) =>
    a[$("sort").value].localeCompare(b[$("sort").value], "pt-BR"),
  );
  $("count").innerHTML =
    "<b>" +
    data.length +
    (data.length === 1
      ? " opção</b> encontrada na amostra"
      : " opções</b> encontradas na amostra");
  $("cards").innerHTML =
    data
      .map(
        (c) =>
          `<article class="card"><div class="card-main"><div class="card-top"><span class="badge ${c.degree === "Licenciatura" ? "lic" : c.degree === "Tecnológico" ? "tec" : ""}">${c.degree.toUpperCase()}</span><button class="heart ${favorites.includes(c.id) ? "active" : ""}" data-fav="${c.id}" aria-pressed="${favorites.includes(c.id)}" aria-label="Favoritar ${c.name}, ${c.campus}">${favorites.includes(c.id) ? "♥" : "♡"}</button></div><h3>${c.name}</h3><p class="location">⌖ &nbsp; Campus ${c.campus}</p><div class="meta"><span>◷ &nbsp; ${c.shift}</span><span>▤ &nbsp; Presencial</span></div><div class="annual-seats"><span>Vagas anuais autorizadas</span><strong>${seatsLabel(c)}</strong></div></div><div class="card-bottom"><label><input type="checkbox" data-compare="${c.id}" ${selected.includes(c.id) ? "checked" : ""} aria-label="Comparar ${c.name}, ${c.campus}"> Comparar</label><button class="detail" data-detail="${c.id}">Conheça o curso ↗</button></div></article>`,
      )
      .join("") ||
    '<div class="empty"><h3>Nenhum curso encontrado</h3><p>Tente outro termo ou limpe os filtros.</p><button class="primary" onclick="resetFilters()">Limpar filtros</button></div>';
  $("comparebar").hidden = !selected.length;
  $("selected-count").textContent = selected.length + " de 3 selecionados";
}
function resetFilters() {
  ["search", "campus", "degree", "shift"].forEach((x) => ($(x).value = ""));
  $("favorites").checked = false;
  render();
}
["search", "campus", "degree", "shift", "favorites", "sort"].forEach((x) =>
  $(x).addEventListener("input", render),
);
$("clear").onclick = resetFilters;
$("cards").onclick = (e) => {
  const f = e.target.closest("[data-fav]"),
    d = e.target.closest("[data-detail]");
  if (f) {
    const id = Number(f.dataset.fav);
    favorites = favorites.includes(id)
      ? favorites.filter((i) => i !== id)
      : [...favorites, id];
    try {
      localStorage.setItem("ifba-favorites", JSON.stringify(favorites));
    } catch {}
    render();
  }
  if (d) {
    const c = courses[Number(d.dataset.detail)];
    $("modal-title").textContent = c.name;
    $("modal-body").innerHTML =
      `<p class="green"><b>Campus ${c.campus}</b></p><table><tbody><tr><th>Grau</th><td>${c.degree}</td></tr><tr><th>Turno</th><td>${c.shift}</td></tr><tr><th>Modalidade</th><td>Presencial</td></tr><tr><th>Vagas anuais autorizadas</th><td>${seatsLabel(c)}</td></tr></tbody></table><p>Conheça a matriz curricular, a duração e as possibilidades de atuação no catálogo oficial e na página do campus.</p><p class="seats-note">O quantitativo anual autorizado depende de validação no cadastro regulatório ou ato institucional vigente. Não corresponde necessariamente às vagas ofertadas no Sisu.</p><p><b>Vagas e ingresso:</b> confirme a participação do curso e as condições no edital da seleção vigente.</p><a class="primary" href="${source}" target="_blank" rel="noopener">Abrir catálogo oficial ↗</a>`;
    $("modal").showModal();
  }
};
$("cards").onchange = (e) => {
  if (e.target.dataset.compare !== undefined) {
    const id = Number(e.target.dataset.compare);
    if (e.target.checked) {
      if (selected.length === 3) {
        e.target.checked = false;
        alert(
          "Você pode comparar até 3 cursos. Desmarque um para incluir outro.",
        );
        return;
      }
      selected.push(id);
    } else selected = selected.filter((i) => i !== id);
    render();
  }
};
$("compare-clear").onclick = () => {
  selected = [];
  render();
};
$("compare-open").onclick = () => {
  const data = selected.map((id) => courses[id]);
  $("modal-title").textContent = "Compare seus caminhos";
  $("modal-body").innerHTML =
    '<div class="table-scroll"><table><thead><tr><th>Curso</th>' +
    data.map((c) => "<th>" + c.name + "</th>").join("") +
    "</tr></thead><tbody>" +
    [
      ["Campus", "campus"],
      ["Grau", "degree"],
      ["Turno", "shift"],
    ]
      .map(
        ([label, key]) =>
          "<tr><th>" +
          label +
          "</th>" +
          data.map((c) => "<td>" + c[key] + "</td>").join("") +
          "</tr>",
      )
      .join("") +
    "<tr><th>Vagas anuais autorizadas</th>" +
    data.map((c) => "<td>" + seatsLabel(c) + "</td>").join("") +
    "</tr><tr><th>Modalidade</th>" +
    data.map(() => "<td>Presencial</td>").join("") +
    "</tr></tbody></table></div><p>Vagas anuais autorizadas: quantitativo sujeito à validação no cadastro regulatório ou ato institucional vigente. Não equivale necessariamente à oferta de uma edição do Sisu. “A confirmar” indica dado ainda não validado, e não ausência de vagas.</p>";
  $("modal").showModal();
};
$("close").onclick = () => $("modal").close();
$("modal").onclick = (e) => {
  if (e.target === $("modal")) {
    const r = $("modal").getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      $("modal").close();
  }
};
document.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName) &&
    !$("modal").open
  ) {
    e.preventDefault();
    $("search").focus();
  }
});
render();
