// Indices refer to the destination list after removing the moving row.
export function setupLinkOrder(groups, { busy, move }) {
  const header = document.querySelector(".tabs-meta");
  const lists = [...groups.querySelectorAll(".link-admin-list")];
  let cancelDrag = null;

  function moveWithin(row, key) {
    if (busy() || cancelDrag) return;
    const rows = [...row.parentElement.children];
    const index = rows.indexOf(row);
    const positions = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: rows.length - 1 };
    const to = positions[key];
    if (to >= 0 && to < rows.length && to !== index) {
      move(row.dataset.linkId, row.dataset.linkGroup, to, document.activeElement?.dataset.linkStep);
    }
  }

  groups.addEventListener("click", event => {
    const button = event.target.closest("[data-link-step]");
    if (button) moveWithin(button.closest(".link-admin-item"), button.dataset.linkStep);
  });

  groups.addEventListener("keydown", event => {
    if (!event.target.matches(".link-admin-handle") || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    moveWithin(event.target.closest(".link-admin-item"), event.key);
  });

  groups.addEventListener("pointerdown", event => {
    const grip = event.target.closest(".link-admin-handle");
    if (!grip || !event.isPrimary || event.button !== 0 || busy() || cancelDrag) return;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const source = grip.closest(".link-admin-item");
    const origin = [...source.parentElement.children].indexOf(source);
    const controller = new AbortController();
    const { signal } = controller;
    let x = startX, y = startY, frame = 0, lastFrame = 0;
    let preview, caption, marker, side;
    let previewWidth, previewHeight;

    function start() {
      preview = document.createElement("div");
      preview.className = "link-order-preview";
      preview.setAttribute("aria-hidden", "true");
      const name = document.createElement("strong");
      name.textContent = source.querySelector(".link-admin-title").textContent;
      caption = document.createElement("span");
      preview.append(grip.querySelector("svg").cloneNode(true), name, caption);
      caption.textContent = "Current position";
      document.body.append(preview);
      previewWidth = preview.offsetWidth;
      previewHeight = preview.offsetHeight;
      document.body.classList.add("link-drag-active");
      source.classList.add("is-dragging");
    }

    // Use stable row midpoints so the marker never shifts its own hit area.
    function destination() {
      if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return null;
      const hitY = Math.max(y, header?.getBoundingClientRect().bottom || 0);
      for (const list of lists) {
        const rect = list.closest(".link-admin-group").getBoundingClientRect();
        if (x < rect.left - 24 || x > rect.right + 24 || hitY < rect.top - 8 || hitY > rect.bottom + 8) continue;
        const rows = [...list.children].filter(row => row !== source && row.matches(".link-admin-item"));
        let index = 0;
        for (const row of rows) {
          const bounds = row.getBoundingClientRect();
          if (hitY < bounds.top + bounds.height / 2) break;
          index++;
        }
        const group = list.dataset.linkGroup;
        const unchanged = list === source.parentElement && index === origin;
        const anchor = rows[index] || rows.at(-1) || list;
        return {
          group, index, unchanged, anchor,
          side: !rows.length ? "drop-empty" : rows[index] ? "drop-before" : "drop-after",
          label: list.closest(".link-admin-group").querySelector(".link-admin-group-title").textContent,
          total: rows.length + 1
        };
      }
      return null;
    }

    function draw(time) {
      frame = 0;
      const top = Math.max(0, header?.getBoundingClientRect().bottom || 0);
      const edge = Math.max(1, Math.min(76, (innerHeight - top) / 4));
      const distance = Math.min(0, y - top - edge) + Math.max(0, y - innerHeight + edge);
      const speed = Math.max(-1, Math.min(1, distance / edge));
      const elapsed = lastFrame ? Math.min(32, time - lastFrame) : 16;
      lastFrame = time;
      if (speed && x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight) {
        // Stop with the first and last slots visible even if the page continues.
        const area = groups.getBoundingClientRect();
        const step = speed * elapsed * 0.95;
        const delta = step < 0 ? Math.max(step, Math.min(0, area.top - top))
          : Math.min(step, Math.max(0, area.bottom - innerHeight));
        const before = scrollY;
        if (delta) window.scrollBy({ top: delta, behavior: "instant" });
        if (before !== scrollY) requestDraw();
      }

      const target = destination();
      const nextMarker = target && !target.unchanged ? target.anchor : null;
      if (marker !== nextMarker || side !== target?.side) {
        marker?.classList.remove(side);
        marker = nextMarker;
        side = target?.side;
        marker?.classList.add(side);
      }
      const text = !target ? "Release to cancel" : target.unchanged ? "Current position"
        : target.label + " · " + (target.index + 1) + " of " + target.total;
      if (caption.textContent !== text) caption.textContent = text;
      // Use the space beside the list when available. On phones leave room for the finger and row title.
      const beside = startX > previewWidth + 64 && event.pointerType !== "touch";
      const offsetX = beside ? previewWidth + 56 : 22;
      const left = Math.max(8, Math.min(x - offsetX, innerWidth - previewWidth - 8));
      const above = y - previewHeight - 68;
      const desiredY = beside ? y - previewHeight / 2 : above >= top ? above : y + 68;
      const posY = Math.max(8, Math.min(desiredY, innerHeight - previewHeight - 8));
      preview.style.transform = "translate3d(" + left + "px," + posY + "px,0)";
    }

    function requestDraw() {
      if (preview && !frame) frame = requestAnimationFrame(draw);
    }

    function cancel() {
      controller.abort();
      cancelAnimationFrame(frame);
      if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
      marker?.classList.remove(side);
      preview?.remove();
      source.classList.remove("is-dragging");
      document.body.classList.remove("link-drag-active");
      cancelDrag = null;
    }

    grip.setPointerCapture(pointerId);
    cancelDrag = cancel;
    grip.addEventListener("pointermove", e => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (!preview) {
        if (Math.hypot(x - startX, y - startY) < 6) return;
        start();
      }
      requestDraw();
    }, { signal });
    grip.addEventListener("pointerup", e => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      const target = preview && destination();
      cancel();
      if (target && !target.unchanged) move(source.dataset.linkId, target.group, target.index);
    }, { signal });
    for (const type of ["pointercancel", "lostpointercapture"]) {
      grip.addEventListener(type, e => { if (e.pointerId === pointerId) cancel(); }, { signal });
    }
    window.addEventListener("keydown", e => { if (e.key === "Escape") cancel(); }, { signal });
    window.addEventListener("blur", cancel, { signal });
    window.addEventListener("scroll", requestDraw, { signal, passive: true });
    document.addEventListener("visibilitychange", cancel, { signal });
  });

  return () => cancelDrag?.();
}
