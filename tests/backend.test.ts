import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IncidentStore, StorageError } from '../server/store.ts';
import { runDeterministicEvaluationSuite } from '../server/evaluator.ts';
import { SIMULATED_HOSPITALS } from '../src/shared/hospitals.ts';
import { matchHospitals } from '../src/shared/matching.ts';
import { ALLOWED_STATUS_TRANSITIONS } from '../src/shared/types.ts';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function buildRecord(
  id: string,
  referenceCode: string,
  overrides?: Partial<{
    locationText: string;
    victimCount: number;
    description: string;
    isSimulated: boolean;
    createdAt: string;
  }>
) {
  const now = overrides?.createdAt ?? new Date().toISOString();
  const matchRes = matchHospitals({
    hospitals: SIMULATED_HOSPITALS,
    incidentCoordinates: { lat: 13.0068, lng: 80.2426 },
    victimCount: overrides?.victimCount ?? 1,
    requiredCapabilities: ['general_trauma'],
    referenceTimeIso: now,
  });
  return {
    id,
    referenceCode,
    isSimulated: overrides?.isSimulated ?? true,
    locationText: overrides?.locationText ?? 'Sardar Patel Rd, Adyar',
    coordinates: { lat: 13.0068, lng: 80.2426 },
    victimCount: overrides?.victimCount ?? 1,
    incidentDateTime: now,
    reportedWarningSigns: [],
    description:
      overrides?.description ?? 'Automated test incident description with sufficient detail.',
    status: 'Awaiting Verification' as const,
    selectedHospitalId: matchRes.matches[0]?.hospitalId ?? null,
    createdAt: now,
    updatedAt: now,
    extractionStatus: 'manual_pending' as const,
    extractionError: null,
    aiExtraction: null,
    matchedFacilities: matchRes.matches,
    matchingProcessingTimeMs: matchRes.processingTimeMs,
    matchingBasisCapabilities: ['general_trauma' as const],
    humanVerification: {
      verified: false,
      verifiedBy: '',
      verifiedAt: null,
      notes: '',
    },
  };
}

