"""Normalize Russian typography and text formatting under GOST 7.32-2017."""

import re
from markdown_it import MarkdownIt
from markdown_it.rules_inline.backticks import backtick

NBSP = '\u00a0'
NB_HYPHEN = '\u2011'

_NUMERIC_RANGE_RE = re.compile(
    r'(?<![\w.:])(?:\d{1,2}:\d{2}-\d{1,2}:\d{2}|\d+(?:[.,]\d+)?-\d+(?:[.,]\d+)?)(?![\w-])'
)
_PROTECTED_RANGE_RE = re.compile(
    r'(?ix)'
    r'(?<![\w])(?:гост|сто|ост)\s+р?\s*(?:\d+(?:[.,]\d+)*\s+)?\d+(?:[.,]\d+)*-\d+(?![\w-])'
    r'|(?<![\w])р\s+(?:\d+(?:[.,]\d+)*\s+)?\d+(?:[.,]\d+)*-\d+(?![\w-])'
    r'|(?<!\w)\d{4}-\d{2}-\d{2}(?!\w)'
    r'|(?<!\w)[01]{8}(?:-[01]{8})+(?!\w)'
    r'|(?<!\w)iso\s+\d+(?:-\d+)+(?!\w)'
    r'|(?<![\w.])\d+(?:[.,]\d+)?-\d+(?:[.,]\d+)?\s*=\s*[-+]?\d'
    r'|(?<![\w.])\d+-\d+\.[a-z][a-z0-9]{1,9}(?!\w)'
    r'|(?<!\w)[\w]+(?:-\d+){2,}(?![\w-])'
    r'|\${1,2}[^$\n]+\${1,2}'
    r'|\]\([^\n)]*\)'
    r'|\b(?:https?|ftp)://[^\s<>()]+'
    r'|(?<![\w])[^\s<>()\[\]]*[\\/][^\s<>()\[\]]*'
    r'|(?<![\w])v?\d+(?:\.\d+){2,}(?:[-+][\w.-]+)?'
)

def _capture_code_span(state, silent):
    start = state.pos
    count = len(state.tokens)
    matched = backtick(state, silent)
    if not silent and len(state.tokens) > count and state.tokens[-1].type == "code_inline":
        state.env["code_spans"].append((start, state.pos))
    return matched

_inline_markdown = MarkdownIt("commonmark")
_inline_markdown.inline.ruler.at("backticks", _capture_code_span)

def strip_trailing_dot(text: str) -> str:
    """Remove a single trailing period while preserving ellipses."""
    s = (text or '').strip()
    if s.endswith('.') and not s.endswith('..'):
        s = s[:-1].rstrip()
    return s


def inline_code_spans(text: str) -> list[tuple[int, int]]:
    """Return source offsets of Markdown inline code spans."""
    spans = []
    _inline_markdown.parseInline(text, {"code_spans": spans})
    return spans


def display_math_lines(markdown: str) -> set[int]:
    """Return lines intersecting paired display-math delimiters."""
    lines = set()
    cursor = 0
    line = 0
    for match in re.finditer(r'\$\$[\s\S]*?\$\$', markdown):
        line += markdown.count('\n', cursor, match.start())
        lines.update(range(line, line + match.group().count('\n') + 1))
        line += match.group().count('\n')
        cursor = match.end()
    return lines


