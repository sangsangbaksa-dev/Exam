import { ANCHORS, locateForm, locateSpecimen, paperSVG, readForm, readSpecimen } from './paper.js';
import { CHOICES, questionLabel, responseDigits } from './sheet.js';
import { specimenFor } from './specimen.js';

const directions = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'];
const labels = { marked: '인식', multiple: '중복 마킹', uncertain: '확인 필요', blank: '미응답' };
let scan;

function note(message) {
  scan?.root.querySelector('[data-scan-note]').replaceChildren(message);
}

function stop() {
  if (!scan) return;
  scan.root.remove();
  scan = null;
}

function draw() {
  const { canvas, image, corners } = scan;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(image, 0, 0);
  for (const [index, [x, y]] of corners.entries()) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e65b2c';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(7, canvas.width * .011), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#163b2d';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(String(index + 1), x + 8, y + 8);
  }
}

function review() {
  const { image, corners, form, root, specimen, reference } = scan;
  const original = specimen && reference && readSpecimen(image, corners, specimen, reference);
  const rows = original ? original.slice(0, form.count) : readForm(image, corners, form);
  scan.rows = rows;
  scan.manual = false;
  const marked = rows.filter(row => row.answer !== null).length;
  const manual = rows.filter(row => ['multiple', 'uncertain'].includes(row.status)).length;
  const rowFields = rows.map((row, index) => {
    const label = questionLabel(form, index + 1);
    const control = row.digits
      ? `<input data-correction type="number" min="0" max="999" step="1" value="${row.answer ?? ''}" aria-label="${label} 인식 답안" placeholder="미응답">`
      : `<select data-correction aria-label="${label} 인식 답안"><option value="">미응답</option>
         ${CHOICES.map(choice => `<option value="${choice}" ${choice === row.answer ? 'selected' : ''}>${choice}번</option>`).join('')}</select>`;
    return `<div class="scanRow"><strong>${label}</strong><small data-mark-status="${row.status}">${labels[row.status]}</small>${control}</div>`;
  });
  root.querySelector('[data-review]').innerHTML = `<h3>인식 결과</h3>
    <p class="helper">사진과 비교하고 중복되거나 흐린 마킹을 수정하세요.</p>
    <div class="scanRows">${rowFields.join('')}</div>
    <button class="primary" type="button" data-apply-scan>확인한 답안 적용</button>`;
  note(`자동 판독 ${marked}개 · 확인 필요 ${manual}개 · 총 ${rows.length}문항`);
}

function applyReview() {
  const { root, rows, draftId } = scan;
  const inputs = [...root.querySelectorAll('[data-correction]')];
  const invalid = inputs.find(input => !input.validity.valid);
  if (invalid) {
    invalid.reportValidity();
    return;
  }
  const reviewed = rows.map((row, index) => {
    const input = inputs[index];
    const answer = input.value === '' ? null : Number(input.value);
    if (!row.digits) return { answer };
    return { answer, digits: answer === row.answer ? row.digits : responseDigits(answer) };
  });
  window.dispatchEvent(new CustomEvent('gyosi-scan-answers', { detail: { rows: reviewed, draftId } }));
  root.close();
}

