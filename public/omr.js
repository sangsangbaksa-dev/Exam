import { SUBJECTS } from './engine.js';

const CHOICES = [1, 2, 3, 4, 5];
const MAX_QUESTIONS = 100;
const MAX_PAPER_SIZE = 25 * 1024 * 1024;
const DRAFT_KEY = 'gyosi.omr.v1';
const PDF = 'application/pdf';
const DIGITS = Array.from({ length: 10 }, (_, index) => index);
const BUBBLES = ['①', '②', '③', '④', '⑤'];
const DEFAULT_COUNT = 45;
let activeView;
let database;

const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

function answer(value, question, choiceCount) {
  if (question <= choiceCount) {
    if (/^[1-5]$/.test(String(value))) return Number(value);
    throw new Error(`${question}번 정답은 1~5 중 하나여야 합니다.`);
  }
  if (/^\d{1,3}$/.test(String(value))) return Number(value);
  throw new Error(`${question}번 단답형 정답은 0~999 사이의 정수여야 합니다.`);
}

export function numericResponse(digits) {
  const first = digits.findIndex((digit) => digit !== null);
  if (first === -1 || digits.slice(first).some((digit) => digit === null)) return null;
  return Number(digits.slice(first).join(''));
}

function weight(value, question) {
  const parsed = Number(value);
  if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(String(value)) || parsed <= 0 || parsed > 100) {
    throw new Error(`${question}번 배점은 0 초과 100 이하, 소수 둘째 자리까지 입력해 주세요.`);
  }
  return parsed;
}

export function parseAnswerKey(text, count, choiceCount = count) {
  const normalized = text.normalize('NFKC').replace(/^\uFEFF/, '').trim();
  if (!normalized) throw new Error('정답표를 입력해 주세요.');
  const lines = normalized.split(/\r?\n/).filter((line) => line.trim());
  const splitRow = (line) => line.trim().split(/\s*[,;\t:|=]\s*|\s+/).map((cell) => cell.replace(/^"|"$/g, ''));
  const rows = lines.map(splitRow);
  const headers = /^(?:문항|번호|문항번호|question(?:_?number)?|no\.?|number|index)$/i;
  const hasHeader = headers.test(rows[0][0]);
  if (hasHeader) rows.shift();
  const looksIndexed = rows.length === count && rows.every((row, index) =>
    row.length >= 2 && row.length <= 3 && Number(row[0]) === index + 1,
  );
  if (hasHeader || looksIndexed) {
    if (rows.length !== count) throw new Error(`정답표에 ${count}개 문항을 입력해 주세요.`);
    const answers = Array(count);
    const weights = Array(count);
    for (const row of rows) {
      const number = Number(row[0]);
      if (!Number.isInteger(number) || number < 1 || number > count || row.length < 2 || row.length > 3) {
        throw new Error('정답표는 문항 번호, 정답, 배점(선택) 순서로 입력해 주세요.');
      }
      const index = number - 1;
      if (answers[index] !== undefined) throw new Error(`${number}번 문항이 중복되었습니다.`);
      answers[index] = answer(row[1], number, choiceCount);
      weights[index] = row.length === 3 && row[2] !== '' ? weight(row[2], number) : null;
    }
    return { answers, weights };
  }

  const values = rows.length === 1 && rows[0].length === 1 && choiceCount === count && /^[1-5]+$/.test(rows[0][0])
    ? [...rows[0][0]]
    : rows.flat();
  if (values.length !== count) throw new Error(`정답을 ${count}개 입력해 주세요. 현재 ${values.length}개입니다.`);
  return { answers: values.map((value, index) => answer(value, index + 1, choiceCount)), weights: Array(count).fill(null) };
}

export function gradeOMR(answers, key, weights, choiceCount = key.length) {
  if (answers.length !== key.length || key.length !== weights.length || !key.length) {
    throw new Error('답안, 정답표, 배점의 문항 수가 일치해야 합니다.');
  }
  let points = 0;
  let maximum = 0;
  let correct = 0;
  let wrong = 0;
  let blank = 0;
  const rows = key.map((expected, index) => {
    const number = index + 1;
    const actual = answers[index] ?? null;
    const marks = Math.round(weight(weights[index], number) * 100);
    answer(expected, number, choiceCount);
    if (actual !== null) answer(actual, number, choiceCount);
    maximum += marks;
    let status = 'blank';
    if (actual === expected) {
      status = 'correct';
      points += marks;
      correct += 1;
    } else if (actual !== null) {
      status = 'wrong';
      wrong += 1;
    } else {
      blank += 1;
    }
    return { number, expected, actual, weight: marks / 100, status };
  });
  return { points: points / 100, maximum: maximum / 100, correct, wrong, blank, rows };
}

