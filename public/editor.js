(function () {
  function setupEditor(root) {
    const area = root.querySelector('.editor-area');
    const input = root.querySelector('input[type="hidden"]');
    const sync = function () { input.value = area.innerHTML; };

    // Remember the selection so toolbar controls (dropdowns, color input)
    // don't lose it when they take focus away from the editable area.
    let savedRange = null;
    function saveSelection() {
      const sel = window.getSelection();
      if (sel.rangeCount && area.contains(sel.anchorNode)) {
        savedRange = sel.getRangeAt(0).cloneRange();
      }
    }
    function restoreSelection() {
      area.focus();
      if (savedRange) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
      }
    }
    function exec(cmd, value) {
      restoreSelection();
      document.execCommand(cmd, false, value === undefined ? null : value);
      sync();
      saveSelection();
    }

    area.addEventListener('input', sync);
    area.addEventListener('keyup', saveSelection);
    area.addEventListener('mouseup', saveSelection);
    const form = root.closest('form');
    if (form) form.addEventListener('submit', sync);
    sync();

    root.querySelectorAll('button[data-cmd]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        exec(btn.dataset.cmd, btn.dataset.value || null);
      });
    });

    root.querySelectorAll('select[data-cmd]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        if (!sel.value) return;
        exec(sel.dataset.cmd, sel.value);
        sel.selectedIndex = 0;
      });
    });

    const colorInput = root.querySelector('input[data-cmd-color]');
    if (colorInput) {
      colorInput.addEventListener('input', function () {
        exec('foreColor', colorInput.value);
      });
    }

    root.querySelectorAll('button[data-color]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        exec('foreColor', btn.dataset.color);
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
        exec('insertHTML', html);
      });
    }
  }

  document.querySelectorAll('[data-editor]').forEach(setupEditor);
})();
