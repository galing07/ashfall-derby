// Ashfall Derby — game configuration: one place for every number that shapes
// the pitch, the teams, the match and the feel. No code runs here.
export const CFG = {
  canvas: { width: 1280, height: 800 },
  // Pitch rectangle (playable area inside the stadium bowl).
  pitch: { x: 96, y: 150, w: 1088, h: 520 },
  goal: { mouth: 190, depth: 30 },
  matchSeconds: 120,
  playerRadius: 13,
  ballRadius: 8,
  // Movement speeds in px/s.
  speeds: { walk: 235, sprint: 330, ai: 225, gk: 250 },
  stamina: { max: 100, sprintDrain: 24, regen: 13, minToSprint: 6 },
  ball: { friction: 0.985, maxSpeed: 900, trapSpeed: 380, stealCooldown: 0.8 },
  shot: { minPower: 320, maxPower: 780, chargeSeconds: 0.9, riseMax: 46 },
  pass: { speed: 520, lead: 0.35 },
  ai: { pressRadius: 420, shootRange: 300, passWhenPressed: 90, reactionMs: 240 },
  teams: {
    ember: {
      name: 'CINDER',
      full: 'Cinder FC',
      kit: '#ff5a1f',
      kitDark: '#c22e00',
      trim: '#ffd23f',
      shorts: '#2b2b33',
      attackDir: 1, // attacks the right-hand goal
    },
    frost: {
      name: 'FROSTBITE',
      full: 'Frostbite United',
      kit: '#3ec5ff',
      kitDark: '#0b6fae',
      trim: '#eaf7ff',
      shorts: '#12303f',
      attackDir: -1, // attacks the left-hand goal
    },
  },
  // Crowd and stadium dressing.
  crowd: { rowsTop: 3, rowsBottom: 3, dotGap: 14 },
  boards: ['ASHFALL DERBY', 'EMBER COLA', 'FROST ENERGY', 'MAKE.FUN CUP', 'CINDER FC', 'FROSTBITE UTD'],
};
