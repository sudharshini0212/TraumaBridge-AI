import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  INCIDENT_STATUSES,
  type IncidentRecord,
} from '../src/shared/types.ts';
import { buildInitialSeededIncidents } from '../src/shared/scenarios.ts';

export class StorageError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'STORAGE_ERROR') {
    super(message);
    this.name = 'StorageError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');

const PersistedIncidentSchema = z.object({
  id: z.string().min(1).max(120),
  referenceCode: z.string().min(1).max(40),
  isSimulated: z.boolean(),
  locationText: z.string().min(1).max(400),
  coordinates: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .nullable(),
  victimCount: z.number().int().min(1).max(500),
  incidentDateTime: z.string().min(1).max(100),
  reportedWarningSigns: z.array(z.string()),
  description: z.string().min(1).max(5000),
  status: z.enum(INCIDENT_STATUSES as [string, ...string[]]),
  selectedHospitalId: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  extractionStatus: z.enum(['completed', 'failed', 'manual_pending']),
  extractionError: z.string().nullable(),
  aiExtraction: z.any().nullable(),
  matchedFacilities: z.array(z.any()),
  matchingProcessingTimeMs: z.number().nonnegative(),
  matchingBasisCapabilities: z.array(z.string()),
  humanVerification: z.object({
    verified: z.boolean(),
    verifiedBy: z.string(),
    verifiedAt: z.string().nullable(),
    notes: z.string(),
  }),
});

export interface IncidentStoreOptions {
  dataDir?: string;
  fileName?: string;
  autoSeed?: boolean;
}

export class IncidentStore {
  private readonly dataDir: string;
  private readonly storeFile: string;
  private readonly sequenceFile: string;
  private readonly autoSeed: boolean;
  private writeChain: Promise<unknown> = Promise.resolve();
  private lastRefSequence = 0;

  constructor(options?: IncidentStoreOptions) {
    this.dataDir = path.resolve(options?.dataDir ?? DEFAULT_DATA_DIR);
    this.storeFile = path.resolve(this.dataDir, options?.fileName ?? 'incidents.json');
    const seqFileName = options?.fileName
      ? `${options.fileName}.sequence.json`
      : 'sequence.json';
    this.sequenceFile = path.resolve(this.dataDir, seqFileName);
    this.autoSeed = options?.autoSeed ?? true;
    this.assertConfined(this.storeFile);
    this.assertConfined(this.sequenceFile);
  }

  private assertConfined(targetPath: string): void {
    const base = this.dataDir + path.sep;
    const resolved = path.resolve(targetPath);
    if (!resolved.startsWith(base)) {
      throw new StorageError('Storage path failed boundary verification.', 500, 'STORAGE_PATH_INVALID');
    }
    if (fs.existsSync(this.dataDir) && fs.existsSync(resolved)) {
      const realBase = fs.realpathSync(this.dataDir) + path.sep;
      const realTarget = fs.realpathSync(resolved);
      if (!realTarget.startsWith(realBase)) {
        throw new StorageError('Storage symlink target escaped boundary.', 500, 'STORAGE_PATH_INVALID');
      }
    }
  }

