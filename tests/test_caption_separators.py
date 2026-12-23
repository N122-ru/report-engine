import os
import sys
import io
import json
import shutil
import subprocess

import docx
import pytest

sys.path.insert(0, os.path.abspath("backend"))

from app.engine.generator import build_docx_report
from app.models.report import GenerateOptions, ReportMetadata


@pytest.mark.parametrize("separator", ["-", "–", "—"])
def test_docx_preserves_explicit_figure_and_table_caption_separator(separator):
    markdown = (
        f"![Рисунок 2.4 {separator} Схема](figure.png)\n\n"
        f"Таблица 4.2 {separator} Параметры\n\n| A |\n|---|\n| 1 |"
    )
    document = docx.Document(build_docx_report(
        ReportMetadata(), markdown, options=GenerateOptions(include_title_page=False)
    ))
    paragraphs = [paragraph.text for paragraph in document.paragraphs]
    assert f"Рисунок\u00a02.4\u00a0{separator} Схема" in paragraphs
    assert f"Таблица\u00a04.2\u00a0{separator} Параметры" in paragraphs


def test_docx_preserves_authored_ascii_hyphens_in_prose_and_caption_titles():
    markdown = "Интервал 3-5.\n\n![Схема 3-5](figure.png)\n\nТаблица 4 - Диапазон 3-5\n\n| A |\n|---|\n| 1 |"
    document = docx.Document(build_docx_report(
        ReportMetadata(), markdown, options=GenerateOptions(include_title_page=False)
    ))
    paragraphs = [paragraph.text for paragraph in document.paragraphs]
    assert "Интервал 3-5." in paragraphs
    assert "Рисунок\u00a01\u00a0— Схема 3-5" in paragraphs
    assert "Таблица\u00a04\u00a0- Диапазон 3-5" in paragraphs


@pytest.fixture
def dash_export_data():
    content = (
        'Первый диапазон 3–5; второй диапазон 3-5.\n\n'
        'Телефон +7-900-100-20-30; ID-42; /tmp/file-3-5; '
        'https://example.com/3-5; `code-3-5`; `50-BB-B5-50-31-32`; '
        '`01010000-10111011`; $x-3$.\n\n'
        '![Рисунок 2.4 – Схема 3-5](figure.png)\n\n'
        'Таблица 4.2 – Диапазон 3-5\n\n| A |\n|---|\n| 1 |'
    )
    return {'meta': '{}', 'content': content, 'options': json.dumps({'include_title_page': False, 'latex_mode': 'unicode'})}


def test_http_docx_preserves_accepted_and_untouched_dashes(dash_export_data):
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    response = client.post('/api/generate', data={**dash_export_data, 'format': 'docx'})
    assert response.status_code == 200, response.text
    doc = docx.Document(io.BytesIO(response.content))
    doc_text = '\n'.join(p.text for p in doc.paragraphs).replace('\u00a0', ' ')
    for expected in ['3–5; второй диапазон 3-5', '+7-900-100-20-30', 'ID-42', '/tmp/file-3-5', 'https://example.com/3-5', 'code-3-5', '50-BB-B5-50-31-32', '01010000-10111011', 'Рисунок 2.4 – Схема 3-5', 'Таблица 4.2 – Диапазон 3-5']:
        assert expected in doc_text


def test_http_pdf_preserves_accepted_and_untouched_dashes(dash_export_data, tmp_path):
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    if not client.get('/api/capabilities').json()['pdf_export']:
        pytest.skip('PDF converter is unavailable')
    if not shutil.which('pdftotext'):
        pytest.skip('pdftotext is unavailable')
    response = client.post('/api/generate', data={**dash_export_data, 'format': 'pdf'})
    assert response.status_code == 200, response.text
    pdf = tmp_path / 'report.pdf'
    pdf.write_bytes(response.content)
    result = subprocess.run(['pdftotext', '-layout', str(pdf), '-'], check=True, capture_output=True, text=True)
    pdf_text = result.stdout.replace('\u00a0', ' ')
    for expected in ['3–5; второй диапазон 3-5', '+7-900-100-20-30', 'ID-42', '/tmp/file-3-5', 'https://example.com/3-5', 'code-3-5', '50-BB-B5-50-31-32', '01010000-10111011', 'Рисунок 2.4 – Схема 3-5', 'Таблица 4.2 – Диапазон 3-5']:
        assert expected in pdf_text


def test_docx_generated_captions_default_to_em_dash():
    markdown = "![Схема](figure.png)\n\n| A |\n|---|\n| 1 |"
    document = docx.Document(build_docx_report(
        ReportMetadata(), markdown, options=GenerateOptions(include_title_page=False)
    ))
    paragraphs = [paragraph.text for paragraph in document.paragraphs]
    assert "Рисунок\u00a01\u00a0— Схема" in paragraphs
    assert "Таблица\u00a01\u00a0— Исходные данные и\u00a0параметры" in paragraphs
