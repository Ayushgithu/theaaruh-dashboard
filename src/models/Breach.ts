import mongoose, { Schema } from "mongoose";

/** Personal-data breach register (DPDP: tell affected people and the Data Protection Board, with a detailed report within 72 hours). */
const BreachSchema = new Schema(
  {
    title: { type: String, required: true },
    discoveredAt: { type: Date, required: true },
    description: { type: String, default: "" },
    dataAffected: { type: String, default: "" },
    peopleAffected: { type: Number, default: 0 },
    actionsTaken: { type: String, default: "" },
    boardNotifiedAt: Date,
    peopleNotifiedAt: Date,
    status: { type: String, enum: ["open", "contained", "closed"], default: "open", index: true },
  },
  { timestamps: true },
);

export const BreachModel = mongoose.models.Breach || mongoose.model("Breach", BreachSchema);