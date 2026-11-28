/* Invoices in the database: settings, numbering, creating an invoice from an order, the PDF bytes.
   Used by the dashboard (admin) and the website (customer download). An invoice is created once and then kept as its own record. */
import sharp from "sharp";
import { connectDB } from "./db";
import { SettingModel } from "@/models/Setting";
import { OrderModel } from "@/models/Order";
import { ProductModel } from "@/models/Product";
import { ImageModel } from "@/models/Image";
import { InvoiceModel } from "@/models/Invoice";
import { buildInvoiceDoc, counterKey, formatInvoiceNumber, mergeInvoiceSettings, type InvoiceDoc, type InvoiceSettings } from "./invoice-core";
import { renderInvoicePdf } from "./invoice-pdf";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const INVOICE_STATUSES = ["placed", "confirmed", "shipped", "delivered"]; // orders that get an invoice

export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  try {
    await connectDB();
    const doc: any = await SettingModel.findOne({ key: "invoice" }).lean();
    return mergeInvoiceSettings(doc?.data);
  } catch {
    return mergeInvoiceSettings(null);
  }
}

export async function saveInvoiceSettings(s: InvoiceSettings): Promise<InvoiceSettings> {
  await connectDB();
  await SettingModel.updateOne({ key: "invoice" }, { $set: { data: s } }, { upsert: true });
  return s;
}

/** Next running number for the series, handed out atomically (two orders at once never get the same number). */
async function nextSeq(s: InvoiceSettings, when: Date): Promise<number> {
  const key = counterKey(s, when);
  const first = Math.max(1, Math.floor(s.startAt || 1));
  const doc: any = await SettingModel.findOneAndUpdate({ key }, { $inc: { "data.seq": 1 } }, { upsert: true, new: true }).lean();
  let seq: number = doc?.data?.seq ?? 1;
  if (seq < first) { // the owner moved the starting number up
    await SettingModel.updateOne({ key }, { $set: { "data.seq": first } });
    seq = first;
  }
  return seq;
}

const asObj = (o: any) => (o?.toObject ? o.toObject() : o);

async function categoriesOf(order: any): Promise<Record<string, string>> {
  const ids = (order.items ?? []).map((i: any) => String(i.product)).filter(Boolean);
  if (!ids.length) return {};
  try {
    const docs: any[] = await ProductModel.find({ _id: { $in: ids } }).select("category").lean();
    return Object.fromEntries(docs.map((d) => [String(d._id), d.category as string]));
  } catch { return {}; }
}

/** Builds the invoice snapshot for an order from the current settings. */
export async function snapshotForOrder(order: any, settings?: InvoiceSettings, when = new Date()): Promise<InvoiceDoc> {
  const s = settings ?? (await getInvoiceSettings());
  const o = asObj(order);
  return buildInvoiceDoc(o, s, await categoriesOf(o), when);
}

export interface InvoiceRecord {
  _id: any; number: string; seq: number; order: any; orderNumber: string; user?: any; customerName: string; total: number;
  issuedAt: Date; version: number; voided: boolean; doc: InvoiceDoc; edits: { at: Date; by?: string; summary?: string }[];
}

/**
 * Returns the invoice of an order, creating it the first time (so every order that is confirmed has one).
 * Returns null for orders that should not have an invoice yet (waiting for payment) or never will (cancelled).
 */
export async function ensureInvoice(orderId: string, opts: { issuedAt?: Date } = {}): Promise<InvoiceRecord | null> {
  await connectDB();
  const existing: any = await InvoiceModel.findOne({ order: orderId }).lean();
  if (existing) return existing;
  const order: any = await OrderModel.findById(orderId).lean();
  if (!order || !INVOICE_STATUSES.includes(order.status)) return null;

  const settings = await getInvoiceSettings();
  const issued = opts.issuedAt ?? new Date(); // old orders are back-filled with their own order date
  const doc = await snapshotForOrder(order, settings, issued);
  for (let attempt = 0; attempt < 3; attempt++) {
    const seq = await nextSeq(settings, issued);
    const number = formatInvoiceNumber(settings, issued, seq);
    try {
      const created: any = await InvoiceModel.create({ number, seq, order: order._id, orderNumber: order.orderNumber, user: order.user, customerName: doc.buyer.name, total: doc.totals.total, issuedAt: issued, doc, edits: [{ at: issued, by: "system", summary: "Invoice created" }] });
      return created.toObject();
    } catch (e: any) {
      if (e?.code === 11000) { // someone else created this order's invoice a moment ago (or the number clashed): take theirs / try the next number
        const again: any = await InvoiceModel.findOne({ order: orderId }).lean();
        if (again) return again;
        continue;
      }
      throw e;
    }
  }
  return null;
}

/** Best effort, never throws: called (and awaited) when an order is confirmed, so the invoice exists before the customer opens the order. */
export async function invoiceOnConfirm(orderId: string): Promise<void> {
  try { await ensureInvoice(orderId); } catch (e) { console.error("[invoice] could not create:", e); }
}

/** A cancelled order's invoice is kept but marked cancelled (its number is never reused). */
export async function voidInvoiceForOrder(orderId: string) {
  try { await connectDB(); await InvoiceModel.updateOne({ order: orderId }, { $set: { voided: true } }); } catch (e) { console.error("[invoice] could not void:", e); }
}

/** The logo as PNG bytes for the PDF (the PDF library cannot read WebP). Best effort. */
export async function loadLogoPng(logo?: string): Promise<Uint8Array | undefined> {
  const m = /^\/api\/images\/([a-f0-9]{24})$/.exec(logo ?? "");
  if (!m) return undefined;
  try {
    await connectDB();
    const img: any = await ImageModel.findById(m[1]).lean();
    let input: Buffer | undefined = img?.data ? Buffer.from(img.data.buffer ?? img.data) : undefined;
    if (!input && img?.url) { const r = await fetch(img.url); if (r.ok) input = Buffer.from(await r.arrayBuffer()); }
    if (!input) return undefined;
    return new Uint8Array(await sharp(input).resize({ height: 140, withoutEnlargement: true }).png().toBuffer());
  } catch { return undefined; }
}

export async function invoicePdf(inv: Pick<InvoiceRecord, "number" | "doc" | "voided">, opts: { hidePrices?: boolean } = {}): Promise<Uint8Array> {
  return renderInvoicePdf({ number: inv.number, doc: inv.doc, voided: inv.voided, hidePrices: opts.hidePrices, logoPng: await loadLogoPng(inv.doc.seller.logo) });
}