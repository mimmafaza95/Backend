import { DateTime } from "luxon";
import DiscountMasters from "../models/DiscountMasters.js";
import TaxMasters from "../models/TaxModule.js";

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

/**
 * Hitung pajak (PPN + BHP/USO) untuk sebuah invoice secara konsisten di semua flow.
 *
 * @param {Object}  member            - data member (boleh sudah include tax_master atau belum)
 * @param {number}  priceAfterDiscount - nominal setelah diskon
 * @returns {Promise<{taxAmount: number, detail: object|null, bhpUsoDetails: object[], totalAfterTax: number}>}
 */
export const calculateInvoiceTax = async (member, priceAfterDiscount) => {
  let taxAmount = 0;
  let detail = null;
  const bhpUsoDetails = [];
  let totalAfterTax = priceAfterDiscount;

  if (!member || !member.taxable) {
    return { taxAmount, detail, bhpUsoDetails, totalAfterTax };
  }

  let tax = null;
  if (member.tax_master && member.tax_master.id) {
    tax = member.tax_master;
  } else if (member.taxMasterId) {
    tax = await TaxMasters.findByPk(Number(member.taxMasterId));
  }

  if (!tax) {
    return { taxAmount, detail, bhpUsoDetails, totalAfterTax };
  }

  const taxRate = parseFloat(tax.percentage || 0) / 100;

  if (member.inclusiveTax) {
    taxAmount = +(
      priceAfterDiscount -
      priceAfterDiscount / (1 + taxRate)
    ).toFixed(2);
  } else {
    taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
    totalAfterTax = +(priceAfterDiscount + taxAmount).toFixed(2);
  }

  detail = {
    title: member.inclusiveTax
      ? `Termasuk PPN (${parseFloat(tax.percentage)}%)`
      : `PPN (${parseFloat(tax.percentage)}%)`,
    amount: taxAmount,
    description: tax.description,
    inclusiveTax: member.inclusiveTax,
    showInvoice: true,
  };

  if (tax.isBhpUso) {
    bhpUsoDetails.push({
      title: "Utang BHP",
      amount: +(
        priceAfterDiscount * (parseFloat(tax.bhpPercentage || 0) / 100)
      ).toFixed(2),
      description: tax.description,
      inclusiveTax: false,
      showInvoice: tax.showBhpUso,
    });
    bhpUsoDetails.push({
      title: "Utang USO",
      amount: +(
        priceAfterDiscount * (parseFloat(tax.usoPercentage || 0) / 100)
      ).toFixed(2),
      description: tax.description,
      inclusiveTax: false,
      showInvoice: tax.showBhpUso,
    });
  }

  return { taxAmount, detail, bhpUsoDetails, totalAfterTax };
};
