(function () {
  let draggedEntry = null;
  let draggedShell = null;
  let dropTarget = null;
  let dropPosition = null;

  function clearDropIndicators() {
    document.querySelectorAll('.entry.drop-before, .entry.drop-after').forEach(function (entry) {
      entry.classList.remove('drop-before', 'drop-after');
    });
  }

  function cleanupDrag() {
    if (draggedEntry) draggedEntry.classList.remove('dragging');
    clearDropIndicators();
    draggedEntry = null;
    draggedShell = null;
    dropTarget = null;
    dropPosition = null;
  }

  document.querySelectorAll('.entries-shell').forEach(function (shell) {
    const entries = shell.querySelector('.entries');
    const cell = shell.closest('.cell');
    if (!entries || !cell) return;

    entries.querySelectorAll('.entry-draggable').forEach(function (link) {
      link.addEventListener('dragstart', function (ev) {
        draggedEntry = link;
        draggedShell = shell;
        dropTarget = null;
        dropPosition = null;
        link.classList.add('dragging');
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', link.dataset.entryId);
      });
      link.addEventListener('dragend', cleanupDrag);
    });

    cell.addEventListener('dragover', function (ev) {
      if (!draggedEntry) return;
      if (draggedShell !== shell) {
        clearDropIndicators();
        dropTarget = null;
        dropPosition = null;
        return;
      }
      const target = ev.target.closest ? ev.target.closest('.entry-link') : null;
      if (target && target.parentElement !== entries) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'move';
      clearDropIndicators();
      dropTarget = null;
      dropPosition = null;
      if (target === draggedEntry) return;
      if (!target) {
        const links = Array.from(entries.querySelectorAll('.entry-link')).filter(function (link) {
          return link !== draggedEntry;
        });
        const last = links[links.length - 1];
        if (last) {
          dropTarget = last;
          dropPosition = 'after';
          last.classList.add('drop-after');
        }
        return;
      }
      const rect = target.getBoundingClientRect();
      dropTarget = target;
      dropPosition = ev.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      target.classList.add('drop-' + dropPosition);
    });

    cell.addEventListener('drop', function (ev) {
      if (!draggedEntry || draggedShell !== shell || !dropTarget) return;
      ev.preventDefault();
      const source = draggedEntry;
      const target = dropTarget;
      const position = dropPosition;
      const ordered = Array.from(entries.querySelectorAll('.entry-link')).filter(function (link) {
        return link !== source;
      });
      let index = ordered.indexOf(target);
      if (index === -1) {
        cleanupDrag();
        return;
      }
      if (position === 'after') index += 1;
      ordered.splice(index, 0, source);
      const ids = ordered.map(function (link) { return link.dataset.entryId; });
      const body = new URLSearchParams({
        _csrf: document.querySelector('meta[name="csrf-token"]').content,
        year: shell.dataset.year,
        month: shell.dataset.month,
        day: shell.dataset.day,
      });
      ids.forEach(function (id) { body.append('entry_ids', id); });
      cleanupDrag();
      fetch('/entries/reorder', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
      }).then(function (res) {
        if (!res.ok) throw new Error('Reorder failed');
        return res.json();
      }).then(function () {
        ordered.forEach(function (link) { entries.appendChild(link); });
        entries.dispatchEvent(new Event('scroll'));
      }).catch(function () {
        window.location.reload();
      });
    });
  });
})();
