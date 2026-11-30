"""Convierte el HTML renderizado de millabogados.com (versión en ChatGPT Sites)
en páginas estáticas para el Worker de Cloudflare, sin el código de React.
Uso: python3 -I build_pages.py <carpeta_live> <carpeta_public>
"""
import html
import json
import re
import sys
from pathlib import Path

LIVE = Path(sys.argv[1])
OUT = Path(sys.argv[2])
ORIGIN = "https://millabogados.mx"
OLD = "https://millabogados.com"

PAGES = {
    "home": {
        "out": "index.html", "path": "/",
        "title": "MILLA ABOGADOS | Estrategia jurídica con claridad y visión",
        "desc": "Firma jurídica boutique en Ciudad de México y Estado de México. Atención cercana, análisis responsable y soluciones construidas para cada asunto.",
    },
    "servicios_corporativo": {
        "out": "servicios/corporativo.html", "path": "/servicios/corporativo",
        "title": "Derecho corporativo en CDMX y Edomex | MILLA ABOGADOS",
        "desc": "Derecho corporativo para crear, ordenar y fortalecer empresas con perspectiva jurídica, operativa y de continuidad en Ciudad de México y Estado de México.",
    },
    "servicios_civil-familiar": {
        "out": "servicios/civil-familiar.html", "path": "/servicios/civil-familiar",
        "title": "Abogados civiles y familiares en CDMX | MILLA ABOGADOS",
        "desc": 'Atención jurídica civil y familiar en CDMX y Estado de México: decisiones personales, familia, obligaciones y patrimonio, con comunicación clara en cada etapa.',
    },
    "servicios_laboral-mercantil": {
        "out": "servicios/laboral-mercantil.html", "path": "/servicios/laboral-mercantil",
        "title": "Derecho laboral y mercantil en CDMX | MILLA ABOGADOS",
        "desc": 'Derecho laboral y mercantil en CDMX y Estado de México para ordenar relaciones laborales y comerciales, formalizar operaciones y atender controversias.',
    },
    "servicios_fiscal": {
        "out": "servicios/fiscal.html", "path": "/servicios/fiscal",
        "title": "Abogados fiscales en CDMX y Edomex | MILLA ABOGADOS",
        "desc": 'Derecho fiscal en CDMX y Estado de México: análisis preventivo y atención de procedimientos para entender obligaciones, documentos, saldos y actos de autoridad.',
    },
    "servicios_amparo": {
        "out": "servicios/amparo.html", "path": "/servicios/amparo",
        "title": "Abogados de amparo en CDMX y Edomex | MILLA ABOGADOS",
        "desc": 'Amparo en CDMX y Estado de México: evaluación constitucional de actos de autoridad para definir oportunidad, vía, efectos posibles y medidas de protección.',
    },
    "aviso-de-privacidad": {
        "out": "aviso-de-privacidad.html", "path": "/aviso-de-privacidad",
        "title": "Aviso de Privacidad | MILLA ABOGADOS, firma jurídica",
        "desc": "Conoce cómo MILLA ABOGADOS recaba, utiliza, protege y conserva los datos personales que recibe por su sitio web, sus formularios y su agenda en línea.",
    },
    "terminos-y-condiciones": {
        "out": "terminos-y-condiciones.html", "path": "/terminos-y-condiciones",
        "title": "Términos y Condiciones | MILLA ABOGADOS, firma jurídica",
        "desc": "Condiciones de uso del sitio web y de los canales digitales de MILLA ABOGADOS: alcance informativo, relación abogado–cliente, uso permitido y contacto.",
    },
}

LOCATION_SUFFIX = " Atención en Ciudad de México y Estado de México."


def read(name):
    return (LIVE / f"{name}.html").read_text(encoding="utf-8")


def live_meta(raw):
    m = re.search(r'<meta name="description" content="([^"]*)"', raw)
    return html.unescape(m.group(1)) if m else ""


def live_jsonld(raw):
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', raw, re.S)
    if not m:
        return None
    data = json.loads(m.group(1))
    text = json.dumps(data, ensure_ascii=False).replace(OLD, ORIGIN)
    return text.replace("</", "<\\/")


