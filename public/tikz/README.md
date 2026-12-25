TeX with TikZ in the browser, used by "LaTeX sang Word". A separate program, loaded as a worker.

- run-tex.js, core.dump.gz, tex.wasm.gz, fonts/, tex_files/: @rod2ik/tikzjax 1.6.0, unchanged,
  GPL-3.0-or-later (LICENSE). Source: https://github.com/rod2ik/tikzjax
- tex_files/tkz-*.tex.gz, tkz-euclide.sty.gz, tkz-euclide.cfg.gz, xfp.sty.gz, multirow.sty.gz: added
  from TeX Live, LaTeX Project Public License. Source: https://ctan.org/pkg/tkz-euclide
- worker.js: ours; it only makes the .gz files readable whether or not the host unpacked them.