function emptyDraft(count = DEFAULT_COUNT) {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title: '',
    subjectId: SUBJECTS[0].id,
    gradedAt: null,
    count,
    choiceCount: count,
    digits: Array.from({ length: count }, () => [null, null, null]),
    answers: Array(count).fill(null),
    key: Array(count).fill(null),
    weights: Array(count).fill(1),
    graded: false,
    review: false,
  };
}

function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY));
    const count = saved?.count;
    if (!Number.isInteger(count) || count < 1 || count > MAX_QUESTIONS) return emptyDraft();
    const draft = emptyDraft(count);
    if (Number.isInteger(saved.choiceCount) && saved.choiceCount >= 0 && saved.choiceCount <= count) draft.choiceCount = saved.choiceCount;
    if (typeof saved.id === 'string' && saved.id) draft.id = saved.id;
    if (typeof saved.title === 'string') draft.title = saved.title.slice(0, 80);
    if (SUBJECTS.some(({ id }) => id === saved.subjectId)) draft.subjectId = saved.subjectId;
    if (Number.isFinite(saved.gradedAt) && saved.gradedAt > 0) draft.gradedAt = saved.gradedAt;
    for (let index = 0; index < count; index += 1) {
      if (CHOICES.includes(saved.answers?.[index])) draft.answers[index] = saved.answers[index];
      const expected = saved.key?.[index];
      if (expected !== null && expected !== undefined) {
        try { draft.key[index] = answer(expected, index + 1, draft.choiceCount); } catch {}
      }
      const digits = saved.digits?.[index];
      if (Array.isArray(digits) && digits.length === 3) {
        draft.digits[index] = digits.map((digit) => DIGITS.includes(digit) ? digit : null);
      }
      try {
        draft.weights[index] = weight(saved.weights?.[index], index + 1);
      } catch {
        continue;
      }
    }
    draft.graded = saved.graded === true && draft.key.every((value) => value !== null);
    draft.review = draft.graded && saved.review === true;
    return draft;
  } catch {
    return emptyDraft();
  }
}

function markedAnswers(draft) {
  return draft.answers.map((choice, index) => index < draft.choiceCount ? choice : numericResponse(draft.digits[index]));
}

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error('이 브라우저에서 시험지를 기기에 보관할 수 없습니다.'));
        return;
      }
      const request = indexedDB.open('gyosi-omr', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('papers');
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          database = undefined;
        };
        resolve(request.result);
      };
      request.onerror = request.onblocked = () => reject(new Error('시험지 저장소를 열 수 없습니다.'));
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

async function paperRequest(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('papers', mode);
    const request = operation(transaction.objectStore('papers'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('시험지 저장소 오류가 발생했습니다.'));
  });
}

