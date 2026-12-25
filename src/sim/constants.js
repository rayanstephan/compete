// Units everywhere in src/sim: metres, seconds, radians.
// x runs goal to goal, z runs touchline to touchline, y is up.
export const DT = 1 / 60;
export const BALL_R = 0.11;
export const GRAVITY = 9.81;

// Feel of the ball. Tune here, not in the code that uses it.
export const BALL = {
  drag: 0.0106,        // air drag at shooting speed, 1/m
  dragSlow: 0.0225,    // air drag below about 12 m/s. The change between them makes long shots dip late
  magnus: 0.061,       // how strongly spin bends the flight (lift = 1.15 x (R x spin / speed)^0.83)
  rollDrag: 0.0125,    // drag while rolling
  rollDecel: 1.25,     // grass slowing a rolling ball, m/s^2
  bounce: 0.65,        // share of vertical speed kept on a bounce
  bounceGrip: 0.76,    // share of forward speed kept on a bounce
  spinDecay: 0.55,     // per second
  wobble: 9,           // how fast a knuckleball changes its mind, rad/s
  wall: 0.78,          // arcade: share of speed kept off a wall
};

// Feel of the players.
export const RUN = {
  jog: 5.2,            // m/s at pace 75
  sprint: 8.1,         // m/s at pace 75
  accel: 9,            // m/s^2 from standing; fades to near zero at top speed
  brake: 10.5,         // m/s^2
  turnSlow: 11,        // rad/s a run can bend at walking pace
  turnFast: 2.5,       // rad/s at a full sprint
  turnMax: 19,         // most sideways m/s^2, whatever the speed
  plant: 0.2,          // seconds a foot is planted for a sharp turn at speed
};

// How players without the ball go about the match, outside arcade. Measured against tracked players in real matches:
// they stand or walk about 55% of the time, jog 30%, and sprint about 1%.
//  ball, turn: seconds the shape takes to follow the ball, and to go from attack to defence
//  free: metres their place may shift before they move, at 11 a side    near: metres from the ball where they wake up
//  walk, jog: m/s    rate: m/s for each metre still to go    show: how hard someone comes short for a pass, 0..1    ease: how gently they speed up, brake and turn away from the ball, as a share of RUN
export const CALM = { ball: 2.2, turn: 3.4, free: 5, near: 6.5, walk: 1.3, jog: 3.4, rate: 0.23, show: 0.3, ease: 0.42 };

// Feel of the ball at a player's feet. Between touches it rolls free and can be stolen.
export const DRIBBLE = {
  reach: 1.12,         // a foot can touch the ball within this distance
  jogLead: 0.42, jogTime: 0.34,       // how far ahead each touch goes, and seconds between touches
  sprintLead: 1.75, sprintTime: 0.72,
  lost: 2.7,           // further away than this and nobody has it
};

// back: how far opponents stay from a free kick or corner, as in the real rules for that size of match.
export const FORMATS = {
  // Arcade: three a side plus keepers inside walls. The ball never goes out.
  4: { n: 4, length: 45, width: 28, goalW: 4.6, goalH: 2.3, boxDepth: 7.5, boxHalf: 6.5, spot: 7, circle: 3.5, back: 3.5, offside: false, arcade: true, corner: 4, roof: 7.5 },
  5: { n: 5, length: 52, width: 34, goalW: 4.4, goalH: 2.2, boxDepth: 8, boxHalf: 8, spot: 7, circle: 4, back: 5, offside: false, subs: 5 },
  7: { n: 7, length: 72, width: 47, goalW: 5.4, goalH: 2.3, boxDepth: 11, boxHalf: 12, spot: 8.5, circle: 6, back: 5, offside: false, subs: 5 },
  11: { n: 11, length: 115, width: 75, goalW: 7.32, goalH: 2.44, boxDepth: 16.5, boxHalf: 20.16, spot: 11, circle: 9.15, back: 9.15, offside: true, subs: 5 },
};

// Arcade mode, over the top on purpose.
export const ARCADE = {
  run: 1.22, turbo: 1.4,    // speed compared with a normal jog and sprint
  accel: 1.7, grip: 1.7,
  turboOut: 3, turboBack: 5, // seconds to use up and to refill
  charge: 0.5,              // seconds to full shot power
  shotMin: 22, shotMax: 45, // m/s
  curl: 3,
  superAt: 0.93,            // charge that makes it a super shot
  smashSpeed: 12.5, smashReach: 0.95, throwBack: 10.5, floor: 1.15, safe: 1.9,
  blast: 9, blastPush: 11,  // how near the goal its explosion knocks defenders over, and how hard in m/s
  hang: 0.4,                // seconds in the air before an overhead kick is struck
  streak: 3, fireGoals: 4,  // goals in a row to catch fire, and more goals before it burns out
  fireErr: 0.5, fireShot: 1.08,
  helpPerGoal: 0.05, helpMax: 0.15, // the side behind gets a little more accurate
};

// A header: seconds from leaving the ground to meeting the ball, lowest ball worth jumping for, and how far above their own height a player gets, m.
// A cross. deep: how much of the pitch, from their goal line, it can come from   wide: how far from the middle, as a share of the width
// drop: where it can come down, in box depths from the goal line   high: height there, m   time, perMetre: seconds in the air   run: speed teammates can arrive at, m/s
// wait: how far short of the spot they hold their run, m   err: how far it can drift, m
// guard: how near a defender must be to cut it out in the air, m, by difficulty (0.74 for any other ball)
export const CROSS = { deep: 0.34, wide: 0.2, drop: [0.45, 0.62, 0.85], high: 1.95, time: 0.72, perMetre: 0.02, run: 5.5, wait: 2, err: 1.1, guard: { easy: 0.2, medium: 0.32, hard: 0.46, extreme: 0.6 } };
export const HEADER = { jump: 0.25, low: 1.5, rise: 0.4 };

