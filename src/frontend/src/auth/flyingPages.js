/* Login artwork: journal pages pulled along a spiral into warm light. Drawn entirely in code. */
const TAU = Math.PI * 2;
const PAGE = { width: 280, height: 360, density: 2 };
const PAGE_COUNT = 46;

function rect(ctx, x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}
function circle(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}
function polygon(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath();
  ctx.fill();
}

// Each scene fills a 240 × 150 box at the top of its page.
const SCENES = [
  ['Dec 17', function sunset(ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, 150);
    sky.addColorStop(0, '#e79c7c');
    sky.addColorStop(1, '#f8dc9c');
    rect(ctx, 0, 0, 240, 150, sky);
    circle(ctx, 120, 88, 26, '#fff3cf');
    polygon(ctx, [[0, 92], [70, 78], [120, 96], [180, 74], [240, 92], [240, 150], [0, 150]], '#5f8f74');
    polygon(ctx, [[112, 96], [126, 96], [178, 150], [62, 150]], '#efe2bf');
  }],
  ['Dec 15', function rainyCoffee(ctx) {
    rect(ctx, 0, 0, 240, 150, '#a9c3cc');
    ctx.strokeStyle = '#e9f3f3';
    ctx.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      const x = i * 47 % 236, y = i * 31 % 96;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 14);
      ctx.stroke();
    }
    rect(ctx, 0, 112, 240, 38, '#a97b56');
    rect(ctx, 92, 72, 50, 46, '#fffaf0');
    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(144, 93, 12, -1.5, 1.5);
    ctx.stroke();
    rect(ctx, 97, 72, 40, 6, '#6b4630');
  }],
  ['Dec 21', function parkBench(ctx) {
    rect(ctx, 0, 0, 240, 150, '#f4e3b2');
    rect(ctx, 0, 108, 240, 42, '#8fb898');
    rect(ctx, 58, 60, 12, 56, '#7b563c');
    circle(ctx, 64, 48, 34, '#3f7a5e');
    circle(ctx, 40, 62, 22, '#4f8a6c');
    circle(ctx, 90, 60, 24, '#4f8a6c');
    rect(ctx, 130, 88, 78, 7, '#7b563c');
    rect(ctx, 130, 101, 78, 7, '#7b563c');
    rect(ctx, 138, 101, 6, 24, '#54392a');
    rect(ctx, 194, 101, 6, 24, '#54392a');
  }],
  ['Dec 19', function deskLamp(ctx) {
    rect(ctx, 0, 0, 240, 150, '#34495a');
    polygon(ctx, [[92, 52], [138, 52], [196, 118], [34, 118]], '#f3d58c');
    polygon(ctx, [[98, 26], [132, 26], [146, 54], [84, 54]], '#c96a5b');
    rect(ctx, 0, 118, 240, 32, '#7b563c');
    rect(ctx, 84, 108, 62, 10, '#fffaf0');
  }],
  ['Nov 30', function heatmap(ctx) {
    const shades = ['#dfe7dc', '#c3d9c7', '#94b89c', '#4f8a6c'];
    rect(ctx, 0, 0, 240, 150, '#eef1e8');
    for (let i = 0; i < 28; i++) {
      rect(ctx, 24 + i % 7 * 28, 20 + Math.floor(i / 7) * 28, 23, 23, shades[(i * 7 + i % 5 * 3) % 4]);
    }
  }],
  ['Nov 12', function voiceNote(ctx) {
    rect(ctx, 0, 0, 240, 150, '#e6dff0');
    for (let i = 0; i < 22; i++) {
      const height = 18 + Math.abs(Math.sin(i * .9) * 70 * Math.sin(i * .15 + .2));
      rect(ctx, 18 + i * 9.5, 75 - height / 2, 5, height, '#8573a6');
    }
  }],
];