export async function identifyPaper(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const matches = (signature) => signature.every((byte, index) => bytes[index] === byte);
  if (matches([37, 80, 68, 70, 45])) return PDF;
  if (matches([255, 216, 255])) return 'image/jpeg';
  if (matches([137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  throw new Error('PDF, JPG, PNG 형식의 시험지를 선택해 주세요.');
}

export function renderOMR() {
  return `<div class="omr" data-omr>
    <header class="omr-heading"><div><p class="omr-eyebrow">실전 연습</p><h1>OMR 채점</h1>
      <p>시험지를 열고 답안을 마킹한 뒤, 정답표를 입력해 채점하세요.</p></div></header>
    <div class="omr-status" data-omr-message role="status"></div>
    <div class="omr-grid">
      <div class="omr-column">
        <section class="omr-card omr-paper" aria-labelledby="omr-paper-title">
          <div class="omr-section-title"><h2 id="omr-paper-title">시험지</h2><label class="omr-button omr-upload">
            시험지 선택<input type="file" aria-label="시험지 선택" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" data-paper-file>
          </label></div>
          <div data-paper-state class="omr-paper-state"><p>PDF, JPG, PNG · 최대 25MB</p></div>
          <p class="omr-storage-note">시험지와 답안은 이 브라우저에 보관됩니다.</p>
        </section>
        <section class="omr-card" aria-labelledby="omr-key-title">
          <details class="omr-key-editor" data-key-editor>
          <summary id="omr-key-title">정답표 편집</summary>
          <div class="omr-key-fields" data-key-fields></div>
          <p class="omr-hint">시험지에 대응하는 별도 정답표를 사용하세요. 기본 배점은 문항당 1점입니다.</p>
          <details class="omr-import"><summary>정답표 붙여넣기 또는 파일 가져오기</summary>
            <label for="omr-pasted-key">쉼표나 줄바꿈으로 구분한 정답 또는 문항, 정답, 배점 순서</label>
            <textarea id="omr-pasted-key" rows="4" data-key-text placeholder="1, 4, 2, 5, …"></textarea>
            <div class="omr-actions">
              <button type="button" class="omr-button" data-action="apply-key">정답표 적용</button>
              <label class="omr-button omr-upload">CSV/TXT 가져오기<input type="file" aria-label="정답표 파일 가져오기" accept=".csv,.txt,.tsv,text/plain,text/csv,text/tab-separated-values" data-key-file></label>
            </div>
          </details>
          <div class="omr-weight-row"><label for="omr-common-weight">전체 배점</label>
            <input id="omr-common-weight" type="number" min="0.01" max="100" step="0.01" value="1">
            <button type="button" class="omr-button" data-action="apply-weight">일괄 적용</button></div>
          </details>
          <div class="omr-actions">
            <button type="button" class="omr-button omr-primary" data-action="grade">채점하기</button>
            <button type="button" class="omr-button" data-action="review" hidden>오답 복습</button>
            <button type="button" class="omr-button omr-danger" data-action="reset">답안 및 정답표 초기화</button>
          </div>
          <div data-omr-result class="omr-result" aria-live="polite"></div>
          <div class="omr-record" data-record hidden>
            <label>과목<select data-record-subject>${SUBJECTS.map(({ id, name }) => `<option value="${id}">${name}</option>`).join('')}</select></label>
            <label>기록 이름<input type="text" maxlength="80" data-record-title placeholder="예: 6월 모의고사"></label>
            <button type="button" class="omr-button" data-action="save-record">학습 기록에 저장</button>
          </div>
        </section>
      </div>
      <section class="omr-card omr-sheet" aria-labelledby="omr-sheet-title">
        <div class="omr-section-title">
          <div><h2 id="omr-sheet-title">답안지</h2><p class="omr-hint" data-omr-progress></p></div>
          <button class="omr-button" type="button" data-action="scan-sheet">종이 답안지 인식</button>
        </div>
        <div class="omr-sheet-controls">
          <label>답안지 형식<select data-format>
            <option value="choice">객관식</option><option value="math">수학형 · 22 + 8</option><option value="custom">직접 설정</option>
          </select></label>
          <label>문항 수 <input type="number" min="1" max="${MAX_QUESTIONS}" step="1" data-count></label>
          <label>객관식 문항 수 <input type="number" min="0" max="${MAX_QUESTIONS}" step="1" data-choice-count></label>
        </div>
        <div class="omr-print-sheet">
          <header class="omr-print-head"><strong>답 안 지</strong><span>한 문항에 하나만 표시하세요</span></header>
          <div data-omr-rows></div>
        </div>
      </section>
    </div>
  </div>`;
}

function paintRows(view) {
  const { root, draft, result } = view;
  const rows = draft.answers.map((_, index) => index).filter((index) =>
    !result || !draft.review || result.rows[index].status !== 'correct',
  );
  const group = (indexes, row) => indexes.map(row).join('');
  const choiceRows = group(rows.filter((index) => index < draft.choiceCount), (index) => {
    const number = index + 1;
    return `<div class="omr-print-row" data-row="${index}"><b>${number}</b>
      <div class="omr-bubbles" role="group" aria-label="${number}번 답안">
        ${CHOICES.map((choice) => `<button type="button" class="omr-bubble" aria-label="${number}번 답안 ${choice}" aria-pressed="${draft.answers[index] === choice}" data-mark="${index}" data-choice="${choice}">${BUBBLES[choice - 1]}</button>`).join('')}
      </div><span class="omr-row-result" data-row-result></span></div>`;
  });
  const digitRows = group(rows.filter((index) => index >= draft.choiceCount), (index) => {
    const number = index + 1;
    return `<div class="omr-digit-question" data-row="${index}"><div class="omr-digit-head"><b>${number}</b><span data-digit-value="${index}">${numericResponse(draft.digits[index]) ?? '—'}</span><span class="omr-row-result" data-row-result></span></div>
      ${['백', '십', '일'].map((place, column) => `<div class="omr-digit-column"><span>${place}</span><div role="group" aria-label="${number}번 ${place}의 자리">
        ${DIGITS.map((digit) => `<button type="button" class="omr-bubble" aria-label="${number}번 ${place}의 자리 ${digit}" aria-pressed="${draft.digits[index][column] === digit}" data-digit-question="${index}" data-column="${column}" data-digit="${digit}">${digit}</button>`).join('')}
      </div></div>`).join('')}
    </div>`;
  });
  root.querySelector('[data-omr-rows]').innerHTML = rows.length
    ? `${choiceRows ? `<section><h3>객관식</h3><div class="omr-choice-grid">${choiceRows}</div></section>` : ''}
      ${digitRows ? `<section><h3>단답형</h3><div class="omr-digit-grid">${digitRows}</div></section>` : ''}`
    : '<p>복습할 문항이 없습니다.</p>';
  paintResults(view);
}

function paintKey({ root, draft }) {
  root.querySelector('[data-key-fields]').innerHTML = draft.key.map((value, index) => {
    const number = index + 1;
    const keyInput = index < draft.choiceCount
      ? `<select aria-label="${number}번 정답" data-answer-key="${index}"><option value="">—</option>
         ${CHOICES.map((choice) => `<option value="${choice}" ${value === choice ? 'selected' : ''}>${choice}</option>`).join('')}</select>`
      : `<input aria-label="${number}번 단답형 정답" type="number" min="0" max="999" step="1" value="${value ?? ''}" data-answer-key="${index}">`;
    return `<div><b>${number}</b>${keyInput}<input aria-label="${number}번 배점" type="number" min="0.01" max="100" step="0.01" value="${draft.weights[index]}" data-weight="${index}"></div>`;
  }).join('');
}

function paintFormat({ root, draft }) {
  root.querySelector('[data-count]').value = draft.count;
  const choiceCountInput = root.querySelector('[data-choice-count]');
  choiceCountInput.value = draft.choiceCount;
  choiceCountInput.max = draft.count;
  root.querySelector('[data-action="scan-sheet"]').disabled = draft.choiceCount === 0;
}

function paintResults({ root, draft, result }) {
  const completed = markedAnswers(draft).filter((value) => value !== null).length;
  root.querySelector('[data-omr-progress]').textContent = `마킹 ${completed} / ${draft.count} · 미응답 ${draft.count - completed}`;
  root.querySelector('[data-action="grade"]').textContent = result ? '다시 채점' : '채점하기';
  const review = root.querySelector('[data-action="review"]');
  review.hidden = !result;
  review.textContent = draft.review ? '전체 문항 보기' : '오답·미응답 복습';
  root.querySelector('[data-record]').hidden = !result;
  root.querySelector('[data-omr-result]').innerHTML = result
    ? `<strong>${result.points} / ${result.maximum}점</strong><span>정답 ${result.correct} · 오답 ${result.wrong} · 미응답 ${result.blank}</span>`
    : '';
  root.querySelector('[data-omr-rows]').classList.toggle('omr-scored', Boolean(result));
  for (const row of root.querySelectorAll('[data-row]')) {
    const outcome = result?.rows[Number(row.dataset.row)];
    const cell = row.querySelector('[data-row-result]');
    cell.textContent = outcome
      ? `${{ correct: '정답', wrong: '오답', blank: '미응답' }[outcome.status]} · 정답 ${outcome.expected}`
      : '';
    cell.dataset.outcome = outcome?.status ?? '';
  }
}

function message(view, value, error = false) {
  const element = view.root.querySelector('[data-omr-message]');
  element.textContent = value;
  element.classList.toggle('omr-error', error);
}

function stashDraft(view) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(view.draft));
  } catch {
    message(view, '브라우저에 답안을 저장할 수 없습니다. 화면을 닫기 전에 기록을 확인하세요.', true);
  }
}

