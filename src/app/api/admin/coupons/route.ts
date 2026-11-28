import { connectDB } from "@/lib/db";
import { CouponModel } from "@/models/Coupon";
import { couponInput } from "@/lib/coupon-validation";
import { HttpError, adminRoute, ok, readJson } from "@/lib/api-helpers";
import { logActivity } from "@/lib/activity";

export const POST = adminRoute(async (req, _ctx, session) => {
  const v = couponInput.parse(await readJson(req));
  await connectDB();
  if (await CouponModel.exists({ code: v.code })) throw new HttpError("A coupon with this code already exists.", 409);
  const doc = await CouponModel.create(v);
  await logActivity(session, { action: "coupon.create", kind: "coupon", entityId: String(doc._id), label: v.code, summary: "Created coupon" });
  return ok({ id: String(doc._id) }, 201);
});