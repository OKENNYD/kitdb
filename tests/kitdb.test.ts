import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import kitdb, {
  KitDB,
  KitDuplicateKeyError,
  KitValidationError,
  ObjectId,
  Schema,
  z,
  type InferSchemaType,
} from '../src/index.js';

const tempDirs: string[] = [];

function makeTempDbPath(prefix = 'kitdb-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return path.join(dir, 'db');
}

afterEach(async () => {
  await kitdb.disconnect();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup lock races
    }
  }
});

describe('Native C++ KitDB LSM-tree Engine', () => {
  it('loads the compiled rebranded C++ KitDB native addon', () => {
    expect(KitDB.isNativeAvailable()).toBe(true);
    expect(KitDB.nativeVersion()).toContain('KitDB');
  });

  it('performs low-level KV put, get, del, batch, scan, and persists across reopen', async () => {
    const dbPath = makeTempDbPath('kitdb-native-');
    const db = new KitDB(dbPath, { engine: 'native' });
    await db.open();
    expect(db.engineName).toBe('native-kitdb');

    db.put('user:1', 'Alice');
    db.put('user:2', 'Bob');
    db.put('item:1', 'Book');
    expect(db.get('user:1')).toBe('Alice');
    expect(db.get('missing')).toBeNull();

    db.batch([
      { type: 'put', key: 'user:3', value: 'Charlie' },
      { type: 'del', key: 'user:2' },
    ]);

    expect(db.get('user:2')).toBeNull();
    expect(db.get('user:3')).toBe('Charlie');

    const users = db.scan({ prefix: 'user:' });
    expect(users).toEqual([
      { key: 'user:1', value: 'Alice' },
      { key: 'user:3', value: 'Charlie' },
    ]);

    const rev = db.scan({ prefix: 'user:', reverse: true });
    expect(rev.map((e) => e.key)).toEqual(['user:3', 'user:1']);

    await db.close();

    // Reopen from disk and confirm persistence in C++ KitDB SSTables/WAL
    const db2 = new KitDB(dbPath, { engine: 'native' });
    await db2.open();
    expect(db2.get('user:1')).toBe('Alice');
    expect(db2.get('user:3')).toBe('Charlie');
    expect(db2.get('item:1')).toBe('Book');
    await db2.destroy();
  });
});

