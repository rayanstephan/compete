// x: 0 is your own goal line, 1 is theirs. z: -1..1 touchline to touchline.
export const FORMATIONS = {
  4: [ // arcade
    { pos: 'GK', x: 0.02, z: 0 },
    { pos: 'DF', x: 0.3, z: 0 },
    { pos: 'MF', x: 0.55, z: 0.62 },
    { pos: 'FW', x: 0.68, z: -0.4 },
  ],
  5: [
    { pos: 'GK', x: 0.02, z: 0 },
    { pos: 'DF', x: 0.24, z: 0 },
    { pos: 'MF', x: 0.46, z: -0.62 },
    { pos: 'MF', x: 0.46, z: 0.62 },
    { pos: 'FW', x: 0.7, z: 0 },
  ],
  7: [
    { pos: 'GK', x: 0.02, z: 0 },
    { pos: 'DF', x: 0.21, z: -0.4 },
    { pos: 'DF', x: 0.21, z: 0.4 },
    { pos: 'MF', x: 0.4, z: 0 },
    { pos: 'MF', x: 0.52, z: -0.74 },
    { pos: 'MF', x: 0.52, z: 0.74 },
    { pos: 'FW', x: 0.72, z: 0 },
  ],
  11: [
    { pos: 'GK', x: 0.02, z: 0 },
    { pos: 'DF', x: 0.23, z: -0.78 },
    { pos: 'DF', x: 0.18, z: -0.27 },
    { pos: 'DF', x: 0.18, z: 0.27 },
    { pos: 'DF', x: 0.23, z: 0.78 },
    { pos: 'MF', x: 0.36, z: 0 },
    { pos: 'MF', x: 0.48, z: -0.38 },
    { pos: 'MF', x: 0.48, z: 0.38 },
    { pos: 'FW', x: 0.7, z: -0.72 },
    { pos: 'FW', x: 0.7, z: 0.72 },
    { pos: 'FW', x: 0.75, z: 0 },
  ],
};
