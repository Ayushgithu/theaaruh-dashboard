import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { CouponModel } from "@/models/Coupon";
import { couponInput } from "@/lib/coupon-validation";
import { HttpError, adminRoute, ok, readJson } from "@/lib/api-helpers";
import { COUPON_TRACKED, diffFields, logActivity } from "@/lib/activity";

const load = async (id: string) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError("Coupon not found.", 404);
  await connectDB();
  const doc = await CouponModel.findById(id);
  if (!doc) throw new HttpError("Coupon not found.", 404);
  return doc;
};

export const PUT = adminRoute(async (req, { params }, session) => {
  const doc = await load((await params).id);
  const before = doc.toObject();
  const body = await readJson(req);
  const quick = z.object({ active: z.boolean().optional(), visible: z.boolean().optional() }).strict().safeParse(body); // the two switches
  if (quick.success) doc.set(quick.data);
  else {
    const v = couponInput.parse(body);
    doc.set({ ...v, code: doc.code }); // the code never changes, so past orders keep pointing at it
  }
  await doc.save();
  const changes = diffFields(before, doc.toObject(), COUPON_TRACKED);
  await logActivity(session, { action: "coupon.update", kind: "coupon", entityId: String(doc._id), label: doc.code, summary: changes.length ? `Edited coupon (${changes.map((c) => c.field).join(", ")})` : "Saved coupon", changes });
  return ok({ ok: true });
});

export const DELETE = adminRoute(async (_req, { params }, session) => {
  const doc = await load((await params).id);
  await doc.deleteOne();
  await logActivity(session, { action: "coupon.delete", kind: "coupon", entityId: String(doc._id), label: doc.code, summary: "Deleted coupon" });
  return ok({ ok: true });
});