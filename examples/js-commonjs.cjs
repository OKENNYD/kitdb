// CommonJS JavaScript example using built `dist/cjs/index.cjs`
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const kitdb = require('../dist/cjs/index.cjs');
const { KitDB, Schema, z } = kitdb;

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kitdb-cjs-'));
  const db = new KitDB(path.join(tmpDir, 'db'));
  await db.open();

  const productSchema = new Schema(
    {
      name: { type: String, required: true, trim: true },
      sku: { type: String, required: true, unique: true, uppercase: true },
      price: { type: Number, required: true, min: 0 },
      tags: [String],
      supportEmail: z.string().email().optional(),
    },
    { timestamps: true }
  );

  const Product = db.model('Product', productSchema);

  const created = await Product.create({
    name: '  KitDB Pro License  ',
    sku: 'kit-001',
    price: 49,
    tags: ['database', 'zod'],
    supportEmail: 'help@kitdb.dev',
  });

  const found = await Product.findOne({ sku: 'KIT-001' }).lean();
  console.log('CJS OK:', {
    engine: db.engineName,
    id: created._id,
    name: found.name,
    sku: found.sku,
    zodKeys: Object.keys(productSchema.toZod().shape),
  });

  await db.destroy();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