function setPaper(view, paper, persistent = true) {
  if (view.paperURL) URL.revokeObjectURL(view.paperURL);
  const element = view.root.querySelector('[data-paper-state]');
  view.paperPersistent = persistent;
  if (!paper) {
    view.paperURL = undefined;
    element.innerHTML = '<p>PDF, JPG, PNG · 최대 25MB</p>';
    return;
  }
  const url = URL.createObjectURL(paper.blob);
  view.paperURL = url;
  const name = escapeHTML(paper.name);
  const preview = paper.blob.type === PDF
    ? `<object class="omr-preview omr-pdf" data="${url}" type="application/pdf" aria-label="시험지 PDF">
        <a href="${url}" target="_blank" rel="noopener">PDF 열기</a></object>`
    : `<img class="omr-preview" src="${url}" alt="${name}">`;
  element.innerHTML = `<div class="omr-file"><strong>${name}</strong>
    <div class="omr-actions"><a class="omr-button" href="${url}" target="_blank" rel="noopener">새 탭에서 열기</a>
    <button type="button" class="omr-button omr-danger" data-action="delete-paper">시험지 삭제</button></div>
    </div>${persistent ? '' : '<p class="omr-error">이 시험지는 현재 화면에서만 열립니다.</p>'}${preview}`;
}

