import { connectDB } from "@/lib/db";
import { OrderModel } from "@/models/Order";
import { EnquiryModel } from "@/models/Enquiry";
import { ProductModel } from "@/models/Product";
import { adminRoute } from "@/lib/api-helpers";
import { getRules } from "@/lib/settings";

export const dynamic = "force-dynamic";

export interface AdminNotification {
  id: string;
  kind: "order" | "enquiry" | "stock";
  title: string;
  body: string;
  href: string;
  at: string;
}

const DAYS = 7;
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Latest store activity for the dashboard bell: new orders and customer enquiries. */
export const GET = adminRoute(async () => {
  await connectDB();
  const since = new Date(Date.now() - DAYS * 24 * 3600 * 1000);

  const rules = await getRules();
  const [orders, enquiries, products] = await Promise.all([
    OrderModel.find({
      status: { $nin: ["pending_payment", "cancelled"] },
      $or: [{ createdAt: { $gte: since } }, { "payment.paidAt": { $gte: since } }],
    }).sort({ createdAt: -1 }).limit(20).lean(),
    EnquiryModel.find({ createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(20).lean(),
    rules.reorder.enabled ? ProductModel.find({ type: "clothing" }).select("name sizes quantity reorderLevel updatedAt").limit(1500).lean() : Promise.resolve([]),
  ]);

  // Reorder alerts: sizes at or below the level (the store-wide level, or the product's own). Stays in the bell until you restock.
  const stock: AdminNotification[] = (products as any[]).flatMap((p): AdminNotification[] => {
    const level = typeof p.reorderLevel === "number" ? p.reorderLevel : rules.reorder.threshold;
    const low = (p.sizes?.length ? p.sizes.map((s: any) => ({ label: s.label as string, qty: (s.qty ?? 0) as number })) : [{ label: "", qty: (p.quantity ?? 0) as number }]).filter((s: { qty: number }) => s.qty <= level);
    if (!low.length) return [];
    const text = low.map((s: { label: string; qty: number }) => `${s.label ? `${s.label}: ` : ""}${s.qty === 0 ? "out" : `${s.qty} left`}`).join(", ");
    return [{ id: `stock:${p._id}:${text}`, kind: "stock", title: `Reorder: ${p.name}`, body: text, href: "/admin/clothing", at: new Date(p.updatedAt ?? Date.now()).toISOString() }];
  }).sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 15);

  const items: AdminNotification[] = [

    ...(orders as any[]).map((o): AdminNotification => ({
      id: `order:${o._id}`,
      kind: "order",
      title: `New order ${o.orderNumber}`,
      body: `${o.customer?.name ?? "Customer"} · ${rupees(o.total)} · ${o.payment?.method === "cod" ? "Cash on delivery" : "Paid online"}`,
      href: "/admin/orders",
      // an online order counts from the moment it was paid, not from when the checkout started
      at: new Date(o.payment?.paidAt ?? o.createdAt).toISOString(),
    })),

    ...(enquiries as any[]).map((e): AdminNotification => ({
      id: `enquiry:${e._id}`,
      kind: "enquiry",
      title: `New enquiry · ${e.source}`,
      body: `${e.name} · ${String(e.message ?? "").slice(0, 70)}`,
      href: "/admin/enquiries",
      at: new Date(e.createdAt).toISOString(),
    })),
    ...stock,
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 40);

  return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
});