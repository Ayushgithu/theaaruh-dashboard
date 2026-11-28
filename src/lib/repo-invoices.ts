import { connectDB } from "./db";
import { InvoiceModel } from "@/models/Invoice";
import type { InvoiceDoc } from "./invoice-core";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface InvoiceRow {
  id: string; number: string; orderId: string; orderNumber: string; customerName: string; total: number; issuedAt: string; version: number; voided: boolean; gst: boolean;
  edits: { at: string; by?: string; summary?: string }[];
  doc?: InvoiceDoc; // sent only when one invoice is opened for editing
}

export function toInvoiceRow(d: any, withDoc = false): InvoiceRow {
  return {
    id: String(d._id), number: d.number, orderId: String(d.order), orderNumber: d.orderNumber, customerName: d.customerName || d.doc?.buyer?.name || "", total: d.total ?? d.doc?.totals?.total ?? 0,
    issuedAt: new Date(d.issuedAt).toISOString(), version: d.version ?? 1, voided: !!d.voided, gst: !!d.doc?.gst,
    edits: (d.edits ?? []).map((e: any) => ({ at: new Date(e.at).toISOString(), by: e.by || undefined, summary: e.summary || undefined })),
    doc: withDoc ? d.doc : undefined,
  };
}

/** Newest first. The invoice contents are loaded only when one is opened. */
export async function getInvoiceRows(limit = 500): Promise<InvoiceRow[]> {
  await connectDB();
  const docs: any[] = await InvoiceModel.find({}).sort({ issuedAt: -1, seq: -1 }).limit(limit).select("-doc").lean();
  return docs.map((d) => toInvoiceRow(d));
}

export async function getInvoiceWithDoc(id: string): Promise<InvoiceRow | null> {
  await connectDB();
  const d: any = await InvoiceModel.findById(id).lean();
  return d ? toInvoiceRow(d, true) : null;
}