function updateDraft(view) {
  const wasReviewed = view.draft.review;
  view.draft.graded = false;
  view.draft.gradedAt = null;
  view.draft.review = false;
  view.result = undefined;
  if (wasReviewed) paintRows(view);
  else paintResults(view);
  stashDraft(view);
}

function importKey(view, text) {
  const parsed = parseAnswerKey(text, view.draft.count, view.draft.choiceCount);
  view.draft.key = parsed.answers;
  view.draft.weights = view.draft.weights.map((value, index) => parsed.weights[index] ?? value);
  message(view, `${parsed.answers.length}문항의 정답표를 적용했습니다.`);
  updateDraft(view);
  paintKey(view);
}

async function uploadPaper(view, file) {
  const task = ++view.paperTask;
  if (file.size > MAX_PAPER_SIZE) throw new Error('25MB 이하의 시험지를 선택해 주세요.');
  const type = await identifyPaper(file);
  if (activeView !== view || task !== view.paperTask) return;
  const paper = { name: file.name, blob: file.slice(0, file.size, type) };
  try {
    await paperRequest('readwrite', (store) => store.put(paper, 'active'));
  } catch {
    if (activeView === view && task === view.paperTask) {
      setPaper(view, paper, false);
      message(view, '저장 공간 또는 브라우저 권한을 확인해 주세요.', true);
    }
    return;
  }
  if (activeView === view && task === view.paperTask) {
    setPaper(view, paper);
    message(view, '시험지를 이 브라우저에 저장했습니다.');
  }
}

async function deletePaper(view) {
  const task = ++view.paperTask;
  const wasPersistent = view.paperPersistent;
  if (wasPersistent) await paperRequest('readwrite', (store) => store.delete('active'));
  if (activeView === view && task === view.paperTask) {
    setPaper(view);
    message(view, wasPersistent ? '보관한 시험지를 삭제했습니다.' : '현재 화면에서 시험지를 제거했습니다.');
  }
}