def clean_body(raw):
    body = re.search(r"<body[^>]*>(.*)</body>", raw, re.S).group(1)
    body = re.sub(r"<script.*?</script>", "", body, flags=re.S)
    body = body.replace("<!-- -->", "")
    body = body.replace(' class=""', "")
    # Atributos de React a HTML
    for a, b in (("autoComplete", "autocomplete"), ("maxLength", "maxlength"),
                 ("minLength", "minlength"), ("fetchPriority", "fetchpriority"),
                 ("tabIndex", "tabindex"), ("readOnly", "readonly")):
        body = body.replace(f' {a}="', f' {b}="')
    body = body.replace(OLD + "/", "/").replace(OLD, "/")
    # El acceso al panel antiguo no existe en este sitio
    body = re.sub(r'<a href="/admin">Acceso firma</a>', "", body)
    # WhatsApp transaccional: no se envían acuses automáticos por WhatsApp
    body = re.sub(r'<label class="privacy-check whatsapp-check">.*?</label>', "", body, flags=re.S)
    # Turnstile: contenedor que llena app.js
    body = re.sub(r'<div id="turnstile-[^"]*" aria-label="Verificación de seguridad"></div>',
                  '<div data-turnstile aria-label="Verificación de seguridad"></div>', body)
    # Calendario: lo dibuja app.js; sin JavaScript se ofrecen los otros canales
    body = body.replace(
        '<div class="advisory-booking booking-loading" aria-live="polite" aria-busy="true"><p>Preparando calendario disponible…</p></div>',
        '<div class="advisory-booking booking-loading" data-booking aria-live="polite" aria-busy="true">'
        '<p>Preparando calendario disponible…</p>'
        '<noscript><p>Para elegir horario se necesita JavaScript. También puedes escribir por '
        '<a href="https://wa.me/525561490498">WhatsApp</a> o al '
        '<a href="mailto:socios@millabogados.com">correo institucional</a>.</p></noscript></div>')
    body = body.replace('<form class="legal-inbox">', '<form class="legal-inbox" data-contact-form novalidate>')
    # Aviso de privacidad: el sitio deja ChatGPT/OpenAI Sites y opera en Cloudflare
    for a, b in (
        ("podrán intervenir OpenAI Sites y Cloudflare en alojamiento y base de datos;",
         "podrán intervenir Cloudflare en alojamiento, base de datos y verificación de seguridad contra envíos automatizados;"),
        ("Versión 3.0 · Actualización: 21 de julio de 2026", "Versión 3.1 · Actualización: 30 de noviembre de 2026"),
    ):
        body = body.replace(a, b)
    return body.strip()


def head(cfg, desc, jsonld):
    url = ORIGIN + cfg["path"]
    t = html.escape(cfg["title"], quote=True)
    d = html.escape(desc, quote=True)
    parts = [
        '<meta charset="utf-8"/>',
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>',
        f"<title>{t}</title>",
        f'<meta name="description" content="{d}"/>',
        '<meta name="robots" content="index, follow, max-image-preview:large"/>',
        f'<link rel="canonical" href="{url}"/>',
        f'<meta property="og:title" content="{t}"/>',
        f'<meta property="og:description" content="{d}"/>',
        f'<meta property="og:url" content="{url}"/>',
        '<meta property="og:site_name" content="MILLA ABOGADOS"/>',
        '<meta property="og:type" content="website"/>',
        '<meta property="og:locale" content="es_MX"/>',
        f'<meta property="og:image" content="{ORIGIN}/og-image.jpg"/>',
        '<meta property="og:image:width" content="1200"/>',
        '<meta property="og:image:height" content="630"/>',
        '<meta property="og:image:alt" content="MILLA ABOGADOS · Estrategia jurídica con rigor, claridad y visión"/>',
        '<meta name="twitter:card" content="summary_large_image"/>',
        f'<meta name="twitter:title" content="{t}"/>',
        f'<meta name="twitter:description" content="{d}"/>',
        f'<meta name="twitter:image" content="{ORIGIN}/og-image.jpg"/>',
        '<meta name="theme-color" content="#1f2a37"/>',
        '<link rel="preload" href="/fonts/manrope-400.woff2" as="font" type="font/woff2" crossorigin="anonymous"/>',
        '<link rel="preload" href="/fonts/cormorant-garamond-400.woff2" as="font" type="font/woff2" crossorigin="anonymous"/>',
        '<link rel="stylesheet" href="/assets/site.css"/>',
        '<link rel="icon" href="/favicon.ico" sizes="any"/>',
        '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png"/>',
        '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png"/>',
        '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"/>',
        '<link rel="manifest" href="/site.webmanifest"/>',
    ]
    if jsonld:
        parts.append(f'<script type="application/ld+json">{jsonld}</script>')
    parts.append('<script src="/assets/app.js" defer></script>')
    return "\n".join(parts)


def main():
    report = []
    for name, cfg in PAGES.items():
        raw = read(name)
        desc = cfg["desc"] or (live_meta(raw).rstrip(".") + "." + LOCATION_SUFFIX)
        body = clean_body(raw)
        doc = ("<!doctype html>\n<html lang=\"es-MX\">\n<head>\n" + head(cfg, desc, live_jsonld(raw)) +
               "\n</head>\n<body>\n" + body + "\n</body>\n</html>\n")
        out = OUT / cfg["out"]
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(doc, encoding="utf-8")
        h1 = len(re.findall(r"<h1[\s>]", body))
        report.append(f"{cfg['out']}: title {len(cfg['title'])} · desc {len(desc)} · h1 {h1} · {len(doc)} bytes")
    print("\n".join(report))


main()
