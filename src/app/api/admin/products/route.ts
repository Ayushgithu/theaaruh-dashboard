import { connectDB } from "@/lib/db";
import { ProductModel } from "@/models/Product";
import { productInput } from "@/lib/validation";
import { adminRoute, ok, readJson } from "@/lib/api-helpers";
import { fieldsFromInput, uniqueSlug } from "@/lib/product-write";
import { toProduct } from "@/lib/repo";
import { logActivity } from "@/lib/activity";

export const POST = adminRoute(async (req, _ctx, session) => {
  const v = productInput.parse(await readJson(req));
  await connectDB();
  const doc = await ProductModel.create({ ...fieldsFromInput(v), slug: await uniqueSlug(v.name), views: 0 });
  await logActivity(session, { action: "product.create", kind: "product", entityId: String(doc._id), label: doc.name, summary: `Added product at ₹${doc.price}`, changes: [] });
  return ok(toProduct(doc.toObject()), 201);
});