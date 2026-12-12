import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { db, type InkRecord, type Stroke } from '../lib/db';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type PageSrc =
  | { kind: 'pdf'; doc: pdfjs.PDFDocumentProxy; index: number; ratio: number }
  | { kind: 'img'; url: string; ratio: number };

type Tool = 'pen' | 'marker' | 'eraser' | 'hand';

const PEN_COLORS = ['#1d2025', '#2a55c9', '#e2261c'];

export interface PaperViewerProps {
  fileIds: string[];
  /** 필기를 저장할 키. 없으면 필기 끔 */
  inkId?: string | null;
  readOnly?: boolean;
  cover?: ReactNode;
  /** 페이지 위에서 영역을 고르면 잘라낸 이미지를 돌려준다 (오답노트용) */
  onCrop?: (blob: Blob) => void;
}

export function PaperViewer({ fileIds, inkId, readOnly, cover, onCrop }: PaperViewerProps) {
  const [pages, setPages] = useState<PageSrc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<Tool>(onCrop ? 'hand' : 'pen');
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [finger, setFinger] = useState(false);
  const [ink, setInk] = useState<InkRecord | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [pageNo, setPageNo] = useState(1);
  const history = useRef<number[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const saveTimer = useRef<number | undefined>(undefined);

  // 파일 불러오기
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    const tasks: pdfjs.PDFDocumentLoadingTask[] = [];
    (async () => {
      try {
        const out: PageSrc[] = [];
        for (const id of fileIds) {
          const f = await db.get('files', id);
          if (!f) continue;
          if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
            const data = new Uint8Array(await f.blob.arrayBuffer());
            const task = pdfjs.getDocument({ data });
            tasks.push(task);
            const doc = await task.promise;
            for (let i = 1; i <= doc.numPages; i++) {
              const p = await doc.getPage(i);
              const vp = p.getViewport({ scale: 1 });
              out.push({ kind: 'pdf', doc, index: i, ratio: vp.height / vp.width });
            }
          } else if (f.type.startsWith('image/')) {
            const url = URL.createObjectURL(f.blob);
            urls.push(url);
            const ratio = await new Promise<number>((resolve) => {
              const img = new Image();
              img.onload = () => resolve(img.naturalHeight / img.naturalWidth || 1.4);
              img.onerror = () => resolve(1.4);
              img.src = url;
            });
            out.push({ kind: 'img', url, ratio });
          }
        }
        if (!cancelled) setPages(out);
      } catch (e) {
        console.error(e);
        if (!cancelled) setError('시험지 파일을 열지 못했습니다. PDF나 이미지 파일인지 확인해 주세요.');
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
      tasks.forEach((t) => void t.destroy());
    };
  }, [fileIds.join('|')]);

  // 필기 불러오기
  useEffect(() => {
    if (!inkId) return setInk(null);
    let cancelled = false;
    db.get('ink', inkId).then((rec) => {
      if (!cancelled) setInk(rec ?? { id: inkId, pages: {} });
    });
    return () => {
      cancelled = true;
    };
  }, [inkId]);

  const persist = useCallback((rec: InkRecord) => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void db.put('ink', rec), 400);
  }, []);

  const updatePage = useCallback(
    (page: number, fn: (strokes: Stroke[]) => Stroke[]) => {
      setInk((prev) => {
        if (!prev) return prev;
        const next: InkRecord = { ...prev, pages: { ...prev.pages, [page]: fn(prev.pages[page] ?? []) } };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  // 폭 맞추기
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth - 32)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pages]);

  // 현재 페이지 추적
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => {
      const kids = el.querySelectorAll<HTMLElement>('.paper-page');
      const mid = el.scrollTop + el.clientHeight / 3;
      let n = 1;
      kids.forEach((k, i) => {
        if (k.offsetTop <= mid) n = i + 1;
      });
      setPageNo(n);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [pages]);

  const undo = () => {
    const page = history.current.pop();
    if (page == null) return;
    updatePage(page, (s) => s.slice(0, -1));
  };

  const jump = (n: number) => {
    const el = scroller.current?.querySelectorAll<HTMLElement>('.paper-page')[n - 1];
    el?.scrollIntoView({ block: 'start' });
  };

  const pageWidth = Math.round(width * zoom);
  const canInk = !!inkId && !readOnly && !cover;

  if (error) return <div className="paper-empty">{error}</div>;

  return (
    <div className="paper">
      <div className="paper-tools" role="toolbar" aria-label="시험지 도구">
        {canInk && (
          <>
            <ToolBtn on={tool === 'pen'} onClick={() => setTool('pen')} label="펜">
              <path d="M4 20l4-1 11-11-3-3L5 16l-1 4z" />
            </ToolBtn>
            {tool === 'pen' &&
              PEN_COLORS.map((c) => (
                <button key={c} className={`paper-color${color === c ? ' is-on' : ''}`} style={{ background: c }} aria-label="펜 색" onClick={() => setColor(c)} />
              ))}
            <ToolBtn on={tool === 'marker'} onClick={() => setTool('marker')} label="형광펜">
              <path d="M6 20h12M8 16l8-8 3 3-8 8H8v-3z" />
            </ToolBtn>
            <ToolBtn on={tool === 'eraser'} onClick={() => setTool('eraser')} label="지우개">
              <path d="M4 16l8-8 6 6-6 6H8l-4-4zM12 20h8" />
            </ToolBtn>
            <ToolBtn on={tool === 'hand'} onClick={() => setTool('hand')} label="이동">
              <path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" />
            </ToolBtn>
            <button className="btn btn-ghost btn-sm" onClick={undo} disabled={!history.current.length}>
              되돌리기
            </button>
            <label className="paper-finger tiny">
              <input type="checkbox" checked={finger} onChange={(e) => setFinger(e.target.checked)} /> 손가락으로 필기
            </label>
          </>
        )}
        {onCrop && (
          <button className={`btn btn-sm${cropMode ? ' btn-omr' : ''}`} onClick={() => setCropMode((v) => !v)}>
            {cropMode ? '영역을 끌어서 고르세요' : '문항 잘라오기'}
          </button>
        )}
        <span className="paper-spacer" />
        {pages && pages.length > 0 && (
          <span className="tiny muted paper-pageno">
            {pageNo} / {pages.length}
          </span>
        )}
        <button className="btn btn-ghost btn-sm" aria-label="축소" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}>
          −
        </button>
        <span className="tiny paper-zoom">{Math.round(zoom * 100)}%</span>
        <button className="btn btn-ghost btn-sm" aria-label="확대" onClick={() => setZoom((z) => Math.min(3, +(z + 0.15).toFixed(2)))}>
          +
        </button>
      </div>
      <div className="paper-scroll" ref={scroller}>
        {cover && <div className="paper-cover">{cover}</div>}
        {!cover && !pages && <div className="paper-empty">시험지를 펼치는 중…</div>}
        {!cover && pages?.length === 0 && <div className="paper-empty">시험지 파일이 없습니다.</div>}
        {!cover &&
          pages?.map((p, i) => (
            <PageView
              key={i}
              src={p}
              index={i}
              width={pageWidth}
              strokes={ink?.pages[i] ?? []}
              tool={canInk ? tool : 'hand'}
              color={color}
              finger={finger}
              cropMode={cropMode}
              onCrop={
                onCrop
                  ? (b) => {
                      setCropMode(false);
                      onCrop(b);
                    }
                  : undefined
              }
              onStroke={(s) => {
                history.current.push(i);
                updatePage(i, (list) => [...list, s]);
              }}
              onErase={(fn) => updatePage(i, fn)}
            />
          ))}
      </div>
      {pages && pages.length > 1 && !cover && (
        <div className="paper-jump">
          {pages.map((_, i) => (
            <button key={i} className={pageNo === i + 1 ? 'is-on' : ''} onClick={() => jump(i + 1)} aria-label={`${i + 1}쪽으로`}>
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ToolBtn({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button className={`paper-tool${on ? ' is-on' : ''}`} onClick={onClick} aria-pressed={on} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}

interface PageViewProps {
  src: PageSrc;
  index: number;
  width: number;
  strokes: Stroke[];
  tool: Tool;
  color: string;
  finger: boolean;
  cropMode: boolean;
  onStroke: (s: Stroke) => void;
  onErase: (fn: (s: Stroke[]) => Stroke[]) => void;
  onCrop?: (blob: Blob) => void;
}

function PageView({ src, index, width, strokes, tool, color, finger, cropMode, onStroke, onErase, onCrop }: PageViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const pdfCanvas = useRef<HTMLCanvasElement>(null);
  const inkCanvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(index < 2);
  const [rendered, setRendered] = useState(0);
  const drawing = useRef<Stroke | null>(null);
  const [crop, setCrop] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const height = Math.round(width * src.ratio);
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setVisible(true)), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // PDF 그리기
  useEffect(() => {
    if (!visible || src.kind !== 'pdf' || !pdfCanvas.current) return;
    if (rendered === width) return;
    let task: pdfjs.RenderTask | null = null;
    let cancelled = false;
    (async () => {
      const page = await src.doc.getPage(src.index);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width * dpr) / base.width });
      const canvas = pdfCanvas.current!;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      try {
        await task.promise;
        if (!cancelled) setRendered(width);
      } catch {
        /* 다시 그리느라 취소됨 */
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, width, src, dpr, rendered]);

  // 필기 그리기
  const paint = useCallback(() => {
    const c = inkCanvas.current;
    if (!c) return;
    c.width = Math.floor(width * dpr);
    c.height = Math.floor(height * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const all = drawing.current ? [...strokes, drawing.current] : strokes;
    for (const s of all) drawStroke(ctx, s, width);
  }, [strokes, width, height, dpr]);

  useEffect(() => {
    if (visible) paint();
  }, [paint, visible]);

  const point = (e: React.PointerEvent) => {
    const r = inkCanvas.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, ((e.clientY - r.top) / r.width) as number] as const;
  };

  const accepts = (e: React.PointerEvent) => {
    if (cropMode) return true;
    if (tool === 'hand') return false;
    if (e.pointerType === 'touch' && !finger) return false;
    return true;
  };

  const pan = useRef<{ x: number; y: number } | null>(null);

  const onDown = (e: React.PointerEvent) => {
    if (!accepts(e)) {
      // 펜 도구일 때 손가락은 스크롤로 쓴다 (touch-action: none 이라 직접 움직인다)
      if (e.pointerType === 'touch' && tool !== 'hand') {
        (e.target as Element).setPointerCapture(e.pointerId);
        pan.current = { x: e.clientX, y: e.clientY };
      }
      return;
    }
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    if (cropMode) {
      setCrop({ x0: x, y0: y, x1: x, y1: y });
      return;
    }
    if (tool === 'eraser') return eraseAt(x, y);
    drawing.current = {
      tool: tool === 'marker' ? 'marker' : 'pen',
      color: tool === 'marker' ? 'rgba(255, 214, 0, 0.42)' : color,
      width: tool === 'marker' ? 0.022 : 0.0028,
      pts: [round(x), round(y)],
    };
  };

  const onMove = (e: React.PointerEvent) => {
    if (pan.current) {
      const sc = wrap.current?.closest('.paper-scroll');
      sc?.scrollBy(pan.current.x - e.clientX, pan.current.y - e.clientY);
      pan.current = { x: e.clientX, y: e.clientY };
      return;
    }
    if (cropMode && crop) {
      const [x, y] = point(e);
      setCrop({ ...crop, x1: x, y1: y });
      return;
    }
    if (tool === 'eraser' && e.buttons && accepts(e)) {
      const [x, y] = point(e);
      return eraseAt(x, y);
    }
    if (!drawing.current) return;
    const events = 'getCoalescedEvents' in e.nativeEvent ? (e.nativeEvent as PointerEvent).getCoalescedEvents() : [];
    const list = events.length ? events : [e.nativeEvent];
    const r = inkCanvas.current!.getBoundingClientRect();
    for (const ev of list) drawing.current.pts.push(round((ev.clientX - r.left) / r.width), round((ev.clientY - r.top) / r.width));
    paint();
  };

  const onUp = () => {
    pan.current = null;
    if (cropMode && crop) {
      void finishCrop();
      return;
    }
    const s = drawing.current;
    drawing.current = null;
    if (s && s.pts.length >= 2) onStroke(s);
  };

  const eraseAt = (x: number, y: number) => {
    const r = 0.012;
    onErase((list) => list.filter((s) => !hits(s, x, y, r)));
  };

  async function finishCrop() {
    const c = crop!;
    setCrop(null);
    const x = Math.min(c.x0, c.x1);
    const y = Math.min(c.y0, c.y1);
    const w = Math.abs(c.x1 - c.x0);
    const h = Math.abs(c.y1 - c.y0);
    if (w < 0.03 || h < 0.02) return;
    const scale = 2;
    const out = document.createElement('canvas');
    out.width = Math.round(w * width * scale);
    out.height = Math.round(h * width * scale);
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    const sx = x * width * scale;
    const sy = y * width * scale;
    if (src.kind === 'pdf' && pdfCanvas.current) {
      const pc = pdfCanvas.current;
      const k = pc.width / width;
      ctx.drawImage(pc, x * width * k, y * width * k, w * width * k, h * width * k, 0, 0, out.width, out.height);
    } else if (src.kind === 'img') {
      const img = await loadImg(src.url);
      const k = img.naturalWidth / width;
      ctx.drawImage(img, x * width * k, y * width * k, w * width * k, h * width * k, 0, 0, out.width, out.height);
    }
    ctx.save();
    ctx.translate(-sx, -sy);
    ctx.scale(scale, scale);
    for (const s of strokes) drawStroke(ctx, s, width);
    ctx.restore();
    out.toBlob((b) => b && onCrop?.(b), 'image/png');
  }

  const drawMode = cropMode || tool !== 'hand';

  return (
    <div className="paper-page" ref={wrap} style={{ width, height }}>
      {src.kind === 'pdf' ? (
        <canvas ref={pdfCanvas} className="paper-canvas" style={{ width, height }} />
      ) : (
        <img src={src.url} alt={`시험지 ${index + 1}쪽`} className="paper-canvas" style={{ width, height }} draggable={false} />
      )}
      <canvas
        ref={inkCanvas}
        className={`paper-ink${drawMode ? ' is-draw' : ''}${finger ? ' is-finger' : ''}${cropMode ? ' is-crop' : ''}`}
        style={{ width, height }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
      {crop && (
        <div
          className="paper-crop"
          style={{
            left: Math.min(crop.x0, crop.x1) * width,
            top: Math.min(crop.y0, crop.y1) * width,
            width: Math.abs(crop.x1 - crop.x0) * width,
            height: Math.abs(crop.y1 - crop.y0) * width,
          }}
        />
      )}
      <span className="paper-no">{index + 1}</span>
    </div>
  );
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, width: number) {
  if (s.pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.width * width;
  ctx.lineCap = s.tool === 'marker' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  if (s.tool === 'marker') ctx.globalCompositeOperation = 'multiply';
  ctx.beginPath();
  ctx.moveTo(s.pts[0] * width, s.pts[1] * width);
  if (s.pts.length === 2) ctx.lineTo(s.pts[0] * width + 0.1, s.pts[1] * width + 0.1);
  for (let i = 2; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i] * width, s.pts[i + 1] * width);
  ctx.stroke();
  ctx.restore();
}

function hits(s: Stroke, x: number, y: number, r: number) {
  const rr = (r + s.width / 2) ** 2;
  for (let i = 0; i < s.pts.length; i += 2) {
    const dx = s.pts[i] - x;
    const dy = s.pts[i + 1] - y;
    if (dx * dx + dy * dy < rr) return true;
  }
  return false;
}

function round(n: number) {
  return Math.round(n * 10000) / 10000;
}

function loadImg(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export function usePaperFiles(ids: string[] | undefined) {
  return useMemo(() => ids ?? [], [ids?.join('|')]);
}
