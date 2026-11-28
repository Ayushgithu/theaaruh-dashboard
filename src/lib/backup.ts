/* Backup (download) and restore (upload) of the store's records. Restore is a MERGE: records are added or updated, nothing is ever deleted. */
import { connectDB } from "./db";
import { ProductModel } from "@/models/Product";
import { OrderModel } from "@/models/Order";
import { UserModel } from "@/models/User";
import { InvoiceModel } from "@/models/Invoice";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { BATCH, type BackupType, type RestoreResult } from "./backup-meta";
export { BACKUP_APP, BACKUP_TYPES, BATCH } from "./backup-meta";
export type { BackupType, RestoreResult } from "./backup-meta";

const isoDeep = (v: any): any => {
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(isoDeep);
  if (v && typeof v === "object") {
    if (typeof v.toHexString === "function") return v.toHexString();
    const o: any = {};
    for (const [k, x] of Object.entries(v)) o[k] = isoDeep(x);
    return o;
  }
  return v;
};

export async function readRecords(type: BackupType): Promise<any[]> {
  await connectDB();
  const docs: any[] =
    type === "products" ? await ProductModel.find({}).sort({ createdAt: 1 }).lean()
    : type === "orders" ? await OrderModel.find({}).sort({ createdAt: 1 }).lean()
    : type === "customers" ? await UserModel.find({ guest: { $ne: true } }).select("-passwordHash").sort({ createdAt: 1 }).lean() // passwords are never exported
    : await InvoiceModel.find({}).sort({ seq: 1 }).lean();
  return docs.map((d) => { const o = isoDeep(d); delete o.__v; return o; });
}

/* ---------------------------------------------------------------- CSV (for Excel / Google Sheets) */
const cell = (v: unknown): string => {
  let s = v === undefined || v === null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // a spreadsheet must never run text from a customer as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const row = (cols: unknown[]) => cols.map(cell).join(",");
const d = (iso?: string) => (iso ? iso.slice(0, 10) : "");

const CSV: Record<BackupType, { head: string[]; map: (r: any) => unknown[] }> = {
  products: {
    head: ["Name", "Slug", "Category", "Price", "MRP", "Total stock", "Stock by size", "Colours", "Fabric", "Wash care", "Occasion", "Fit", "Featured", "Custom stitching", "Created"],
    map: (r) => [r.name, r.slug, r.category, r.price, r.mrp, r.quantity, (r.sizes ?? []).map((s: any) => `${s.label}:${s.qty}`).join(" "), (r.colors ?? []).map((c: any) => c.name).join(" / "), r.fabric, r.washCare, r.occasion, r.fit, r.featured ? "yes" : "", r.customStitch ? "yes" : "", d(r.createdAt)],
  },
  orders: {
    head: ["Order no.", "Date", "Status", "Customer", "Phone", "Email", "Items", "Subtotal", "Discount", "Delivery", "Gift wrap", "Stitching", "Total", "Payment", "Payment status", "Ship to", "City", "State", "Pincode", "Courier", "AWB"],
    map: (r) => [r.orderNumber, d(r.createdAt), r.status, r.customer?.name, r.customer?.phone, r.customer?.email, (r.items ?? []).map((i: any) => `${i.quantity} x ${i.name}${i.size ? ` (${i.size})` : ""}`).join("; "), r.subtotal, r.discount, r.shipping, r.giftFee, r.stitchingFee, r.total, r.payment?.method, r.payment?.status, r.address?.name, r.address?.city, r.address?.state, r.address?.pincode, r.tracking?.carrier, r.tracking?.number],
  },
  customers: {
    head: ["Name", "Email", "Phone", "Wallet balance", "City", "State", "Joined"],
    map: (r) => [r.name, r.email, r.phone, r.walletBalance, r.lastAddress?.city, r.lastAddress?.state, d(r.createdAt)],
  },
  invoices: {
    head: ["Invoice no.", "Date", "Order no.", "Customer", "Total", "Cancelled", "Version"],
    map: (r) => [r.number, d(r.issuedAt), r.orderNumber, r.customerName, r.total, r.voided ? "yes" : "", r.version],
  },
};

export const toCsv = (type: BackupType, records: any[]) => `\uFEFF${[row(CSV[type].head), ...records.map((r) => row(CSV[type].map(r)))].join("\r\n")}\r\n`;

/* ---------------------------------------------------------------- restore (merge) */
const clean = (r: any) => {
  const o: any = { ...r };
  delete o._id; delete o.__v; delete o.id;
  return o;
};
const isId = (v: unknown) => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);

/** Adds or updates up to BATCH records. With `onlyNew`, records that already exist are left exactly as they are. */
export async function restoreRecords(type: BackupType, records: any[], onlyNew: boolean): Promise<RestoreResult> {
  await connectDB();
  const model: any = type === "products" ? ProductModel : type === "orders" ? OrderModel : type === "customers" ? UserModel : InvoiceModel;
  const keyOf = (r: any): { filter: any; label: string } | null => {
    if (type === "products" && r.slug) return { filter: { slug: String(r.slug) }, label: String(r.slug) };
    if (type === "orders" && r.orderNumber) return { filter: { orderNumber: String(r.orderNumber) }, label: String(r.orderNumber) };
    if (type === "customers" && r.email) return { filter: { email: String(r.email).toLowerCase().trim() }, label: String(r.email) };
    if (type === "invoices" && r.number) return { filter: { number: String(r.number) }, label: String(r.number) };
    return null;
  };
  const res: RestoreResult = { added: 0, updated: 0, skipped: 0, failed: [] };
  const ops: any[] = [];
  const labels: string[] = [];
  for (const r of records.slice(0, BATCH)) {
    if (!r || typeof r !== "object") { res.skipped++; continue; }
    const k = keyOf(r);
    if (!k) { res.failed.push({ key: String(r?.name ?? r?.orderNumber ?? "?"), error: "This record has no name / number to match it by." }); continue; }
    const set = clean(r);
    const insertOnly: any = isId(r._id) ? { _id: r._id } : {};
    if (type === "customers") insertOnly.passwordHash = "!restored-from-backup"; // can never match a password: the customer uses “Forgot password”
    const update: any = onlyNew ? { $setOnInsert: { ...set, ...insertOnly } } : { $set: set, ...(Object.keys(insertOnly).length ? { $setOnInsert: insertOnly } : {}) };
    ops.push({ updateOne: { filter: k.filter, update, upsert: true } });
    labels.push(k.label);
  }
  if (!ops.length) return res;
  try {
    const r: any = await model.bulkWrite(ops, { ordered: false });
    res.added += r.upsertedCount ?? 0;
    res.updated += r.modifiedCount ?? 0;
    res.skipped += Math.max(0, ops.length - (r.upsertedCount ?? 0) - (r.modifiedCount ?? 0));
  } catch (e: any) {
    const we = e?.writeErrors as any[] | undefined;
    if (!we) throw e;
    for (const w of we) res.failed.push({ key: labels[w.index] ?? "?", error: String(w.errmsg ?? w.err?.errmsg ?? "Could not save").slice(0, 140) });
    const r: any = e.result ?? {};
    res.added += r.upsertedCount ?? r.nUpserted ?? 0;
    res.updated += r.modifiedCount ?? r.nModified ?? 0;
    res.skipped += Math.max(0, ops.length - res.added - res.updated - res.failed.length);
  }
  return res;
}