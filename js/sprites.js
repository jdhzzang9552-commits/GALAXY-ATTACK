/* GALAXY ATTACK - original pixel-art sprites.
   Each sprite is defined as its LEFT HALF including the centre column,
   then mirrored to guarantee perfect symmetry. '.' = transparent. */
'use strict';
const Sprites = (() => {
  const PAL = {
    W: '#ffffff', C: '#00e5ff', B: '#2f6bff', R: '#ff2a3d', Y: '#ffe600', G: '#39ff14',
    O: '#ff8c00', P: '#b84dff', M: '#ff3df0', K: '#14142a', D: '#8a0018',
  };

  const DEFS = {
    player: {
      frames: [[
        '......W',
        '......W',
        '.....WC',
        '.....CB',
        '....CCB',
        '....CWW',
        '.R..CCC',
        '.R.CCCR',
        '.CCCCRR',
        'CCCCCCR',
        'CC.CCCC',
        'C..CC.C',
      ]],
    },
    life: {
      frames: [[
        '...W',
        '...C',
        '..CB',
        '.RCC',
        'CCCR',
        'C.CC',
      ]],
    },
    grunt: {
      frames: [[
        '....Y.',
        '.....Y',
        '...GGG',
        '..GWKG',
        'B.GGGG',
        'BBGGRR',
        'B.GGGG',
        '...G.G',
        '..G..G',
      ], [
        '....Y.',
        '.....Y',
        'B..GGG',
        'BBGWKG',
        'B.GGGG',
        '..GGRR',
        '...GGG',
        '..G..G',
        '...G.G',
      ]],
    },
    dart: {
      frames: [[
        '.....R',
        '....RR',
        '...RYR',
        'R..RRR',
        'RR.RRW',
        'RRORRR',
        '.RR.RR',
        '..R..R',
        '.....R',
      ], [
        '.....R',
        '....RR',
        '...RYR',
        '...RRR',
        '.RRRRW',
        'RRORRR',
        'R..RRR',
        '...R.R',
        '.....R',
      ]],
    },
    weaver: {
      frames: [[
        '....WW',
        '...PPP',
        '..PMMM',
        '.PMWMW',
        'PPPPPP',
        '.P.Y.Y',
        '..P...',
      ], [
        '....WW',
        '...PPP',
        '..PMMM',
        '.PWMWM',
        'PPPPPP',
        '.PY.Y.',
        '...P..',
      ]],
    },
    commander: {
      frames: [[
        '......W',
        '..C...W',
        '..CC.WW',
        '...CCWR',
        '.CCCCWW',
        'CCYCCCC',
        'CC.CCBB',
        'C..CCBB',
        'C...CC.',
        '....C..',
      ], [
        '......W',
        '..C...W',
        '..CC.WW',
        '...CCWR',
        '.CCCCWW',
        'CCYCCCC',
        'CC.CCBB',
        '.C.CCBB',
        '.C..CC.',
        '..C.C..',
      ]],
      alt: { C: 'P', B: 'M', W: 'Y' },
    },
    boss: {
      frames: [[
        '...............W',
        '..............WW',
        '........RR...WWR',
        '.......RRRR.WWRR',
        '......RRYYRRWWWW',
        '.....RRRRRRRRRRR',
        '....RRPPPPRRRRWW',
        '...RRPPMMPPRRWWC',
        '..RRRPPPPPPRRWCC',
        '.RRRRRRRRRRRRWWC',
        'RRYRRRRRRRRRRRWW',
        'RR.RRR.OOO.RRRRR',
        'R..RR..O.O..RRRR',
        'R..R...O.O...RRR',
        '...R.........R..',
        '..RR........RR..',
      ]],
      alt: { Y: 'O', C: 'W', M: 'Y', P: 'M' },
    },
  };

  function mirror(half) {
    const w = Math.max.apply(null, half.map(r => r.length));
    return half.map(r => {
      r = r.padStart(w, '.');
      return r + r.slice(0, -1).split('').reverse().join('');
    });
  }

  function paint(rows, swap, white) {
    const h = rows.length, w = rows[0].length;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let ch = rows[y][x];
        if (!ch || ch === '.') continue;
        if (swap && swap[ch]) ch = swap[ch];
        g.fillStyle = white ? '#ffffff' : (PAL[ch] || '#ff00ff');
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }

  const cache = {};
  Object.keys(DEFS).forEach(name => {
    const def = DEFS[name];
    const frames = def.frames.map(mirror);
    cache[name] = {
      n: frames.map(f => paint(f)),
      w: frames.map(f => paint(f, null, true)),
      a: def.alt ? frames.map(f => paint(f, def.alt)) : null,
    };
  });

  function get(name, frame, variant) {
    const s = cache[name];
    const arr = (variant && s[variant]) || s.n;
    return arr[(frame || 0) % arr.length];
  }

  return { get, PAL };
})();
