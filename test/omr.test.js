import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeOMR, identifyPaper, numericResponse, parseAnswerKey, renderOMR } from '../public/omr.js';
import { CSAT_SHEETS, MATH_SHORT, questionRange } from '../public/sheet.js';
import { specimenFor } from '../public/specimen.js';

test('parses compact, delimited, and one-answer-per-line keys', () => {
  for (const raw of ['142', '1, 4, 2', '1 4 2', '1\n4\n2', '\uFEFF１,４,２']) {
    assert.deepEqual(parseAnswerKey(raw, 3), { answers: [1, 4, 2], weights: [null, null, null] });
  }
});

test('parses numbered CSV or TXT with optional weights', () => {
  const result = { answers: [4, 1, 2], weights: [2.5, 3, null] };
  assert.deepEqual(parseAnswerKey('문항,정답,배점\r\n2,1,3\r\n1,4,2.5\r\n3,2,', 3), result);
  assert.deepEqual(parseAnswerKey('1:4:2.5\n2:1:3\n3:2', 3), result);
});

test('rejects incomplete, duplicate, or invalid keys', () => {
  assert.throws(() => parseAnswerKey('1,2', 3), /3개/);
  assert.throws(() => parseAnswerKey('1,2,6', 3), /3번 정답/);
  assert.throws(() => parseAnswerKey('문항,정답\n1,5\n1,4', 2), /중복/);
  assert.throws(() => parseAnswerKey('문항,정답,배점\n1,5,0', 1), /배점/);
});

test('grades blank and wrong answers and totals decimal weights without rounding drift', () => {
  const result = gradeOMR([1, null, 3, 1], [1, 4, 3, 2], [0.1, 2, 0.2, 3]);
  assert.deepEqual(result.rows.map((row) => row.status), ['correct', 'blank', 'correct', 'wrong']);
  assert.equal(result.points, 0.3);
  assert.equal(result.maximum, 5.3);
  assert.equal(result.correct, 2);
  assert.equal(result.wrong, 1);
  assert.equal(result.blank, 1);
  assert.throws(() => gradeOMR([1], [null], [1]), /정답/);
  assert.throws(() => gradeOMR([1], [1, 2], [1, 1]), /문항 수/);
});

test('identifies accepted exam paper formats using the uploaded bytes', async () => {
  const blob = (bytes, type) => new Blob([new Uint8Array(bytes)], { type });
  assert.equal(await identifyPaper(new Blob(['%PDF-1.7'])), 'application/pdf');
  assert.equal(await identifyPaper(blob([255, 216, 255])), 'image/jpeg');
  assert.equal(await identifyPaper(blob([137, 80, 78, 71, 13, 10, 26, 10])), 'image/png');
  await assert.rejects(identifyPaper(blob([1, 2, 3], 'application/pdf')), /형식/);
});

test('renders separate paper and answer key file pickers', () => {
  const markup = renderOMR();
  assert.match(markup, /data-paper-file/);
  assert.match(markup, /data-key-file/);
  assert.match(markup, /data-omr-result/);
});

test('grades mixed answer sheets with valid zero and three-digit answers', () => {
  const key = parseAnswerKey('3, 0, 123, 9', 4, 1).answers;
  assert.deepEqual(key, [3, 0, 123, 9]);
  const marked = [3, numericResponse([null, null, 0]), numericResponse([1, 2, 3]), numericResponse([0, null, 9])];
  assert.deepEqual(marked, [3, 0, 123, null]);
  assert.deepEqual(gradeOMR(marked, key, [1, 1, 1, 1], 1).rows.map((row) => row.status), ['correct', 'correct', 'correct', 'blank']);
  assert.throws(() => parseAnswerKey('3, 1000', 2, 1), /999/);
  assert.throws(() => parseAnswerKey('0, 3', 2, 1), /1~5/);
});

test('each CSAT layout covers its questions exactly once', () => {
  for (const sheet of Object.values(CSAT_SHEETS)) {
    const choice = sheet.groups.flatMap(({ columns }) => columns.flatMap(({ first, last }) => questionRange(first, last)));
    const short = (sheet.shortBlocks ?? []).flatMap(({ numbers }) => numbers);
    assert.deepEqual(short, sheet.short ?? []);
    assert.deepEqual([...choice, ...short].sort((a, b) => a - b), questionRange(1, sheet.count));
  }
});

test('original specimen controls match the grading rules for every area', () => {
  for (const [id, sheet] of Object.entries(CSAT_SHEETS)) {
    const specimen = specimenFor(id);
    assert.ok(specimen.pdf.endsWith(`/${id === 'inquiry-single' ? 'inquiry' : id}.pdf`));
    const visibleQuestions = specimen.questions.slice(0, sheet.count);
    assert.deepEqual(visibleQuestions.map(({ number }) => number), questionRange(1, sheet.count));
    assert.deepEqual(visibleQuestions.filter(({ digits }) => digits).map(({ number }) => number), sheet.short ?? []);
  }
  assert.deepEqual(specimenFor('math').questions[15].digits[2][0], [694.06, 89.94]);
  assert.equal(specimenFor('math').questions[15].digits[0][0], null);
  assert.ok(specimenFor('math').questions[22].choices);
  assert.equal(specimenFor('inquiry-single'), specimenFor('inquiry'));
});

test('grades CSAT math by the actual question numbers on each side of 22', () => {
  const weights = Array(30).fill(2);
  const short = [0, 3, 6, 98, 14, 70, 123, 9, 999];
  const expected = questionRange(1, 30).map(number => short[MATH_SHORT.indexOf(number)] ?? 5);
  const { answers: key } = parseAnswerKey(expected.join(','), 30, MATH_SHORT);
  assert.deepEqual(key, expected);
  const result = gradeOMR(expected, key, weights, MATH_SHORT);
  assert.equal(result.correct, 30);
  assert.equal(result.points, 60);
  const invalid = expected.with(22, 123);
  assert.throws(() => parseAnswerKey(invalid.join(','), 30, MATH_SHORT), /23번 정답은 1~5/);
});
