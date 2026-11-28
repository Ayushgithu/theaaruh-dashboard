import mongoose, { Schema } from "mongoose";

/** One invoice per order, saved as its own record (a snapshot: later changes to settings or the order do not touch it). */
const InvoiceSchema = new Schema(
  {
    number: { type: String, required: true, unique: true, index: true },
    seq: { type: Number, required: true },
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true, unique: true },
    orderNumber: { type: String, required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", index: true },
    customerName: { type: String, default: "" },
    total: { type: Number, default: 0 },
    issuedAt: { type: Date, default: Date.now, index: true },
    version: { type: Number, default: 1 }, // goes up on every edit or regenerate
    voided: { type: Boolean, default: false }, // the order was cancelled
    doc: { type: Schema.Types.Mixed, required: true }, // the invoice contents (see lib/invoice-core.ts)
    edits: { type: [new Schema({ at: { type: Date, default: Date.now }, by: String, summary: String }, { _id: false })], default: [] },
  },
  { timestamps: true, minimize: false },
);

export const InvoiceModel = mongoose.models.Invoice || mongoose.model("Invoice", InvoiceSchema);