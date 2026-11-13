// ===== Core data types of the race director simulation =====

export type Compound = 'S' | 'M' | 'H' | 'I' | 'W';
export type WeatherKind = 'sunny' | 'cloudy' | 'light_rain' | 'heavy_rain' | 'storm';
export type SessionType = 'FP1' | 'FP2' | 'FP3' | 'Q1' | 'Q2' | 'Q3' | 'RACE';

export interface DriverDef {
  id: string;
  name: string;
  short: string; // 3 letter code
  number: number;
  teamId: string;
  nationality: string; // ISO-ish code
  skill: number; // 0..1 Fahrstärke
  aggression: number; // 0..1
  consistency: number; // 0..1
  errorRate: number; // 0..1 Fehlerwahrscheinlichkeit
  wetSkill: number; // 0..1 Regenfähigkeit
}

export interface TeamDef {
  id: string;
  name: string;
  short: string;
  color: string;
  performance: number; // 0..1 car performance
  reliability: number; // 0..1
  strategy: 'aggressive' | 'balanced' | 'conservative';
  pitCrew: number; // 0..1 pit stop quality
}

export interface TrackDef {
  id: string;
  name: string;
  country: string;
  lengthM: number;
  points: [number, number][]; // control points (closed loop), first point = start/finish
  pitSide: 1 | -1; // which side of the track to draw the pit lane
  pitEntryM: number; // meters before the line
  pitExitM: number; // meters after the line
  laps: number; // full race distance
  rainChance: number; // 0..1 base
}

export interface TrackGeo {
  def: TrackDef;
  n: number; // number of samples
  xs: Float32Array;
  ys: Float32Array;
  nx: Float32Array; // normals
  ny: Float32Array;
  vmax: Float32Array; // speed profile m/s
  curv: Float32Array;
  length: number;
  baseLapTime: number; // ideal lap time with profile
  sectorBounds: [number, number]; // meters of S1/S2 and S2/S3 boundaries
  marshalSectors: { id: number; start: number; end: number }[];
  corners: { num: number; pos: number }[];
  pitEntry: number; // meter position on track
  pitExit: number;
  pitBox: number; // average stop position
  viewBox: [number, number, number, number];
  trackPath: string;
  pitPath: string;
}

export type CarStatus =
  | 'garage'
  | 'grid'
  | 'running'
  | 'pit'
  | 'spun'
  | 'slow'
  | 'stopped' // stopped on/near track, out of the session
  | 'retired' // retired in the pits
  | 'finished'
  | 'dsq';

export type DriverFlag = 'blue' | 'bw' | 'black' | 'bo';

export type PenaltyType =
  | 'warning'
  | 'time5'
  | 'time10'
  | 'drive_through'
  | 'stop_go'
  | 'time_post'
  | 'grid'
  | 'dsq'
  | 'exclusion';

export interface Penalty {
  id: string;
  carId: string;
  type: PenaltyType;
  seconds: number; // for time penalties / stop-go, or grid places
  incidentId?: string;
  reason: string;
  issuedAt: number; // sim time
  issuedLap: number;
  served: boolean;
  serveDeadlineLap?: number;
  session: SessionType;
}

export interface LapRecord {
  lap: number;
  time: number;
  s1?: number;
  s2?: number;
  s3?: number;
  deleted?: boolean;
  compound: Compound;
}