def find_dash_suggestions(markdown: str) -> list[dict]:
    """Find actionable dash replacements with UTF-16 offsets into the source."""
    blocked = bytearray(len(markdown))
    lines = markdown.splitlines(keepends=True)
    offsets = [0]
    for line in lines:
        offsets.append(offsets[-1] + len(line))
    for token in MarkdownIt("commonmark").parse(markdown):
        if token.type in ("fence", "code_block") and token.map:
            start, end = (offsets[min(i, len(lines))] for i in token.map)
            blocked[start:end] = b'\x01' * (end - start)
    for match in re.finditer(r'\$\$[\s\S]*?\$\$', markdown):
        blocked[match.start():match.end()] = b'\x01' * (match.end() - match.start())
    for line_index, line in enumerate(lines):
        start = offsets[line_index]
        spans = []
        _inline_markdown.parseInline(line, {"code_spans": spans})
        spans.extend((m.start(), m.end()) for m in _PROTECTED_RANGE_RE.finditer(line))
        for left, right in spans:
            blocked[start + left:start + right] = b'\x01' * (right - left)
    candidates = []
    caption_re = re.compile(r'(?i)^(рисунок|рис\.|таблица|табл\.?|листинг)\s+\d+(?:\.\d+)*([ \t]*)([-–—])([ \t]*)(?=\S)')
    image_re = re.compile(r'!\[([^\]\n]*)\]\([^\n)]*\)')
    table_parser = MarkdownIt('commonmark').enable('table')
    table_starts = {token.map[0] for token in table_parser.parse(markdown) if token.type == 'table_open' and token.map}
    image_lines = {i for i, line in enumerate(lines) if image_re.search(line) and not blocked[offsets[i]]}
    previous_nonblank = []
    previous = -1
    for i, line in enumerate(lines):
        previous_nonblank.append(previous)
        if line.strip():
            previous = i
    next_nonblank = [len(lines)] * len(lines)
    following = len(lines)
    for i in range(len(lines) - 1, -1, -1):
        next_nonblank[i] = following
        if lines[i].strip():
            following = i
    for i, line in enumerate(lines):
        stripped = line.strip()
        targets = []
        for image in image_re.finditer(line):
            targets.append((image.group(1), offsets[i] + image.start(1), True))
        previous = previous_nonblank[i]
        following = next_nonblank[i]
        if previous in image_lines or following in image_lines or following in table_starts:
            targets.append((stripped, offsets[i] + len(line) - len(line.lstrip()), False))
        for value, base, is_alt in targets:
            match = caption_re.match(value)
            if not match:
                continue
            label = match.group(1).lower()
            if is_alt and not label.startswith('рис'):
                continue
            if not is_alt and ((label.startswith('табл') and following not in table_starts) or
                                      (label.startswith('рис') and previous not in image_lines and following not in image_lines) or
                                      label.startswith('листинг')):
                continue
            start, end = base + match.start(2), base + match.end(4)
            original = markdown[start:end]
            dash = match.group(3)
            replacement = ' ' + ('—' if dash == '-' else dash) + ' '
            if not any(blocked[start:end]) and original != replacement:
                candidates.append((start, end, replacement, 'caption'))
    for match in _NUMERIC_RANGE_RE.finditer(markdown):
        pos = match.start() + match.group().index('-')
        if not any(blocked[match.start():match.end()]):
            candidates.append((pos, pos + 1, '–', 'range'))
    result = []
    previous_pos = 0
    utf16_pos = 0
    line_start = 0
    line_end = markdown.find('\n')
    if line_end < 0:
        line_end = len(markdown)
    for pos, end, replacement, kind in sorted(candidates):
        while pos > line_end:
            line_start = line_end + 1
            line_end = markdown.find('\n', line_start)
            if line_end < 0:
                line_end = len(markdown)
        utf16_pos += len(markdown[previous_pos:pos].encode('utf-16-le')) // 2
        previous_pos = pos
        original = markdown[pos:end]
        result.append({'start': utf16_pos, 'end': utf16_pos + len(original.encode('utf-16-le')) // 2,
                       'original': original, 'replacement': replacement, 'kind': kind,
                       'context': markdown[max(line_start, pos - 80):min(line_end, end + 80)]})
    return result


def find_numeric_range_hyphens(markdown: str) -> list[str]:
    """Find ASCII hyphens used between numbers in prose text.

    Markdown code, URLs, file paths, semantic-version-like values, and standard
    designations are excluded because their hyphens are literal data.
    """
    positions = {item['start'] for item in find_dash_suggestions(markdown) if item['kind'] == 'range'}
    matches = []
    utf16_offset = 0
    cursor = 0
    for match in _NUMERIC_RANGE_RE.finditer(markdown):
        pos = match.start() + match.group().index('-')
        utf16_offset += len(markdown[cursor:pos].encode('utf-16-le')) // 2
        cursor = pos
        if utf16_offset in positions:
            matches.append(match.group())
    return matches


def _replace_numeric_ranges(text: str) -> str:
    """Use an en dash in unprotected numeric and time ranges."""
    parts = []
    cursor = 0
    for protected in _PROTECTED_RANGE_RE.finditer(text):
        unprotected = text[cursor:protected.start()]
        parts.append(_NUMERIC_RANGE_RE.sub(lambda match: match.group(0).replace('-', '–'), unprotected))
        parts.append(protected.group(0))
        cursor = protected.end()
    parts.append(_NUMERIC_RANGE_RE.sub(lambda match: match.group(0).replace('-', '–'), text[cursor:]))
    return ''.join(parts)

