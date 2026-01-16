"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // Default colors matching frontend defaults
    const defaultColors = JSON.stringify({
      headerColor: "#567FE6",
      textColor: "#334155",
      backgroundColor: "#FFFFFF",
      accentColor: "#10B981",
      borderColor: "#E2E8F0",
    });

    // ============================================
    // TEMPLATES TANPA PASSWORD (isPassword = false)
    // ============================================

    // Template 1: Modern (tanpa password)
    const modernNoPassword = `<div class="wiku:w-full wiku:border wiku:border-slate-200 wiku:rounded-lg wiku:overflow-hidden wiku:relative wiku:shadow-sm wiku:bg-white">
  <div style="background-color: {{headerColor}}" class="wiku:flex wiku:text-white wiku:w-full wiku:items-center wiku:px-3 wiku:py-1.5 wiku:justify-between wiku:gap-2">
    <div class="wiku:text-[9px] wiku:font-semibold wiku:uppercase wiku:tracking-wider wiku:whitespace-nowrap">Voucher Wifi</div>
    <div class="wiku:truncate wiku:flex-1 wiku:min-w-0 wiku:text-right wiku:text-[9px] wiku:opacity-90">{{vendorName}}</div>
  </div>
  <div class="wiku:flex wiku:p-3" style="background-color: {{backgroundColor}}">
    <div class="wiku:w-1/2 wiku:flex wiku:flex-col wiku:gap-1">
      <div class="wiku:text-[7px] wiku:uppercase wiku:font-semibold" style="color: {{accentColor}}">Kode Voucher</div>
      <div class="wiku:font-black wiku:text-sm wiku:leading-none" style="color: {{textColor}}">{{voucherCode}}</div>
    </div>
    <div class="wiku:w-1/2 wiku:flex wiku:flex-col wiku:items-end wiku:justify-between">
      <img src="{{vendorLogo}}" class="wiku:w-8 wiku:h-8 wiku:object-contain wiku:mb-1 wiku:opacity-80" alt="Logo">
      <div class="wiku:text-right">
        <div class="wiku:font-black wiku:text-sm" style="color: {{textColor}}">{{price}}</div>
        <div class="wiku:text-[7px] wiku:opacity-80 wiku:truncate wiku:max-w-[100px]" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 2: Classic (tanpa password)
    const classicNoPassword = `<div class="wiku:w-full wiku:border-2 wiku:rounded-md wiku:overflow-hidden wiku:shadow-md" style="border-color: {{borderColor}}; background-color: {{backgroundColor}}">
  <div style="background-color: {{headerColor}}" class="wiku:text-white wiku:text-center wiku:py-2 wiku:px-3">
    <div class="wiku:text-xs wiku:font-semibold wiku:uppercase truncate">{{vendorName}}</div>
    <div class="wiku:text-[7px] wiku:opacity-80">Voucher Internet</div>
  </div>
  <div class="wiku:p-4 wiku:text-center">
    <div class="wiku:text-[8px] wiku:uppercase wiku:font-semibold wiku:mb-1" style="color: {{accentColor}}">Kode Akses</div>
    <div class="wiku:font-black wiku:text-xl wiku:tracking-wider wiku:mb-2" style="color: {{textColor}}">{{voucherCode}}</div>
    <div class="wiku:flex wiku:justify-between wiku:items-center wiku:pt-2" style="border-top: 1px solid {{borderColor}}">
      <div class="wiku:text-left">
        <div class="wiku:text-[7px] wiku:opacity-60" style="color: {{textColor}}">Harga</div>
        <div class="wiku:font-semibold wiku:text-sm" style="color: {{textColor}}">{{price}}</div>
      </div>
      <div class="wiku:text-right">
        <div class="wiku:text-[7px] wiku:opacity-60" style="color: {{textColor}}">Durasi</div>
        <div class="wiku:font-semibold wiku:text-sm" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 3: Minimal (tanpa password)
    const minimalNoPassword = `<div class="wiku:w-full wiku:p-4 wiku:rounded-xl wiku:shadow-lg" style="background-color: {{backgroundColor}}; border: 1px solid {{borderColor}}">
  <div class="wiku:flex wiku:justify-between wiku:items-start wiku:mb-3">
    <div class="wiku:min-w-0 wiku:flex-1">
      <div class="wiku:text-[8px] wiku:uppercase wiku:tracking-widest wiku:font-semibold" style="color: {{accentColor}}">Voucher</div>
      <div class="wiku:text-xs wiku:opacity-70 wiku:truncate" style="color: {{textColor}}">{{vendorName}}</div>
    </div>
    <img src="{{vendorLogo}}" class="wiku:w-6 wiku:h-6 wiku:object-contain wiku:rounded wiku:ml-2" alt="Logo">
  </div>
  <div class="wiku:mb-3">
    <div class="wiku:font-black wiku:text-xl wiku:tracking-tight" style="color: {{headerColor}}">{{voucherCode}}</div>
  </div>
  <div class="wiku:flex wiku:justify-between wiku:items-end">
    <div>
      <div class="wiku:text-[7px] wiku:uppercase wiku:opacity-50" style="color: {{textColor}}">Harga</div>
      <div class="wiku:font-semibold" style="color: {{textColor}}">{{price}}</div>
    </div>
    <div class="wiku:text-right">
      <div class="wiku:text-[7px] wiku:opacity-60" style="color: {{textColor}}">{{description}}</div>
    </div>
  </div>
</div>`;

    // ============================================
    // TEMPLATES DENGAN PASSWORD (isPassword = true)
    // ============================================

    // Template 4: Modern (dengan password)
    const modernWithPassword = `<div class="wiku:w-full wiku:border wiku:border-slate-200 wiku:rounded-lg wiku:overflow-hidden wiku:relative wiku:shadow-sm wiku:bg-white">
  <div style="background-color: {{headerColor}}" class="wiku:flex wiku:text-white wiku:w-full wiku:items-center wiku:px-3 wiku:py-1.5 wiku:justify-between wiku:gap-2">
    <div class="wiku:text-[9px] wiku:font-semibold wiku:uppercase wiku:tracking-wider wiku:whitespace-nowrap">Voucher Wifi</div>
    <div class="wiku:truncate wiku:flex-1 wiku:min-w-0 wiku:text-right wiku:text-[9px] wiku:opacity-90">{{vendorName}}</div>
  </div>
  <div class="wiku:flex wiku:p-3" style="background-color: {{backgroundColor}}">
    <div class="wiku:w-1/2 wiku:flex wiku:flex-col wiku:gap-1">
      <div class="wiku:text-[7px] wiku:uppercase wiku:font-semibold" style="color: {{accentColor}}">Username</div>
      <div class="wiku:font-black wiku:text-sm wiku:leading-none" style="color: {{textColor}}">{{voucherCode}}</div>
      <div class="wiku:text-[7px] wiku:uppercase wiku:font-semibold wiku:mt-1" style="color: {{accentColor}}">Password</div>
      <div class="wiku:font-black wiku:text-sm wiku:leading-none" style="color: {{textColor}}">{{password}}</div>
    </div>
    <div class="wiku:w-1/2 wiku:flex wiku:flex-col wiku:items-end wiku:justify-between">
      <img src="{{vendorLogo}}" class="wiku:w-8 wiku:h-8 wiku:object-contain wiku:mb-1 wiku:opacity-80" alt="Logo">
      <div class="wiku:text-right">
        <div class="wiku:font-black wiku:text-sm" style="color: {{textColor}}">{{price}}</div>
        <div class="wiku:text-[7px] wiku:opacity-80 wiku:truncate wiku:max-w-[100px]" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 5: Classic (dengan password)
    const classicWithPassword = `<div class="wiku:w-full wiku:border-2 wiku:rounded-md wiku:overflow-hidden wiku:shadow-md" style="border-color: {{borderColor}}; background-color: {{backgroundColor}}">
  <div style="background-color: {{headerColor}}" class="wiku:text-white wiku:text-center wiku:py-2 wiku:px-3">
    <div class="wiku:text-xs wiku:font-semibold wiku:uppercase truncate">{{vendorName}}</div>
    <div class="wiku:text-[7px] wiku:opacity-80">Voucher Internet</div>
  </div>
  <div class="wiku:p-4">
    <div class="wiku:grid wiku:grid-cols-2 wiku:gap-3 wiku:mb-3">
      <div class="wiku:text-center">
        <div class="wiku:text-[8px] wiku:uppercase wiku:font-semibold wiku:mb-1" style="color: {{accentColor}}">Username</div>
        <div class="wiku:font-black wiku:text-base wiku:tracking-wider" style="color: {{textColor}}">{{voucherCode}}</div>
      </div>
      <div class="wiku:text-center">
        <div class="wiku:text-[8px] wiku:uppercase wiku:font-semibold wiku:mb-1" style="color: {{accentColor}}">Password</div>
        <div class="wiku:font-black wiku:text-base wiku:tracking-wider" style="color: {{textColor}}">{{password}}</div>
      </div>
    </div>
    <div class="wiku:flex wiku:justify-between wiku:items-center wiku:pt-2" style="border-top: 1px solid {{borderColor}}">
      <div class="wiku:text-left">
        <div class="wiku:text-[7px] wiku:opacity-60" style="color: {{textColor}}">Harga</div>
        <div class="wiku:font-semibold wiku:text-sm" style="color: {{textColor}}">{{price}}</div>
      </div>
      <div class="wiku:text-right">
        <div class="wiku:text-[7px] wiku:opacity-60" style="color: {{textColor}}">Durasi</div>
        <div class="wiku:font-semibold wiku:text-sm" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 6: Minimal (dengan password)
    const minimalWithPassword = `<div class="wiku:w-full wiku:p-4 wiku:rounded-xl wiku:shadow-lg" style="background-color: {{backgroundColor}}; border: 1px solid {{borderColor}}">
  <div class="wiku:flex wiku:justify-between wiku:items-start wiku:mb-3">
    <div class="wiku:min-w-0 wiku:flex-1">
      <div class="wiku:text-[8px] wiku:uppercase wiku:tracking-widest wiku:font-semibold" style="color: {{accentColor}}">Voucher</div>
      <div class="wiku:text-xs wiku:opacity-70 wiku:truncate" style="color: {{textColor}}">{{vendorName}}</div>
    </div>
    <img src="{{vendorLogo}}" class="wiku:w-6 wiku:h-6 wiku:object-contain wiku:rounded wiku:ml-2" alt="Logo">
  </div>
  <div class="wiku:mb-2">
    <div class="wiku:text-[7px] wiku:uppercase wiku:opacity-50 wiku:mb-0.5" style="color: {{textColor}}">Username</div>
    <div class="wiku:font-black wiku:text-xl wiku:tracking-tight" style="color: {{headerColor}}">{{voucherCode}}</div>
  </div>
  <div class="wiku:mb-3">
    <div class="wiku:text-[7px] wiku:uppercase wiku:opacity-50 wiku:mb-0.5" style="color: {{textColor}}">Password</div>
    <div class="wiku:font-black wiku:text-xl wiku:tracking-tight" style="color: {{headerColor}}">{{password}}</div>
  </div>
  <div class="wiku:flex wiku:justify-between wiku:items-end">
    <div>
      <div class="wiku:text-[7px] wiku:uppercase wiku:opacity-50" style="color: {{textColor}}">Harga</div>
      <div class="wiku:font-semibold" style="color: {{textColor}}">{{price}}</div>
    </div>
    <div class="wiku:text-right">
      <div class="wiku:text-[7px] wiku:opacity-60" style="color: {{textColor}}">{{description}}</div>
    </div>
  </div>
</div>`;

    // Delete old default templates first
    await queryInterface.bulkDelete("voucher_template", { isDefault: true });

    // Insert new templates
    await queryInterface.bulkInsert("voucher_template", [
      // Tanpa Password (isPassword = false)
      {
        name: "Modern",
        htmlTemplate: modernNoPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: false,
        sortOrder: 1,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Classic",
        htmlTemplate: classicNoPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: false,
        sortOrder: 2,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Minimal",
        htmlTemplate: minimalNoPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: false,
        sortOrder: 3,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      // Dengan Password (isPassword = true)
      {
        name: "Modern",
        htmlTemplate: modernWithPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: true,
        sortOrder: 1,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Classic",
        htmlTemplate: classicWithPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: true,
        sortOrder: 2,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Minimal",
        htmlTemplate: minimalWithPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: true,
        sortOrder: 3,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
    ]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("voucher_template", {
      isDefault: true,
    });
  },
};