describe('Zod-Backed Mongoose-Style Schema Validation', () => {
  it('compiles Mongoose-style schema rules into a real Zod schema', () => {
    const userSchema = new Schema(
      {
        name: {
          type: String,
          required: [true, 'Name is mandatory'],
          trim: true,
          minlength: 2,
          maxlength: 50,
        },
        email: {
          type: String,
          required: true,
          lowercase: true,
          trim: true,
          zod: (s) => (s as z.ZodString).email('Must be a valid email'),
        },
        role: {
          type: String,
          enum: ['admin', 'member', 'guest'],
          default: 'member',
        },
        age: {
          type: Number,
          min: [13, 'Must be at least 13'],
          max: 120,
        },
        code: {
          type: String,
          uppercase: true,
          match: [/^[A-Z]{3}-\d{3}$/, 'Invalid code format'],
        },
        tags: [String],
        createdAt: {
          type: Date,
          default: () => new Date(),
        },
        score: {
          type: Number,
          validate: {
            validator: (v) => typeof v === 'number' && v % 5 === 0,
            message: 'Score must be a multiple of 5',
          },
        },
      },
      { timestamps: true }
    );

    const zodSchema = userSchema.toZod();
    expect(zodSchema).toBeInstanceOf(z.ZodObject);

    // Valid document gets coerced/transformed (trim, lowercase, uppercase, defaults)
    const parsed = userSchema.validateSync({
      name: '  Ada Lovelace  ',
      email: '  ADA@KITDB.DEV ',
      age: 28,
      code: 'abc-123',
      score: 25,
      unknownExtraField: 'should be stripped',
    });

    expect(parsed.name).toBe('Ada Lovelace');
    expect(parsed.email).toBe('ada@kitdb.dev');
    expect(parsed.role).toBe('member');
    expect(parsed.code).toBe('ABC-123');
    expect(parsed.tags).toEqual([]);
    expect(parsed.createdAt).toBeInstanceOf(Date);
    expect('unknownExtraField' in parsed).toBe(false);

    // Invalid document throws KitValidationError with Mongoose `.errors` AND `.zodError`
    try {
      userSchema.validateSync({
        name: '',
        email: 'not-an-email',
        role: 'superhero',
        age: 10,
        code: 'BAD',
        score: 7,
      });
      expect.unreachable('Expected validation error');
    } catch (err) {
      expect(err).toBeInstanceOf(KitValidationError);
      const vErr = err as KitValidationError;
      expect(vErr.zodError).toBeInstanceOf(z.ZodError);
      expect(vErr.errors.name?.message).toBe('Name is mandatory');
      expect(vErr.errors.email?.message).toBe('Must be a valid email');
      expect(vErr.errors.age?.message).toBe('Must be at least 13');
      expect(vErr.errors.code?.message).toBe('Invalid code format');
      expect(vErr.errors.score?.message).toBe('Score must be a multiple of 5');
    }
  });

  it('supports direct Zod types, strict: "throw", strict: false, nested schemas, and Buffer', () => {
    const addressSchema = new Schema(
      {
        city: { type: String, required: true },
        zip: z.string().regex(/^\d{5}$/),
      },
      { _id: false }
    );

    const profileSchema = new Schema(
      {
        website: z.string().url(),
        address: addressSchema,
        avatar: Buffer,
        meta: Schema.Types.Mixed,
      },
      { strict: 'throw' }
    );

    const valid = profileSchema.validateSync({
      website: 'https://kitdb.dev',
      address: { city: 'Lagos', zip: '10001' },
      avatar: Buffer.from('hello'),
      meta: { anything: [1, true, 'ok'] },
    });
    expect(valid.website).toBe('https://kitdb.dev');
    expect(Buffer.isBuffer(valid.avatar)).toBe(true);

    // strict: 'throw' rejects unknown keys
    expect(() =>
      profileSchema.validateSync({
        website: 'https://kitdb.dev',
        extra: 123,
      })
    ).toThrow(KitValidationError);

    // strict: false preserves unknown keys
    const looseSchema = new Schema({ name: String }, { strict: false });
    const looseParsed = looseSchema.validateSync({ name: 'Kit', dynamic: 42 });
    expect(looseParsed.dynamic).toBe(42);
  });
});

