"""Regression tests for source-positioned dash review."""

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.engine.typography import apply_typography_outside_code


def test_dash_review_returns_utf16_offsets_and_skips_literals():
    text = '😀 3-5\nРисунок 2.3 - Схема\n![Схема](a.png)\n`4-6` $7-8$ 2025-01-02 https://example.com/1-2\n```\n9-10\n```'
    response = TestClient(app).post('/api/review/dashes', json={'content': text})
    assert response.status_code == 200
    suggestions = response.json()['suggestions']
    assert [(s['start'], s['end'], s['original'], s['replacement'], s['kind']) for s in suggestions] == [
        (4, 5, '-', '–', 'range'), (18, 21, ' - ', ' — ', 'caption')
    ]


def test_autofix_preserves_code_and_valid_caption_dash():
    text = 'Рисунок 2.3 – Схема\n\n~~~text\n3-5\n~~~\n\n`Рисунок 2.3 - Схема`\n\n2025-01-02 $1-2$'
    response = TestClient(app).post('/api/autofix', data={'content': text})
    result = response.json()['fixed_content']
    assert '2.3 – Схема' in result
    assert '~~~text\n3-5\n~~~' in result
    assert '`Рисунок 2.3 - Схема`' in result
    assert '2025-01-02 $1-2$' in result


def test_autofix_preserves_unknown_grammatical_subjects():
    text = 'Система находится в активном состоянии.\nСхема находится в активном состоянии.'
    response = TestClient(app).post('/api/autofix', data={'content': text})
    assert response.json()['fixed_content'].replace('\u00a0', ' ') == text


def test_review_skips_technical_identifiers_and_non_caption_titles():
    text = '# Таблица 2.3 - Название\nКод АБ-12-34, телефон +7 (000) 123-45-67.\nФормула $5-3=2$.\nТаблица 2.3 - Данные\n\n| A |\n|---|\n| 1 |'
    suggestions = TestClient(app).post('/api/review/dashes', json={'content': text}).json()['suggestions']
    assert [(s['kind'], s['context']) for s in suggestions] == [('caption', 'Таблица 2.3 - Данные')]


def test_review_and_autofix_protect_multiline_math_and_link_destinations():
    text = '$$\nx=3-5\n$$\n[Источник](https://example.org/3-5)\n\nДиапазон 10-20.'
    client = TestClient(app)
    suggestions = client.post('/api/review/dashes', json={'content': text}).json()['suggestions']
    assert [(s['kind'], s['context']) for s in suggestions] == [('range', 'Диапазон 10-20.')]
    fixed = client.post('/api/autofix', data={'content': text}).json()['fixed_content']
    assert '$$\nx=3-5\n$$' in fixed
    assert 'https://example.org/3-5' in fixed


def test_only_actual_captions_and_separator_spacing_are_reviewed():
    text = ('Таблица 2 - Просто текст\n\nРисунок 2 - Пример текста\n\n'
            'Другой абзац.\n\n![Рисунок 2.4–Схема](a.png)\n\nТаблица 2.3—Данные\n\n| A |\n|---|\n| 1 |')
    suggestions = TestClient(app).post('/api/review/dashes', json={'content': text}).json()['suggestions']
    assert [(s['original'], s['replacement']) for s in suggestions] == [('–', ' – '), ('—', ' — ')]
    for item in suggestions:
        raw = text.encode('utf-16-le')[2 * item['start']:2 * item['end']].decode('utf-16-le')
        assert raw == item['original']


def test_prose_punctuation_is_not_treated_as_caption_without_media():
    text = 'Рисунок 2 - пример текста\n\nТаблица 2 - пример'
    assert TestClient(app).post('/api/review/dashes', json={'content': text}).json()['suggestions'] == []


def test_lint_uses_the_same_range_decisions_as_review():
    from backend.app.engine.typography import find_dash_suggestions, find_numeric_range_hyphens

    text = '😀 3-5, 2025-01-02, АБ-12-34, $7-8$, 10:00-11:00, `9-10`.'
    suggestions = [item for item in find_dash_suggestions(text) if item['kind'] == 'range']
    assert [item['context'] for item in suggestions] == [text, text]
    assert find_numeric_range_hyphens(text) == ['3-5', '10:00-11:00']


def test_audit_literals_survive_review_and_all_typography():
    text = '01010101-10101010, ISO 9001-2015, 5-3=2, 10-12.docx'
    assert TestClient(app).post('/api/review/dashes', json={'content': text}).json()['suggestions'] == []
    assert apply_typography_outside_code(text) == text


def test_autofix_preserves_inline_citations_and_assignment_heading():
    text = '## Задание\n\nЛитерал `[cite: 3]`.'
    result = TestClient(app).post('/api/autofix', data={'content': text}).json()['fixed_content']
    assert result == text


def test_typography_does_not_change_dates_math_or_urls():
    text = '2025-01-02 $1-2$ https://example.com/1-2 3-5'
    assert apply_typography_outside_code(text) == text.replace('3-5', '3–5')
