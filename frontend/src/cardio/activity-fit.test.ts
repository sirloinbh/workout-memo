import './activity-deps-lazy';

import { readFileSync } from 'node:fs';

import {
  CrcCalculator,
  type Encodable,
  Encoder,
  type FileIdMesg,
  Profile,
  type SessionMesg,
} from '@garmin/fitsdk';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { at, defined } from '../test/at';
import { parseFit, parseTcx, readActivityFile } from './activity-file';
import broken from './fixtures/broken.tcx?raw';
import ride from './fixtures/garmin-ride.gpx?raw';
import run from './fixtures/garmin-run.tcx?raw';

// #119 PR 2: FIT files are built here with the SDK's own encoder, so each test shows exactly
// what its file holds. Only the messages the reader uses are written (no records, no GPS).
function fit(sessions: SessionMesg[], type: FileIdMesg['type'] = 'activity', withStart = true) {
  const encoder = new Encoder();
  const start = new Date('2026-11-01T22:10:05Z');
  const fileId: Encodable<FileIdMesg> = {
    mesgNum: defined(Profile.MesgNum['FILE_ID']),
    type,
    manufacturer: 'garmin',
    product: 0,
    timeCreated: start,
  };
  encoder.writeMesg(fileId);
  for (const session of sessions) {
    const mesg: Encodable<SessionMesg> = {
      mesgNum: defined(Profile.MesgNum['SESSION']),
      timestamp: start,
      ...(withStart && { startTime: start }),
      ...session,
    };
    encoder.writeMesg(mesg);
  }
  return encoder.close();
}
const text = (s: string) => new TextEncoder().encode(s);

const runSession: SessionMesg = {
  sport: 'running',
  subSport: 'generic',
  totalTimerTime: 1800.6,
  totalElapsedTime: 1950,
  totalDistance: 5012.4,
  avgHeartRate: 150,
  maxHeartRate: 172,
  totalCalories: 400,
  totalAscent: 35,
  avgCadence: 82,
};

