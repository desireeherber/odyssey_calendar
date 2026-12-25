(function () {
  document.querySelectorAll('.cell:not(.filler)').forEach(function (cell) {
    const shell = cell.querySelector('.entries-shell');
    const entries = cell.querySelector('.entries');
    const scrollbar = cell.querySelector('.entries-scrollbar');
    const thumb = cell.querySelector('.entries-scrollbar-thumb');
    if (!shell || !entries || !scrollbar || !thumb) return;
    let dragging = false;
    let dragOffset = 0;

    const updateScrollbar = function () {
      const overflow = entries.scrollHeight > entries.clientHeight;
      shell.classList.toggle('has-overflow', overflow);
      if (!overflow) return;
      const trackHeight = scrollbar.clientHeight;
      if (!trackHeight) return;
      const thumbHeight = Math.min(trackHeight, Math.max(24, Math.round(trackHeight * entries.clientHeight / entries.scrollHeight)));
      const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
      const maxScroll = entries.scrollHeight - entries.clientHeight;
      const top = Math.max(0, Math.min(maxThumbTop, entries.scrollTop / maxScroll * maxThumbTop));
      thumb.style.height = thumbHeight + 'px';
      thumb.style.top = top + 'px';
    };

    updateScrollbar();
    window.addEventListener('resize', updateScrollbar);
    entries.addEventListener('scroll', updateScrollbar);

    thumb.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      dragging = true;
      dragOffset = ev.clientY - thumb.getBoundingClientRect().top;
      thumb.setPointerCapture(ev.pointerId);
    });
    thumb.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      const maxThumbTop = Math.max(0, scrollbar.clientHeight - thumb.offsetHeight);
      const trackTop = scrollbar.getBoundingClientRect().top;
      const top = Math.max(0, Math.min(maxThumbTop, ev.clientY - trackTop - dragOffset));
      const maxScroll = entries.scrollHeight - entries.clientHeight;
      entries.scrollTop = maxThumbTop ? top / maxThumbTop * maxScroll : 0;
      updateScrollbar();
    });
    const stopDragging = function () { dragging = false; };
    thumb.addEventListener('pointerup', stopDragging);
    thumb.addEventListener('pointercancel', stopDragging);

    cell.addEventListener('wheel', function (ev) {
      if (ev.ctrlKey || !ev.deltaY || entries.scrollHeight <= entries.clientHeight) return;
      const unit = ev.deltaMode === 1 ? 16 : (ev.deltaMode === 2 ? entries.clientHeight : 1);
      const delta = ev.deltaY * unit;
      const atTop = entries.scrollTop <= 0;
      const atBottom = entries.scrollTop + entries.clientHeight >= entries.scrollHeight - 1;
      if ((delta < 0 && atTop) || (delta > 0 && atBottom)) return;
      ev.preventDefault();
      entries.scrollTop += delta;
      updateScrollbar();
    }, { passive: false });
  });

  const overlay = document.getElementById('entry-modal');
  if (!overlay) return;

  const closeBtn = document.getElementById('modal-close');
  const categoryChip = document.getElementById('modal-category');
  const categoryName = document.getElementById('modal-category-name');
  const meta = document.getElementById('modal-meta');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const actions = document.getElementById('modal-actions');
  const editLink = document.getElementById('modal-edit');
  const deleteForm = document.getElementById('modal-delete-form');
  const visibilityBtn = document.getElementById('modal-visibility');
  let currentEntry = null;

  function setVisibilityState(adminOnly) {
    visibilityBtn.querySelector('.eye-open').hidden = !!adminOnly;
    visibilityBtn.querySelector('.eye-off').hidden = !adminOnly;
    visibilityBtn.title = adminOnly
      ? 'Only admins can see this entry - click to make it visible to everyone'
      : 'Visible to everyone - click to hide it from non-admins';
  }

  if (visibilityBtn) {
    visibilityBtn.addEventListener('click', function () {
      if (!currentEntry) return;
      const next = currentEntry.admin_only ? 0 : 1;
      const token = document.querySelector('meta[name="csrf-token"]').content;
      fetch('/entries/' + currentEntry.id + '/visibility', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: '_csrf=' + encodeURIComponent(token) + '&admin_only=' + next,
      })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          currentEntry.admin_only = data.admin_only;
          setVisibilityState(data.admin_only);
        });
    });
  }

  function close() {
    overlay.hidden = true;
  }

  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', function (ev) {
    if (ev.target === overlay) close();
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !overlay.hidden) close();
  });

  document.querySelectorAll('.entry-link').forEach(function (link) {
    link.addEventListener('click', function (ev) {
      ev.preventDefault();
      fetch('/entries/' + encodeURIComponent(link.dataset.entryId), {
        headers: { Accept: 'application/json' },
      })
        .then(function (res) {
          if (!res.ok) throw new Error('Entry not found');
          return res.json();
        })
        .then(function (e) {
          title.innerHTML = e.title;
          body.innerHTML = e.body;
          categoryName.textContent = e.category_name;
          categoryChip.style.setProperty('--cat', e.category_color);
          meta.textContent = e.date + ' · by ' + e.author;
          if (e.can_edit || e.can_delete) {
            actions.hidden = false;
            editLink.hidden = !e.can_edit;
            editLink.href = '/entries/' + e.id + '/edit';
            deleteForm.hidden = !e.can_delete;
            deleteForm.action = '/entries/' + e.id + '/delete';
          } else {
            actions.hidden = true;
          }
          if (visibilityBtn) {
            currentEntry = e.can_toggle_visibility ? e : null;
            visibilityBtn.hidden = !e.can_toggle_visibility;
            if (e.can_toggle_visibility) setVisibilityState(e.admin_only);
          }
          overlay.hidden = false;
        })
        .catch(function () {
          // Fall back to the normal link target (the day page).
          window.location.href = link.href;
        });
    });
  });
})();
