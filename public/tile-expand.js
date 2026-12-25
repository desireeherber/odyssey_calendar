(function () {
  let expandedCell = null;

  function refreshScrollbar(cell) {
    const entries = cell.querySelector('.entries');
    if (entries) entries.dispatchEvent(new Event('scroll'));
  }

  function collapse() {
    if (!expandedCell) return;
    const cell = expandedCell;
    expandedCell = null;
    cell.classList.remove('expanded');
    refreshScrollbar(cell);
  }

  document.addEventListener('click', function (ev) {
    const target = ev.target;
    const cell = target.closest ? target.closest('.cell:not(.filler)') : null;
    if (!cell) {
      collapse();
      return;
    }
    if (expandedCell === cell) {
      collapse();
      return;
    }
    if (target.closest('a, button, input, select, textarea, .entries-scrollbar')) {
      if (expandedCell) collapse();
      return;
    }
    collapse();
    expandedCell = cell;
    cell.classList.add('expanded');
    refreshScrollbar(cell);
  });
})();
