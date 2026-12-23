// منطق المنتجات المشترك: السعر الفعلي، العروض، التوفر، الكميات المسموحة
import { round2 } from './utils.js';
import { mediaUrl } from './media.js';

export const UNITS = {
  kg:     { label: 'كيلو',  step: 0.25, min: 0.25, max: 50 },
  piece:  { label: 'قطعة',  step: 1,    min: 1,    max: 99 },
  pack:   { label: 'عبوة',  step: 1,    min: 1,    max: 99 },
  carton: { label: 'كرتونة', step: 1,   min: 1,    max: 99 },
};

// أقل سعر لعرض فعّال الآن (التاريخ يُقارن داخل SQL بتوقيت UTC)
export const OFFER_SQL = `(SELECT MIN(o.offer_price) FROM offers o
  WHERE o.product_id = p.id AND o.is_active = 1
    AND (o.starts_at IS NULL OR o.starts_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    AND (o.ends_at   IS NULL OR o.ends_at   >= strftime('%Y-%m-%dT%H:%M:%fZ','now')))`;

export const PRODUCT_SELECT = `
  SELECT p.id, p.name, p.description, p.category_id, c.name AS category_name, c.is_active AS category_active,
         p.price, p.sell_unit, p.image_media_id, p.is_active, p.is_available, p.is_special,
         COALESCE(i.track_stock, 0) AS track_stock, COALESCE(i.quantity, 0) AS stock,
         ${OFFER_SQL} AS offer_price
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN inventory i ON i.product_id = p.id`;

export function isPurchasable(row) {
  const u = UNITS[row.sell_unit];
  if (!row.is_active || !row.is_available) return false;
  if (row.category_id && row.category_active === 0) return false;
  if (row.track_stock && row.stock < u.min) return false;
  return true;
}

export function effectivePrice(row) {
  const offer = row.offer_price;
  return offer !== null && offer !== undefined && offer < row.price ? offer : row.price;
}

export function shapeProduct(row) {
  const u = UNITS[row.sell_unit];
  const unitPrice = effectivePrice(row);
  const hasDiscount = unitPrice < row.price;
  const available = isPurchasable(row);
  let maxQty = u.max;
  if (row.track_stock) maxQty = Math.min(u.max, Math.floor(row.stock / u.step) * u.step);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category_id: row.category_id,
    category_name: row.category_name,
    sell_unit: row.sell_unit,
    unit_label: u.label,
    price: round2(row.price),
    unit_price: round2(unitPrice),
    old_price: hasDiscount ? round2(row.price) : null,
    discount_percent: hasDiscount && row.price > 0 ? Math.round(((row.price - unitPrice) / row.price) * 100) : 0,
    image_url: mediaUrl(row.image_media_id),
    is_special: !!row.is_special || hasDiscount,
    available,
    low_stock: !!row.track_stock && available && row.stock <= u.step * 5,
    step: u.step,
    min_qty: u.min,
    max_qty: maxQty,
  };
}

// التحقق من أن الكمية تناسب وحدة البيع
export function validQuantity(unit, qty) {
  const u = UNITS[unit];
  if (!Number.isFinite(qty) || qty < u.min || qty > u.max) return false;
  const steps = qty / u.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}