async function loadPhoto(file) {
  const current = scan;
  const { root, canvas, form, specimen } = current;
  const request = ++current.version;
  current.rows = null;
  current.image = null;
  current.corners = [];
  current.manual = false;
  root.querySelector('[data-review]').replaceChildren();
  root.querySelector('.scanImage').hidden = true;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 25 * 1024 * 1024) {
    note('25MB 이하의 JPG, PNG 또는 WebP 사진을 선택해 주세요.');
    return;
  }

  note('사진에서 기준점을 찾고 있어요.');
  const url = URL.createObjectURL(file);
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    if (scan !== current || current.version !== request) return;
    const ratio = Math.min(1, 1600 / Math.max(photo.width, photo.height));
    canvas.width = Math.max(1, Math.round(photo.width * ratio));
    canvas.height = Math.max(1, Math.round(photo.height * ratio));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    current.image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const originalCorners = specimen && locateSpecimen(current.image, specimen);
    const oldCorners = originalCorners ? null : locateForm(current.image, form);
    if (specimen && !oldCorners && !current.reference) {
      const original = new Image();
      original.src = specimen.image;
      await original.decode();
      if (scan !== current || current.version !== request) return;
      const source = document.createElement('canvas');
      source.width = original.naturalWidth;
      source.height = original.naturalHeight;
      const reference = source.getContext('2d');
      reference.drawImage(original, 0, 0);
      current.reference = reference.getImageData(0, 0, source.width, source.height);
    }
    root.querySelector('.scanImage').hidden = false;
    current.corners = originalCorners ?? oldCorners ?? [];
    if (current.corners.length === ANCHORS.length) {
      draw();
      review();
    } else {
      current.manual = true;
      note('기준점을 자동으로 찾지 못했습니다. 왼쪽 위 가장 바깥 검은 표식의 가운데를 누르세요.');
    }
  } catch (error) {
    if (scan !== current || current.version !== request) return;
    note(error.message.startsWith('양식') ? error.message : '사진을 읽을 수 없어요. 네 기준점이 보이는 사진을 사용해 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function open({ form, format, draftId } = {}) {
  const landscape = typeof form === 'object' && form !== null;
  if (!landscape && (!Number.isInteger(form) || form < 1 || form > 100)) return;
  const specimen = specimenFor(format);
  const title = landscape ? (form.label ?? form.area) : `${form}문항 객관식`;
  stop();
  const root = document.createElement('dialog');
  root.className = 'scanDialog';
  root.setAttribute('aria-labelledby', 'scan-title');
  const instructions = specimen
    ? `${title} 원본 PDF를 인쇄해 마킹한 뒤, 위쪽 가로줄 양 끝과 아래쪽 가장 낮은 검은 표식 두 개가 나오도록 촬영하세요.`
    : `교시에서 인쇄한 ${title} 답안지에 마킹한 뒤, 네 모서리가 보이게 촬영하세요.`;
  const print = specimen
    ? `<a class="secondary" href="${specimen.pdf}" target="_blank" rel="noopener">원본 PDF 열기 · 인쇄</a>`
    : '<button type="button" class="secondary" data-print>빈 답안지 인쇄 · PDF</button>';
  root.innerHTML = `<div class="modalHead"><h2 id="scan-title">답안지 인쇄 · 사진 인식</h2>
    <button type="button" class="secondary" data-close-scan>닫기</button></div>
    <p class="helper">${instructions} 사진은 이 기기에서 판독합니다.</p>
    <div class="actions space">
      ${print}
      <label class="primary scanUpload">마킹 사진 선택<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="마킹 사진 선택"></label>
    </div>
    <p data-scan-note class="helper space" role="status"></p>
    <div class="scanImage" hidden><canvas aria-label="촬영한 OMR 답안지"></canvas>
      <div class="actions"><button type="button" class="textBtn" data-corners>기준점 다시 지정</button></div>
    </div><div data-review></div>${specimen ? '' : `<div class="scanPrint" aria-hidden="true">${paperSVG(form)}</div>`}`;
  document.body.append(root);
  scan = { root, form, specimen, draftId, version: 0, canvas: root.querySelector('canvas'), corners: [], manual: false };
  root.addEventListener('close', () => {
    if (scan?.root === root) stop();
  });
  root.addEventListener('click', (event) => {
    const target = event.target;
    if (target.closest('[data-close-scan]')) root.close();
    else if (target.closest('[data-print]')) window.print();
    else if (target.closest('[data-corners]') && scan.image) {
      scan.corners = [];
      scan.manual = true;
      scan.rows = null;
      root.querySelector('[data-review]').replaceChildren();
      draw();
      note('왼쪽 위 가장 바깥 검은 표식의 가운데를 누르세요.');
    } else if (target.closest('[data-apply-scan]') && scan.rows) applyReview();
    else if (target === scan.canvas && scan.manual) {
      const bounds = target.getBoundingClientRect();
      scan.corners.push([
        (event.clientX - bounds.left) * target.width / bounds.width,
        (event.clientY - bounds.top) * target.height / bounds.height,
      ]);
      draw();
      if (scan.corners.length < ANCHORS.length) {
        note(`${directions[scan.corners.length]} 가장 바깥 검은 표식의 가운데를 누르세요.`);
      } else {
        try {
          review();
        } catch (error) {
          scan.manual = false;
          note(`${error.message} ‘기준점 다시 지정’을 누르면 다시 시도할 수 있어요.`);
        }
      }
    }
  });
  root.addEventListener('change', (event) => {
    const input = event.target;
    if (input.type !== 'file') return;
    const file = input.files[0];
    input.value = '';
    if (file) loadPhoto(file);
  });
  root.showModal();
}

window.addEventListener('gyosi-open-scan', event => open(event.detail));
window.addEventListener('hashchange', stop);
