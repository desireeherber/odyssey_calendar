(function () {
  document.querySelectorAll('.cell:not(.filler)').forEach(function (cell) {
    const entries = cell.querySelector('.entries');
    if (!entries) return;
    const updateOverflow = function () {
      entries.classList.toggle('has-overflow', entries.scrollHeight > entries.clientHeight);
    };
    updateOverflow();
    window.addEventListener('resize', updateOverflow);
    cell.addEventListener('wheel', function (ev) {
      if (ev.ctrlKey || !ev.deltaY || entries.scrollHeight <= entries.clientHeight) return;
      const unit = ev.deltaMode === 1 ? 16 : (ev.deltaMode === 2 ? entries.clientHeight : 1);
      const delta = ev.deltaY * unit;
      const atTop = entries.scrollTop <= 0;
      const atBottom = entries.scrollTop + entries.clientHeight >= entries.scrollHeight - 1;
      if ((delta < 0 && atTop) || (delta > 0 && atBottom)) return;
      ev.preventDefault();
      entries.scrollTop += delta;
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
