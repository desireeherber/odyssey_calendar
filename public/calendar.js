(function () {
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
          overlay.hidden = false;
        })
        .catch(function () {
          // Fall back to the normal link target (the day page).
          window.location.href = link.href;
        });
    });
  });
})();