// Bicycle kicks outside arcade. hang: seconds from leaving the ground to the strike.  low, high: height of the ball, m, when it is struck.
// reach: metres from the player the ball may come down.  back: how far you must face away from goal (cosine, -1 is exactly).
// err: how much wilder than a normal shot.  power: at least this hard.  dare: how often a computer player with the chance goes for it.
export const BICYCLE = { hang: 0.4, low: 1.5, high: 2.3, reach: 1.1, back: -0.35, range: 4, err: 1.6, power: 0.6, dare: 0.3 };

// Everything that makes the computer easier or harder lives in this table.
//  think:   seconds between decisions        err:     aim error multiplier
//  speed:   running speed multiplier          tackle:  tackle attempts per second when close
//  win:     bonus added to tackle success     keeper:  goalkeeper reaction time in seconds
//  reach:   goalkeeper dive speed multiplier  shoot:   willingness to shoot
//  press:   how many players hunt the ball    lead:    how well runs and passes are anticipated
//  bite:    chance a skill move fools them    smash:   arcade big tackles per second when close
//  foul:    how often a mistimed tackle is a foul, as a share of the chances in REF
// hands:   how much further, in metres, a goalkeeper's arm reaches for a shot they have seen     grip: how surely they catch it     misread: share of shots they see late
export const DIFFICULTY = {
  easy:   { think: 0.4, err: 1.35, speed: 0.93, tackle: 1.4, win: -0.04, keeper: 0.21, reach: 1.15, hands: 0.2, misread: 0.26, grip: 1.2, shoot: 1, press: 1, lead: 0.5, bite: 0.85, smash: 0.25, foul: 0.3 },
  medium: { think: 0.18, err: 0.9, speed: 1.05, tackle: 2.8, win: 0.16, keeper: 0.19, reach: 1.22, hands: 0.2, misread: 0.2, grip: 1.3, shoot: 1.1, press: 1, lead: 0.85, bite: 0.55, smash: 0.7, foul: 0.65 },
  hard:   { think: 0.08, err: 0.5, speed: 1.12, tackle: 4.4, win: 0.3, keeper: 0.14, reach: 1.4, hands: 0.18, misread: 0.15, grip: 1.4, shoot: 1.2, press: 2, lead: 1, bite: 0.25, smash: 1.3, foul: 0.65 },
  extreme: { think: 0.05, err: 0.28, speed: 1.26, tackle: 8, win: 0.5, keeper: 0.1, reach: 1.55, hands: 0.24, misread: 0.11, grip: 1.45, shoot: 1.7, press: 2, lead: 1, bite: 0.12, smash: 1.7, foul: 0.65 },
};
// The names on the buttons, easiest first.
export const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard', extreme: 'Extreme' };
// Computer teammates of a human always play at this level.
export const TEAMMATE = { ...DIFFICULTY.medium, speed: 1, err: 0.9, tackle: 0.8, keeper: 0.2, reach: 1.2, hands: 0.1, misread: 0.13, grip: 1.3, smash: 0.35, foul: 0.6 };
// Help for the person playing. aim: how far a pass may bend towards a teammate, in radians.
// shot: error multiplier. touch: first touch error. loose: how far the ball runs on when dribbling.
export const HELP = {
  meet: 0.8, // how much a player going for a pass keeps to the ball when the stick points elsewhere, 0..1
  easy: { aim: 0.6, shot: 0.8, touch: 0.45, loose: 0.75 },
  medium: { aim: 0.35, shot: 1.4, touch: 0.7, loose: 0.9 },
  hard: { aim: 0.16, shot: 2.1, touch: 1, loose: 1 },
  extreme: { aim: 0.16, shot: 2.1, touch: 1, loose: 1 }, // the computer is tougher, your own player is not worse
};

// Realistic mode: how the referee sees things. Chances of a foul when a tackle misses the ball.
// box: how much more careful defenders are in their own box. eleven: more at 11 a side, where there are fewer tackles. wait, card: seconds from the whistle to the next kick.
export const REF = { stand: 0.42, slide: 0.7, behind: 1.5, box: 0.4, eleven: 1.5, wait: 2.6, card: 3.4, yellowSlide: 0.45, yellowStand: 0.14, yellowBehind: 0.75, redBehind: 0.08 };

// Holding a button makes what it does stronger. A tap is the normal pass, shot or tackle; strength grows from there to 1.
//  tap: seconds that still count as a tap    full: seconds to full strength    shot: strength of a tapped shot
//  near, far: metres a pass looks for a teammate, from just past a tap to full    pace: most extra ball speed, m/s
//  ahead: extra run for a through ball    clear: a clearance, as shares of the pitch    skill, lunge: extra speed of a move or a tackle
//  foul: extra risk of a foul    throwNear, throwFar: metres a throw-in can go
export const HOLD = { tap: 0.16, full: 0.8, shot: 0.3, near: 10, far: 40, pace: 7, ahead: 0.9, clear: [0.38, 0.6], skill: 0.35, lunge: 0.35, foul: 0.5, throwNear: 13, throwFar: 26 };

// Free kicks at goal and penalties, when a person lines them up.
//  back: length of the run-up    time: seconds before it is taken for you    curl: most sidespin, rad/s    err: how far it may miss, in metres at 20 m, by difficulty
export const SETKICK = { back: 3, off: 0.62, time: 30, curl: 60, slow: 17, fast: 30, err: { easy: 0.35, medium: 0.7, hard: 1.1, extreme: 1.1 } };