async function handleClick(view, event) {
  const button = event.target.closest('button[data-action], button[data-mark], button[data-digit]');
  if (!button) return;
  const { root, draft } = view;
  if (button.dataset.mark !== undefined) {
    const index = Number(button.dataset.mark);
    const choice = Number(button.dataset.choice);
    draft.answers[index] = draft.answers[index] === choice ? null : choice;
    for (const bubble of button.parentElement.children) {
      bubble.setAttribute('aria-pressed', String(Number(bubble.dataset.choice) === draft.answers[index]));
    }
    message(view, '');
    updateDraft(view);
    return;
  }

  if (button.dataset.digit !== undefined) {
    const index = Number(button.dataset.digitQuestion);
    const column = Number(button.dataset.column);
    const digit = Number(button.dataset.digit);
    const digits = draft.digits[index];
    digits[column] = digits[column] === digit ? null : digit;
    for (const bubble of button.parentElement.children) {
      bubble.setAttribute('aria-pressed', String(Number(bubble.dataset.digit) === digits[column]));
    }
    root.querySelector(`[data-digit-value="${index}"]`).textContent = numericResponse(digits) ?? '—';
    message(view, '');
    updateDraft(view);
    return;
  }

  switch (button.dataset.action) {
    case 'scan-sheet':
      window.dispatchEvent(new CustomEvent('gyosi-open-scan', {
        detail: { count: draft.count, choiceCount: draft.choiceCount },
      }));
      break;
    case 'apply-key':
      importKey(view, root.querySelector('[data-key-text]').value);
      break;
    case 'apply-weight': {
      const value = weight(root.querySelector('#omr-common-weight').value, '전체');
      draft.weights.fill(value);
      message(view, '');
      updateDraft(view);
      paintKey(view);
      break;
    }
    case 'grade': {
      const missing = draft.key.indexOf(null);
      if (missing !== -1) {
        root.querySelector("[data-key-editor]").open = true;
        root.querySelector(`[data-answer-key="${missing}"]`)?.focus();
        throw new Error(`${missing + 1}번 정답이 비어 있습니다. 정답표를 모두 입력해 주세요.`);
      }
      view.result = gradeOMR(markedAnswers(draft), draft.key, draft.weights, draft.choiceCount);
      draft.graded = true;
      draft.gradedAt = Date.now();
      message(view, '채점을 완료했습니다.');
      paintResults(view);
      stashDraft(view);
      break;
    }
    case 'save-record': {
      if (!view.result) break;
      const { points, maximum, correct } = view.result;
      const subject = SUBJECTS.find(({ id }) => id === draft.subjectId);
      const detail = {
        id: draft.id,
        subjectId: draft.subjectId,
        title: draft.title.trim() || `${subject.name} OMR`,
        earned: points,
        possible: maximum,
        correct,
        count: draft.count,
        gradedAt: draft.gradedAt ?? Date.now(),
      };
      window.dispatchEvent(new CustomEvent('gyosi-omr-save', { detail }));
      message(view, '');
      stashDraft(view);
      break;
    }
    case 'review':
      draft.review = !draft.review;
      paintRows(view);
      stashDraft(view);
      break;
    case 'reset':
      if (window.confirm('답안, 정답표, 배점과 채점 결과를 지울까요?')) {
        view.draft = emptyDraft(draft.count);
        view.draft.choiceCount = draft.choiceCount;
        view.result = undefined;
        root.querySelector('[data-key-text]').value = '';
        root.querySelector('#omr-common-weight').value = '1';
        root.querySelector('[data-record-subject]').value = view.draft.subjectId;
        root.querySelector('[data-record-title]').value = '';
        message(view, '답안과 정답표를 초기화했습니다.');
        paintRows(view);
        paintKey(view);
        stashDraft(view);
      }
      break;
    case 'delete-paper':
      await deletePaper(view);
      break;
  }
}

async function handleChange(view, event) {
  const input = event.target;
  const { draft, root } = view;
  if (input.matches('[data-paper-file]')) {
    const file = input.files[0];
    input.value = '';
    if (file) await uploadPaper(view, file);
  } else if (input.matches('[data-key-file]')) {
    const file = input.files[0];
    input.value = '';
    if (file) {
      if (file.size > 128 * 1024) throw new Error('128KB 이하의 CSV 또는 TXT 정답표를 선택해 주세요.');
      const text = await file.text();
      if (activeView === view) importKey(view, text);
    }
  } else if (input.matches('[data-format]')) {
    if (input.value === 'math') changeFormat(view, 30, 22);
    if (input.value === 'choice') changeFormat(view, draft.count, draft.count);
    if (input.value === 'custom') root.querySelector('[data-choice-count]').focus();
  } else if (input.matches('[data-count]')) {
    const count = Number(input.value);
    if (!Number.isInteger(count) || count < 1 || count > MAX_QUESTIONS) {
      input.value = draft.count;
      throw new Error(`문항 수는 1~${MAX_QUESTIONS} 사이의 정수로 입력해 주세요.`);
    }
    const choiceCount = draft.choiceCount === draft.count ? count : Math.min(count, draft.choiceCount);
    changeFormat(view, count, choiceCount);
    syncFormat(view);
  } else if (input.matches('[data-choice-count]')) {
    const choiceCount = Number(input.value);
    if (input.value === '' || !Number.isInteger(choiceCount) || choiceCount < 0 || choiceCount > draft.count) {
      input.value = draft.choiceCount;
      throw new Error(`객관식 문항 수는 0~${draft.count} 사이의 정수로 입력해 주세요.`);
    }
    changeFormat(view, draft.count, choiceCount);
    syncFormat(view);
  } else if (input.matches('[data-record-subject]')) {
    if (SUBJECTS.some(({ id }) => id === input.value)) draft.subjectId = input.value;
    stashDraft(view);
  } else if (input.matches('[data-record-title]')) {
    draft.title = input.value.slice(0, 80);
    stashDraft(view);
  } else if (input.matches('[data-answer-key]')) {
    const index = Number(input.dataset.answerKey);
    try {
      draft.key[index] = input.value === '' ? null : answer(input.value, index + 1, draft.choiceCount);
    } catch (error) {
      input.value = draft.key[index] ?? '';
      throw error;
    }
    message(view, '');
    updateDraft(view);
  } else if (input.matches('[data-weight]')) {
    const index = Number(input.dataset.weight);
    try {
      draft.weights[index] = weight(input.value, index + 1);
    } catch (error) {
      input.value = draft.weights[index];
      throw error;
    }
    message(view, '');
    updateDraft(view);
  }
}

