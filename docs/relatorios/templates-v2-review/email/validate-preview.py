#!/usr/bin/env python3
"""Validação local e gratuita da prévia sintética do e-mail executivo ARQUEM.

Uso: python validate-preview.py
Não acessa rede, não envia e-mails e não altera dados.
"""
from html.parser import HTMLParser
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
PREVIEW = ROOT / "preview-executive-email-SINTETICO.html"
SHELL = ROOT / "executive-shell.html"


class Markup(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []
        self.attrs = []

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag.lower())
        self.attrs.append(dict(attrs))


def load(path):
    if not path.is_file():
        raise FileNotFoundError(f"Arquivo não encontrado: {path.name}")
    return path.read_text(encoding="utf-8")


def main():
    preview = load(PREVIEW)
    shell = load(SHELL)
    parser = Markup()
    parser.feed(preview)
    attrs = parser.attrs
    checks = {
        "HTML contém estrutura básica": all(t in parser.tags for t in ("html", "head", "body", "table")),
        "Aviso de dados sintéticos visível": "DADOS FICTÍCIOS — NÃO OPERACIONAL" in preview,
        "Quatro cards de indicadores": sum("kpi-cell" in (a.get("class") or "").split() for a in attrs) == 4,
        "Regras responsivas até 600 px": "@media only screen and (max-width:600px)" in preview and "@media only screen and (max-width:600px)" in shell,
        "Cards empilham no mobile": ".kpi-cell" in preview and "display:block !important" in preview,
        "Cabeçalho responsivo": "email-header-brand" in preview and "email-header-title" in preview,
        "Sem marcadores de template pendentes": not re.search(r"\{\{[A-Z_]+\}\}", preview),
        "Sem JavaScript": not re.search(r"<\s*script\b", preview, re.I),
        "Sem imagens/estilos externos": not any(
            (a.get("src", "").startswith(("http://", "https://")) or
             (a.get("href", "").startswith(("http://", "https://")) and a.get("rel") == "stylesheet"))
            for a in attrs
        ),
        "Fallback Outlook presente": "<!--[if mso]>" in shell,
        "Plano de ação presente": "plano de ação" in preview.lower(),
    }
    for label, passed in checks.items():
        print(f"[{'OK' if passed else 'FALHOU'}] {label}")
    total = len(checks)
    passed = sum(checks.values())
    print(f"Resultado: {passed}/{total} verificações")
    print("Observação: validação estrutural; não substitui renderização em Gmail/Outlook.")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
