import { DateTime } from "luxon";
import DiscountMasters from "../models/DiscountMasters.js";

/**
 * Hitung diskon untuk sebuah invoice secara konsisten di semua flow.
 *
 * Prioritas diskon:
 * 1. Member punya discountMasterId + discount_master (sudah ter-include)
 * 2. discountMasterId dari parameter (custom per invoice)
 *
 * @param {Object}  member         - data member (boleh sudah include discount_master atau belum)
 * @param {number}  baseAmount     - nominal dasar sebelum diskon
 * @param {string}  invoiceMonth   - periode invoice "yyyy-MM"
 * @param {Object}  opts           - { skipDiscount = false, discountMasterId = null }
 * @returns {Promise<{discount: object|null, discountAmount: number, detail: object|null}>}
 */
export const calculateInvoiceDiscount = async (member, baseAmount, invoiceMonth, opts = {}) => {
  const { skipDiscount = false, discountMasterId = null } = opts;

  let discount = null;
  let discountStartDate = null;

  if (!skipDiscount) {
    const memberDiscountId = member?.discountMasterId || discountMasterId;

    if (memberDiscountId) {
      // Gunakan object yang sudah ter-include kalau id-nya cocok
      if (
        member?.discount_master &&
        String(member.discount_master.id) === String(memberDiscountId)
      ) {
        discount = member.discount_master;
        discountStartDate = DateTime.fromISO(member.discountStartDate || "1970-01-01");
      } else {
        discount = await DiscountMasters.findByPk(memberDiscountId);
        // Kustom discountMasterId → mulai berlaku pada bulan invoice
        discountStartDate =
          member && String(member.discountMasterId) === String(memberDiscountId)
            ? DateTime.fromISO(member.discountStartDate || "1970-01-01")
            : DateTime.fromISO(invoiceMonth + "-01");
      }
    }
  }

  let discountAmount = 0;
  let detail = null;

  if (discount && discount.isActive) {
    const invoiceDate = DateTime.fromISO(invoiceMonth + "-01");
    let isValid = true;

    if (invoiceDate < discountStartDate.startOf("month")) isValid = false;

    if (isValid && discount.endDate) {
      if (invoiceDate > DateTime.fromISO(discount.endDate).endOf("month")) {
        isValid = false;
      }
    }

    if (isValid && discount.durationMonths) {
      if (invoiceDate.diff(discountStartDate, "months").months >= discount.durationMonths) {
        isValid = false;
      }
    }

    if (isValid) {
      discountAmount =
        discount.discountType === "percentage"
          ? baseAmount * (parseFloat(discount.discountValue) / 100)
          : parseFloat(discount.discountValue);

      if (discountAmount > baseAmount) discountAmount = baseAmount;

      detail = {
        title: `Diskon: ${discount.name}`,
        amount: -discountAmount,
        description: discount.description,
        inclusiveTax: false,
        showInvoice: true,
      };
    } else {
      discount = null;
    }
  }

  return { discount, discountAmount, detail };
};
