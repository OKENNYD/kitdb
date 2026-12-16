// ESM JavaScript example using built `dist/esm/index.mjs`
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import kitdb, { Schema, z } from '../dist/esm/index.mjs';

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kitdb-esm-'));
  const conn = await kitdb.connect(path.join(tmpDir, 'db'));

  const taskSchema = new Schema(
    {
      title: { type: String, required: true, minlength: 3 },
      status: { type: String, enum: ['todo', 'doing', 'done'], default: 'todo' },
      priority: { type: Number, min: 1, max: 5, default: 3 },
      url: z.string().url().optional(),
    },
    { timestamps: true }
  );

  const Task = kitdb.model('Task', taskSchema);

  const task = await Task.create({
    title: 'Ship KitDB v1',
    priority: 5,
    url: 'https://kitdb.dev',
  });

  const updated = await Task.findByIdAndUpdate(
    task._id,
    { $set: { status: 'done' } },
    { new: true }
  );

  console.log('ESM OK:', {
    engine: conn.engineName,
    title: updated.title,
    status: updated.status,
  });

  await conn.destroy();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