export interface CarState {
  id: string; // = driver id
  driverId: string;
  teamId: string;
  pos: number; // meters on track [0, L)
  lap: number; // completed laps
  speed: number; // m/s
  status: CarStatus;
  compound: Compound;
  tyreAge: number; // laps
  tyreWear: number; // 0..1
  usedCompounds: Compound[];
  fuel: number; // 0..1
  damage: number; // 0..1 aero damage (performance)
  looseParts: boolean; // can drop debris -> black/orange flag
  puncture: boolean;
  mechanicalIssue: number; // 0..1 hidden degradation
  lapStart: number; // sim time lap started (NaN if not timed)
  sectorStart: number;
  curSectors: number[];
  lastLap: number | null;
  bestLap: number | null;
  laps: LapRecord[];
  pitStops: number;
  pitPhase: 'none' | 'entry' | 'stop' | 'exit' | 'drive' | 'queue';
  pitTimer: number;
  pitPlan: { compound: Compound; serve: 'none' | 'time' | 'dt' | 'sg'; serveSeconds: number; penaltyIds: string[] } | null;
  wantsPit: boolean;
  pitReason: string;
  pitSpeedMax: number; // max speed observed in pit lane this visit
  spinTimer: number;
  slowFactor: number;
  trackLimits: number;
  bwShown: boolean;
  flags: DriverFlag[];
  blueIgnored: number;
  blueTimer: number;
  penaltyTime: number; // accumulated unserved seconds added to result
  warnings: number;
  finishTime: number | null;
  finishOrder: number | null;
  retireReason: string | null;
  // practice / quali run planning
  runPhase: 'garage' | 'out' | 'push' | 'cool' | 'in';
  runLapsLeft: number;
  garageTimer: number;
  lapValid: boolean;
  noLapTime: boolean; // next line crossing does not record lap time
  timingIdx: number; // last timing point index passed
  stintPlan: Compound[]; // remaining planned compounds
  overtakeCooldown: number;
  lastOvertakeAt: number;
  heldTime: number;
  jumpStart: boolean;
  gridSlot: number;
  totalTime: number; // race time at finish (excl penalties)
  eliminated?: boolean; // quali
  pitLaneOvertook?: boolean;
  lapNoise: number;
  unlapping: boolean;
  noOvertakeUntilLine: boolean;
  lapAtRed: number;
  formationDist: number;
  stalled: boolean;
  pitEmergency: boolean;
  pitSpeedPlan: number; // planned overspeed km/h this pit visit
  blueIgnorer: boolean;
  dnfTimer: number;
  hidden: boolean;
  reaction: number;
  lastRejoinCheck: number;
  timingTime: number;
  scPitDone: boolean;
  form: number; // per-session form offset (s/lap)
}

export type GlobalMode = 'green' | 'vsc' | 'vsc_ending' | 'sc' | 'sc_in' | 'fcy' | 'red' | 'chequered' | 'formation' | 'grid' | 'lights';
export type SectorFlag = 'green' | 'yellow' | 'double_yellow' | 'white';

export type HazardType = 'debris' | 'car_stopped' | 'car_offtrack' | 'oil' | 'barrier' | 'gravel' | 'aquaplaning';

export interface Hazard {
  id: string;
  type: HazardType;
  pos: number;
  sector: number; // marshal sector
  onTrack: boolean;
  severity: 1 | 2 | 3;
  required: number; // required response level (1 Y, 2 DY, 3 VSC, 4 SC, 5 RED)
  recoveryRequired: number; // coverage required for marshals to work
  createdAt: number;
  carIds: string[];
  description: string;
  recovery: 'none' | 'waiting' | 'working' | 'done';
  progress: number; // 0..1
  clearDuration: number; // sec of work needed
  medicalNeeded: boolean;
  medical: 'none' | 'dispatched' | 'done';
  medicalTimer: number;
  firstResponseAt: number | null;
  adequateAt: number | null;
  clearedAt: number | null;
  uncoveredTime: number;
  unsafeTime: number;
  secondaryCount: number;
  incidentId?: string;
}

export type IncidentType =
  | 'collision'
  | 'multi_crash'
  | 'spin'
  | 'offtrack'
  | 'engine'
  | 'mechanical'
  | 'puncture'
  | 'debris'
  | 'track_limits'
  | 'unsafe_release'
  | 'pit_speeding'
  | 'pit_entry'
  | 'pit_overtake'
  | 'pit_closed_entry'
  | 'dangerous_driving'
  | 'yellow_overtake'
  | 'sc_infringement'
  | 'blue_ignored'
  | 'unsafe_rejoin'
  | 'jump_start'
  | 'impeding'
  | 'technical'
  | 'leaving_track_advantage';

export type IncidentStatus = 'reported' | 'noted' | 'investigation' | 'decided' | 'nfa';

export interface ReplayFrame {
  t: number;
  cars: { id: string; pos: number; speed: number; lat: number }[];
}

