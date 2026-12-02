import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeOMR, identifyPaper, parseAnswerKey, renderOMR } from '../public/omr.js';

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
