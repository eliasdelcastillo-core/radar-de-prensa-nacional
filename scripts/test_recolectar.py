import json
import unittest
from datetime import date

from adjetivos import article_adjectives
from clasificar import (ACTOR_CATALOG, SENTIMENT_VERSION, agenda_subtopics, annotate, assess_actors, assess_tone,
                        assess_topic, department_mentions)
from paginas import Page, article_from_page, date_value, public_url, url_date
from recolectar import discover_lists, discover_wordpress_posts, projection, rss_records


class ArticleTest(unittest.TestCase):
    def test_international_focus_overrides_the_local_topic(self):
        cases = (
            {"title": "Gobierno de México anuncia un aumento del salario mínimo"},
            {"title": "Bolivia comenta la crisis en Perú tras el cierre del Congreso"},
            {"title": "Chile y Bolivia acuerdan revisar la cooperación fronteriza"},
            {"title": "Escocia debate una reforma educativa"},
            {"title": "Avanza el proceso electoral", "subtitle": "El Gobierno francés convocó a elecciones"},
            {"title": "El presidente anuncia un nuevo gabinete", "text": "El Gobierno de Kenia confirmó la reforma."},
            {"title": "El Pentágono prepara nuevos recortes", "text": "Bolivia aparece en un anexo de la noticia."},
        )
        for article in cases:
            with self.subTest(article=article):
                self.assertEqual(assess_topic(article, "Política")["topic"], "Internacional")

    def test_incidental_foreign_references_preserve_domestic_topics(self):
        cases = (
            {"title": "Bolivia debate su reforma tributaria en comparación con Argentina"},
            {"title": "Tres senadores viajan a México y la directiva del Senado se queda sin quórum"},
            {"title": "Descuentos a maestros irán a unidades educativas"},
            {"title": "Ministro explica los créditos", "text": "Mauricio Zamora presentó las medidas."},
            {"title": "Bloqueos afectan a La Paz", "text": "El corresponsal de un medio chileno cubrió el caso."},
            {"title": "Inspeccionan vivienda de un brasileño en Cochabamba"},
            {"title": "Alcaldía anuncia obras para la avenida Brasil"},
            {"title": "La Asamblea Legislativa debate cómo evitar la ingobernabilidad", "subtitle":
             "La democracia es imperfecta. Puede funcionar. El ex primer ministro británico recordaba esa idea.",
             "text": "La democracia es imperfecta. Puede funcionar. La Asamblea Legislativa de Bolivia se dividió."},
        )
        for article in cases:
            with self.subTest(article=article):
                self.assertEqual(assess_topic(article, "Política")["topic"], "Política")

    def test_projection_reclassifies_previous_political_articles(self):
        old = {"topic": "Política", "title": "Congreso de EEUU negocia un acuerdo", "subtopic": "Prueba anterior",
               "sentimentVersion": SENTIMENT_VERSION}
        projected = projection({"schemaVersion": 1, "generatedAt": "", "sources": [], "articles": [old]})["articles"][0]
        self.assertEqual(projected["topic"], "Internacional")
        self.assertNotEqual(projected["subtopic"], "Prueba anterior")
        self.assertNotIn("topicVersion", projected)
        self.assertEqual(old["topic"], "Política")

    def test_original_date_timezone_and_precision(self):
        self.assertEqual(date_value("2026-11-30T02:15:00Z").isoformat(), "2026-11-29T22:15:00-04:00")
        self.assertEqual(date_value("27 de noviembre, 2026 - 16:52").isoformat(), "2026-11-27T16:52:00-04:00")
        self.assertEqual(date_value("noviembre 29, 2026 17:17").isoformat(), "2026-11-29T17:17:00-04:00")
        self.assertEqual(date_value("29/11/2026 14:50").isoformat(), "2026-11-29T14:50:00-04:00")
        self.assertEqual(url_date("https://example.test/politica/20261129/article.html"), date(2026, 11, 29))

    def test_public_link_and_editorial_body(self):
        base = "https://example.test/"
        address = base + "politica/20261129/noticia-de-prueba.html"
        markup = """
          <meta property="og:type" content="article">
          <link rel="canonical" href="?utm_source=correo">
          <article>
            <h1>Rodrigo Paz anuncia un acuerdo en Tarija</h1>
            <div class="qdate">29 de noviembre, 2026 - 11:02</div>
            <div class="anf-arti-content">
              <p>El Órgano Ejecutivo anunció un acuerdo tras reunirse con representantes.</p>
            </div>
            <aside><p>Contenido ajeno al cuerpo del artículo que se debe descartar.</p></aside>
          </article>
        """
        article = article_from_page({"home": base, "article": r"^/politica/[0-9]{8}/[^/]+\.html$"}, address, markup)
        self.assertEqual(article["url"], address)
        self.assertEqual(article["publishedAt"], "2026-11-29T11:02:00-04:00")
        self.assertNotIn("Contenido ajeno", article["text"])
        analysis = annotate(article, "politica")
        self.assertEqual(analysis["topic"], "Política")
        self.assertEqual(analysis["actors"], ["rodrigo-paz", "ejecutivo", "dirigentes"])
        self.assertIsNone(analysis["sentiment"])

    def test_actor_aliases_in_editorial_fields(self):
        article = {"title": "El Mandatario recibió a las senadoras y los diputados",
                   "subtitle": "Lara informó que el Órgano Legislativo revisará el acuerdo",
                   "text": "Edmand Lara y Rodrigo\u00a0Paz se reunieron con el Ejecutivo. Dirigentes de sindicatos, "
                           "federaciones, asociaciones y confederaciones dialogaron con movimientos sociales."}
        self.assertEqual(assess_actors(article)["actors"], list(ACTOR_CATALOG))
        self.assertEqual(assess_actors({"title": "El vicepresidente de Bolivia se reunió con el Presidente"})["actors"],
                         ["rodrigo-paz", "edman-lara"])
        self.assertEqual(assess_actors({"title": "Rodrigo", "subtitle": "Paz y representantes"})["actors"],
                         ["dirigentes"])

    def test_actor_patterns_skip_unrelated_word_uses(self):
        article = {"title": "El presidente de Chile viajó al estado Lara",
                   "subtitle": "El vicepresidente de Diputados presentó un proyecto legislativo",
                   "text": "El secretario ejecutivo habló de un movimiento telúrico, el ex presidente de Bolivia y la "
                           "asociación entre los datos."}
        self.assertEqual(assess_actors(article)["actors"], ["diputados"])
        self.assertEqual(assess_actors({"topic": "Internacional", "title": "El mandatario boliviano viajó"})["actors"],
                         ["rodrigo-paz"])
        self.assertEqual(assess_actors({"topic": "Coyuntura", "title": "Acuerdo entre Irán y China",
                                       "text": "El mandatario se refirió al acuerdo."})["actors"], [])
        self.assertEqual(assess_actors({"title": "Acuerdo con transportistas", "text":
                                       "El mandatario recibió a una delegación de Cochabamba."})["actors"], ["rodrigo-paz"])

    def test_list_metadata_and_private_projection(self):
        page = Page('<ku-card url="/politica/nota" created-at="29/11/2026 14:50"></ku-card>')
        self.assertEqual(page.link_times["/politica/nota"], "29/11/2026 14:50")
        self.assertIsNone(public_url("https://example.test", "https://otro.test/nota"))
        child = {"id": "n1", "url": "https://example.test/nota", "text": "Texto reservado sobre Beni", "author": "Autora",
                 "subtitle": "Vecinos de Cochabamba",
                 "department": "Tarija", "stance": {"actor": "positive"}, "frames": ["Conflicto"],
                 "topic": "Política", "actors": ["actor"], "sentiment": "positive", "emotions": ["Optimismo"],
                 "sentimentSource": "body", "sentimentVersion": 1}
        source = {"id": "medio", "name": "Medio", "url": "https://example.test", "diagnostics": "Privado"}
        actor = {"label": "Referente", "type": "Institución", "notes": "Privadas"}
        public = projection({"schemaVersion": 1, "generatedAt": "", "sources": [source],
                             "actors": {"actor": actor}, "articles": [child], "lastRun": {"errors": []}})
        self.assertEqual(public["articles"], [{"id": "n1", "url": "https://example.test/nota",
                                                "departmentMentions": {"Cochabamba": ["subtitle"], "Beni": ["text"]},
                                                "topic": "Política", "actors": [],
                                                "sentiment": None, "emotions": [], "subtopic": "Otros asuntos",
                                                "sentimentSource": "body", "adjectives": ["reservado"],
                                                "subtopics": ["Otros asuntos"]}])
        self.assertEqual(public["sources"], [{key: source[key] for key in ("id", "name", "url")}])
        self.assertEqual(public["actors"], ACTOR_CATALOG)
        self.assertTrue(all(set(actor) == {"label"} for actor in public["actors"].values()))
        self.assertNotIn("lastRun", public)

    def test_department_mentions_across_editorial_fields(self):
        article = {"title": "Obras en La Paz y Santa Cruz de la Sierra", "subtitle": "También llegarán a POTOSI",
                   "text": "La Paz, Beni y Cochabamba participan. Beni ratificó su apoyo.", "section": "Oruro"}
        self.assertEqual(department_mentions(article), {
            "La Paz": ["title", "text"], "Santa Cruz": ["title"], "Potosí": ["subtitle"],
            "Beni": ["text"], "Cochabamba": ["text"],
        })

    def test_department_mentions_exclude_common_homonyms(self):
        article = {"title": "El Nobel de la Paz y la paz en el mundo",
                   "subtitle": "José Manuel Pando y Andrés de Santa Cruz",
                   "text": "Santa Cruz de Tenerife, San Luis Potosí y beniano. Visita el departamento de la paz."}
        self.assertEqual(department_mentions(article), {"La Paz": ["text"]})
        self.assertEqual(department_mentions({"title": "Santa", "subtitle": "Cruz"}), {})
        self.assertEqual(department_mentions({"title": "Noticias sobre Pando, Montes y Saavedra"}), {})

    def test_agenda_subtopics_include_all_supported_labels(self):
        article = {"topic": "Economía", "title": "Sube el precio del diésel",
                   "subtitle": "Empresas e industrias evalúan la inversión",
                   "text": "El diésel subió y hubo menciones aisladas al presupuesto."}
        self.assertEqual(agenda_subtopics(article), ["Precios, inflación y tipo de cambio",
                         "Combustibles y energía", "Producción, inversión y comercio"])
        self.assertEqual(agenda_subtopics({"topic": "Salud", "title": "Una entrevista"}), ["Otros asuntos"])

    def test_adjectives_from_each_field_with_context_and_inflection(self):
        article = {"title": "Cochabamba reporta daños graves",
                   "subtitle": "Las familias vulnerables piden ayuda urgente",
                   "text": "El gobierno municipal prepara una solución urgente. Muchas calles quedaron inundadas."}
        self.assertTrue({"grave", "vulnerable", "urgente", "inundado"}.issubset(article_adjectives(article)))
        self.assertTrue({"municipal", "cochabamba", "mucho", "calle"}.isdisjoint(article_adjectives(article)))
        self.assertNotIn("bajo", article_adjectives({"title": "Bajo la lluvia bajó el precio"}))

    def test_sentiment_scores_conflict_and_negation(self):
        self.assertIsNone(assess_tone({"text": "El encuentro comenzó a las ocho."})["sentiment"])
        self.assertIsNone(assess_tone({"text": "Es preocupante. Es alentador."})["sentiment"])
        result = assess_tone({"text": "No es alentador."})
        self.assertEqual((result["sentiment"], result["emotions"]), ("negative", []))
        self.assertIsNone(assess_tone({"text": "No hubo crisis."})["sentiment"])
        self.assertIsNone(assess_tone({"title": "No se encontró ninguna prueba de corrupción"})["sentiment"])

    def test_sentiment_considers_contrast_and_completed_outcomes(self):
        cases = (
            ("Aunque hay preocupación, se restableció el suministro.", "positive", []),
            ("Se restableció el suministro, pero siguen suspendidas las salidas.", "negative", []),
            ("El desempleo bajó en noviembre.", "positive", []),
            ("Se reanudaron las clases después de la suspensión.", "positive", []),
            ("La fábrica cerró y se eliminaron 120 puestos de trabajo.", "negative", []),
            ("La explosión dejó graves daños en dos viviendas.", "negative", []),
            ("No solo hay avances concretos, también se normalizó la atención.", "positive", []),
            ("Los hospitales podrían sufrir escasez de alimentos.", None, []),
            ("Si aumenta el desempleo, la comisión volverá a reunirse.", None, []),
            ("¿Habrá un nuevo fracaso?", None, []),
            ("Confirmaron el colapso del puente, ¿qué sigue?", "negative", []),
            ("La población teme que se produzca escasez de alimentos.", "negative", ["Temor"]),
        )
        for text, sentiment, emotions in cases:
            with self.subTest(text=text):
                result = assess_tone({"text": text})
                self.assertEqual((result["sentiment"], result["emotions"]), (sentiment, emotions))

    def test_sentiment_recognizes_reported_harm_valuations_and_risk(self):
        cases = (
            ("La niña lucha por su vida y continúa en estado crítico.", "negative", []),
            ("Los vecinos recogieron las garrafas y destacaron su solidaridad.", "positive", ["Aprecio"]),
            ("El árbitro dejó de ser imparcial.", "negative", ["Desaprobación"]),
            ("La economía resiste, pero sigue en riesgo.", "negative", []),
            ("La división amenaza con tensar la cumbre.", "negative", []),
            ("El torneo se definirá en el próximo duelo.", None, []),
            ("Se declaró duelo nacional.", "negative", ["Tristeza"]),
            ("La peregrinación de la Esperanza partió a las seis.", None, []),
            ("La nota indica que una persona presuntamente fue agredida.", None, []),
            ("Si las próximas pruebas tienen éxito, el prototipo podría durar más.", None, []),
        )
        for text, sentiment, emotions in cases:
            with self.subTest(text=text):
                result = assess_tone({"text": text})
                self.assertEqual((result["sentiment"], result["emotions"]), (sentiment, emotions))

    def test_sentiment_prioritizes_the_main_event_in_the_body_lead(self):
        result = assess_tone({"title": "Informe sobre el incidente", "text": (
            "Un vecino falleció durante el traslado. El municipio informó del hecho. "
            "Para la familia cada nuevo aporte representa un alivio."
        )})
        self.assertEqual((result["sentiment"], result["emotions"]), ("negative", []))

    def test_sentiment_uses_body_and_headline_and_labels_subtopics(self):
        result = assess_tone({"topic": "Política", "title": "Informe del gabinete",
                              "text": "El Ejecutivo detalló los avances. Es alentador. Merece reconocimiento."})
        self.assertEqual(result, {"sentiment": "positive", "emotions": ["Aprecio", "Optimismo"],
                                  "subtopic": "Gobierno y gabinete", "sentimentSource": "body",
                                  "sentimentVersion": SENTIMENT_VERSION})
        result = assess_tone({"topic": "Política", "title": "Preocupación por denuncias de corrupción",
                              "subtitle": "La Fiscalía abrió un proceso judicial"})
        self.assertEqual(result, {"sentiment": "negative", "emotions": ["Preocupación"],
                                  "subtopic": "Justicia y corrupción", "sentimentSource": "headline",
                                  "sentimentVersion": SENTIMENT_VERSION})

    def test_specific_body_overrides_layout_selectors(self):
        for name in ("entry-content no-share", "qtexto pt-3", "t-content__body"):
            with self.subTest(name=name):
                page = Page(f'<div class="layout-with-sidebar"><article><div class="{name}">'
                            '<p>El bloque de lectura se reconoce a pesar de las clases de la plantilla.</p>'
                            '<aside><p>La publicidad anidada se descarta.</p></aside>'
                            '</div></article></div>')
                self.assertEqual(len(page.paragraphs), 1)
                self.assertEqual(page.paragraphs[0][0], 2)

    def test_feed_keeps_original_timestamp_author_and_text(self):
        class Feed:
            source = {}

            def candidate(self, base, href):
                return public_url(base, href)

        url = "https://example.test/feed/"
        xml = """<rss xmlns:dc="urn:author" xmlns:content="urn:content"><channel><item>
          <title>Noticia de prueba</title><link>https://example.test/noticia</link>
          <pubDate>Mon, 30 Nov 2026 02:10:00 +0000</pubDate><dc:creator>Autora</dc:creator>
          <content:encoded><![CDATA[<p>Este es el cuerpo completo que devuelve el canal.</p>]]></content:encoded>
          </item></channel></rss>"""
        article, = rss_records(Feed(), url, xml)
        self.assertEqual(article["publishedAt"], "2026-11-29T22:10:00-04:00")
        self.assertEqual(article["author"], "Autora")
        self.assertIn("cuerpo completo", article["text"])

    def test_headline_archive_only_accepts_linked_headings(self):
        page = Page('<h3><a href="/2026/11/29/noticia">Titular <em>completo</em></a></h3>'
                    '<div class="jeg_meta_date"><a href="/2026/11/29/noticia">noviembre 29, 2026 17:17</a></div>'
                    '<nav><a href="/2026/11/29/otra">Enlace lateral</a></nav>')
        self.assertEqual(page.headline_links, {"/2026/11/29/noticia": "Titular completo"})
        self.assertEqual(page.link_times, {"/2026/11/29/noticia": "noviembre 29, 2026 17:17"})

    def test_daily_archive_can_have_articles_after_empty_first_page(self):
        class Site:
            home = "https://example.test/"
            source = {"sections": [], "dailyArchive": True, "paging": "wp"}

            def fetch(self, address):
                if address.endswith("/page/2/"):
                    return '<a href="/2026/11/noticia">Titular de prueba</a>'
                return "<nav>Archivo diario</nav>"

            def candidate(self, base, href):
                return public_url(base, href)

        found = []
        discover_lists(Site(), lambda _, url, section, stamp: found.append(url),
                       date(2026, 11, 23), date(2026, 11, 23), 3)
        self.assertEqual(found, ["https://example.test/2026/11/noticia"])

    def test_wordpress_archive_uses_original_date_and_respects_protected_content(self):
        class Site:
            home = "https://example.test/"
            source = {"wordpressPosts": "/wp-json/wp/v2/posts"}
            rate_limited = False

            def fetch(self, address):
                return json.dumps([{
                    "id": 42,
                    "link": "https://example.test/2026/11/noticia",
                    "date_gmt": "2026-11-30T02:15:00",
                    "title": {"rendered": "Titular &amp; contexto"},
                    "content": {"rendered": "<p>Este contenido se declara protegido.</p>", "protected": True},
                    "_embedded": {
                        "author": [{"name": "Autora"}],
                        "wp:term": [[{"name": "Economía", "taxonomy": "category"}]],
                    },
                }])

            def candidate(self, base, href):
                return public_url(base, href)

        day = date(2026, 11, 29)
        article, = discover_wordpress_posts(Site(), day, day)
        self.assertEqual(article["publishedAt"], "2026-11-29T22:15:00-04:00")
        self.assertEqual(article["title"], "Titular & contexto")
        self.assertEqual(article["author"], "Autora")
        self.assertEqual(article["section"], "Economía")
        self.assertIsNone(article["text"])


if __name__ == "__main__":
    unittest.main()