describe('FIT activity files (#119)', () => {
  it('reads a FIT session with the timer time, in Seoul time', async () => {
    expect(await parseFit('run.fit', fit([runSession]))).toEqual([
      {
        file: 'run.fit',
        format: 'fit',
        external_id: '2026-11-01T22:10:05Z',
        started_at: '2026-11-01T22:10:05Z',
        kind: 'running',
        date: '2026-11-02',
        start_time: '07:10',
        // total_timer_time (pauses excluded), not the 1950 s elapsed.
        duration_sec: 1801,
        distance_km: 5.012,
        avg_heart_rate: 150,
        max_heart_rate: 172,
        calories_kcal: 400,
        // FIT has an ascent total, unlike TCX and GPX.
        elevation_gain_m: 35,
        // Running cadence is stored per foot, so it is not read.
        avg_cadence: null,
        memo: '',
      },
    ]);
  });

  it('gives the FIT and the TCX of one activity the same id', async () => {
    const [fromFit] = await parseFit('run.fit', fit([runSession]));
    expect(defined(fromFit).external_id).toBe(at(parseTcx('run.tcx', run), 0).external_id);
  });

  it('maps FIT sports and sub sports to the app kinds', async () => {
    const kind = async (
      sport: NonNullable<SessionMesg['sport']>,
      subSport: NonNullable<SessionMesg['subSport']> = 'generic',
    ) => (await parseFit('a.fit', fit([{ ...runSession, sport, subSport }])))[0];
    expect(defined(await kind('cycling', 'road')).kind).toBe('outdoor_cycling');
    expect(defined(await kind('cycling', 'virtualActivity')).kind).toBe('indoor_cycling');
    expect(defined(await kind('fitnessEquipment', 'indoorCycling')).kind).toBe('indoor_cycling');
    expect(defined(await kind('fitnessEquipment', 'elliptical')).kind).toBe('elliptical');
    expect(defined(await kind('fitnessEquipment', 'stairClimbing')).kind).toBe('stairs');
    expect(defined(await kind('fitnessEquipment', 'indoorRowing')).kind).toBe('rowing');
    expect(defined(await kind('running', 'treadmill')).kind).toBe('running');
    expect(defined(await kind('hiking')).kind).toBe('walking');
    expect(defined(await kind('swimming', 'lapSwimming')).kind).toBe('swimming');
    expect(defined(await kind('training', 'cardioTraining')).kind).toBe('other');
    // Cycling keeps its cadence (rpm).
    expect(defined(await kind('cycling', 'road')).avg_cadence).toBe(82);
  });

  it('reads each session of a multisport file and leaves out transitions', async () => {
    const activities = await parseFit(
      'tri.fit',
      fit([
        { ...runSession, sport: 'cycling', subSport: 'road' },
        { ...runSession, sport: 'transition', subSport: 'generic' },
        runSession,
      ]),
    );
    expect(activities.map((a) => [a.file, a.kind])).toEqual([
      ['tri.fit (1)', 'outdoor_cycling'],
      ['tri.fit (2)', 'running'],
    ]);
  });

  it('leaves out-of-range values empty instead of refusing the activity', async () => {
    const [activity] = await parseFit(
      'a.fit',
      fit([{ ...runSession, avgHeartRate: 20, maxHeartRate: 255, totalAscent: 20000 }]),
    );
    expect(activity).toMatchObject({
      avg_heart_rate: null,
      max_heart_rate: null,
      elevation_gain_m: null,
    });
  });

  it('falls back to the elapsed time when the timer time is 0', async () => {
    const [activity] = await parseFit('a.fit', fit([{ ...runSession, totalTimerTime: 0 }]));
    expect(defined(activity).duration_sec).toBe(1950);
  });

  it('refuses a session without a start time', async () => {
    expect(
      (await readActivityFile('a.fit', fit([runSession], 'activity', false))).problems,
    ).toEqual(['a.fit: No start time found.']);
  });

  it('reports a damaged, foreign or non-activity FIT file by name', async () => {
    const damaged = fit([runSession]);
    const last = damaged.length - 5;
    damaged[last] = at(damaged, last) ^ 0xff;
    expect(await readActivityFile('cut.fit', damaged)).toEqual({
      activities: [],
      problems: ['cut.fit: Could not read the file. It is damaged.'],
      skipped: 0,
    });
    expect((await readActivityFile('a.fit', text('<gpx></gpx>'))).problems).toEqual([
      'a.fit: Not a FIT file.',
    ]);
    expect((await readActivityFile('settings.fit', fit([], 'settings'))).problems).toEqual([
      'settings.fit: No activity summary found. Only activity FIT files can be imported.',
    ]);
  });

  it('reports a file that passes the CRC but cannot be decoded as damaged', async () => {
    // The first record becomes data for a local message that was never defined, and the CRC
    // is written again, so only the decoder finds the problem.
    const bytes = fit([]);
    bytes[14] = 0x05;
    const crc = CrcCalculator.calculateCRC(bytes, 0, bytes.length - 2);
    bytes[bytes.length - 2] = crc & 0xff;
    bytes[bytes.length - 1] = crc >> 8;
    expect((await readActivityFile('odd.fit', bytes)).problems).toEqual([
      'odd.fit: Could not read the file. It is damaged.',
    ]);
  });

  it('tells a FIT file by its signature when the name has no extension', async () => {
    const read = await readActivityFile('download', fit([runSession]));
    expect(read.activities.map((a) => a.format)).toEqual(['fit']);
  });

  it('still reads TCX and GPX as text', async () => {
    expect(at((await readActivityFile('run.tcx', text(run))).activities, 0).format).toBe('tcx');
    expect(at((await readActivityFile('ride.gpx', text(ride))).activities, 0).format).toBe('gpx');
    expect((await readActivityFile('notes.txt', text('hello'))).problems).toEqual([
      'notes.txt: Only TCX, GPX, FIT and ZIP files can be imported.',
    ]);
  });
});