function syncFormat(view) {
  const { root, draft } = view;
  const format = draft.choiceCount === draft.count ? 'choice'
    : draft.count === 30 && draft.choiceCount === 22 ? 'math' : 'custom';
  root.querySelector('[data-format]').value = format;
  paintFormat(view);
}

function changeFormat(view, count, choiceCount) {
  const { draft } = view;
  if (count === draft.count && choiceCount === draft.choiceCount) return;
  const losesMark = draft.answers.some((choice, index) => {
    const removed = index >= count;
    const changed = (index < draft.choiceCount) !== (index < choiceCount);
    const marked = choice !== null || draft.key[index] !== null || draft.digits[index].some((digit) => digit !== null);
    return ((removed || changed) && marked) || (removed && draft.weights[index] !== 1);
  });
  if (losesMark && !window.confirm('바뀌는 문항의 기존 답안과 정답을 지울까요?')) {
    syncFormat(view);
    return;
  }
  const resized = {
    ...draft,
    ...Object.fromEntries(['answers', 'key', 'weights', 'digits'].map((key) => [key, []])),
    count,
    choiceCount,
  };
  for (let index = 0; index < count; index += 1) {
    const keep = index < draft.count && ((index < draft.choiceCount) === (index < choiceCount));
    resized.answers.push(keep ? draft.answers[index] : null);
    resized.key.push(keep ? draft.key[index] : null);
    resized.digits.push(keep ? draft.digits[index] : [null, null, null]);
    resized.weights.push(draft.weights[index] ?? 1);
  }
  view.draft = resized;
  message(view, '');
  updateDraft(view);
  paintRows(view);
  paintKey(view);
  paintFormat(view);
}

export function unmountOMR() {
  if (!activeView) return;
  activeView.controller.abort();
  if (activeView.paperURL) URL.revokeObjectURL(activeView.paperURL);
  activeView = undefined;
}

export function mountOMR(container) {
  const root = container?.matches?.('[data-omr]') ? container : container?.querySelector('[data-omr]');
  if (root && root === activeView?.root) return;
  unmountOMR();
  if (!root) return;
  const draft = loadDraft();
  const result = draft.graded ? gradeOMR(markedAnswers(draft), draft.key, draft.weights, draft.choiceCount) : undefined;
  const controller = new AbortController();
  const view = { root, draft, result, controller, paperTask: 0 };
  activeView = view;
  syncFormat(view);
  paintKey(view);
  root.querySelector('[data-record-subject]').value = draft.subjectId;
  root.querySelector('[data-record-title]').value = draft.title;
  paintRows(view);
  const report = (error) => {
    if (activeView === view) message(view, error.message || '작업을 완료할 수 없습니다.', true);
  };
  root.addEventListener('click', (event) => handleClick(view, event).catch(report), { signal: controller.signal });
  root.addEventListener('change', (event) => handleChange(view, event).catch(report), { signal: controller.signal });
  window.addEventListener('gyosi-scan-answers', (event) => {
    const answers = event.detail?.answers;
    if (!Array.isArray(answers) || answers.length !== view.draft.choiceCount
      || answers.some((value) => value !== null && !CHOICES.includes(value))) {
      report(new Error('스캔한 답안과 현재 객관식 문항 수가 일치해야 합니다.'));
      return;
    }
    answers.forEach((choice, index) => { view.draft.answers[index] = choice; });
    message(view, '종이 답안지에서 인식한 객관식 답안을 반영했습니다.');
    updateDraft(view);
    paintRows(view);
  }, { signal: controller.signal });
  paperRequest('readonly', (store) => store.get('active')).then((paper) => {
    if (activeView === view && view.paperTask === 0 && paper) setPaper(view, paper);
  }).catch(report);
}
