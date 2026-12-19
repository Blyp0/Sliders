// Shape library. Every shape is a path in a 0..100 box (stretched to the element; strokes use
// vector-effect non-scaling-stroke). `ppt` is the matching PowerPoint preset name used on export.
(function (S) {
  const poly = (pts) => 'M' + pts.map((p) => p[0] + ' ' + p[1]).join('L') + 'Z';
  const star = (n, inner) => {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? 50 * inner : 50, a = (Math.PI * i) / n;
      pts.push([+(50 + r * Math.sin(a)).toFixed(2), +(50 - r * Math.cos(a)).toFixed(2)]);
    }
    return poly(pts);
  };
  const arrow = (dir) => (a, w, h) => {
    const t = (a ?? 0.5) * 100, horiz = dir === 'R' || dir === 'L';
    const hl = ((0.5 * Math.min(w, h)) / (horiz ? w : h)) * 100, c = 50, s = c - t / 2, e = c + t / 2;
    let pts = [[0, s], [100 - hl, s], [100 - hl, 0], [100, c], [100 - hl, 100], [100 - hl, e], [0, e]];
    if (dir === 'L') pts = pts.map(([x, y]) => [100 - x, y]);
    if (dir === 'U') pts = pts.map(([x, y]) => [y, 100 - x]);
    if (dir === 'D') pts = pts.map(([x, y]) => [y, x]);
    return poly(pts);
  };
  const ellipse = 'M0 50A50 50 0 1 0 100 50A50 50 0 1 0 0 50Z';

  const list = [
    { k: 'rect', label: 'Rectangle', ppt: 'rect', d: () => 'M0 0H100V100H0Z' },
    { k: 'round', label: 'Rounded rectangle', ppt: 'roundRect', adj: { def: 0.1667, min: 0, max: 0.5, step: 0.01, label: 'Corner radius' },
      d: (a, w, h) => {
        const r = (a ?? 0.1667) * Math.min(w, h), rx = (r / w) * 100, ry = (r / h) * 100;
        return `M${rx} 0H${100 - rx}A${rx} ${ry} 0 0 1 100 ${ry}V${100 - ry}A${rx} ${ry} 0 0 1 ${100 - rx} 100H${rx}A${rx} ${ry} 0 0 1 0 ${100 - ry}V${ry}A${rx} ${ry} 0 0 1 ${rx} 0Z`;
      } },
    { k: 'ellipse', label: 'Ellipse', ppt: 'ellipse', d: () => ellipse },
    { k: 'triangle', label: 'Triangle', ppt: 'triangle', d: () => poly([[50, 0], [100, 100], [0, 100]]) },
    { k: 'rtriangle', label: 'Right triangle', ppt: 'rtTriangle', d: () => poly([[0, 0], [0, 100], [100, 100]]) },
    { k: 'diamond', label: 'Diamond', ppt: 'diamond', d: () => poly([[50, 0], [100, 50], [50, 100], [0, 50]]) },
    { k: 'para', label: 'Parallelogram', ppt: 'parallelogram', d: () => poly([[25, 0], [100, 0], [75, 100], [0, 100]]) },
    { k: 'trap', label: 'Trapezoid', ppt: 'trapezoid', d: () => poly([[20, 0], [80, 0], [100, 100], [0, 100]]) },
    { k: 'pentagon', label: 'Pentagon', ppt: 'pentagon', d: () => poly([[50, 0], [100, 38], [81, 100], [19, 100], [0, 38]]) },
    { k: 'hexagon', label: 'Hexagon', ppt: 'hexagon', d: () => poly([[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]]) },
    { k: 'octagon', label: 'Octagon', ppt: 'octagon', d: () => poly([[29, 0], [71, 0], [100, 29], [100, 71], [71, 100], [29, 100], [0, 71], [0, 29]]) },
    { k: 'star4', label: '4-point star', ppt: 'star4', d: () => star(4, 0.38) },
    { k: 'star5', label: '5-point star', ppt: 'star5', d: () => star(5, 0.4) },
    { k: 'star6', label: '6-point star', ppt: 'star6', d: () => star(6, 0.58) },
    { k: 'star8', label: '8-point star', ppt: 'star8', d: () => star(8, 0.7) },
    { k: 'arrowR', label: 'Right arrow', ppt: 'rightArrow', adj: { def: 0.5, min: 0.1, max: 0.9, step: 0.05, label: 'Shaft thickness' }, d: arrow('R') },
    { k: 'arrowL', label: 'Left arrow', ppt: 'leftArrow', adj: { def: 0.5, min: 0.1, max: 0.9, step: 0.05, label: 'Shaft thickness' }, d: arrow('L') },
    { k: 'arrowU', label: 'Up arrow', ppt: 'upArrow', adj: { def: 0.5, min: 0.1, max: 0.9, step: 0.05, label: 'Shaft thickness' }, d: arrow('U') },
    { k: 'arrowD', label: 'Down arrow', ppt: 'downArrow', adj: { def: 0.5, min: 0.1, max: 0.9, step: 0.05, label: 'Shaft thickness' }, d: arrow('D') },
    { k: 'chevron', label: 'Chevron', ppt: 'chevron', d: () => poly([[0, 0], [75, 0], [100, 50], [75, 100], [0, 100], [25, 50]]) },
    { k: 'homePlate', label: 'Pentagon arrow', ppt: 'homePlate', d: () => poly([[0, 0], [75, 0], [100, 50], [75, 100], [0, 100]]) },
    { k: 'plus', label: 'Plus', ppt: 'mathPlus', d: () => poly([[33, 0], [67, 0], [67, 33], [100, 33], [100, 67], [67, 67], [67, 100], [33, 100], [33, 67], [0, 67], [0, 33], [33, 33]]) },
    { k: 'heart', label: 'Heart', ppt: 'heart', d: () => 'M50 92C10 62 0 32 20 14C35 2 50 14 50 28C50 14 65 2 80 14C100 32 90 62 50 92Z' },
    { k: 'cloud', label: 'Cloud', ppt: 'cloud', d: () => 'M24 75C8 75 4 52 22 48C18 30 40 20 52 32C60 18 86 24 84 44C98 46 98 72 80 75Z' },
    { k: 'callout', label: 'Callout', ppt: 'wedgeRectCallout', d: () => poly([[0, 0], [100, 0], [100, 75], [40, 75], [20, 100], [25, 75], [0, 75]]) },
    { k: 'speech', label: 'Speech bubble', ppt: 'wedgeEllipseCallout', d: () => 'M50 2A48 36 0 1 1 28 69L12 98L46 74A48 36 0 0 1 50 2Z' },
    { k: 'can', label: 'Cylinder', ppt: 'can', d: () => 'M0 12A50 12 0 0 1 100 12V88A50 12 0 0 1 0 88ZM0 12A50 12 0 0 0 100 12', },
    { k: 'donut', label: 'Donut', ppt: 'donut', evenodd: true, d: () => ellipse + 'M20 50A30 30 0 1 1 80 50A30 30 0 1 1 20 50Z' },
    { k: 'frame', label: 'Frame', ppt: 'frame', evenodd: true, d: () => 'M0 0H100V100H0ZM12 12V88H88V12Z' },
    { k: 'moon', label: 'Moon', ppt: 'moon', d: () => 'M60 0A50 50 0 1 0 60 100A38 50 0 1 1 60 0Z' },
    { k: 'bolt', label: 'Lightning', ppt: 'lightningBolt', d: () => poly([[55, 0], [15, 55], [45, 55], [30, 100], [85, 40], [52, 40], [70, 0]]) },
  ];
  const byKey = Object.fromEntries(list.map((s) => [s.k, s]));
  const byPpt = Object.fromEntries(list.map((s) => [s.ppt, s]));
  S.shapes = { list, byKey, byPpt, get: (k) => byKey[k] || byKey.rect };
})(window.S);
