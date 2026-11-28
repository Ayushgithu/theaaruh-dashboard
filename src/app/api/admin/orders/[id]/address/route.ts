import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { OrderModel } from "@/models/Order";
import { InvoiceModel } from "@/models/Invoice";
import { addressSchema, normalizePhone } from "@/lib/validation";
import { HttpError, adminRoute, ok, readJson } from "@/lib/api-helpers";
import { shiprocketConfigured, updateShiprocketAddress } from "@/lib/shiprocket";
import { diffFields, logActivity } from "@/lib/activity";
import { toOrder } from "@/lib/repo-shop";
import { finalizeDoc, isIntraState } from "@/lib/invoice-core";

const body = z.object({ address: addressSchema, note: z.string().trim().max(160).optional() });
const SPEC = { Name: (a: any) => a.name, Phone: (a: any) => a.phone, "Address line 1": (a: any) => a.line1, "Address line 2": (a: any) => a.line2, City: (a: any) => a.city, State: (a: any) => a.state, Pincode: (a: any) => a.pincode };

/** Fixes a wrong delivery address before the parcel is picked up. If the order is already in Shiprocket, the address is updated there too. */
export const PATCH = adminRoute(async (req, { params }, session) => {
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError("Order not found.", 404);
  const v = body.parse(await readJson(req));
  await connectDB();
  const order = await OrderModel.findById(id);
  if (!order) throw new HttpError("Order not found.", 404);
  if (!["placed", "confirmed", "shipped"].includes(order.status)) throw new HttpError(`The address of a "${String(order.status).replace("_", " ")}" order cannot be changed.`, 400);

  const next = { ...v.address, phone: normalizePhone(v.address.phone), line2: v.address.line2 || undefined };
  const before = order.address?.toObject?.() ?? order.address;
  const changes = diffFields(before, next, SPEC);
  if (!changes.length) return ok({ order: toOrder(order.toObject()), shiprocket: "unchanged" });

  // Shiprocket first: if it refuses (for example the courier already picked the parcel up), nothing is changed here either.
  let shiprocket: "updated" | "not-in-shiprocket" = "not-in-shiprocket";
  if (order.tracking?.shiprocketOrderId) {
    if (!shiprocketConfigured()) throw new HttpError("This order is in Shiprocket, but Shiprocket is not set up here, so its address cannot be updated.", 400);
    await updateShiprocketAddress(order.tracking.shiprocketOrderId, next);
    shiprocket = "updated";
  }
  order.address = next;
  order.timeline.push({ status: order.status, at: new Date(), note: `Delivery address corrected by the store${v.note ? `: ${v.note}` : ""}` });
  await order.save();

  // an invoice that already exists keeps its number; only the ship-to / bill-to address is updated, and the edit is recorded on it
  const inv: any = await InvoiceModel.findOne({ order: order._id });
  if (inv && !inv.voided) {
    const doc = finalizeDoc({ ...inv.doc, buyer: { ...inv.doc.buyer, address: { name: next.name, phone: next.phone, line1: next.line1, line2: next.line2, city: next.city, state: next.state, pincode: next.pincode } }, placeOfSupply: next.state, intraState: !inv.doc.gst || isIntraState(inv.doc.seller.state, next.state) });
    inv.doc = doc; inv.markModified("doc"); inv.version += 1;
    inv.edits.push({ at: new Date(), by: session.name, summary: "Delivery address corrected (from the order)" });
    await inv.save();
  }
  await logActivity(session, { action: "order.address", kind: "order", entityId: id, label: order.orderNumber, summary: `Corrected delivery address${shiprocket === "updated" ? " (and updated Shiprocket)" : ""}`, changes });
  return ok({ order: toOrder(order.toObject()), shiprocket });
});