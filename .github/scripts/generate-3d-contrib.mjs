import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_USER || 'akshay-sharma062';
const INPUT_FILE = process.env.CONTRIB_HTML_FILE || '';
const OUTPUT_FILE = process.env.OUTPUT_SVG || path.resolve('assets/contrib-3d.svg');

async function getContributionsHtml() {
  if (INPUT_FILE && fs.existsSync(INPUT_FILE)) {
    return fs.readFileSync(INPUT_FILE, 'utf8');
  }
  const res = await fetch(`https://github.com/users/${USERNAME}/contributions`, {
    headers: { 'User-Agent': '3d-profile-generator' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch contributions: HTTP ${res.status}`);
  }
  return res.text();
}

function parseDays(html) {
  const headlineMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const totalText = headlineMatch ? headlineMatch[1] : '0';

  const days = [];
  // Match each td cell with data-date and data-level
  const regex = /<td[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="(\d)"[^>]*>/g;
  let m;
  while ((m = regex.exec(html)) !== null) {
    days.push({ date: m[1], level: Number(m[2]) });
  }
  // Also fallback if attribute order differs
  if (days.length === 0) {
    const revRegex = /<td[^>]*data-level="(\d)"[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*>/g;
    while ((m = revRegex.exec(html)) !== null) {
      days.push({ date: m[2], level: Number(m[1]) });
    }
  }

  days.sort((a, b) => a.date.localeCompare(b.date));
  return { totalText, days };
}

function calcStreak(days) {
  let maxStreak = 0;
  let cur = 0;
  for (const d of days) {
    if (d.level > 0) {
      cur++;
      if (cur > maxStreak) maxStreak = cur;
    } else {
      cur = 0;
    }
  }
  // active days
  const activeDays = days.filter((d) => d.level > 0).length;
  return { maxStreak, activeDays };
}

function buildIsoSvg({ totalText, days }) {
  const W = 960;
  const H = 328;

  // Color palette matching the 3D neon mint/violet theme
  const levels = [
    { top: '#17253e', left: '#0d1628', right: '#09101f', h: 5 },    // level 0
    { top: '#166f62', left: '#0d4a43', right: '#08332f', h: 16 },   // level 1
    { top: '#2cc89e', left: '#18886d', right: '#105c4a', h: 28 },   // level 2
    { top: '#63f8c6', left: '#2ba885', right: '#196f59', h: 42 },   // level 3
    { top: '#c4b5fd', left: '#7c3aed', right: '#4c1d95', h: 58 },   // level 4 (peak!)
  ];

  // Arrange chronologically into weeks (columns x=0..cols-1, rows y=0..6)
  // Keep last 40 weeks so bars are crisp, chunky, and super legible in 960px
  const maxWeeks = 40;
  const startDate = days.length > maxWeeks * 7 ? days.length - maxWeeks * 7 : 0;
  const sliced = days.slice(startDate);

  // Align into 7-day columns
  const grid = [];
  let col = 0;
  let row = 0;
  for (let i = 0; i < sliced.length; i++) {
    const dt = new Date(sliced[i].date + 'T00:00:00Z');
    const dow = dt.getUTCDay(); // 0=Sun..6=Sat
    if (i === 0) {
      row = dow;
    } else if (dow === 0) {
      col++;
      row = 0;
    } else {
      row = dow;
    }
    grid.push({ col, row, date: sliced[i].date, level: sliced[i].level });
  }
  const numCols = col + 1;

  // Isometric projection vectors
  // Increasing col moves right & slightly up; increasing row moves right-down
  const tileW = 14.4;
  const tileH = 7.4;
  const originX = 112;
  const originY = 236;

  // Painter's algorithm: sort back-to-front by (row + col) ascending?
  // With iso(x,y) = (col - row, col + row): wait, here:
  // sx = originX + col * tileW + row * 9.5
  // sy = originY - col * 3.1 + row * tileH
  // Larger `row` is closer to viewer (bigger sy). Smaller `col` is closer on the left edge,
  // wait: smaller col has BIGGER sy, so render col DESCENDING (back-right first), row ASCENDING (top first).
  grid.sort((a, b) => {
    if (a.col !== b.col) return b.col - a.col;
    return a.row - b.row;
  });

  // Top diamond helper for isometric block footprint
  const hw = tileW * 0.46; // half-width dx
  const hh = tileH * 0.48; // half-height dy

  let barsSvg = '';
  let peakPulseCount = 0;

  for (let i = 0; i < grid.length; i++) {
    const cell = grid[i];
    const spec = levels[Math.min(4, Math.max(0, cell.level))];

    const cx = originX + cell.col * 16.5 + cell.row * 17.2;
    const cy = originY - cell.col * 2.55 + cell.row * 8.15;

    const h = spec.h;
    const top = { x: cx, y: cy - h - hh };
    const right = { x: cx + hw + 1.8, y: cy - h };
    const bottom = { x: cx, y: cy - h + hh };
    const left = { x: cx - hw - 1.8, y: cy - h };

    const bRight = { x: right.x, y: cy };
    const bBottom = { x: bottom.x, y: cy + hh };
    const bLeft = { x: left.x, y: cy };

    const isPeak = cell.level === 4;
    const isHigh = cell.level >= 3;
    const delay = ((cell.col * 0.045) + (cell.row * 0.08)).toFixed(2);

    const animClass = isPeak ? 'bar-peak' : (isHigh ? 'bar-high' : '');
    const styleAttr = animClass ? ` style="animation-delay:${delay}s"` : '';

    if (isPeak) peakPulseCount++;

    barsSvg += `<g class="${animClass}"${styleAttr}>` +
      // Left face
      `<polygon points="${left.x.toFixed(1)},${left.y.toFixed(1)} ${bottom.x.toFixed(1)},${bottom.y.toFixed(1)} ${bBottom.x.toFixed(1)},${bBottom.y.toFixed(1)} ${bLeft.x.toFixed(1)},${bLeft.y.toFixed(1)}" fill="${spec.left}"/>` +
      // Right face
      `<polygon points="${bottom.x.toFixed(1)},${bottom.y.toFixed(1)} ${right.x.toFixed(1)},${right.y.toFixed(1)} ${bRight.x.toFixed(1)},${bRight.y.toFixed(1)} ${bBottom.x.toFixed(1)},${bBottom.y.toFixed(1)}" fill="${spec.right}"/>` +
      // Top face
      `<polygon points="${top.x.toFixed(1)},${top.y.toFixed(1)} ${right.x.toFixed(1)},${right.y.toFixed(1)} ${bottom.x.toFixed(1)},${bottom.y.toFixed(1)} ${left.x.toFixed(1)},${left.y.toFixed(1)}" fill="${spec.top}"${isPeak ? ' stroke="#f5f3ff" stroke-width="0.6"' : ''}/>` +
      `</g>\n`;
  }

  const { maxStreak, activeDays } = calcStreak(days);
  const updatedDate = new Date().toISOString().slice(0, 10);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="3D Isometric GitHub Contribution Graph for ${USERNAME}">
  <title>${USERNAME} — 3D Isometric Contribution Skyline</title>
  <defs>
    <linearGradient id="cbBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070c18"/>
      <stop offset="55%" stop-color="#0b1426"/>
      <stop offset="100%" stop-color="#131031"/>
    </linearGradient>
    <linearGradient id="cbBorder" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#63f8c6" stop-opacity="0.55"/>
      <stop offset="50%" stop-color="#38bdf8" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#af8bff" stop-opacity="0.65"/>
    </linearGradient>
    <radialGradient id="cbGlow" cx="56%" cy="56%" r="48%">
      <stop offset="0%" stop-color="#63f8c6" stop-opacity="0.14"/>
      <stop offset="60%" stop-color="#af8bff" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#070c18" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <style>
    @keyframes floatHigh {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-2.6px); }
    }
    @keyframes floatPeak {
      0%, 100% { transform: translateY(0px); filter: brightness(1); }
      50% { transform: translateY(-5px); filter: brightness(1.22); }
    }
    .bar-high { animation: floatHigh 3.6s ease-in-out infinite; }
    .bar-peak { animation: floatPeak 2.8s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) {
      .bar-high, .bar-peak { animation: none !important; }
    }
  </style>

  <rect width="${W}" height="${H}" rx="20" fill="url(#cbBg)" stroke="url(#cbBorder)" stroke-width="1.4"/>
  <rect width="${W}" height="${H}" rx="20" fill="url(#cbGlow)"/>

  <!-- Header -->
  <text x="42" y="42" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="13.5" font-weight="700" fill="#63f8c6">&gt; CONTRIBUTIONS_3D.ISO</text>
  <text x="234" y="42" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="12.5" fill="#7c93b8">// live 40-week isometric skyline · auto-updated</text>
  <line x1="42" y1="54" x2="918" y2="54" stroke="#63f8c6" stroke-opacity="0.18" stroke-width="1"/>

  <!-- Summary Stat Pills (Top Right) -->
  <g transform="translate(612, 21)">
    <rect x="0" y="0" width="102" height="24" rx="12" fill="#0f233a" stroke="#63f8c6" stroke-opacity="0.45"/>
    <text x="51" y="16" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#63f8c6">${totalText} total</text>
  </g>
  <g transform="translate(722, 21)">
    <rect x="0" y="0" width="96" height="24" rx="12" fill="#1b1840" stroke="#af8bff" stroke-opacity="0.48"/>
    <text x="48" y="16" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#d4c2ff">${activeDays} days</text>
  </g>
  <g transform="translate(826, 21)">
    <rect x="0" y="0" width="92" height="24" rx="12" fill="#0f2438" stroke="#38bdf8" stroke-opacity="0.45"/>
    <text x="46" y="16" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#7dd3fc">max ${maxStreak}d</text>
  </g>

  <!-- 3D Isometric Skyline Bars -->
  <g>
    ${barsSvg}
  </g>

  <!-- Legend & Meta Footer -->
  <g transform="translate(42, 306)" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#7c93b8">
    <text x="0" y="0">Updated ${updatedDate} · @${USERNAME}</text>
    <g transform="translate(712, -10)">
      <text x="0" y="10">Less</text>
      <rect x="34" y="1" width="11" height="11" rx="2.5" fill="#17253e"/>
      <rect x="49" y="1" width="11" height="11" rx="2.5" fill="#166f62"/>
      <rect x="64" y="1" width="11" height="11" rx="2.5" fill="#2cc89e"/>
      <rect x="79" y="1" width="11" height="11" rx="2.5" fill="#63f8c6"/>
      <rect x="94" y="1" width="11" height="11" rx="2.5" fill="#c4b5fd"/>
      <text x="112" y="10">More</text>
    </g>
  </g>
</svg>
`;
}

async function main() {
  const html = await getContributionsHtml();
  const parsed = parseDays(html);
  const svg = buildIsoSvg(parsed);
  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, svg);
  console.log(`Generated ${OUTPUT_FILE} (${svg.length} bytes) — ${parsed.totalText} total contributions across ${parsed.days.length} days.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

