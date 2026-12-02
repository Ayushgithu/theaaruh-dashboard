import mongoose, { Schema } from "mongoose";

/**
 * Append-only record of every time someone gave or withdrew a consent (DPDP "verifiable consent").
 * Nothing here is ever edited: a withdrawal is a new row with granted=false. The newest row per person and purpose is the current answer.
 */
const ConsentSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", index: true },
    name: { type: String, default: "" },
    email: { type: String, default: "", index: true },
    phone: { type: String, default: "", index: true },
    purpose: { type: String, enum: ["privacy_terms", "marketing"], required: true, index: true },
    granted: { type: Boolean, required: true },
    source: { type: String, enum: ["signup", "google", "checkout", "newsletter", "contact", "account", "unsubscribe", "deletion"], required: true },
    policyVersion: { type: String, default: "" }, // the privacy policy date in force at the time
    text: { type: String, default: "" }, // the exact words the person agreed to
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const ConsentModel = mongoose.models.Consent || mongoose.model("Consent", ConsentSchema);