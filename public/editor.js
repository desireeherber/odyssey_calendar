(function () {
  function setupEditor(root) {
    const area = root.querySelector('.editor-area');
    const input = root.querySelector('input[type="hidden"]');
    const sync = function () { input.value = area.innerHTML; };

    area.addEventListener('input', sync);
    const form = root.closest('form');
    if (form) form.addEventListener('submit', sync);
    sync();

    root.querySelectorAll('button[data-cmd]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        area.focus();
        document.execCommand(btn.dataset.cmd, false, btn.dataset.value || null);
        sync();
      });
    });

    const tableBtn = root.querySelector('button[data-table]');
    if (tableBtn) {
      tableBtn.addEventListener('click', function () {
        const rowsRaw = window.prompt('Number of rows (including the header row)?', '3');
        if (rowsRaw === null) return;
        const colsRaw = window.prompt('Number of columns?', '2');
        if (colsRaw === null) return;
        const rows = Math.min(Math.max(parseInt(rowsRaw, 10) || 1, 1), 20);
        const cols = Math.min(Math.max(parseInt(colsRaw, 10) || 1, 1), 10);
        let html = '<table><tbody>';
        for (let i = 0; i < rows; i++) {
          html += '<tr>';
          for (let j = 0; j < cols; j++) {
            html += i === 0 ? '<th><br></th>' : '<td><br></td>';
          }
          html += '</tr>';
        }
        html += '</tbody></table><p><br></p>';
        area.focus();
        document.execCommand('insertHTML', false, html);
        sync();
      });
    }
  }

  document.querySelectorAll('[data-editor]').forEach(setupEditor);
})();
