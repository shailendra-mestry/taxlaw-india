// TaxLaw India — Fluid physical motion, spring projection, odometer & gesture helpers

const prevPillRects = new Map();
const prevOdometerValues = new Map();

export function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function projectVelocity(velocityPxPerSec, decelerationRate = 0.998) {
  return (velocityPxPerSec / 1000) * decelerationRate / (1 - decelerationRate);
}

export function rubberband(overshoot, dim, constant = 0.55) {
  return (overshoot * dim * constant) / (dim + constant * Math.abs(overshoot));
}

// Parse currency or clean integer strings like "₹12,000" or "₹1,08,000" for odometer rolling
function parseRupeeHero(text) {
  const m = String(text || '').trim().match(/^(-?)₹([\d,]+)$/);
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return (m[1] === '-' ? -1 : 1) * n;
}

function formatRupeeHero(n) {
  const rounded = Math.round(n);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}₹${Math.abs(rounded).toLocaleString('en-IN')}`;
}

export function animateHeroOdometer(el, viewKey) {
  if (!el) return;
  const targetText = el.textContent;
  const prevText = prevOdometerValues.get(viewKey);
  prevOdometerValues.set(viewKey, targetText);

  if (prefersReducedMotion() || !prevText || prevText === targetText) return;
  const fromVal = parseRupeeHero(prevText);
  const toVal = parseRupeeHero(targetText);
  if (fromVal === null || toVal === null || fromVal === toVal) return;

  const duration = 220;
  const start = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const cur = fromVal + (toVal - fromVal) * eased;
    el.textContent = t < 1 ? formatRupeeHero(cur) : targetText;
    if (t < 1) requestAnimationFrame(frame);
  }
  el.textContent = prevText;
  requestAnimationFrame(frame);
}

// Sliding pill indicator that smoothly interpolates from its previous DOM geometry across renders + supports horizontal scrub
export function setupSlidingPill(container, { key, itemSelector, activeIdx, onSelectIdx }) {
  if (!container) return;
  const items = [...container.querySelectorAll(itemSelector)];
  const activeEl = items[activeIdx];
  const pill = container.querySelector('.sliding-pill');
  if (!pill || !activeEl) return;

  const targetX = activeEl.offsetLeft;
  const targetW = activeEl.offsetWidth;
  const targetH = activeEl.offsetHeight;
  const targetY = activeEl.offsetTop;

  pill.style.height = `${targetH}px`;
  pill.style.top = `${targetY}px`;

  const prev = prevPillRects.get(key);
  prevPillRects.set(key, { x: targetX, w: targetW });

  if (prefersReducedMotion() || !prev || (prev.x === targetX && prev.w === targetW)) {
    pill.style.transition = 'none';
    pill.style.transform = `translateX(${targetX}px)`;
    pill.style.width = `${targetW}px`;
  } else {
    pill.style.transition = 'none';
    pill.style.transform = `translateX(${prev.x}px)`;
    pill.style.width = `${prev.w}px`;
    pill.getBoundingClientRect(); // force initial geometry frame cleanly
    pill.style.transition = 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1)';
    pill.style.transform = `translateX(${targetX}px)`;
    pill.style.width = `${targetW}px`;
  }

  // Horizontal gesture scrub across dock / segmented tabs
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let pointerId = null;
  let hoverIdx = activeIdx;

  container.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    startX = e.clientX;
    startY = e.clientY;
    pointerId = e.pointerId;
    dragging = false;
  });

  container.addEventListener('pointermove', (e) => {
    if (pointerId !== e.pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!dragging) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        dragging = true;
        try { container.setPointerCapture(pointerId); } catch {}
        pill.style.transition = 'none';
      } else {
        return;
      }
    }
    const cRect = container.getBoundingClientRect();
    const relX = e.clientX - cRect.left;
    const clampedX = Math.max(items[0].offsetLeft, Math.min(relX - targetW / 2, items[items.length - 1].offsetLeft));
    pill.style.transform = `translateX(${clampedX}px)`;

    let nearest = 0;
    let bestDist = Infinity;
    items.forEach((it, idx) => {
      const center = it.offsetLeft + it.offsetWidth / 2;
      const d = Math.abs(relX - center);
      if (d < bestDist) { bestDist = d; nearest = idx; }
    });
    if (nearest !== hoverIdx) {
      hoverIdx = nearest;
      navigator.vibrate?.(5);
      pill.style.width = `${items[nearest].offsetWidth}px`;
    }
  });

  const endScrub = (e) => {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    if (!dragging) return;
    dragging = false;
    try { container.releasePointerCapture(e.pointerId); } catch {}
    if (hoverIdx !== activeIdx) {
      prevPillRects.set(key, {
        x: items[hoverIdx].offsetLeft,
        w: items[hoverIdx].offsetWidth
      });
      onSelectIdx(hoverIdx);
    } else {
      pill.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), width 260ms cubic-bezier(0.22, 1, 0.36, 1)';
      pill.style.transform = `translateX(${targetX}px)`;
      pill.style.width = `${targetW}px`;
    }
  };
  container.addEventListener('pointerup', endScrub);
  container.addEventListener('pointercancel', endScrub);
}

// 1:1 Pointer Drag-to-Dismiss with rubber-band resistance & velocity projection
export function attachSheetDragToDismiss(panelEl, backdropEl, onDismiss) {
  if (!panelEl) return;
  let tracking = false;
  let pid = null;
  let startY = 0;
  let currentY = 0;
  let history = [];

  panelEl.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    if (e.target.closest('input, textarea, select, button, label')) return;
    if (panelEl.scrollTop > 2) return;
    pid = e.pointerId;
    startY = e.clientY;
    currentY = 0;
    history = [{ y: e.clientY, t: performance.now() }];
    tracking = false;
  });

  panelEl.addEventListener('pointermove', (e) => {
    if (pid !== e.pointerId) return;
    const rawDy = e.clientY - startY;
    if (!tracking) {
      if (Math.abs(rawDy) < 8) return;
      if (rawDy < 0 && panelEl.scrollTop > 0) return;
      tracking = true;
      try { panelEl.setPointerCapture(pid); } catch {}
      panelEl.style.transition = 'none';
    }
    const now = performance.now();
    history.push({ y: e.clientY, t: now });
    if (history.length > 5) history.shift();

    currentY = rawDy >= 0 ? rawDy : -rubberband(Math.abs(rawDy), 160, 0.35);
    panelEl.style.transform = `translateY(${currentY}px)`;
    if (backdropEl) {
      const dim = Math.max(0.08, 0.45 * (1 - Math.max(0, currentY) / 360));
      backdropEl.style.background = `rgba(0, 0, 0, ${dim.toFixed(3)})`;
    }
  });

  const finish = (e) => {
    if (pid !== e.pointerId) return;
    pid = null;
    if (!tracking) return;
    tracking = false;
    try { panelEl.releasePointerCapture(e.pointerId); } catch {}

    let vy = 0;
    if (history.length >= 2) {
      const first = history[0];
      const last = history[history.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt > 0.005) vy = (last.y - first.y) / dt;
    }
    const projected = currentY + projectVelocity(vy, 0.996);
    if (projected > 120 || currentY > 150) {
      panelEl.style.transition = prefersReducedMotion()
        ? 'opacity 140ms ease'
        : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease';
      panelEl.style.transform = 'translateY(110%)';
      panelEl.style.opacity = '0';
      if (backdropEl) backdropEl.style.background = 'rgba(0, 0, 0, 0)';
      setTimeout(() => onDismiss(), 180);
    } else {
      panelEl.style.transition = prefersReducedMotion()
        ? 'none'
        : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)';
      panelEl.style.transform = 'translateY(0)';
      if (backdropEl) backdropEl.style.background = '';
    }
  };
  panelEl.addEventListener('pointerup', finish);
  panelEl.addEventListener('pointercancel', finish);
}

// Right-edge vertical thumb clause scrubber with glassmorphic loupe
export function attachClauseScrubber(trackEl, loupeEl, anchorIndices, onJumpIdx) {
  if (!trackEl || !anchorIndices.length) return;
  let scrubbing = false;
  let pid = null;
  let lastIdx = -1;

  const updateFromY = (clientY) => {
    const rect = trackEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const aIdx = Math.min(anchorIndices.length - 1, Math.floor(ratio * anchorIndices.length));
    const anchor = anchorIndices[aIdx];
    if (loupeEl) {
      loupeEl.textContent = anchor.label;
      loupeEl.style.top = `${Math.max(8, Math.min(rect.height - 28, clientY - rect.top - 14))}px`;
      loupeEl.classList.add('visible');
    }
    if (aIdx !== lastIdx) {
      lastIdx = aIdx;
      navigator.vibrate?.(4);
      onJumpIdx(anchor.blockIndex);
    }
  };

  trackEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pid = e.pointerId;
    scrubbing = true;
    try { trackEl.setPointerCapture(pid); } catch {}
    trackEl.classList.add('active');
    updateFromY(e.clientY);
  });
  trackEl.addEventListener('pointermove', (e) => {
    if (!scrubbing || pid !== e.pointerId) return;
    updateFromY(e.clientY);
  });
  const end = (e) => {
    if (pid !== e.pointerId) return;
    pid = null;
    scrubbing = false;
    try { trackEl.releasePointerCapture(e.pointerId); } catch {}
    trackEl.classList.remove('active');
    loupeEl?.classList.remove('visible');
  };
  trackEl.addEventListener('pointerup', end);
  trackEl.addEventListener('pointercancel', end);
}

// Dynamic left/right fade masks on horizontal scroll strips (.h-scroll)
export function attachHorizontalEdgeFades(container) {
  if (!container) return;
  const sync = () => {
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    const left = container.scrollLeft > 4;
    const right = maxScroll > 6 && container.scrollLeft < maxScroll - 4;
    container.classList.toggle('fade-left', left);
    container.classList.toggle('fade-right', right);
  };
  sync();
  requestAnimationFrame(sync);
  container.addEventListener('scroll', sync, { passive: true });
}

// Track the active scrolled clause in Reader and sync the Clauses chip rail
let clauseScrollCleanup = null;
export function attachActiveClauseTracker(clausesStrip, blocksHost) {
  if (clauseScrollCleanup) {
    clauseScrollCleanup();
    clauseScrollCleanup = null;
  }
  if (!clausesStrip || !blocksHost) return;
  const chips = [...clausesStrip.querySelectorAll('.chip-btn[data-scroll-block]')];
  if (!chips.length) return;

  const anchorBlocks = chips
    .map((chip) => ({
      chip,
      idx: Number(chip.dataset.scrollBlock),
      el: blocksHost.querySelector(`[data-block-idx="${chip.dataset.scrollBlock}"]`)
    }))
    .filter((entry) => entry.el);

  if (!anchorBlocks.length) return;

  let activeIdx = anchorBlocks[0].idx;
  const applyActive = (nextIdx, autoReveal = true) => {
    activeIdx = nextIdx;
    let activeChip = null;
    chips.forEach((c) => {
      const match = Number(c.dataset.scrollBlock) === nextIdx;
      c.classList.toggle('active-clause', match);
      if (match) activeChip = c;
    });
    if (autoReveal && activeChip) {
      const cLeft = activeChip.offsetLeft;
      const cRight = cLeft + activeChip.offsetWidth;
      const vLeft = clausesStrip.scrollLeft;
      const vRight = vLeft + clausesStrip.clientWidth;
      if (cLeft < vLeft + 12) {
        clausesStrip.scrollTo({ left: Math.max(0, cLeft - 14), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      } else if (cRight > vRight - 18) {
        clausesStrip.scrollTo({ left: Math.max(0, cRight - clausesStrip.clientWidth + 24), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
    }
  };

  applyActive(activeIdx, false);

  let rafPending = false;
  const onScroll = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      const thresholdY = 128;
      let chosen = anchorBlocks[0].idx;
      for (const entry of anchorBlocks) {
        const top = entry.el.getBoundingClientRect().top;
        if (top <= thresholdY) chosen = entry.idx;
        else break;
      }
      if (chosen !== activeIdx) applyActive(chosen, true);
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  clauseScrollCleanup = () => window.removeEventListener('scroll', onScroll);
}

export function formatIndianDigits(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return n.toLocaleString('en-IN');
}

// Smooth 60fps reading scroll progress indicator (compositor transform: scaleX)
let progressScrollCleanup = null;
export function attachReaderProgressBar(fillEl) {
  if (progressScrollCleanup) {
    progressScrollCleanup();
    progressScrollCleanup = null;
  }
  if (!fillEl) return;

  let rafPending = false;
  const sync = () => {
    rafPending = false;
    const doc = document.documentElement;
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
    const ratio = maxScroll > 20 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0;
    fillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
  };

  sync();
  const onScroll = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(sync);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  progressScrollCleanup = () => window.removeEventListener('scroll', onScroll);
}