export interface Evidence {
  kind: 'telemetry' | 'video' | 'marshal' | 'gps' | 'team' | 'tech';
  text: string;
  hint: number; // -1 favours NFA/other driver, +1 confirms culprit
}

export interface Incident {
  id: string;
  type: IncidentType;
  time: number;
  tod: number; // time of day sec
  lap: number;
  session: SessionType;
  carIds: string[];
  pos: number;
  sector: number;
  corner: number | null;
  title: string;
  description: string;
  status: IncidentStatus;
  stewardable: boolean; // can lead to a penalty
  // hidden truth
  truthCulprit: string | null;
  truthLevel: number; // 0 NFA, 1 warning, 2 5s, 3 10s, 4 DT, 5 SG, 6 grid, 7 DSQ
  evidence: Evidence[];
  revealed: number; // number of evidence items revealed
  hearings: Record<string, string>;
  replay: ReplayFrame[];
  replayUntil: number;
  openedAt: number | null;
  decidedAt: number | null;
  decision: { carId: string | null; penalty: PenaltyType | 'nfa'; seconds: number; text: string } | null;
  decisionScore: number | null;
  telemetry: Record<string, { speed: number[]; throttle: number[]; brake: number[] }>;
  meta: Record<string, number | string | boolean>;
  escalated?: boolean;
}

export type RadioSource = 'marshal' | 'stewards' | 'team' | 'safety' | 'medical' | 'technical' | 'weather' | 'pitlane';

export type RcAction =
  | { kind: 'sector_flag'; sector: number; flag: SectorFlag }
  | { kind: 'vsc' }
  | { kind: 'sc' }
  | { kind: 'fcy' }
  | { kind: 'red' }
  | { kind: 'recovery'; hazardId: string }
  | { kind: 'medical'; hazardId: string }
  | { kind: 'investigate'; incidentId: string }
  | { kind: 'note'; incidentId: string }
  | { kind: 'driver_flag'; carId: string; flag: DriverFlag }
  | { kind: 'pit_close' }
  | { kind: 'pit_open' };

export interface RadioMsg {
  id: string;
  time: number;
  tod: number;
  source: RadioSource;
  from: string;
  text: string;
  priority: 'low' | 'normal' | 'high' | 'critical';
  acknowledged: boolean;
  ackAt: number | null;
  actions: { label: string; action: RcAction }[];
  actionTaken?: string;
  needsAck: boolean;
}

export type LogCategory = 'session' | 'flag' | 'safety' | 'incident' | 'stewards' | 'penalty' | 'pit' | 'weather' | 'radio' | 'tech' | 'result';

export interface LogEntry {
  id: number;
  time: number;
  tod: number;
  session: SessionType;
  lap: number;
  cat: LogCategory;
  text: string;
  important?: boolean;
}

export interface WeatherState {
  kind: WeatherKind;
  wetness: number; // track wetness 0..1
  rain: number; // rain intensity 0..1
  airTemp: number;
  trackTemp: number;
  wind: number;
  nextChangeAt: number;
  forecast: { inMin: number; kind: WeatherKind; prob: number }[];
  lightning: boolean;
}

export interface SafetyCarState {
  active: boolean;
  pos: number;
  speed: number;
  phase: 'none' | 'deploying' | 'leading' | 'in_this_lap' | 'entering';
  deployedAt: number;
  lapsLed: number;
  lappedMayOvertake: boolean;
  caughtLeader: boolean;
  lastLinePos: number;
}

export interface ScoreTracker {
  hazardResponses: number[]; // seconds to adequate response
  hazardsMissed: number; // never adequately covered
  uncoveredSeconds: number;
  unsafeMarshalSeconds: number;
  secondaryIncidents: number;
  msgAckTimes: number[];
  msgUnacked: number;
  criticalMsgMissed: number;
  decisions: number[];
  penaltiesWithoutInvestigation: number;
  undecidedStewardable: number;
  unnecessaryNeutralSeconds: number;
  neutralSeconds: number;
  redFlags: number;
  unjustifiedRed: number;
  scDeployments: number;
  vscDeployments: number;
  bwMissing: number; // drivers that should have received BW flag
  boMissing: number; // damaged cars not called in
  boMissingSeconds: number;
  blueFlagsShown: number;
  medicalDelays: number[];
  medicalMissed: number;
  stormNoAction: number; // seconds of storm conditions racing at full speed
  pitClosedCorrect: number;
  investigationsOpened: number;
  wrongFlagChanges: number;
  greenWithHazard: number;
  timeOverrun: number;
  incidentsTotal: number;
  recoveryDispatched: number;
}