async function runTests() {
  const tmpDir = makeTempDir('traumabridge-store-test-');
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  }

  try {
    const store = new IncidentStore({ dataDir: tmpDir, autoSeed: false });

    await test('Creates, reads, and updates an incident record', async () => {
      const created = await store.create(({ id, referenceCode }) =>
        buildRecord(id, referenceCode, {
          locationText: 'Guindy Test Junction',
          description: 'Single vehicle curb impact during automated CRUD test.',
        })
      );
      assert.match(created.id, /^inc-/);
      assert.equal(created.referenceCode, 'TB-001');

      const fetched = store.getById(created.id);
      assert.ok(fetched);
      assert.equal(fetched.locationText, 'Guindy Test Junction');

      const updated = await store.update(created.id, (cur) => ({
        ...cur,
        status: 'Verified & Ready',
        humanVerification: {
          verified: true,
          verifiedBy: 'Unit Test Officer',
          verifiedAt: new Date().toISOString(),
          notes: 'Verified in test',
        },
      }));
      assert.equal(updated?.status, 'Verified & Ready');
      assert.equal(updated?.humanVerification.verifiedBy, 'Unit Test Officer');
    });

    await test('Preserves records across fresh IncidentStore instance (simulated restart)', async () => {
      const restartedStore = new IncidentStore({ dataDir: tmpDir, autoSeed: false });
      const list = restartedStore.list();
      assert.equal(list.length, 1);
      assert.equal(list[0].referenceCode, 'TB-001');
      assert.equal(list[0].status, 'Verified & Ready');
    });

    await test('Prevents concurrent write data loss with 12 parallel creations', async () => {
      const before = store.list().length;
      await Promise.all(
        Array.from({ length: 12 }, (_, idx) =>
          store.create(({ id, referenceCode }) =>
            buildRecord(id, referenceCode, {
              locationText: `Parallel Corridor ${idx + 1}`,
              description: `Parallel write safety test incident number ${idx + 1}.`,
            })
          )
        )
      );
      const after = store.list();
      assert.equal(after.length, before + 12);
      const uniqueIds = new Set(after.map((i) => i.id));
      const uniqueRefs = new Set(after.map((i) => i.referenceCode));
      assert.equal(uniqueIds.size, after.length);
      assert.equal(uniqueRefs.size, after.length);
    });

    await test('Generates monotonic unique reference codes even after deletion', async () => {
      const newest = store.list()[0];
      const deleted = await store.delete(newest.id);
      assert.equal(deleted, true);
      const nextCreated = await store.create(({ id, referenceCode }) =>
        buildRecord(id, referenceCode, {
          locationText: 'Post-Delete Unique Ref Test',
          description: 'Verifies reference code is never reused after deleting latest record.',
        })
      );
      assert.notEqual(nextCreated.referenceCode, newest.referenceCode);
    });

    await test('Detects recent duplicate incident submissions accurately', async () => {
      const dup = store.findRecentDuplicate({
        locationText: '  guindy test junction ',
        victimCount: 1,
        description: 'single vehicle curb impact during automated crud test.',
      });
      assert.ok(dup);
      assert.equal(dup.referenceCode, 'TB-001');
    });

    await test('Handles corrupted JSON safely by backing up without silently wiping', async () => {
      const corruptDir = makeTempDir('traumabridge-corrupt-test-');
      try {
        const filePath = path.join(corruptDir, 'incidents.json');
        fs.writeFileSync(filePath, '{corrupted json content', 'utf8');
        const corruptStore = new IncidentStore({ dataDir: corruptDir, autoSeed: false });

        let caught: unknown = null;
        try {
          corruptStore.list();
        } catch (err) {
          caught = err;
        }
        assert.ok(caught instanceof StorageError);
        assert.equal(caught.code, 'STORAGE_CORRUPTED');
        const files = fs.readdirSync(corruptDir);
        assert.ok(files.some((f) => f.startsWith('incidents.corrupt.')));
        // Original corrupted file was NOT overwritten with []
        assert.equal(fs.readFileSync(filePath, 'utf8'), '{corrupted json content');
      } finally {
        fs.rmSync(corruptDir, { recursive: true, force: true });
      }
    });

    await test('Rejects invalid incident records before writing', async () => {
      let caught: unknown = null;
      try {
        await store.create(({ id, referenceCode }) => ({
          ...buildRecord(id, referenceCode),
          victimCount: -3,
        }));
      } catch (err) {
        caught = err;
      }
      assert.ok(caught instanceof StorageError);
      assert.equal(caught.code, 'STORAGE_VALIDATION_ERROR');
    });

    await test('Handles concurrent updates across multiple records and same record safely', async () => {
      const current = store.list();
      assert.ok(current.length >= 3);
      const targets = current.slice(0, 5);
      await Promise.all(
        targets.map((rec, idx) =>
          store.update(rec.id, (existing) => ({
            ...existing,
            humanVerification: {
              ...existing.humanVerification,
              notes: `Concurrent update #${idx + 1}`,
            },
          }))
        )
      );
      const afterMulti = store.list();
      for (let i = 0; i < targets.length; i += 1) {
        const updated = afterMulti.find((item) => item.id === targets[i].id);
        assert.equal(updated?.humanVerification.notes, `Concurrent update #${i + 1}`);
      }

      // Concurrent updates to the exact same record must serialize cleanly without throwing
      const sameId = targets[0].id;
      await Promise.all(
        Array.from({ length: 6 }, (_, idx) =>
          store.update(sameId, (existing) => ({
            ...existing,
            humanVerification: {
              ...existing.humanVerification,
              notes: `${existing.humanVerification.notes}|${idx}`,
            },
          }))
        )
      );
      const afterSame = store.getById(sameId);
      assert.ok(afterSame);
      for (let i = 0; i < 6; i += 1) {
        assert.ok(afterSame.humanVerification.notes.includes(`|${i}`));
      }
    });

    await test('Never reuses reference codes even after deleting ALL records and restarting', async () => {
      const seqDir = makeTempDir('traumabridge-seq-test-');
      try {
        const firstStore = new IncidentStore({ dataDir: seqDir, autoSeed: false });
        const a = await firstStore.create(({ id, referenceCode }) =>
          buildRecord(id, referenceCode, {
            locationText: 'Seq Test A',
            description: 'Sequence persistence verification record A with sufficient text.',
          })
        );
        const b = await firstStore.create(({ id, referenceCode }) =>
          buildRecord(id, referenceCode, {
            locationText: 'Seq Test B',
            description: 'Sequence persistence verification record B with sufficient text.',
          })
        );
        assert.equal(a.referenceCode, 'TB-001');
        assert.equal(b.referenceCode, 'TB-002');
        await firstStore.delete(a.id);
        await firstStore.delete(b.id);
        assert.equal(firstStore.list().length, 0);

        // Fresh store instance simulates full server restart
        const secondStore = new IncidentStore({ dataDir: seqDir, autoSeed: false });
        const c = await secondStore.create(({ id, referenceCode }) =>
          buildRecord(id, referenceCode, {
            locationText: 'Seq Test C',
            description: 'Sequence persistence verification record C after delete-all and restart.',
          })
        );
        assert.equal(c.referenceCode, 'TB-003');
      } finally {
        fs.rmSync(seqDir, { recursive: true, force: true });
      }
    });

    await test('Initializes cleanly when storage file is missing', () => {
      const missingDir = makeTempDir('traumabridge-missing-test-');
      try {
        const emptyStore = new IncidentStore({ dataDir: missingDir, autoSeed: false });
        assert.deepEqual(emptyStore.list(), []);
        assert.ok(fs.existsSync(path.join(missingDir, 'incidents.json')));

        const seedDir = makeTempDir('traumabridge-seed-test-');
        try {
          const seededStore = new IncidentStore({ dataDir: seedDir, autoSeed: true });
          assert.equal(seededStore.list().length, 2);
        } finally {
          fs.rmSync(seedDir, { recursive: true, force: true });
        }
      } finally {
        fs.rmSync(missingDir, { recursive: true, force: true });
      }
    });

    await test('Fails closed and backs up file when persisted records fail validation', () => {
      const invalidDir = makeTempDir('traumabridge-invalid-rec-test-');
      try {
        const filePath = path.join(invalidDir, 'incidents.json');
        const badPayload = JSON.stringify([{ id: 'bad-1', referenceCode: 'TB-999' }], null, 2);
        fs.writeFileSync(filePath, badPayload, 'utf8');
        const invalidStore = new IncidentStore({ dataDir: invalidDir, autoSeed: false });

        let caught: unknown = null;
        try {
          invalidStore.list();
        } catch (err) {
          caught = err;
        }
        assert.ok(caught instanceof StorageError);
        assert.equal(caught.code, 'STORAGE_RECORD_INVALID');
        const files = fs.readdirSync(invalidDir);
        assert.ok(files.some((f) => f.startsWith('incidents.corrupt.')));
        assert.equal(fs.readFileSync(filePath, 'utf8'), badPayload);
      } finally {
        fs.rmSync(invalidDir, { recursive: true, force: true });
      }
    });

    await test('Backs up corrupted sequence file instead of resetting counter', async () => {
      const corruptSeqDir = makeTempDir('traumabridge-corrupt-seq-test-');
      try {
        fs.writeFileSync(path.join(corruptSeqDir, 'sequence.json'), '{bad sequence', 'utf8');
        const s = new IncidentStore({ dataDir: corruptSeqDir, autoSeed: false });
        let caught: unknown = null;
        try {
          await s.create(({ id, referenceCode }) => buildRecord(id, referenceCode));
        } catch (err) {
          caught = err;
        }
        assert.ok(caught instanceof StorageError);
        assert.equal(caught.code, 'STORAGE_CORRUPTED');
        const files = fs.readdirSync(corruptSeqDir);
        assert.ok(files.some((f) => f.startsWith('sequence.corrupt.')));
      } finally {
        fs.rmSync(corruptSeqDir, { recursive: true, force: true });
      }
    });

    await test('Verifies storage directory read/write permissions safely', () => {
      const perms = store.checkPermissions();
      assert.equal(perms.readable, true);
      assert.equal(perms.writable, true);
      assert.equal(perms.dataDirSafe, true);
    });

    await test('Validates status transition policy matrix', () => {
      assert.equal(ALLOWED_STATUS_TRANSITIONS.Reported.includes('Dispatch Coordinated'), false);
      assert.equal(ALLOWED_STATUS_TRANSITIONS['Verified & Ready'].includes('Dispatch Coordinated'), true);
    });

    await test('Deterministic evaluation suite passes all 8 verification checks', () => {
      const results = runDeterministicEvaluationSuite();
      assert.equal(results.length, 8);
      for (const r of results) {
        assert.equal(r.passed, true, `Deterministic check failed: ${r.id} — ${r.summary}`);
      }
    });

    console.log(`\nALL ${passed} BACKEND & EVALUATION TESTS PASSED.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
