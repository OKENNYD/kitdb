// TypeScript example showing full type inference & Mongoose-like ergonomics
import { KitDB, Schema, z, type InferSchemaType } from '../src/index.js';

const userDef = {
  name: { type: String, required: true, trim: true },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    zod: (s: z.ZodTypeAny) => (s as z.ZodString).email(),
  },
  age: { type: Number, min: 13, default: 18 },
  roles: [String],
} as const;

type IUser = InferSchemaType<typeof userDef>;

const userSchema = new Schema<IUser>(userDef, { timestamps: true });

export async function runExample() {
  const db = new KitDB(':memory:');
  await db.open();
  const User = db.model<IUser>('User', userSchema);

  const user = await User.create({
    name: 'Ada',
    email: 'ADA@KITDB.DEV',
    roles: ['admin'],
  });

  const adults = await User.find({ age: { $gte: 18 } }).sort({ age: -1 }).lean();
  await db.close();
  return { user, adults };
}
