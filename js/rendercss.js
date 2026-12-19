// CSS for rendered slides. Kept in JS so exports (PNG/HTML/PDF) embed exactly what the editor shows.
(function (S) {
  const css = `
.slide{position:relative;width:960px;height:540px;overflow:hidden;font-family:Arial,sans-serif;text-align:left}
.slide *{box-sizing:border-box}
.el{position:absolute}
.el.t-text,.el.t-shape{display:flex}
.el .shape-svg{position:absolute;left:0;top:0;pointer-events:none}
.el .shape-svg path,.el .shape-svg line{pointer-events:auto}
.el .txt{position:relative;width:100%;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.2;outline:none;min-height:1em}
.el .p{position:relative;min-height:1.2em}
.el .p[data-bu]{padding-left:calc(1.3em + var(--lv,0) * 1.5em)}
.el .p[data-lv]:not([data-bu]){padding-left:calc(var(--lv,0) * 1.5em)}
.el .p[data-bu=dot]::before{content:"\\2022";position:absolute;left:calc(var(--lv,0) * 1.5em)}
.el .p:has(>br:only-child)::before{display:none}
.el .p[data-bu=num]{counter-increment:n}
.el .p[data-bu=num]::before{content:counter(n) ".";position:absolute;left:calc(var(--lv,0) * 1.5em)}
.el .txt>.p[data-bu=num]:first-child,.el .txt>.p:not([data-bu=num])+.p[data-bu=num]{counter-reset:n}
.el.t-image .imgclip{position:relative;width:100%;height:100%;overflow:hidden}
.el.t-image img{position:absolute;max-width:none;display:block;pointer-events:none}
.el.t-table table.tbl{border-collapse:collapse;table-layout:fixed;line-height:1.25}
.el.t-table td{padding:6px 10px;vertical-align:middle;white-space:pre-wrap;overflow-wrap:anywhere}
.el.t-chart svg{display:block;overflow:visible}
.el.t-group .kids{position:absolute;left:0;top:0;transform-origin:0 0}
.el.t-line svg{overflow:visible}
.slide .foot{position:absolute;pointer-events:none}
`;
  S.render.css = css;
  const style = document.createElement('style');
  style.id = 'render-css';
  style.textContent = css;
  document.head.append(style);
})(window.S);
