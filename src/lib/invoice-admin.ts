/* Dashboard-only invoice actions: edit, regenerate, back-fill. Every action is saved on the invoice itself and in the Activity log. */
import { z } from "zod";
import { connectDB } from "./db";
import { InvoiceModel } from "@/models/Invoice";
import { OrderModel } from "@/models/Order";
import { HttpError } from "./api-helpers";
import { finalizeDoc, isIntraState, type InvoiceDoc } from "./invoice-core";
import { ensureInvoice, getInvoiceSettings, INVOICE_STATUSES, snapshotForOrder } from "./invoice-store";
import { diffDeep, logActivity, type Actor } from "./activity";

/* eslint-disable @typescript-eslint/no-explicit-any */
const str = (max: number) => z.string().trim().max(max);
const addr = z.object({ name: str(80), phone: str(20), line1: str(160), line2: str(160).optional(), city: str(60), state: str(60), pincode: str(10) });

export const invoiceEditSchema = z.object({
  reason: z.string().trim().min(3, "Write a short reason for the change").max(160),
  date: z.string().max(40).optional(),
  title: str(30).optional(),
  buyer: z.object({ name: str(80), email: str(120), phone: str(20), address: addr }).optional(),
  seller: z.object({ name: str(80), gstin: str(20).optional(), address: str(300), state: str(60), phone: str(30), email: str(120) }).optional(),
  lines: z.array(z.object({
    kind: z.enum(["item", "charge"]), desc: str(160).min(1, "Every line needs a description"), sub: str(120).optional(), stitch: str(300).optional(), hsn: str(12).optional(),
    qty: z.coerce.number().min(0).max(999), rate: z.coerce.number().min(0).max(10_000_000), discount: z.coerce.number().min(0).max(10_000_000).default(0), gstRate: z.coerce.number().min(0).max(40).default(0),
  })).min(1, "An invoice needs at least one line").max(60).optional(),
  notes: str(400).optional(),
  hidePrices: z.boolean().optional(),
  footerText: str(200).optional(),
  terms: str(500).optional(),
});

const SECTION_SPEC = (d: InvoiceDoc) => ({ ...d, lines: undefined, totals: undefined });

function changesBetween(a: InvoiceDoc, b: InvoiceDoc) {
  const ch = diffDeep(SECTION_SPEC(a), SECTION_SPEC(b));
  const la = JSON.stringify(a.lines.map((l) => [l.desc, l.qty, l.rate, l.discount, l.gstRate, l.hsn])), lb = JSON.stringify(b.lines.map((l) => [l.desc, l.qty, l.rate, l.discount, l.gstRate, l.hsn]));
  if (la !== lb) ch.push({ field: "Items", from: `${a.lines.length} lines, total ${a.totals.total}`, to: `${b.lines.length} lines, total ${b.totals.total}` });
  return ch;
}

export async function editInvoice(id: string, input: z.infer<typeof invoiceEditSchema>, actor: Actor) {
  await connectDB();
  const inv: any = await InvoiceModel.findById(id);
  if (!inv) throw new HttpError("Invoice not found.", 404);
  const before = inv.doc as InvoiceDoc;
  let doc: InvoiceDoc = { ...before };
  if (input.date) { const d = new Date(input.date); if (isNaN(+d)) throw new HttpError("That invoice date is not valid.", 400); doc.date = d.toISOString(); }
  if (input.title) doc.title = input.title;
  if (input.buyer) doc.buyer = { ...doc.buyer, ...input.buyer, address: { ...input.buyer.address, line2: input.buyer.address.line2 || undefined } };
  if (input.seller) doc.seller = { ...doc.seller, ...input.seller, gstin: input.seller.gstin ? input.seller.gstin.toUpperCase() : undefined };
  if (input.lines) doc.lines = input.lines.map((l) => ({ ...l, sub: l.sub || undefined, stitch: l.stitch || undefined, hsn: l.hsn || undefined, taxable: 0, cgst: 0, sgst: 0, igst: 0, amount: 0 }));
  if (input.notes !== undefined) doc.notes = input.notes || undefined;
  if (input.hidePrices !== undefined) doc.hidePrices = input.hidePrices;
  if (input.footerText !== undefined) doc.footerText = input.footerText;
  if (input.terms !== undefined) doc.terms = input.terms;
  doc.placeOfSupply = doc.buyer.address.state;
  doc.intraState = !doc.gst || isIntraState(doc.seller.state, doc.buyer.address.state);
  doc = finalizeDoc(doc);

  const changes = changesBetween(before, doc);
  if (!changes.length) return { invoice: inv.toObject(), changed: false };
  inv.doc = doc; inv.markModified("doc");
  inv.version += 1; inv.customerName = doc.buyer.name; inv.total = doc.totals.total;
  inv.edits.push({ at: new Date(), by: actor.name ?? "Admin", summary: `${input.reason} (${changes.map((c) => c.field).join(", ")})` });
  await inv.save();
  await logActivity(actor, { action: "invoice.edit", kind: "invoice", entityId: id, label: inv.number, summary: `Edited invoice: ${input.reason}`, changes });
  return { invoice: inv.toObject(), changed: true };
}

/** Rebuilds the invoice from the order and the CURRENT invoice settings. The number and the first issue date stay the same. */
export async function regenerateInvoice(id: string, actor: Actor) {
  await connectDB();
  const inv: any = await InvoiceModel.findById(id);
  if (!inv) throw new HttpError("Invoice not found.", 404);
  const order: any = await OrderModel.findById(inv.order).lean();
  if (!order) throw new HttpError("The order of this invoice no longer exists.", 404);
  const before = inv.doc as InvoiceDoc;
  const fresh = await snapshotForOrder(order, await getInvoiceSettings(), new Date(before.date));
  const changes = changesBetween(before, fresh);
  inv.doc = fresh; inv.markModified("doc");
  inv.version += 1; inv.customerName = fresh.buyer.name; inv.total = fresh.totals.total;
  inv.edits.push({ at: new Date(), by: actor.name ?? "Admin", summary: "Regenerated from the order and the current invoice settings" });
  await inv.save();
  await logActivity(actor, { action: "invoice.regenerate", kind: "invoice", entityId: id, label: inv.number, summary: "Regenerated invoice from the order", changes });
  return inv.toObject();
}

/** Creates invoices for confirmed orders that do not have one yet (orders from before invoices were switched on). Oldest first, up to `limit`. */
export async function generateMissing(actor: Actor, limit = 150) {
  await connectDB();
  const have = new Set((await InvoiceModel.find({}).select("order").lean() as any[]).map((i) => String(i.order)));
  const orders: any[] = await OrderModel.find({ status: { $in: INVOICE_STATUSES } }).sort({ createdAt: 1 }).select("_id createdAt").lean();
  const todo = orders.filter((o) => !have.has(String(o._id)));
  let made = 0;
  for (const o of todo.slice(0, limit)) { if (await ensureInvoice(String(o._id), { issuedAt: new Date(o.createdAt) })) made++; }
  if (made) await logActivity(actor, { action: "invoice.backfill", kind: "invoice", label: `${made} invoices`, summary: `Created ${made} missing invoice${made === 1 ? "" : "s"}` });
  return { made, remaining: Math.max(0, todo.length - made) };
}