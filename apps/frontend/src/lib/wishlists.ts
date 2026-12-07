export interface Wishlist {
  id: string;
  title: string;
  occasionDate: string | null;
  createdById: string;
}

export interface WishlistSummary extends Wishlist {
  itemCount: number;
  visibleReservableCount: number;
  visibleReservedCount: number;
}

export interface GiftItem {
  id: string;
  wishlistId: string;
  ownerId: string;
  title: string;
  note: string | null;
  priceRub: number | null;
  url: string | null;
  photoUrl: string | null;
  createdAt: string;
  // Deliberately absent on gifts intended for the current viewer.
  reservation?: { reserved: boolean; byMe: boolean };
}

export interface WishlistDetailResponse {
  wishlist: Wishlist;
  items: GiftItem[];
  itemCount: number;
  visibleReservableCount: number;
  visibleReservedCount: number;
}

export function occasionLabel(value: string | null) {
  if (!value) return "Без даты";
  return new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", timeZone: "Europe/Moscow" }).format(new Date(value));
}

export function occasionInputValue(value: string | null) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value ?? "").join("-");
}

export function priceLabel(priceRub: number | null) {
  return priceRub === null ? "Цена не указана" : `≈ ${new Intl.NumberFormat("ru").format(priceRub)} ₽`;
}
