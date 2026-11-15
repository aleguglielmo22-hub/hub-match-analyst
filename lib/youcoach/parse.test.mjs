// Lettura delle pagine YouCoach (indirizzi, immagini, elenco, scheda). Esecuzione: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalUrl,
  imageFileName,
  safeSlug,
  normalizeImageUrl,
  parseDrillPage,
  parseDrillUrl,
  parseListPage,
} from "./parse.mjs";

test("indirizzi immagine: tolta la porta :7081 e ?language=en", () => {
  assert.equal(
    normalizeImageUrl("https://www.youcoach.it:7081/sites/default/files/a.jpg?language=en"),
    "https://www.youcoach.it/sites/default/files/a.jpg",
  );
  assert.equal(normalizeImageUrl("https://altro-sito.com/x.jpg"), null);
});

test("indirizzi anomali normalizzati", () => {
  assert.deepEqual(parseDrillUrl("https://www.youcoach.it/esercizi/preparazione-ateltica/corsa"), {
    tipo: "preparazione-atletica",
    slug: "corsa",
  });
  assert.equal(
    parseDrillUrl("https://www.youcoach.it/esercizi/tecnica-del-portiere-partita-per-i-portieri-3-contro-3")
      ?.tipo,
    "tecnica-del-portiere",
  );
  assert.equal(parseDrillUrl("https://www.youcoach.it/altro/pagina"), null);
  assert.equal(
    canonicalUrl("https://www.youcoach.it/esercizi/tattica/x/"),
    "https://www.youcoach.it/esercizi/tattica/x",
  );
});

test("elenco: tipo, titolo, categoria, difficoltà", () => {
  const html =
    '<a href="https://www.youcoach.it/esercizi/tattica/uno" class="yc5-drill-wrapper"><div class="yc5-drill-image" style="url(\'https://www.youcoach.it/a.jpg\')">' +
    '<span class="yc5-drill-category-label cat-1"> Tattica </span><span class="yc5-drill-category-label"> Smarcamento </span>' +
    '<h2 class="yc5-drill-title"><strong>Titolo &amp; prova</strong></h2>' +
    '<span class="yc5-drill-difficulty"><i class="far fa-futbol text-secondary"></i><i class="far fa-futbol text-secondary"></i></span></a>';
  const [c] = parseListPage({ html });
  assert.equal(c.tipo, "tattica");
  assert.equal(c.titolo, "Titolo & prova");
  assert.equal(c.categoria, "Smarcamento");
  assert.equal(c.difficolta, "2");
});

test("scheda: campi, sezioni e immagini; scheda bloccata = non completa", () => {
  const head =
    '<h1 class="title-topic mt-0">Esercizio prova </h1><p class="subtitle-topic">Sommario</p>' +
    '<div class="etichetta_goal">Obiettivo: <a href="#">Passaggio</a></div>' +
    '<div class="wrapper-equipments"><ul><li>4 cinesini</li></ul></div>' +
    '<div class="wrapper-preparations"><ul><li>Area di gioco: 15x15 metri</li><li>Giocatori: 8</li>' +
    "<li>Tempo di svolgimento: 10 minuti</li><li>Numero di serie: 2 da 4</li></ul></div>" +
    '<div class="topic-image"><img src="https://www.youcoach.it:7081/sites/default/files/a.jpg"></div></div>' +
    '<div class="wrapper-content-topic"><div class="secondary-objectives"><a>Timing</a>, <a>Ricezione</a></div>';
  const bloccata = parseDrillPage(`${head}Ti consigliamo`);
  assert.equal(bloccata.contenuto_completo, false);
  assert.equal(bloccata.titolo, "Esercizio prova");
  assert.equal(bloccata.durata_minuti, 10);
  assert.equal(bloccata.giocatori, "8");
  assert.deepEqual(bloccata.obiettivi_secondari, ["Timing", "Ricezione"]);
  assert.deepEqual(bloccata.immagini, ["https://www.youcoach.it/sites/default/files/a.jpg"]);

  const completa = parseDrillPage(
    `${head}<h4 class="yca-title-2 yca-text-gray">Descrizione</h4><ul><li>Passo uno</li><li>Passo due</li></ul>` +
      '<img src="https://www.youcoach.it/sites/default/files/b.jpg">' +
      '<h4 class="yca-title-2 yca-text-gray">Varianti</h4><p>Una variante</p>Ti consigliamo',
  );
  assert.equal(completa.contenuto_completo, true);
  assert.equal(completa.descrizione, "• Passo uno\n• Passo due");
  assert.equal(completa.varianti, "Una variante");
  assert.equal(completa.immagini.length, 2);
});

test("nome file immagine leggibile", () => {
  assert.equal(imageFileName("passaggio-scambi-veloci", 2, "jpg"), "passaggio-scambi-veloci-2.jpg");
});

test("slug con accenti: nomi file sicuri per lo storage", () => {
  assert.equal(safeSlug("capacit%C3%A0-anaerobica-e-tecnica"), "capacita-anaerobica-e-tecnica");
  assert.equal(imageFileName("6-contro-5-una-met%C3%A0-campo", 1, "jpg"), "6-contro-5-una-meta-campo-1.jpg");
});
