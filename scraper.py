#!/usr/bin/env python3
"""
animeflv_tool.py — Scraper de animeflv.or.at + descargador multi-sitio (un solo archivo).

Comandos:
    # Scraper
    python animeflv_tool.py anime dark-machine-the-animation
    python animeflv_tool.py episodio https://animeflv.or.at/2026/10/13/dark-machine-the-animation-episodio-1/
    python animeflv_tool.py todo dark-machine-the-animation
    python animeflv_tool.py buscar dark machine

    # Descargador (mp4upload, transfer.it, MEGA, 1fichier)
    python animeflv_tool.py descargar                       # usa ENLACES_POR_DEFECTO
    python animeflv_tool.py descargar URL1 URL2 ...         # enlaces sueltos
    python animeflv_tool.py descargar -o carpeta lista.txt  # un enlace por línea

    # Combinado: scrapea y descarga los enlaces de la sección "descargas" de cada episodio
    python animeflv_tool.py bajar dark-machine-the-animation --desde 1 --hasta 3
    python animeflv_tool.py bajar https://animeflv.or.at/2026/10/13/...-episodio-1/

Opciones comunes:
    --out CARPETA   carpeta de salida (default: output; "descargas" en `descargar`)
    --headed        muestra el navegador del scraper (para depurar)

Instalación:
    pip install playwright requests beautifulsoup4 tqdm
    playwright install chromium
    # Para MEGA: megatools (https://megatools.megous.com) o MEGAcmd (https://mega.io/cmd)
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import quote_plus, unquote, urlparse

from playwright.sync_api import TimeoutError as PWTimeout
from playwright.sync_api import sync_playwright

BASE = "https://animeflv.or.at"
EP_RE = re.compile(r"/(\d{4})/(\d{2})/(\d{2})/(?P<slug>[^/]+?)-episodio-(?P<num>\d+)/?$")
STREAM_RE = re.compile(r"\.(m3u8|mp4|mpd)(\?|$)", re.I)
PATRON_DESCARGA = re.compile(r"(download|descargar)", re.I)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)

ENLACES_POR_DEFECTO = [
    "https://transfer.it/t/0AgCbGwhVBbY",
    "https://www.mp4upload.com/n11yyh45m0hp",
    "https://mega.nz/file/fbwSEYoT#KG8p1Cz0LRsm8CWhtbWIt7GuBN7ghYEMOxqlCr4VyUQ",
]

# =========================================================================== #
# PARTE 1 — SCRAPER
# =========================================================================== #
META_JS = """
() => {
  const m = {};
  document.querySelectorAll('meta[name],meta[property]').forEach(e => {
    const k = e.getAttribute('property') || e.getAttribute('name');
    if (k && !(k in m)) m[k] = e.content;
  });
  const c = document.querySelector('link[rel=canonical]');
  if (c) m.canonical = c.href;
  return m;
}
"""

SYNOPSIS_JS = """
() => {
  const h = [...document.querySelectorAll('h2,h3,h4')]
      .find(e => /sinopsis/i.test(e.innerText));
  if (!h) return '';
  const out = [];
  let n = h.nextElementSibling;
  while (n && !/^H[1-6]$/.test(n.tagName)) {
    const t = n.innerText.trim();
    if (t) out.push(t);
    n = n.nextElementSibling;
  }
  return out.join('\\n\\n');
}
"""

POSTER_JS = """
() => {
  const imgs = [...document.querySelectorAll('img')]
    .map(i => i.currentSrc || i.src)
    .filter(s => /wp-content\\/uploads/.test(s) && !/-\\d+x\\d+\\./.test(s) && !/logo/i.test(s));
  return imgs[0] || null;
}
"""

DOWNLOADS_JS = """
() => [...document.querySelectorAll('table tr')]
  .filter(tr => tr.querySelector('td'))
  .map(tr => {
    const td = [...tr.querySelectorAll('td')];
    const a = tr.querySelector('a[href]');
    return {
      servidor: (td[0]?.innerText || '').trim(),
      tamano:   (td[1]?.innerText || '').trim(),
      formato:  (td[2]?.innerText || '').trim(),
      url: a ? a.href : null,
    };
  })