export interface SessionState {
  type: SessionType;
  phase: 'pre' | 'running' | 'paused' | 'finished';
  time: number; // sim seconds since session start (active)
  clock: number; // remaining session time in seconds (timed sessions)
  duration: number;
  tod0: number; // time of day at start (seconds)
  totalLaps: number;
  leaderLap: number;
  mode: GlobalMode;
  modeSince: number;
  lightsTimer: number;
  lightsOn: number;
  sectorFlags: SectorFlag[];
  sectorFlagSince: number[];
  cars: CarState[];
  sc: SafetyCarState;
  hazards: Hazard[];
  incidents: Incident[];
  radio: RadioMsg[];
  penalties: Penalty[];
  pitLaneOpen: boolean;
  pitExitGreen: boolean;
  pitSpeedLimit: number; // km/h
  weather: WeatherState;
  timingFirst: number[]; // time when first car passed timing point idx
  redOrder: string[] | null;
  restartPending: 'none' | 'standing' | 'rolling';
  chequeredAt: number | null;
  finishedCount: number;
  trackGrip: number; // evolution
  fastestLap: { carId: string; time: number; lap: number } | null;
  score: ScoreTracker;
  replayBuf: ReplayFrame[];
  lastReplayAt: number;
  simSpeed: number;
  nextId: number;
  abandoned: boolean;
  classifiedLap: number | null; // for abandoned races
  autoAssist: boolean;
  qualiCut: number; // number of cars advancing
  vscEndAt: number | null;
  lastGreenAt: number;
  radioCooldown: Record<string, number>;
  techChecked: boolean;
  difficulty: number;
  raceTime: number;
  raceTimeLimit: number;
  leaderGoAt: number;
  lightsOutAt: number | null;
  startAborted: number;
  blueAuto: boolean;
  weatherMode: 'dynamic' | 'dry' | 'wet' | 'mixed';
  rainChance: number;
  incidentRate: number;
  lastMinuteRadio: number;
  unrest: number;
  weatherRequired: number;
  pitEvents: { time: number; carId: string; kind: 'speed' | 'stop' | 'in' | 'out'; value: number; text: string }[];
  weatherHist: { t: number; wet: number; rain: number }[];
}

export interface SessionResultRow {
  carId: string;
  position: number;
  laps: number;
  bestLap: number | null;
  totalTime: number | null;
  gap: string;
  status: string;
  penalties: string[];
  points: number;
  compoundHistory?: Compound[];
  pitStops?: number;
}

export interface SessionResult {
  type: SessionType;
  rows: SessionResultRow[];
  fastestLap: { carId: string; time: number } | null;
  score: SessionScore | null;
  assisted: boolean;
}

export interface SessionScore {
  reaction: number;
  safety: number;
  rules: number;
  decisions: number;
  accidents: number;
  communication: number;
  time: number;
  overall: number;
  notes: string[];
}

export interface WeekendSettings {
  trackId: string;
  raceDistance: number; // fraction 0..1 of full distance
  practiceMinutes: number;
  qualiScale: number; // fraction of 18/15/12
  incidentRate: number; // multiplier
  weatherMode: 'dynamic' | 'dry' | 'wet' | 'mixed';
  sessions: SessionType[];
  difficulty: number; // 0..1
  seed: number;
}

export interface WeekendState {
  id: string;
  mode: 'quick' | 'free' | 'career' | 'championship';
  createdAt: number;
  settings: WeekendSettings;
  sessionIdx: number;
  session: SessionState | null;
  results: Partial<Record<SessionType, SessionResult>>;
  grid: string[] | null;
  gridPenalties: Record<string, number>;
  log: LogEntry[];
  allIncidents: Incident[];
  allPenalties: Penalty[];
  done: boolean;
  championshipRound?: number;
  carryGridPenalties?: Record<string, number>;
}
