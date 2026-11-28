import mongoose, { Schema } from "mongoose";

/** "Who changed what, and when" — price, stock, coupons, invoices, addresses, settings, backups. */
const ActivityLogSchema = new Schema(
  {
    at: { type: Date, default: Date.now, index: true },
    actor: new Schema({ id: String, name: String, email: String }, { _id: false }),
    action: { type: String, required: true, index: true }, // e.g. product.update
    kind: { type: String, required: true, index: true }, // product | order | coupon | invoice | settings | backup | customer
    entityId: String,
    label: { type: String, default: "" }, // human name: product name, order number, coupon code, invoice number
    summary: { type: String, default: "" },
    changes: { type: [new Schema({ field: String, from: String, to: String }, { _id: false })], default: [] },
  },
  { minimize: false },
);

export const ActivityLogModel = mongoose.models.ActivityLog || mongoose.model("ActivityLog", ActivityLogSchema);