  private ensureDirSafe(): void {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o750 });
    }
    const stat = fs.lstatSync(this.dataDir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new StorageError('Storage directory is not a safe directory.', 500, 'STORAGE_DIR_INVALID');
    }
    try {
      fs.accessSync(this.dataDir, fs.constants.R_OK | fs.constants.W_OK);
    } catch {
      throw new StorageError('Storage directory is not readable and writable.', 500, 'STORAGE_PERMISSION_DENIED');
    }
  }

  checkPermissions(): { readable: boolean; writable: boolean; dataDirSafe: boolean } {
    this.ensureDirSafe();
    return { readable: true, writable: true, dataDirSafe: true };
  }

  private ensureInitialized(): void {
    this.ensureDirSafe();
    this.assertConfined(this.storeFile);
    if (!fs.existsSync(this.storeFile)) {
      const initial = this.autoSeed ? buildInitialSeededIncidents() : [];
      this.writeAtomically(initial);
    }
  }

  private validateRecord(record: IncidentRecord): void {
    const result = PersistedIncidentSchema.safeParse(record);
    if (!result.success) {
      throw new StorageError(
        'Incident record failed server-side integrity validation before saving.',
        400,
        'STORAGE_VALIDATION_ERROR'
      );
    }
  }

  private writeFileAtomically(targetPath: string, payload: string, label: string): void {
    this.ensureDirSafe();
    this.assertConfined(targetPath);

    const nonce = crypto.randomBytes(4).toString('hex');
    const tmpFile = path.resolve(this.dataDir, `.${label}.${process.pid}.${Date.now()}.${nonce}.tmp`);
    this.assertConfined(tmpFile);

    let fd: number | null = null;
    try {
      fd = fs.openSync(tmpFile, 'w', 0o600);
      fs.writeFileSync(fd, payload, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = null;
      fs.renameSync(tmpFile, targetPath);
    } catch (err) {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore close error
        }
      }
      if (fs.existsSync(tmpFile)) {
        try {
          fs.unlinkSync(tmpFile);
        } catch {
          // ignore cleanup error
        }
      }
      console.error(`Atomic ${label} write failed:`, err instanceof Error ? err.message : 'unknown');
      throw new StorageError(
        'Unable to safely persist incident record to storage.',
        500,
        'STORAGE_WRITE_FAILED'
      );
    }
  }

  private writeAtomically(records: IncidentRecord[]): void {
    this.ensureDirSafe();
    this.assertConfined(this.storeFile);
    for (const rec of records) {
      this.validateRecord(rec);
    }
    this.writeFileAtomically(this.storeFile, JSON.stringify(records, null, 2), 'incidents');
  }

  private backupFile(targetPath: string, prefix: string): void {
    try {
      if (fs.existsSync(targetPath)) {
        const backupName = `${prefix}.corrupt.${Date.now()}.json`;
        const backupPath = path.resolve(this.dataDir, backupName);
        this.assertConfined(backupPath);
        fs.copyFileSync(targetPath, backupPath);
      }
    } catch (err) {
      console.error(`Failed to back up corrupted ${prefix} file:`, err instanceof Error ? err.message : 'unknown');
    }
  }

  private backupCorruptedFile(): void {
    this.backupFile(this.storeFile, 'incidents');
  }

  private readSequenceSafe(): number {
    this.ensureDirSafe();
    this.assertConfined(this.sequenceFile);
    if (!fs.existsSync(this.sequenceFile)) {
      return this.lastRefSequence;
    }
    let raw: string;
    try {
      raw = fs.readFileSync(this.sequenceFile, 'utf8');
    } catch {
      throw new StorageError(
        'Incident reference sequence file is unreadable.',
        500,
        'STORAGE_READ_FAILED'
      );
    }
    try {
      const parsed = JSON.parse(raw) as { lastRefSequence?: unknown };
      if (
        typeof parsed?.lastRefSequence !== 'number' ||
        !Number.isInteger(parsed.lastRefSequence) ||
        parsed.lastRefSequence < 0
      ) {
        throw new Error('Invalid sequence schema');
      }
      return Math.max(this.lastRefSequence, parsed.lastRefSequence);
    } catch {
      this.backupFile(this.sequenceFile, 'sequence');
      throw new StorageError(
        'Incident reference sequence file is corrupted and was backed up without overwriting existing data. Manual recovery is required.',
        500,
        'STORAGE_CORRUPTED'
      );
    }
  }

  private persistSequence(seq: number): void {
    this.lastRefSequence = Math.max(this.lastRefSequence, seq);
    this.writeFileAtomically(
      this.sequenceFile,
      JSON.stringify({ lastRefSequence: this.lastRefSequence, updatedAt: new Date().toISOString() }, null, 2),
      'sequence'
    );
  }

  private readAllRaw(): IncidentRecord[] {
    this.ensureInitialized();
    let raw: string;
    try {
      raw = fs.readFileSync(this.storeFile, 'utf8');
    } catch (err) {
      console.error('Incident store read error:', err instanceof Error ? err.message : 'unknown');
      throw new StorageError(
        'Incident storage is temporarily unreadable.',
        500,
        'STORAGE_READ_FAILED'
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.backupCorruptedFile();
      throw new StorageError(
        'Incident storage file is corrupted and was backed up without overwriting existing data. Manual recovery is required.',
        500,
        'STORAGE_CORRUPTED'
      );
    }

    if (!Array.isArray(parsed)) {
      this.backupCorruptedFile();
      throw new StorageError(
        'Incident storage format is invalid and was backed up without overwriting existing data.',
        500,
        'STORAGE_CORRUPTED'
      );
    }

    const valid: IncidentRecord[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const check = PersistedIncidentSchema.safeParse(parsed[i]);
      if (!check.success) {
        this.backupCorruptedFile();
        throw new StorageError(
          'One or more persisted incident records failed integrity validation. The file was backed up without overwriting existing data. Manual recovery is required.',
          500,
          'STORAGE_RECORD_INVALID'
        );
      }
      valid.push(parsed[i] as IncidentRecord);
    }

    // Track highest numeric reference sequence so codes never collide across deletes or restarts
    for (const rec of valid) {
      const m = /^TB-(\d+)$/.exec(rec.referenceCode);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > this.lastRefSequence) {
          this.lastRefSequence = n;
        }
      }
    }

    return valid.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  private withWriteLock<T>(task: () => T | Promise<T>): Promise<T> {
    const run = this.writeChain.then(task, task);
    this.writeChain = run.catch(() => undefined);
    return run;
  }

  list(): IncidentRecord[] {
    return this.readAllRaw();
  }

  getById(id: string): IncidentRecord | null {
    return this.readAllRaw().find((item) => item.id === id) ?? null;
  }

  computeDuplicateFingerprint(input: {
    locationText: string;
    victimCount: number;
    description: string;
  }): string {
    const normalized = [
      input.locationText.trim().toLowerCase().replace(/\s+/g, ' '),
      String(input.victimCount),
      input.description.trim().toLowerCase().replace(/\s+/g, ' '),
    ].join('|');
    return crypto.createHash('sha256').update(normalized).digest('hex');
  }

  findRecentDuplicate(
    input: {
      locationText: string;
      victimCount: number;
      description: string;
    },
    windowMinutes = 10
  ): IncidentRecord | null {
    const targetFp = this.computeDuplicateFingerprint(input);
    const cutoffMs = Date.now() - windowMinutes * 60_000;
    const items = this.readAllRaw();
    for (const item of items) {
      const createdMs = Date.parse(item.createdAt);
      if (!Number.isFinite(createdMs) || createdMs < cutoffMs) continue;
      if (item.status === 'Closed') continue;
      const itemFp = this.computeDuplicateFingerprint(item);
      if (itemFp === targetFp) {
        return item;
      }
    }
    return null;
  }

  generateUniqueId(): string {
    return `inc-${crypto.randomUUID()}`;
  }

  private allocateReferenceCodeUnsafe(existing: IncidentRecord[]): string {
    let maxSeq = this.readSequenceSafe();
    for (const rec of existing) {
      const m = /^TB-(\d+)$/.exec(rec.referenceCode);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    const next = maxSeq + 1;
    this.lastRefSequence = next;
    return `TB-${String(next).padStart(3, '0')}`;
  }

  async create(
    factory: (ctx: { id: string; referenceCode: string }) => IncidentRecord
  ): Promise<IncidentRecord> {
    return this.withWriteLock(() => {
      const items = this.readAllRaw();
      const prevSeq = this.readSequenceSafe();
      const id = this.generateUniqueId();
      const referenceCode = this.allocateReferenceCodeUnsafe(items);
      const record = factory({ id, referenceCode });
      if (items.some((item) => item.id === record.id)) {
        this.lastRefSequence = prevSeq;
        throw new StorageError('Generated duplicate incident ID.', 409, 'DUPLICATE_ID');
      }
      try {
        this.validateRecord(record);
      } catch (err) {
        this.lastRefSequence = prevSeq;
        throw err;
      }
      this.writeAtomically([record, ...items]);
      this.persistSequence(this.lastRefSequence);
      return record;
    });
  }

  async update(
    id: string,
    updater: (existing: IncidentRecord) => IncidentRecord
  ): Promise<IncidentRecord | null> {
    return this.withWriteLock(() => {
      const items = this.readAllRaw();
      const idx = items.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      const updated = updater(items[idx]);
      this.validateRecord(updated);
      items[idx] = updated;
      this.writeAtomically(items);
      return updated;
    });
  }

  async delete(id: string): Promise<boolean> {
    return this.withWriteLock(() => {
      const items = this.readAllRaw();
      const currentSeq = this.readSequenceSafe();
      let maxSeq = currentSeq;
      for (const rec of items) {
        const m = /^TB-(\d+)$/.exec(rec.referenceCode);
        if (m) {
          const n = Number(m[1]);
          if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
        }
      }
      const next = items.filter((item) => item.id !== id);
      if (next.length === items.length) return false;
      this.persistSequence(maxSeq);
      this.writeAtomically(next);
      return true;
    });
  }

  async resetToDemoSeed(): Promise<IncidentRecord[]> {
    return this.withWriteLock(() => {
      const currentSeq = this.readSequenceSafe();
      const seeded = buildInitialSeededIncidents();
      let maxSeq = currentSeq;
      for (const rec of seeded) {
        const m = /^TB-(\d+)$/.exec(rec.referenceCode);
        if (m) {
          const n = Number(m[1]);
          if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
        }
      }
      this.persistSequence(maxSeq);
      this.writeAtomically(seeded);
      return seeded;
    });
  }
}

const defaultStore = new IncidentStore();

export function listIncidents(): IncidentRecord[] {
  return defaultStore.list();
}

export function getIncidentById(id: string): IncidentRecord | null {
  return defaultStore.getById(id);
}

export function findRecentDuplicate(input: {
  locationText: string;
  victimCount: number;
  description: string;
}): IncidentRecord | null {
  return defaultStore.findRecentDuplicate(input);
}

export async function createIncident(
  factory: (ctx: { id: string; referenceCode: string }) => IncidentRecord
): Promise<IncidentRecord> {
  return defaultStore.create(factory);
}

export async function updateIncident(
  id: string,
  updater: (existing: IncidentRecord) => IncidentRecord
): Promise<IncidentRecord | null> {
  return defaultStore.update(id, updater);
}

export async function deleteIncident(id: string): Promise<boolean> {
  return defaultStore.delete(id);
}

export async function resetToDemoSeed(): Promise<IncidentRecord[]> {
  return defaultStore.resetToDemoSeed();
}