export function createPages() {
  return SCENES.map(([date, drawScene]) => {
    const page = document.createElement('canvas');
    page.width = PAGE.width * PAGE.density;
    page.height = PAGE.height * PAGE.density;
    const ctx = page.getContext('2d');
    if (!ctx) return page;
    ctx.scale(PAGE.density, PAGE.density);
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath();
    ctx.roundRect(0, 0, PAGE.width, PAGE.height, 10);
    ctx.fill();
    ctx.fillStyle = '#283d36';
    ctx.font = '500 26px Newsreader, Georgia, serif';
    ctx.fillText(date, 20, 40);
    ctx.save();
    ctx.translate(20, 56);
    ctx.beginPath();
    ctx.roundRect(0, 0, 240, 150, 6);
    ctx.clip();
    drawScene(ctx);
    ctx.restore();
    // Four lines of scribbled handwriting.
    ctx.strokeStyle = '#a9b8ab';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    [236, 212, 228, 120].forEach((width, line) => {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 6) {
        ctx.lineTo(21 + x, 236 + line * 30 + Math.sin(x * .5 + line * 2) * 2.4 * Math.sin(x * .13 + line));
      }
      ctx.stroke();
    });
    return page;
  });
}

function lightRay(ctx, cx, cy, radius, share, rotation) {
  const tightness = Math.log(2.6) / TAU, end = Math.log(radius / 2) / tightness, inner = Math.exp(-tightness * TAU * share);
  const point = (angle, scale) => {
    const r = radius * scale * Math.exp(-tightness * angle);
    ctx.lineTo(cx + r * Math.cos(angle + rotation), cy + r * Math.sin(angle + rotation));
  };
  ctx.beginPath();
  for (let angle = 0; angle <= end; angle += .1) point(angle, 1);
  for (let angle = end; angle >= 0; angle -= .1) point(angle, inner);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 240, 205, .13)';
  ctx.fill();
}

/* width/height: the whole canvas. hero: the part not covered by the form, where the spiral is centered
   and the title starts at hero.titleTop. */
export function drawFlyingPages(ctx, { width, height, hero, pages, seconds }) {
  const cx = hero.width * .52, cy = hero.height * .4;
  const reach = Math.hypot(hero.width, hero.height), far = Math.hypot(width, height);

  const sky = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(reach * .85, far * .6));
  [[0, '#fff4d2'], [.12, '#fbdc9f'], [.3, '#dd9f7c'], [.55, '#6f7d6c'], [1, '#1b3a35']]
    .forEach(stop => sky.addColorStop(...stop));
  rect(ctx, 0, 0, width, height, sky);
  for (let i = 0; i < 5; i++) lightRay(ctx, cx, cy, far * 1.4, .05 + i % 2 * .05, -seconds * .1 + i * TAU / 5);

  const travelled = seconds * .28, fraction = travelled % 1, passed = Math.floor(travelled);
  for (let i = PAGE_COUNT; i >= 0; i--) { // Farthest first, so nearer pages overlap them.
    const position = i + fraction, radius = reach * .82 * Math.exp(-.078 * position), angle = position * .66 + 2.3;
    const id = ((i - passed) % 997 + 997) % 997, w = radius * .36, h = w * PAGE.height / PAGE.width;
    ctx.save();
    ctx.translate(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
    ctx.rotate(angle + 1.35 + Math.sin(id * 2.4) * .35);
    ctx.scale(1, .86 + .14 * Math.sin(seconds * .5 + id));
    // Fade in at the outer edge and out into the light, so pages never pop.
    ctx.globalAlpha = Math.min(1, (PAGE_COUNT + 1 - position) / 14, position);
    rect(ctx, -w / 2 + w * .04, -h / 2 + w * .06, w, h, 'rgba(20, 45, 40, .22)');
    ctx.drawImage(pages[id % pages.length], -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach * .2);
  glow.addColorStop(0, 'rgba(255, 246, 218, .95)');
  glow.addColorStop(.35, 'rgba(255, 232, 180, .5)');
  glow.addColorStop(1, 'rgba(255, 226, 170, 0)');
  rect(ctx, 0, 0, width, height, glow);

  // Darken behind the title so it stays readable while pages pass.
  const shadeTop = hero.titleTop - Math.min(110, hero.height * .3);
  const shade = ctx.createLinearGradient(0, shadeTop, 0, hero.height);
  shade.addColorStop(0, 'rgba(18, 42, 37, 0)');
  shade.addColorStop((hero.titleTop - shadeTop) / (hero.height - shadeTop), 'rgba(18, 42, 37, .78)');
  shade.addColorStop(1, 'rgba(18, 42, 37, .95)');
  rect(ctx, 0, shadeTop, width, height, shade);
}
