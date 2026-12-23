import os
import sys

sys.path.insert(0, os.path.abspath("backend"))

from fastapi.testclient import TestClient

from app import main as main_module
from app.main import app


def test_capabilities_endpoint_exposes_pdf_runtime_status():
    response = TestClient(app).get("/api/capabilities")

    assert response.status_code == 200
    payload = response.json()
    assert isinstance(payload["pdf_export"], bool)
    assert payload["pdf_converter"] in {None, "office", "docbuilder"}


def test_pdf_conversion_keeps_enabled_figures_together_without_mutating_docx(monkeypatch):
    import io
    from pathlib import Path
    from docx import Document
    from app.engine import pdf_converter
    from app.engine.generator import build_docx_report
    from app.models.report import GenerateOptions, ReportMetadata
    from test_gost_normocontrol import _solid_png

    metadata = ReportMetadata(image_layouts={
        'first.png': {'page_break_before': True},
        'second.png': {'keep_caption_with_image': False},
    })
    original = build_docx_report(
        metadata, '![Первая](first.png)\n\n![Вторая](second.png)',
        {'first.png': _solid_png(100, 30), 'second.png': _solid_png(100, 30)},
        GenerateOptions(include_title_page=False),
    ).getvalue()
    captured = []
    monkeypatch.setattr(pdf_converter, 'detect_pdf_converter', lambda: pdf_converter.PdfConverter('office', 'office'))

    def capture(converter, docx_path, pdf_path, temporary_dir):
        captured.append(Document(docx_path))
        Path(pdf_path).write_bytes(b'%PDF')

    monkeypatch.setattr(pdf_converter, '_run_converter', capture)
    pdf_converter.convert_docx_to_pdf(original)
    paragraphs = captured[0].paragraphs
    table = captured[0].tables[0]
    image, caption = table.cell(0, 0).paragraphs
    assert image._p.xpath('.//w:drawing')
    assert image.paragraph_format.page_break_before is True
    assert caption.text.startswith('Рисунок')
    assert table.rows[0]._tr.xpath('./w:trPr/w:cantSplit')
    assert any(p._p.xpath('.//w:drawing') for p in paragraphs)
    assert any(p.text.startswith('Рисунок') for p in paragraphs)
    assert len([p for p in Document(io.BytesIO(original)).paragraphs if p.text.startswith('Рисунок')]) == 2


def test_pdf_generation_is_explicitly_unavailable_without_converter(monkeypatch):
    monkeypatch.setattr(main_module, "pdf_export_status", lambda: {
        "pdf_export": False,
        "pdf_converter": None,
    })

    response = TestClient(app).post(
        "/api/generate",
        data={"meta": "{}", "content": "Текст", "format": "pdf"},
    )

    assert response.status_code == 501
    assert "PDF недоступен" in response.json()["detail"]
