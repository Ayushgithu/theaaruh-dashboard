import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { ProductModel } from "@/models/Product";
import { productInput } from "@/lib/validation";
import { HttpError, adminRoute, ok, readJson } from "@/lib/api-helpers";
import { fieldsFromInput } from "@/lib/product-write";
import { deleteImages } from "@/lib/images";
import { toProduct } from "@/lib/repo";
import { PRODUCT_TRACKED, diffFields, logActivity } from "@/lib/activity";

const load = async (id: string) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError("Product not found.", 404);
  await connectDB();
  const doc = await ProductModel.findById(id);
  if (!doc) throw new HttpError("Product not found.", 404);
  return doc;
};

export const PUT = adminRoute(async (req, { params }, session) => {
  const doc = await load((await params).id);
  const v = productInput.parse(await readJson(req));
  const colorImgs = (c: { images?: string[] }[] | undefined) => (c ?? []).flatMap((x) => x.images ?? []);
  const keep = new Set([...v.images, ...colorImgs(v.colors)]);
  const before = doc.toObject();
  const removed = [...(doc.images as string[]), ...colorImgs(doc.colors)].filter((u) => !keep.has(u));
  doc.set({ ...fieldsFromInput(v), mrp: v.mrp && v.mrp > v.price ? v.mrp : undefined });
  await doc.save();
  await deleteImages(removed);
  const changes = diffFields(before, doc.toObject(), PRODUCT_TRACKED);
  await logActivity(session, { action: "product.update", kind: "product", entityId: String(doc._id), label: doc.name, summary: changes.length ? `Edited product (${changes.map((c) => c.field).join(", ")})` : "Saved product (no tracked changes)", changes });
  return ok(toProduct(doc.toObject()));
});

export const DELETE = adminRoute(async (_req, { params }, session) => {
  const doc = await load((await params).id);
  await deleteImages([...(doc.images as string[]), ...((doc.colors ?? []) as { images?: string[] }[]).flatMap((c) => c.images ?? [])]);
  await doc.deleteOne();
  await logActivity(session, { action: "product.delete", kind: "product", entityId: String(doc._id), label: doc.name, summary: "Deleted product" });
  return ok({ ok: true });
});