describe('Mongoose-Style Models, CRUD, Indexes, Hooks, Virtuals & Populate on Native KitDB', () => {
  it('supports full CRUD, query operators, sorting, pagination, and persistence on native C++ KitDB', async () => {
    const dbPath = makeTempDbPath('kitdb-odm-');
    const db = new KitDB(dbPath, { engine: 'native' });
    await db.open();

    const userDef = {
      firstName: { type: String, required: true, trim: true },
      lastName: { type: String, required: true, trim: true },
      email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
      },
      password: { type: String, required: true, select: false },
      age: { type: Number, min: 0, index: true },
      role: { type: String, enum: ['admin', 'user'], default: 'user' },
      tags: [String],
      profile: {
        city: String,
        verified: { type: Boolean, default: false },
      },
    } as const;

    type IUser = InferSchemaType<typeof userDef>;

    const userSchema = new Schema<IUser>(userDef, { timestamps: true });

    // Virtual getter & setter
    userSchema
      .virtual('fullName')
      .get(function () {
        return `${this.firstName} ${this.lastName}`;
      })
      .set(function (val) {
        const parts = String(val).split(' ');
        this.firstName = parts[0] ?? '';
        this.lastName = parts.slice(1).join(' ');
      });

    // Instance method
    userSchema.method('greet', function (this: Record<string, unknown>) {
      return `Hello, ${this.firstName}!`;
    });

    // Static method
    userSchema.static('findByEmail', function (
      this: { findOne: (f: Record<string, unknown>) => unknown },
      email: string
    ) {
      return this.findOne({ email: email.toLowerCase() });
    });

    // Hooks
    const hookLog: string[] = [];
    userSchema.pre('save', async function () {
      hookLog.push('pre-save');
    });
    userSchema.post('save', function () {
      hookLog.push('post-save');
    });

    const User = db.model<IUser>('User', userSchema);

    // 1. Construct & save
    const ada = new User({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ADA@EXAMPLE.COM',
      password: 'secret-hashed-password',
      age: 30,
      role: 'admin',
      tags: ['math', 'code'],
      profile: { city: 'London', verified: true },
    });
    expect(ada.isNew).toBe(true);
    await ada.save();
    expect(ada.isNew).toBe(false);
    expect(ada.email).toBe('ada@example.com');
    expect(ada.fullName).toBe('Ada Lovelace');
    expect((ada as unknown as { greet(): string }).greet()).toBe('Hello, Ada!');
    expect(hookLog).toEqual(['pre-save', 'post-save']);
    expect(ada.createdAt).toBeInstanceOf(Date);
    expect(ada.__v).toBe(0);

    // 2. Unique constraint enforcement (throws E11000 KitDuplicateKeyError)
    await expect(
      User.create({
        firstName: 'Duplicate',
        lastName: 'User',
        email: 'ada@example.com',
        password: 'pw',
        age: 20,
      })
    ).rejects.toThrow(KitDuplicateKeyError);

    // 3. Insert more users
    await User.insertMany([
      {
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        password: 'pw2',
        age: 42,
        role: 'admin',
        tags: ['compilers', 'code'],
        profile: { city: 'New York', verified: true },
      },
      {
        firstName: 'Linus',
        lastName: 'Torvalds',
        email: 'linus@example.com',
        password: 'pw3',
        age: 25,
        role: 'user',
        tags: ['kernel', 'git'],
        profile: { city: 'Helsinki', verified: false },
      },
    ]);

    // 4. `select: false` hides password by default, `+password` reveals it
    const foundAda = await User.findById(ada._id);
    expect(foundAda).not.toBeNull();
    expect(foundAda!.password).toBeUndefined();

    const foundWithPassword = await User.findById(ada._id).select('+password');
    expect(foundWithPassword!.password).toBe('secret-hashed-password');

    // 5. Static method + unique index O(1) lookup
    const byEmail = await (
      User as unknown as { findByEmail(e: string): Promise<Record<string, unknown> | null> }
    ).findByEmail('GRACE@EXAMPLE.COM');
    expect(byEmail?.firstName).toBe('Grace');

    // 6. Chainable query operators, dot-notation, sort, skip, limit, lean
    const seniors = await User.find({
      age: { $gte: 28 },
      'profile.verified': true,
    })
      .sort({ age: -1 })
      .limit(2)
      .lean();
    expect(seniors.map((u) => u.firstName)).toEqual(['Grace', 'Ada']);

    const coders = await User.find({ tags: 'code' }).sort('age');
    expect(coders.map((u) => u.firstName)).toEqual(['Ada', 'Grace']);

    const regexMatch = await User.find({
      firstName: { $regex: '^gr', $options: 'i' },
    });
    expect(regexMatch).toHaveLength(1);
    expect(regexMatch[0].firstName).toBe('Grace');

    // 7. Updates ($inc, $push, $addToSet, $set) + Zod re-validation
    const updated = await User.findByIdAndUpdate(
      ada._id,
      {
        $inc: { age: 1 },
        $addToSet: { tags: 'analytics' },
        $set: { 'profile.city': 'Oxford' },
      },
      { new: true }
    );
    expect(updated!.age).toBe(31);
    expect(updated!.tags).toContain('analytics');
    expect((updated!.profile as { city: string }).city).toBe('Oxford');
    expect(updated!.__v).toBe(1);

    // Invalid update rejected by Zod!
    await expect(
      User.findByIdAndUpdate(ada._id, { $set: { age: -5 } })
    ).rejects.toThrow(KitValidationError);

    // 8. countDocuments, exists, distinct
    expect(await User.countDocuments({ role: 'admin' })).toBe(2);
    expect(await User.exists({ email: 'linus@example.com' })).toEqual({
      _id: expect.any(String),
    });
    expect((await User.distinct<string>('role')).sort()).toEqual([
      'admin',
      'user',
    ]);

    // 9. Delete frees unique index so email can be reused
    const delRes = await User.deleteOne({ email: 'linus@example.com' });
    expect(delRes.deletedCount).toBe(1);
    expect(await User.countDocuments()).toBe(2);

    const newLinus = await User.create({
      firstName: 'Linus2',
      lastName: 'T',
      email: 'linus@example.com',
      password: 'pw4',
      age: 26,
    });
    expect(newLinus.firstName).toBe('Linus2');

    // 10. Close and reopen from native C++ KitDB disk storage
    await db.close();
    const reopened = new KitDB(dbPath, { engine: 'native' });
    await reopened.open();
    const ReopenedUser = reopened.model<IUser>('User', userSchema);
    expect(await ReopenedUser.countDocuments()).toBe(3);
    const reloadedAda = await ReopenedUser.findOne({ email: 'ada@example.com' });
    expect(reloadedAda?.age).toBe(31);
    expect(reloadedAda?.createdAt).toBeInstanceOf(Date);

    await reopened.destroy();
  });

  it('supports ref + populate() (single and array refs) and compound unique indexes', async () => {
    const dbPath = makeTempDbPath('kitdb-pop-');
    await kitdb.connect(dbPath);

    const authorSchema = new Schema({
      name: { type: String, required: true },
      handle: { type: String, required: true, unique: true },
    });

    const tagSchema = new Schema({
      label: { type: String, required: true },
      namespace: { type: String, required: true },
    });
    tagSchema.index({ namespace: 1, label: 1 }, { unique: true });

    const postSchema = new Schema(
      {
        title: { type: String, required: true },
        author: { type: Schema.Types.ObjectId, ref: 'Author', required: true },
        tags: [{ type: Schema.Types.ObjectId, ref: 'Tag' }],
      },
      { timestamps: true }
    );

    const Author = kitdb.model('Author', authorSchema);
    const Tag = kitdb.model('Tag', tagSchema);
    const Post = kitdb.model('Post', postSchema);

    const author = await Author.create({ name: 'Nadia', handle: '@nadia' });
    const t1 = await Tag.create({ namespace: 'tech', label: 'zod' });
    const t2 = await Tag.create({ namespace: 'tech', label: 'leveldb' });

    // Compound unique index rejects duplicate (namespace, label)
    await expect(
      Tag.create({ namespace: 'tech', label: 'zod' })
    ).rejects.toThrow(KitDuplicateKeyError);

    // Same label in different namespace succeeds
    await Tag.create({ namespace: 'books', label: 'zod' });

    const post = await Post.create({
      title: 'Building KitDB',
      author: new ObjectId(String(author._id)),
      tags: [t1._id, t2._id],
    });

    const populated = await Post.findById(String(post._id))
      .populate('author', 'name')
      .populate('tags')
      .exec();

    expect(populated).not.toBeNull();
    expect((populated!.author as { name: string }).name).toBe('Nadia');
    expect((populated!.author as { handle?: string }).handle).toBeUndefined();
    expect(
      (populated!.tags as Array<{ label: string }>).map((t) => t.label)
    ).toEqual(['zod', 'leveldb']);
  });
});