"""

SERVER_BUTTONS_JS = """
() => {
  const re = /^([\\s\\S]+?)\\s+OPCI[ÓO]N\\s*(\\d+)$/i;
  const txt = e => (e.innerText || '').trim();
  const els = [...document.querySelectorAll('body *')].filter(e =>
    re.test(txt(e)) && ![...e.children].some(c => re.test(txt(c))));
  return els.map((e, i) => {
    e.setAttribute('data-scrape-idx', i);
    const m = txt(e).match(re);
    return {
      idx: i,
      nombre: m[1].trim(),
      opcion: parseInt(m[2], 10),
      tag: e.tagName.toLowerCase(),
      atributos: Object.fromEntries([...e.attributes].map(a => [a.name, a.value])),
    };
  });
}
"""

IFRAMES_JS = """
() => [...document.querySelectorAll('iframe')]
  .map(f => f.src || f.getAttribute('data-src') || '')
  .filter(s => s && s !== 'about:blank')
"""

SEARCH_RESULTS_JS = """
() => [...document.querySelectorAll('#recent-content .search-series-card a.thumbnail-link')]
  .map(a => ({
    titulo: (a.querySelector('h2.entry-title')?.innerText || a.querySelector('img')?.alt || '').trim(),
    url: a.href,
    poster: a.querySelector('img')?.src || null,
  }))