describe('ZIP files (#119)', () => {
  it('reads the activity files inside, one ZIP level down, and skips the rest', async () => {
    const archive = zipSync({
      'activity_1.fit': fit([runSession]),
      'DI_CONNECT/summary.json': text('{}'),
      '__MACOSX/._activity_1.fit': text('x'),
      'DI_CONNECT/UploadedFiles_Part1.zip': zipSync({
        'ride.gpx': text(ride),
        'broken.tcx': text(broken),
        'deeper.zip': zipSync({ 'deep.tcx': text(run) }),
      }),
    });
    const read = await readActivityFile('export.zip', archive);
    expect(read.activities.map((a) => a.file)).toEqual([
      'export.zip › UploadedFiles_Part1.zip › ride.gpx',
      'export.zip › activity_1.fit',
    ]);
    // One bad file inside does not stop the others; a ZIP two levels down is not opened.
    expect(read.problems).toEqual([
      expect.stringMatching(
        /^export\.zip › UploadedFiles_Part1\.zip › broken\.tcx: Could not read the file/,
      ),
    ]);
  });

  it('reports a damaged ZIP and one with no activity files', async () => {
    expect((await readActivityFile('bad.zip', text('PK\x03\x04 not really'))).problems).toEqual([
      'bad.zip: Could not open the ZIP file. It is damaged.',
    ]);
    expect(
      (await readActivityFile('photos.zip', zipSync({ 'a.jpg': text('x') }))).problems,
    ).toEqual(['photos.zip: No TCX, GPX or FIT files found in the ZIP file.']);
  });

  it('counts non-activity FIT files in a ZIP into one line', async () => {
    const archive = zipSync({
      'run.fit': fit([runSession]),
      'settings.fit': fit([], 'settings'),
      'Part1.zip': zipSync({ 'monitor.fit': fit([], 'monitoringB') }),
    });
    const read = await readActivityFile('export.zip', archive);
    expect(read.activities).toHaveLength(1);
    expect(read.problems).toEqual([
      'export.zip: Skipped 2 FIT files without an activity summary (such as settings or daily health data).',
    ]);
    expect(read.skipped).toBe(0);
  });

  it('does not unpack an activity entry over 50 MB', async () => {
    const archive = zipSync({
      'run.fit': fit([runSession]),
      'huge.fit': new Uint8Array(51 * 1024 * 1024),
    });
    const read = await readActivityFile('export.zip', archive);
    expect(read.activities).toHaveLength(1);
    expect(read.problems).toEqual([
      'export.zip › huge.fit: Too large for an activity file (over 50 MB).',
    ]);
  });
});

// A real Garmin watch run (#119), reduced to what the reader uses: the file_id and session
// messages. The GPS records, laps, device serial numbers and user profile were left out when
// the fixture was made, so it holds no position or personal data.
describe('a real Garmin FIT run (#119)', () => {
  // Vitest runs in the frontend workspace folder.
  const bytes = () => new Uint8Array(readFileSync('src/cardio/fixtures/garmin-run.fit'));

  it('reads the type, Seoul date, timer time and distance of the device file', async () => {
    const [activity, ...rest] = await parseFit('garmin-run.fit', bytes());
    expect(rest).toEqual([]);
    expect(activity).toMatchObject({
      format: 'fit',
      external_id: '2026-09-18T23:55:50Z',
      kind: 'running',
      // 23:55 UTC is the next morning in Seoul.
      date: '2026-09-19',
      start_time: '08:55',
      // total_timer_time 2719.586 s; the elapsed time (2924.589 s) includes pauses.
      duration_sec: 2720,
      distance_km: 6.065,
      avg_heart_rate: 134,
      max_heart_rate: 173,
      calories_kcal: 404,
      elevation_gain_m: 43,
      avg_cadence: null,
    });
  });

  it('is also read when it sits inside a ZIP export', async () => {
    const zip = zipSync({ 'DI_CONNECT/garmin-run.fit': bytes() });
    const result = await readActivityFile('export.zip', zip);
    expect(result.problems).toEqual([]);
    expect(result.activities.map((a) => a.date)).toEqual(['2026-09-19']);
  });
});