def apply_typography_rules(text: str, *, preserve_dashes: bool = False, preserve_en_dash: bool = False) -> str:
    """Apply Russian typography rules under GOST 7.32-2017.

    Bind short prepositions/conjunctions, numbered references, and measurement
    units with nonbreaking spaces. Normalize word-separating dashes, numeric
    ranges, and paired quotation marks, and keep technical hyphenated terms
    together.
    """
    if not text:
        return text

    # Normalize word-separating dashes to NBSP plus em dash.
    # Preserve arithmetic minus signs between numbers.
    def _dash_repl(m: 're.Match') -> str:
        left, right = m.group(1), m.group(2)
        if (preserve_en_dash and '–' in m.group(0)) or (left[-1:].isdigit() and right[:1].isdigit()):
            return m.group(0)
        return f'{left}{NBSP}— {right}'

    if not preserve_dashes:
        text = re.sub(r'(\S)\s+[-–—]\s+(\S)', _dash_repl, text)

    # Bind short prepositions and conjunctions to the following word.
    text = re.sub(r'\b([вВ]|[нН]а|[сС]|[пП]о|[кК]|[уУ]|[оО]|[иИ]з|[зЗ]а|[оО]т|[иИ]|[аА]|[нН]о|[дД]о|[пП]од|[пП]ри|[бБ]ез|[сС]о|[кК]о|[вВ]о|[оО]б|[оО]бо|[дД]ля|[нН]ад|[пП]ро|[мМ]еж)\s+', rf'\g<1>{NBSP}', text)

    # Bind initials and surnames in either order.
    text = re.sub(r'\b([А-ЯЁ]\.\s*[А-ЯЁ]\.)\s+([А-ЯЁ][а-яё\-]+)', rf'\g<1>{NBSP}\g<2>', text)
    text = re.sub(r'\b([А-ЯЁ][а-яё\-]+)\s+([А-ЯЁ]\.\s*[А-ЯЁ]\.)', rf'\g<1>{NBSP}\g<2>', text)

    # Bind reference labels to their numbers.
    text = re.sub(r'(?i)\b(рисун(?:ок|ка|ку|ком|ке|ки|ках)|рис\.|таблиц(?:а|ы|е|у|ей|ам|ах)|табл\.|листинг(?:а|у|ом|е|и)?|вариант(?:а|у|ом|е)?|групп(?:а|ы|е|у|ой)?|стр\.|с\.)\s+(\d+)', rf'\g<1>{NBSP}\g<2>', text)
    # The numero sign is not a word character, so a word boundary cannot match it.
    text = re.sub(r'(?:(?<=\s)|^)(№)\s*(\d+)', rf'\g<1>{NBSP}\g<2>', text)

    # Bind numbers to measurement units and year suffixes.
    text = re.sub(r'(\d+)\s+(мм|см|м|км|мс|с|мин|ч|байт|КБ|МБ|ГБ|бит|кбит|Мбит|Гбит|Гц|кГц|МГц|ГГц|В|А|Вт|кВт|pt|dxa|г\.|года)(?!\w)', rf'\g<1>{NBSP}\g<2>', text)

    # Use an en dash for numeric and time ranges; technical literals stay unchanged.
    if not preserve_dashes:
        text = _replace_numeric_ranges(text)

    # Convert paired quotation marks to guillemets without changing
    # unpaired inch marks such as 15" or 2.5".
    text = re.sub(r'[“„]([^”„\n]+?)[”"]', r'«\1»', text)
    text = re.sub(r'(?<!\d)"([^"\n]+?)"', r'«\1»', text)

    if preserve_dashes:
        return text

    # Nonbreaking hyphens (U+2011) keep MAC addresses together.
    text = re.sub(
        r'\b[0-9A-Fa-f]{2}(?:-[0-9A-Fa-f]{2}){5}\b',
        lambda m: m.group(0).replace('-', NB_HYPHEN),
        text
    )

    # Keep hyphen-separated binary octets together.
    text = re.sub(
        r'\b[01]{8}(?:-[01]{8})+\b',
        lambda m: m.group(0).replace('-', NB_HYPHEN),
        text
    )

    # Keep hyphenated technical terms and abbreviations together.
    text = re.sub(
        r'\b(MAC|IPv4|IPv6|IP|Wi|TCP|UDP|DHCP|DNS|USB|Web|LAN|VLAN)-([а-яёА-ЯЁa-zA-Z0-9]+)\b',
        lambda m: f'{m.group(1)}{NB_HYPHEN}{m.group(2)}',
        text
    )
    text = re.sub(r'\bWi-Fi\b', f'Wi{NB_HYPHEN}Fi', text)

    return text

