import mongoose, { Schema } from "mongoose";

/** Proof that an account deletion request was carried out: when, what was erased and what the law made us keep. No personal details are kept here. */
const DeletionLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, index: true },
    emailHint: { type: String, default: "" }, // masked, e.g. p***@gmail.com
    erased: { type: [String], default: [] },
    kept: { type: [String], default: [] },
    orders: { type: Number, default: 0 },
    walletForfeited: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const DeletionLogModel = mongoose.models.DeletionLog || mongoose.model("DeletionLog", DeletionLogSchema);