"""


def get_slug(arg: str) -> str:
    """Acepta un slug o una URL del anime y devuelve el slug."""
    return arg.strip().rstrip("/").split("/")[-1]


def open_page(page, url: str):
    response = page.goto(url, wait_until="domcontentloaded", timeout=30000)
    if response is None or response.status >= 400:
        raise RuntimeError(f"No se pudo abrir {url} (status {getattr(response, 'status', '?')})")
    return response


def write_json(path: Path, data) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


@contextmanager
def navegador_scraper(headed: bool):
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not headed)
        context = browser.new_context(user_agent=USER_AGENT, locale="es-ES")
        # Bloquea solo fuentes (no tocamos media para poder ver los streams)
        context.route("**/*", lambda r: r.abort() if r.request.resource_type == "font" else r.continue_())
        try:
            yield context
        finally:
            browser.close()


# ----------------------------- anime ---------------------------------------- #
def parse_episodes(hrefs: list, slug: str) -> list:
    """Número y fecha salen de la URL; descarta enlaces de otros animes y duplicados."""
    episodes = {}
    for href in hrefs:
        m = EP_RE.search(href)
        if not m or m.group("slug") != slug:
            continue
        num = int(m.group("num"))
        episodes[num] = {
            "episodio": num,
            "fecha": f"{m.group(1)}-{m.group(2)}-{m.group(3)}",
            "url": href,
        }
    return [episodes[n] for n in sorted(episodes)]


def scrape_anime(page, slug: str) -> dict:
    url = f"{BASE}/anime/{slug}/"
    open_page(page, url)

    selector = f"a[href*='{slug}-episodio-']"
    try:
        page.wait_for_selector(selector, state="attached", timeout=15000)
    except PWTimeout:
        print(f"  [aviso] no aparecieron episodios para '{slug}'", file=sys.stderr)

    hrefs = page.eval_on_selector_all(selector, "els => els.map(e => e.href)")
    return {
        "slug": slug,
        "titulo": page.locator("h1").first.inner_text().strip(),
        "url": url,
        "poster": page.evaluate(POSTER_JS),
        "sinopsis": page.evaluate(SYNOPSIS_JS),
        "episodios": parse_episodes(hrefs, slug),
    }


def save_anime(data: dict, out: Path) -> Path:
    folder = out / data["slug"]
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / "anime.json", data)
    return folder


def scrape_anime_safe(context, slug: str):
    page = context.new_page()
    try:
        return scrape_anime(page, slug)
    except Exception as exc:
        print(f"  [error] {exc}", file=sys.stderr)
        return None
    finally:
        page.close()


# ----------------------------- buscar --------------------------------------- #
def buscar_anime(page, consulta: str) -> dict:
    url = f"{BASE}/?s={quote_plus(consulta)}"
    open_page(page, url)
    try:
        page.wait_for_selector("#recent-content", timeout=15000)
    except PWTimeout:
        pass
    resultados = page.evaluate(SEARCH_RESULTS_JS)
    return {
        "consulta": consulta,
        "url": url,
        "resultados": [
            r for r in resultados
            if r.get("url") and r.get("titulo")
        ],
    }


# ----------------------------- episodio ------------------------------------- #
def capture_servers(page, requests_seen: list) -> list:
    """Hace clic en cada servidor y registra iframes y streams que se cargan."""
    servers = []
    for b in page.evaluate(SERVER_BUTTONS_JS):
        start = len(requests_seen)
        try:
            page.locator(f"[data-scrape-idx='{b['idx']}']").first.click(timeout=5000)
            page.wait_for_timeout(2000)
        except PWTimeout:
            print(f"    [aviso] no se pudo hacer clic en {b['nombre']}", file=sys.stderr)

        iframes = page.evaluate(IFRAMES_JS)
        streams = sorted({u for u in requests_seen[start:] if STREAM_RE.search(u)})
        servers.append({
            "nombre": b["nombre"],
            "opcion": b["opcion"],
            "embed_url": iframes[0] if iframes else None,
            "iframes": iframes,
            "streams": streams,
            "atributos": b["atributos"],
        })
    return servers


def scrape_episode(page, url: str, click_servers: bool = True) -> dict:
    m = EP_RE.search(url)
    if not m:
        raise ValueError(f"URL no válida (se esperaba .../YYYY/MM/DD/<slug>-episodio-<N>/): {url}")
    slug, num = m.group("slug"), int(m.group("num"))
    fecha_url = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"

    requests_seen: list = []
    page.on("request", lambda r: requests_seen.append(r.url))

    open_page(page, url)
    try:
        page.wait_for_selector("h1", timeout=15000)
        page.wait_for_load_state("networkidle", timeout=15000)
    except PWTimeout:
        pass

    meta = page.evaluate(META_JS)

    anime_link = page.locator(f"a[href*='/anime/{slug}/']").first
    has_link = anime_link.count() > 0
    anime = {
        "slug": slug,
        "titulo": (anime_link.get_attribute("title") or anime_link.inner_text().strip()) if has_link else None,
        "url": anime_link.get_attribute("href") if has_link else f"{BASE}/anime/{slug}/",
    }

    ep_hrefs = page.eval_on_selector_all(f"a[href*='{slug}-episodio-']", "els => els.map(e => e.href)")
    relacionados = sorted({
        h for h in ep_hrefs
        if EP_RE.search(h) and h.rstrip("/") != url.rstrip("/")
    })

    return {
        "url": url,
        "slug": slug,
        "episodio": num,
        "fecha_url": fecha_url,
        "titulo": page.locator("h1").first.inner_text().strip(),
        "titulo_pagina": meta.get("og:title"),
        "anime": anime,
        "fecha_publicacion": meta.get("article:published_time"),
        "autor": meta.get("author"),
        "descripcion": meta.get("description"),
        "poster": page.evaluate(POSTER_JS),
        "descargas": page.evaluate(DOWNLOADS_JS),
        "servidores": capture_servers(page, requests_seen) if click_servers else [],
        "episodios_relacionados": relacionados,
        "meta": meta,
    }


def save_episode(data: dict, out: Path) -> Path:
    folder = out / data["slug"]
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"episodio-{data['episodio']}.json"
    write_json(path, data)
    return path


def run_episode(context, url: str, out: Path, click_servers: bool):
    """Scrapea y guarda un episodio. Devuelve el dict de datos, o None si falla."""
    page = context.new_page()  # página nueva por episodio (listeners limpios)
    try:
        data = scrape_episode(page, url, click_servers)
    except Exception as exc:
        print(f"  [error] {exc}", file=sys.stderr)
        return None
    finally:
        page.close()
    path = save_episode(data, out)
    print(f"  ✓ {len(data['servidores'])} servidores, {len(data['descargas'])} descargas → {path}")
    return data


# =========================================================================== #
# PARTE 2 — DESCARGADOR
# =========================================================================== #
def _clic_en_descarga(page) -> bool:
    candidatos = (
        page.get_by_role("button", name=PATRON_DESCARGA),
        page.get_by_role("link", name=PATRON_DESCARGA),
        page.locator("text=/download|descargar/i"),
    )
    for loc in candidatos:
        try:
            if loc.count() and loc.first.is_visible():
                loc.first.click()
                return True
        except Exception:
            continue
    return False


def bajar_con_navegador(url: str, destino: Path, espera_previa: int = 0) -> Path:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=False)  # visible: puedes intervenir
        ctx = browser.new_context(accept_downloads=True, user_agent=USER_AGENT)
        page = ctx.new_page()

        # Cierra ventanas emergentes de publicidad
        ctx.on("page", lambda nueva: nueva.close() if nueva != page else None)

        print("  Abriendo página...")
        page.goto(url, wait_until="networkidle", timeout=60_000)

        if espera_previa:
            print(f"  Esperando cuenta regresiva ({espera_previa}s)...")
            page.wait_for_timeout(espera_previa * 1000)

        for intento in range(1, 6):
            try:
                with page.expect_download(timeout=25_000) as info:
                    if not _clic_en_descarga(page):
                        page.wait_for_timeout(3000)
                        if not _clic_en_descarga(page):
                            raise PWTimeout("sin botón")
                descarga = info.value
                ruta = destino / descarga.suggested_filename
                print(f"  Descargando {descarga.suggested_filename} ...")
                descarga.save_as(ruta)
                browser.close()
                return ruta
            except PWTimeout:
                print(f"  Intento {intento}/5 sin descarga, reintentando...")
                page.wait_for_timeout(5000)

        browser.close()
        raise RuntimeError("No se logró iniciar la descarga (¿enlace caducado o botón distinto?).")


def bajar_mega(url: str, destino: Path) -> None:
    if shutil.which("megatools"):
        cmd = ["megatools", "dl", "--path", str(destino), url]
    elif shutil.which("mega-get"):
        cmd = ["mega-get", url, str(destino)]
    else:
        raise RuntimeError(
            "Instala megatools o MEGAcmd para descargar de MEGA (o abre el enlace en el navegador)."
        )
    subprocess.run(cmd, check=True)


def bajar_1fichier(url: str, destino: Path) -> Path:
    import requests
    from bs4 import BeautifulSoup
    from tqdm import tqdm

    h = {"User-Agent": USER_AGENT}
    with requests.Session() as s:
        r = s.get(url, headers=h, timeout=30)
        r.raise_for_status()
        soup = BeautifulSoup(r.text, "html.parser")

        data = {"dl_no_ssl": "on", "dlinline": "on"}
        form = soup.find("form", {"method": "post"})
        if form:
            for i in form.find_all("input", {"type": "hidden"}):
                if i.get("name"):
                    data[i["name"]] = i.get("value", "")

        r2 = s.post(url, data=data, headers=h, timeout=30)
        if re.search(r"(wait|attendre|esperar)", r2.text, re.I):
            raise RuntimeError("1fichier pide esperar unos minutos. Reintenta luego.")

        a = BeautifulSoup(r2.text, "html.parser").find(
            "a", class_=re.compile(r"ok|btn-general", re.I), href=True
        )
        if not a:
            raise RuntimeError("Sin enlace directo (¿captcha?). Usa el navegador.")

        with s.get(a["href"], headers=dict(h, Referer=url), stream=True, timeout=60) as d:
            d.raise_for_status()
            nombre = "archivo_1fichier"
            m = re.search(r'filename\*?=(?:UTF-8\'\')?"?([^";]+)"?',
                          d.headers.get("content-disposition", ""))
            if m:
                nombre = unquote(m.group(1))
            ruta = destino / nombre
            total = int(d.headers.get("content-length", 0))
            with open(ruta, "wb") as f, tqdm(total=total, unit="B",
                                             unit_scale=True, desc=nombre) as bar:
                for chunk in d.iter_content(256 * 1024):
                    f.write(chunk)
                    bar.update(len(chunk))
            return ruta


def detectar(url: str):
    host = urlparse(url).netloc.lower()
    if "1fichier.com" in host:
        return "1fichier"
    if "mega.nz" in host or "mega.io" in host:
        return "mega"
    if "transfer.it" in host:
        return "transferit"
    if "mp4upload.com" in host:
        return "mp4upload"
    return None


def procesar(url: str, destino: Path) -> None:
    destino.mkdir(parents=True, exist_ok=True)
    sitio = detectar(url)
    print(f"\n▶ [{sitio or 'desconocido'}] {url}")
    if sitio == "mp4upload":
        ruta = bajar_con_navegador(url, destino, espera_previa=32)
    elif sitio == "transferit":
        ruta = bajar_con_navegador(url, destino)
    elif sitio == "mega":
        bajar_mega(url, destino)
        ruta = destino
    elif sitio == "1fichier":
        ruta = bajar_1fichier(url, destino)
    else:
        raise RuntimeError("Sitio no soportado.")
    print(f"  ✔ Listo: {ruta}")


def descargar_lista(urls: list, destino: Path) -> int:
    """Descarga cada URL; imprime resumen y devuelve el código de salida."""
    fallos = []
    for u in urls:
        try:
            procesar(u, destino)
        except Exception as ex:
            print(f"  ✘ Error: {ex}")
            fallos.append(u)

    print(f"\nTerminado. Correctos: {len(urls) - len(fallos)}/{len(urls)}")
    for u in fallos:
        print(f"  Falló: {u}")
    return 1 if fallos else 0


# =========================================================================== #
# COMANDOS
# =========================================================================== #
def cmd_descargar(args) -> int:
    destino = Path(args.out or "descargas")
    destino.mkdir(parents=True, exist_ok=True)

    urls = []
    for e in args.entradas:
        if Path(e).is_file():
            urls += [l.strip() for l in Path(e).read_text().splitlines()
                     if l.strip() and not l.startswith("#")]
        else:
            urls.append(e)
    return descargar_lista(urls or ENLACES_POR_DEFECTO, destino)


def cmd_bajar(args) -> int:
    """Scrapea episodios y descarga los enlaces compatibles de su sección 'descargas'."""
    out = Path(args.out or "output")
    episodios = []  # datos de episodios ya scrapeados

    # Fase 1: scraping (el navegador se cierra antes de descargar)
    with navegador_scraper(args.headed) as context:
        for arg in args.entradas:
            if EP_RE.search(arg):
                print(f"→ {arg}")
                data = run_episode(context, arg, out, click_servers=False)
                if data:
                    episodios.append(data)
                continue

            slug = get_slug(arg)
            print(f"→ {slug}")
            anime = scrape_anime_safe(context, slug)
            if not anime:
                continue
            save_anime(anime, out)
            for ep in anime["episodios"]:
                if args.desde and ep["episodio"] < args.desde:
                    continue
                if args.hasta and ep["episodio"] > args.hasta:
                    continue
                print(f"  · episodio {ep['episodio']}")
                data = run_episode(context, ep["url"], out, click_servers=False)
                if data:
                    episodios.append(data)
                time.sleep(args.delay)

    # Fase 2: descargas
    urls_por_carpeta = []
    for ep in episodios:
        carpeta = out / ep["slug"] / f"episodio-{ep['episodio']}"
        for d in ep["descargas"]:
            if d.get("url") and detectar(d["url"]):
                urls_por_carpeta.append((d["url"], carpeta))
            elif d.get("url"):
                print(f"  [omitido] sitio no soportado: {d['url']}")

    if not urls_por_carpeta:
        print("\nNo hay enlaces de descarga compatibles.")
        return 1

    fallos = 0
    for url, carpeta in urls_por_carpeta:
        try:
            procesar(url, carpeta)
        except Exception as ex:
            print(f"  ✘ Error: {ex}")
            fallos += 1
    print(f"\nTerminado. Correctos: {len(urls_por_carpeta) - fallos}/{len(urls_por_carpeta)}")
    return 1 if fallos else 0


def cmd_buscar(args) -> int:
    out = Path(args.out or "output")
    out.mkdir(parents=True, exist_ok=True)
    consulta = " ".join(args.consulta).strip()
    if not consulta:
        print("Indica un texto para buscar.", file=sys.stderr)
        return 1

    with navegador_scraper(args.headed) as context:
        page = context.new_page()
        try:
            data = buscar_anime(page, consulta)
        finally:
            page.close()

    path = out / "busqueda.json"
    write_json(path, data)
    print(f"  ✓ {len(data['resultados'])} resultados → {path}")
    return 0


def cmd_scraper(args) -> int:
    out = Path(args.out or "output")

    with navegador_scraper(args.headed) as context:
        if args.cmd == "episodio":
            for url in args.urls:
                print(f"→ {url}")
                run_episode(context, url, out, not args.no_servers)
            return 0

        for arg in args.animes:  # "anime" y "todo"
            slug = get_slug(arg)
            print(f"→ {slug}")
            data = scrape_anime_safe(context, slug)
            if not data:
                continue

            folder = save_anime(data, out)
            print(f"  ✓ {len(data['episodios'])} episodios → {folder}/")

            if args.cmd == "todo":
                for ep in data["episodios"]:
                    print(f"  · episodio {ep['episodio']}")
                    run_episode(context, ep["url"], out, not args.no_servers)
                    time.sleep(args.delay)
    return 0


def build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("-o", "--out", default=None,
                        help="carpeta de salida (default: output; 'descargas' en descargar)")
    common.add_argument("--headed", action="store_true", help="mostrar el navegador del scraper")

    server_opts = argparse.ArgumentParser(add_help=False)
    server_opts.add_argument("--no-servers", action="store_true", help="no hacer clic en los servidores")

    ap = argparse.ArgumentParser(description="Scraper de animeflv.or.at + descargador multi-sitio")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("anime", parents=[common], help="ficha del anime + lista de episodios")
    p.add_argument("animes", nargs="+", help="slug(s) o URL(s) del anime")

    p = sub.add_parser("episodio", parents=[common, server_opts], help="JSON de episodio(s)")
    p.add_argument("urls", nargs="+", help="URL(s) de episodios")

    p = sub.add_parser("todo", parents=[common, server_opts], help="anime + todos sus episodios")
    p.add_argument("animes", nargs="+", help="slug(s) o URL(s) del anime")
    p.add_argument("--delay", type=float, default=1.5, help="pausa entre episodios (seg)")

    p = sub.add_parser("buscar", parents=[common], help="busca animes por nombre")
    p.add_argument("consulta", nargs="+", help="texto a buscar")

    p = sub.add_parser("descargar", parents=[common], help="descarga enlaces (mp4upload, transfer.it, MEGA, 1fichier)")
    p.add_argument("entradas", nargs="*", help="URLs o archivo .txt con URLs")

    p = sub.add_parser("bajar", parents=[common],
                       help="scrapea episodios y descarga sus enlaces de descarga")
    p.add_argument("entradas", nargs="+", help="slug/URL de anime o URL(s) de episodio")
    p.add_argument("--desde", type=int, default=None, help="episodio inicial")
    p.add_argument("--hasta", type=int, default=None, help="episodio final")
    p.add_argument("--delay", type=float, default=1.5, help="pausa entre episodios (seg)")
    return ap


def main():
    args = build_parser().parse_args()
    if args.cmd == "descargar":
        code = cmd_descargar(args)
    elif args.cmd == "bajar":
        code = cmd_bajar(args)
    elif args.cmd == "buscar":
        code = cmd_buscar(args)
    else:
        code = cmd_scraper(args)
    sys.exit(code)


if __name__ == "__main__":
    main()