def apply_typography_outside_code(text: str, *, preserve_dashes: bool = False, preserve_en_dash: bool = False) -> str:
    """Preserve original code spans with delimiters of any length."""
    spans = []
    _inline_markdown.parseInline(text, {"code_spans": spans})
    spans.extend((match.start(), match.end()) for match in _PROTECTED_RANGE_RE.finditer(text))
    parts = []
    offset = 0
    for start, end in sorted(spans):
        if end <= offset:
            continue
        start = max(start, offset)
        parts.append(apply_typography_rules(text[offset:start], preserve_dashes=preserve_dashes, preserve_en_dash=preserve_en_dash))
        parts.append(text[start:end])
        offset = end
    parts.append(apply_typography_rules(text[offset:], preserve_dashes=preserve_dashes, preserve_en_dash=preserve_en_dash))
    return "".join(parts)

def clean_heading_text(title: str, *, preserve_dashes: bool = False) -> str:
    """Remove a heading's trailing period and apply GOST 7.32 typography."""
    clean = strip_trailing_dot(title)
    return apply_typography_rules(clean, preserve_dashes=preserve_dashes)

def clean_figure_caption(alt: str, figure_number: "int | str", *, preserve_dashes: bool = False) -> str:
    """Format a GOST 7.32 figure caption using the supplied number verbatim.

    Compound author numbers are preserved; automatic numbering is a fallback.
    """
    clean = strip_trailing_dot(alt)
    # A number-only caption is also a prefix; strip it to avoid duplicate labels.
    clean = re.sub(r'^(рисунок|рис\.?)\s*\d+(?:\.\d+)*\s*[:–—.\-]?\s*', '', clean, flags=re.IGNORECASE)
    clean = apply_typography_rules(clean, preserve_dashes=preserve_dashes)
    if not clean:
        clean = "Иллюстрация"
    first_letter = re.search(r'[^\W\d_]', clean, flags=re.UNICODE)
    if first_letter:
        index = first_letter.start()
        clean = clean[:index] + clean[index].upper() + clean[index + 1:]
    return f"Рисунок{NBSP}{figure_number}{NBSP}— {clean}"

def clean_table_caption(title: str, table_number: "int | str", *, preserve_dashes: bool = False) -> str:
    """Format a GOST 7.32 table caption, preserving compound numbers verbatim."""
    clean = strip_trailing_dot(title)
    clean = re.sub(r'^(таблица|табл\.?)\s*\d+(?:\.\d+)*\s*[:–—.\-]?\s*', '', clean, flags=re.IGNORECASE)
    clean = apply_typography_rules(clean, preserve_dashes=preserve_dashes)
    if not clean:
        clean = "Исходные данные и параметры"
    return f"Таблица{NBSP}{table_number}{NBSP}— {clean}"

def clean_listing_caption(info: str, listing_number: int) -> str:
    """Format a listing caption with an explicit title or source-code language."""
    info = info.strip()
    if ":" in info:
        _, filename = info.split(":", 1)
        clean_name = filename.strip()
        return f"Листинг{NBSP}{listing_number} — {clean_name}"

    title_match = re.search(r'title=["\'](.*?)["\']', info)
    if title_match:
        clean_name = title_match.group(1).strip()
        return f"Листинг{NBSP}{listing_number} — {clean_name}"

    paren_match = re.search(r'\((.*?)\)', info)
    if paren_match:
        clean_name = paren_match.group(1).strip()
        return f"Листинг{NBSP}{listing_number} — {clean_name}"

    lang = info.split()[0] if info else ""
    if lang:
        return f"Листинг{NBSP}{listing_number} — Исходный код ({lang})"
    return f"Листинг{NBSP}{listing_number} — Исходный код"
