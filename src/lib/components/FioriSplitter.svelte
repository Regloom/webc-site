<script>
  import { untrack } from 'svelte';

  /**
   * SAP Fiori-style horizontal split pane (inspired by sap.ui.layout.Splitter)
   * with draggable grip bar, keyboard support, iframe drag shield, and optional persistence.
   *
   * @type {{
   *   initialRatio?: number,
   *   minRatio?: number,
   *   maxRatio?: number,
   *   storageKey?: string,
   *   left: import('svelte').Snippet,
   *   right: import('svelte').Snippet
   * }}
   */
  let {
    initialRatio = 50,
    minRatio = 28,
    maxRatio = 72,
    storageKey = '',
    left,
    right
  } = $props();

  const startRatio = untrack(() => {
    if (typeof window !== 'undefined' && storageKey) {
      const saved = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(saved) && saved >= minRatio && saved <= maxRatio) return saved;
    }
    return initialRatio;
  });

  let ratio = $state(startRatio);
  let dragging = $state(false);
  /** @type {HTMLDivElement | null} */
  let containerEl = $state(null);

  /** @param {number} next */
  function setRatio(next) {
    const clamped = Math.round(Math.max(minRatio, Math.min(maxRatio, next)) * 10) / 10;
    ratio = clamped;
    if (typeof window !== 'undefined' && storageKey) {
      localStorage.setItem(storageKey, String(clamped));
    }
  }

  /** @param {PointerEvent} event */
  function onPointerDown(event) {
    event.preventDefault();
    dragging = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  /** @param {PointerEvent} event */
  function onPointerMove(event) {
    if (!dragging || !containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((event.clientX - rect.left) / rect.width) * 100;
    setRatio(pct);
  }

  /** @param {PointerEvent} event */
  function onPointerUp(event) {
    if (!dragging) return;
    dragging = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  /** @param {KeyboardEvent} event */
  function onKeyDown(event) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setRatio(ratio - 4);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setRatio(ratio + 4);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setRatio(minRatio);
    } else if (event.key === 'End') {
      event.preventDefault();
      setRatio(maxRatio);
    }
  }
</script>

<div
  class={['splitter', { dragging }]}
  bind:this={containerEl}
  style:--split-left={`${ratio}%`}
>
  <div class="pane pane-left">
    {@render left()}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="divider"
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    aria-valuemin={minRatio}
    aria-valuemax={maxRatio}
    aria-valuenow={Math.round(ratio)}
    aria-label="Resize panels"
    title="Drag to resize · Double-click to reset"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    ondblclick={() => setRatio(initialRatio)}
    onkeydown={onKeyDown}
  >
    <span class="grip" aria-hidden="true">
      <span></span><span></span>
      <span></span><span></span>
      <span></span><span></span>
      <span></span><span></span>
    </span>
  </div>

  <div class="pane pane-right">
    {@render right()}
  </div>
</div>

<style>
  .splitter {
    display: grid;
    grid-template-columns: minmax(0, var(--split-left)) 1rem minmax(0, 1fr);
    align-items: start;
    width: 100%;
  }

  .splitter.dragging {
    user-select: none;
    cursor: col-resize;
  }

  /* Prevent embedded iframes from capturing pointer events while dragging */
  .splitter.dragging :global(iframe) {
    pointer-events: none;
  }

  .pane {
    min-width: 0;
  }

  .divider {
    align-self: stretch;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: col-resize;
    position: relative;
    touch-action: none;
    border-radius: 0.25rem;
    transition: background-color 0.15s;
  }

  .divider::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 1px;
    transform: translateX(-50%);
    background: var(--sapGroup_TitleBorderColor);
    transition: background-color 0.15s, width 0.15s;
  }

  .divider:hover,
  .splitter.dragging .divider {
    background: var(--sapList_Hover_Background, rgba(10, 110, 209, 0.08));
  }

  .divider:hover::before,
  .splitter.dragging .divider::before {
    width: 2px;
    background: var(--sapSelectedColor, #0a6ed1);
  }

  .divider:focus-visible {
    outline: var(--sapContent_FocusWidth) var(--sapContent_FocusStyle) var(--sapContent_FocusColor);
    outline-offset: -2px;
  }

  .grip {
    position: sticky;
    top: 50vh;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(2, 3px);
    gap: 3px;
    padding: 6px 3px;
    border-radius: 4px;
    background: var(--sapBackgroundColor);
  }

  .grip span {
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: var(--sapSelectedColor, #0a6ed1);
    opacity: 0.7;
  }

  .divider:hover .grip span,
  .splitter.dragging .grip span {
    opacity: 1;
  }

  @media (max-width: 960px) {
    .splitter {
      grid-template-columns: 1fr;
      gap: 1.25rem;
    }

    .divider {
      display: none;
    }
  }
</style>
