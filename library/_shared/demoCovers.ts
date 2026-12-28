// Twelve record covers for the examples of the picture galleries. Only for demo.vue: it is not copied to websites.
const [INK, PAPER, RED, BLUE, SAND, MOSS, ROSE, SUN] = ['#14141a', '#f2ede2', '#e4472b', '#2b4bd0', '#d9b98c', '#2f5b48', '#eeb0b8', '#f4b52e']
const range = (length: number) => Array.from({ length }, (_, index) => index)

// Each is 600 by 600. What matters is in the middle, so any shape of card can cut it.
const COVERS: [title: string, alt: string, paper: string, art: string][] = [
  ['Low Tide', 'An orange sun over a dark striped sea', SAND, `<circle cx="300" cy="270" r="150" fill="${RED}"/>` + range(7).map(i => `<rect y="${300 + i * 44}" width="600" height="${10 + i * 5}" fill="${INK}"/>`).join('')],
  ['Rooms', 'Doorways inside doorways, in shades of blue', BLUE, range(6).map(i => `<rect x="${60 + i * 42}" y="${60 + i * 42}" width="${480 - i * 84}" height="${540 - i * 42}" fill="${['#1b2f86', '#4767e6', '#1b2f86', '#8fa4f5', '#1b2f86', SUN][i]}"/>`).join('')],
  ['Paper Moon', 'A cream moon cut in half on black', INK, `<path d="M300 110a190 190 0 0 1 0 380z" fill="${PAPER}"/><path d="M280 110a190 190 0 0 0 0 380z" fill="#4a4a55"/>`],
  ['Field Notes', 'Rows of green hills with a small red sun', MOSS, range(6).map(i => `<path d="M0 ${230 + i * 62}Q150 ${150 + i * 62} 300 ${230 + i * 62}T600 ${230 + i * 62}V600H0Z" fill="${i % 2 ? '#2f5b48' : '#9cc08a'}"/>`).join('') + `<circle cx="410" cy="120" r="46" fill="${RED}"/>`],
  ['Soft Landing', 'Three pink arches on a cream ground', PAPER, [230, 160, 90].map((r, i) => `<path d="M${300 - r} 470V300a${r} ${r} 0 0 1 ${r * 2} 0V470Z" fill="${[ROSE, RED, PAPER][i]}"/>`).join('')],
  ['Static', 'A grid of black dots that grow towards the middle', PAPER, range(81).map(i => [i % 9 - 4, Math.floor(i / 9) - 4]).map(([x, y]) => `<circle cx="${300 + x! * 62}" cy="${300 + y! * 62}" r="${(27 * Math.exp(-(x! * x! + y! * y!) / 14) + 3).toFixed(1)}" fill="${INK}"/>`).join('')],
  ['Slow Machine', 'A yellow quarter circle and black bars', SUN, `<path d="M110 490V110a380 380 0 0 1 380 380z" fill="${INK}"/><path d="M110 490V300a190 190 0 0 1 190 190z" fill="${RED}"/>`],
  ['North Side', 'White peaks against a dark blue night', '#101a3d', `<path d="M0 470 190 190 300 350 420 150 600 440V600H0Z" fill="#33499b"/><path d="M190 190 250 278 200 300 160 280ZM420 150 482 252 430 280 368 236Z" fill="${PAPER}"/><circle cx="130" cy="120" r="30" fill="${SUN}"/>`],
  ['Garden Wall', 'A red flower with eight petals', ROSE, `<g transform="translate(300 300)">${range(8).map(i => `<ellipse cy="-120" rx="52" ry="104" fill="${RED}" transform="rotate(${i * 45})"/>`).join('')}<circle r="62" fill="${INK}"/></g>`],
  ['Echo', 'Circles inside circles, red and cream', RED, range(6).map(i => `<circle cx="300" cy="300" r="${250 - i * 42}" fill="${i % 2 ? RED : PAPER}"/>`).join('')],
  ['Harbour', 'Sails in cream and yellow on a green sea', '#8fb9b0', `<path d="M300 110V400H120Z" fill="${PAPER}"/><path d="M320 170V400H460Z" fill="${SUN}"/><path d="M90 420H510L450 490H150Z" fill="${INK}"/><rect y="500" width="600" height="100" fill="${MOSS}"/>`],
  ['Weather', 'Slanting blue lines like rain on sand', SAND, range(17).map(i => `<path d="M${i * 62 - 220} 620 ${i * 62 + 20} -20" stroke="${i % 4 === 1 ? RED : BLUE}" stroke-width="22"/>`).join('')],
]

export const covers = COVERS.map(([title, alt, paper, art]) => ({
  title,
  alt: `${title}: ${alt}`,
  href: `#${title.toLowerCase().replace(' ', '-')}`,
  src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${paper}"/>${art}</svg>`)}`,
}))
