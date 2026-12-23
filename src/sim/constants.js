// Units everywhere in src/sim: metres, seconds, radians.
// x runs goal to goal, z runs touchline to touchline, y is up.
export const DT = 1 / 60;
export const BALL_R = 0.11;
export const GRAVITY = 9.81;

// Feel of the ball. Tune here, not in the code that uses it.
export const BALL = {
  drag: 0.0125,        // quadratic air drag, 1/m
  magnus: 0.0085,      // how strongly spin bends the flight
  rollDecel: 1.35,      // grass slowing a rolling ball, m/s^2
  bounce: 0.63,        // share of vertical speed kept on a bounce
  bounceGrip: 0.78,    // share of forward speed kept on a bounce
  spinDecay: 0.55,     // per second
};

// Feel of the players.
export const RUN = {
  jog: 5.2,            // m/s at pace 75
  sprint: 8.1,         // m/s at pace 75
  accel: 9.5,          // m/s^2 from standing; fades to near zero at top speed
  brake: 13,           // m/s^2
  turnGrip: 12.5,        // sideways m/s^2 available when changing direction
  carryPenalty: 0.92,  // speed with the ball compared with without
};

export const FORMATS = {
  5: { n: 5, length: 46, width: 30, goalW: 4.4, goalH: 2.2, boxDepth: 8, boxHalf: 8, spot: 7, circle: 4, offside: false },
  7: { n: 7, length: 64, width: 42, goalW: 5.4, goalH: 2.3, boxDepth: 11, boxHalf: 12, spot: 8.5, circle: 6, offside: false },
  11: { n: 11, length: 105, width: 68, goalW: 7.32, goalH: 2.44, boxDepth: 16.5, boxHalf: 20.16, spot: 11, circle: 9.15, offside: true },
};

// Everything that makes the computer easier or harder lives in this table.
//  think:   seconds between decisions        err:     aim error multiplier
//  speed:   running speed multiplier          tackle:  tackle attempts per second when close
//  win:     bonus added to tackle success     keeper:  goalkeeper reaction time in seconds
//  reach:   goalkeeper dive speed multiplier  shoot:   willingness to shoot
//  press:   how many players hunt the ball    lead:    how well runs and passes are anticipated
export const DIFFICULTY = {
  easy:   { think: 0.55, err: 1.7, speed: 0.89, tackle: 0.9, win: -0.15, keeper: 0.32, reach: 0.98, shoot: 1, press: 1, lead: 0.5 },
  medium: { think: 0.3, err: 1.05, speed: 0.97, tackle: 1.9, win: 0.03, keeper: 0.24, reach: 1.1, shoot: 1.1, press: 1, lead: 0.85 },
  hard:   { think: 0.15, err: 0.55, speed: 1.05, tackle: 3.2, win: 0.16, keeper: 0.17, reach: 1.24, shoot: 1.2, press: 2, lead: 1 },
};
// Computer teammates of a human always play at this level.
export const TEAMMATE = { ...DIFFICULTY.medium, speed: 1, err: 0.9, tackle: 0.8, keeper: 0.25, reach: 1.04 };
